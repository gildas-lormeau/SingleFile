/*
 * Copyright 2010-2020 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 * 
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or 
 *   modify it under the terms of the GNU Affero General Public License 
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 * 
 *   The code in this file is distributed in the hope that it will be useful, 
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of 
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero 
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may 
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU 
 *   AGPL normally required by section 4, provided you include this license 
 *   notice and a URL through which recipients can access the Corresponding 
 *   Source.
 */

/* global browser, singlefile, URL, Blob */

import * as config from "./config.js";
import * as business from "./business.js";
import * as companion from "./companion.js";
import * as downloads from "./downloads.js";
import * as tabsData from "./tabs-data.js";
import * as ui from "./../../ui/bg/index.js";
import { getPageData } from "./../../index.js";
import * as proof from "./proof.js";
import { autoSaveIsEnabled } from "./autosave-util.js";
import { enableReferrerOnError } from "./requests.js";
import { fetchResource, testIsolatedTab } from "./../../lib/single-file/fetch/bg/fetch.js";

const BOM = "\ufeff";
const pendingMessages = {};
const replacedTabIds = {};

export {
	onMessage,
	onMessageExternal,
	onInit,
	onTabUpdated,
	onTabRemoved,
	onTabDiscarded,
	onTabReplaced
};

async function onMessage(message, sender) {
	if (message.method.endsWith(".save")) {
		const tab = sender.tab || { id: message.tabId, index: message.tabIndex, url: message.url, incognito: message.incognito, cookieStoreId: message.cookieStoreId };
		if (message.autoSaveBeforeUnload) {
			if (sender.tab) {
				message.tab = sender.tab;
				pendingMessages[sender.tab.id] = message;
			}
		} else if (!message.autoSaveUnload && (message.autoSaveDiscard || message.autoSaveRemove)) {
			const pendingMessage = pendingMessages[tab.id];
			if (pendingMessage && ((pendingMessage.removed && message.autoSaveRemove) || (pendingMessage.discarded && message.autoSaveDiscard))) {
				delete pendingMessages[tab.id];
				await saveContent(message, tab);
			} else if (sender.tab) {
				message.tab = sender.tab;
				pendingMessages[sender.tab.id] = message;
			}
		} else {
			delete pendingMessages[message.tabId];
			await saveContent(message, tab);
		}
		return {};
	}
	if (message.method.endsWith(".unload")) {
		const pendingMessage = pendingMessages[message.tabId];
		if (pendingMessage && pendingMessage.autoSaveBeforeUnload && pendingMessage.autoSaveUnload) {
			delete pendingMessages[message.tabId];
			await saveContent(pendingMessage, pendingMessage.tab);
		}
		return {};
	}
}

function onTabUpdated(tabId) {
	const pendingMessage = pendingMessages[tabId];
	if (!pendingMessage || !(pendingMessage.autoSaveBeforeUnload && pendingMessage.autoSaveUnload)) {
		delete pendingMessages[tabId];
	}
}

async function onTabRemoved(tabId) {
	const message = pendingMessages[tabId];
	if (message) {
		delete pendingMessages[tabId];
		if (message.autoSaveRemove || (message.autoSaveBeforeUnload && message.autoSaveUnload)) {
			await saveContent(message, message.tab);
		}
	} else {
		pendingMessages[tabId] = { removed: true };
	}
}

async function onTabDiscarded(tabId) {
	const message = pendingMessages[tabId];
	if (message) {
		delete pendingMessages[tabId];
		if (!message.autoSaveBeforeUnload || message.autoSaveDiscard) {
			await saveContent(message, message.tab);
		}
	} else {
		pendingMessages[tabId] = { discarded: true };
	}
}

async function onTabReplaced(addedTabId, removedTabId) {
	if (pendingMessages[removedTabId] && !pendingMessages[addedTabId]) {
		pendingMessages[addedTabId] = pendingMessages[removedTabId];
		delete pendingMessages[removedTabId];
		replacedTabIds[removedTabId] = addedTabId;
	}
}

async function onMessageExternal(message, currentTab) {
	if (message.method == "enableAutoSave") {
		const allTabsData = await tabsData.get(currentTab.id);
		allTabsData[currentTab.id].autoSave = message.enabled;
		await tabsData.set(allTabsData);
		ui.refreshTab(currentTab);
	}
	if (message.method == "isAutoSaveEnabled") {
		return autoSaveIsEnabled(currentTab);
	}
}

async function onInit(tab) {
	const [options, autoSaveEnabled] = await Promise.all([config.getOptions(tab.url, true), autoSaveIsEnabled(tab)]);
	if (options && ((options.autoSaveLoad || options.autoSaveLoadOrUnload) && autoSaveEnabled)) {
		business.saveTabs([tab], { autoSave: true });
	}
}

async function saveContent(message, tab) {
	const tabId = tab.id;
	if (message.taskId) {
		business.onSaveStart(message.taskId);
	}
	const options = await config.getOptions(tab.url, true);
	if (options) {
		ui.onStart(tabId, 1, true);
		options.content = message.content;
		options.url = message.url;
		options.frames = message.frames;
		options.canvases = message.canvases;
		options.fonts = message.fonts;
		options.stylesheets = message.stylesheets;
		options.images = message.images;
		options.posters = message.posters;
		options.videos = message.videos;
		options.usedFonts = message.usedFonts;
		options.usedFontsCharacters = message.usedFontsCharacters;
		options.shadowRoots = message.shadowRoots;
		options.referrer = message.referrer;
		options.worklets = message.worklets;
		options.adoptedStyleSheets = message.adoptedStyleSheets;
		options.visitDate = new Date(message.visitDate);
		options.backgroundTab = true;
		options.autoSave = true;
		options.incognito = tab.incognito;
		options.tabId = tabId;
		options.tabIndex = tab.index;
		let pageData, saveError;
		try {
			if (options.autoSaveExternalSave) {
				await companion.externalSave(options);
			} else {
				if (options.passReferrerOnError) {
					enableReferrerOnError();
				}
				options.tabId = tabId;
				const manifest = browser.runtime.getManifest();
				options.applicationName = manifest.name;
				options.applicationVersion = manifest.version;
				pageData = await getPageData(options, { fetch: (url, fetchOptions) => fetch(url, { ...fetchOptions, anonymous: fetchOptions.anonymous || testIsolatedTab(tab) }) }, null, null);
				if (options.includeBOM && typeof pageData.content == "string") {
					pageData.content = BOM + pageData.content;
					if (pageData.hash) {
						pageData.hash = await singlefile.helper.digest("SHA-256", pageData.content);
					}
				}
				downloads.checkCancelled(business.getTaskInfo(message.taskId));
				let skipped, pageDownload;
				if (!options.saveToGDrive && !options.saveWithWebDAV && !options.saveWithMCP && !options.saveToGitHub && !options.saveToDropbox && !options.saveWithCompanion && !options.saveToRestFormApi && !options.saveToS3) {
					const testSkip = await downloads.testSkipSave(pageData.filename, options);
					skipped = testSkip.skipped;
					options.filenameConflictAction = testSkip.filenameConflictAction;
				}
				if (!skipped) {
					let { content, mimeType: type } = pageData;
					if (options.compressContent) {
						content = new Blob([new Uint8Array(content)], { type });
					}
					if (options.saveToGDrive) {
						if (!(content instanceof Blob)) {
							content = new Blob([content], { type });
						}
						pageDownload = await downloads.saveToGDrive(message.taskId, pageData.filename, content, {
							forceWebAuthFlow: options.forceWebAuthFlow
						}, {
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveToDropbox) {
						if (!(content instanceof Blob)) {
							content = new Blob([content], { type });
						}
						pageDownload = await downloads.saveToDropbox(message.taskId, pageData.filename, content, {
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveWithWebDAV) {
						pageDownload = await downloads.saveWithWebDAV(message.taskId, pageData.filename, content, options.webDAVURL, options.webDAVUser, options.webDAVPassword, {
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveWithMCP) {
						pageDownload = await downloads.saveWithMCP(message.taskId, pageData.filename, content, options.mcpServerUrl, options.mcpAuthToken, {
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveToGitHub) {
						pageDownload = await downloads.saveToGitHub(message.taskId, pageData.filename, content, options.githubToken, options.githubUser, options.githubRepository, options.githubBranch, {
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveWithCompanion && !options.compressContent) {
						await companion.save({
							filename: pageData.filename,
							content: pageData.content,
							title: pageData.title,
							url: options.url,
							filenameConflictAction: options.filenameConflictAction
						});
					} else if (options.saveToRestFormApi) {
						await downloads.saveToRestFormApi(
							message.taskId,
							pageData.filename,
							content,
							options.url,
							options.saveToRestFormApiToken,
							options.saveToRestFormApiUrl,
							options.saveToRestFormApiFileFieldName,
							options.saveToRestFormApiUrlFieldName
						);
					} else if (options.saveToS3) {
						if (!(content instanceof Blob)) {
							content = new Blob([content], { type });
						}
						pageDownload = await downloads.saveToS3(
							message.taskId,
							pageData.filename,
							content,
							options.S3Domain,
							options.S3Region,
							options.S3Bucket,
							options.S3AccessKey,
							options.S3SecretKey,
							{ filenameConflictAction: options.filenameConflictAction }
						);
					} else {
						if (!(content instanceof Blob)) {
							content = new Blob([content], { type });
						}
						pageData.url = URL.createObjectURL(content);
						pageDownload = await downloads.downloadPage(pageData, options);
					}
					skipped = Boolean(pageDownload && pageDownload.skipped);
					if (options.openSavedPage && !skipped) {
						if (!(content instanceof Blob)) {
							content = new Blob([content], { type });
						}
						const createTabProperties = { active: true, url: "/src/ui/pages/viewer.html?compressed=true&blobURI=" + URL.createObjectURL(content), windowId: tab.windowId };
						const index = tab.index;
						try {
							await browser.tabs.get(tabId);
							createTabProperties.index = index + 1;
							// eslint-disable-next-line no-unused-vars
						} catch (error) {
							createTabProperties.index = index;
						}
						browser.tabs.create(createTabProperties);
					}
					if (pageData.hash && !skipped) {
						await proof.add(pageData.hash, Object.assign({}, options, { originalUrl: options.url, title: pageData.title, filename: pageData.filename }), pageDownload);
					}
				}
			}
		} catch (error) {
			if (error.message != downloads.UPLOAD_CANCELLED_ERROR) {
				saveError = error;
				console.error("SingleFile: auto-save failed", options.url, error); // eslint-disable-line no-console
			}
		} finally {
			if (message.taskId) {
				business.onSaveEnd(message.taskId);
			} else if (options.autoClose) {
				browser.tabs.remove(replacedTabIds[tabId] || tabId);
				delete replacedTabIds[tabId];
			}
			if (pageData && pageData.url) {
				URL.revokeObjectURL(pageData.url);
			}
			if (saveError) {
				ui.onError(tabId, saveError.message, saveError.link, saveError.stack);
			} else {
				ui.onEnd(tabId, true);
			}
		}
	} else if (message.taskId) {
		business.onSaveEnd(message.taskId);
	}
}

async function fetch(url, options = {}) {
	const response = await fetchResource(url, options);
	return {
		status: response.status,
		url: response.url,
		headers: {
			get: name => (response.headers.find(([headerName]) => headerName.toLowerCase() == name.toLowerCase()) || [])[1]
		},
		arrayBuffer: () => response.arrayBuffer
	};
}