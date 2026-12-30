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

/* global browser, document, location, navigator, setTimeout, clearTimeout, addEventListener, removeEventListener, URL, setInterval, clearInterval */

import * as download from "./../common/download.js";
import { fetch, frameFetch } from "./../../lib/single-file/fetch/content/content-fetch.js";
import * as ui from "./../../ui/content/content-ui.js";
import { onError, getOpenFileBar, getPendingResourcesBar, openFile, setLabels } from "./../../ui/common/common-content-ui.js";
import * as yabson from "./../../lib/yabson/yabson.js";

const singlefile = globalThis.singlefile;
const bootstrap = globalThis.singlefileBootstrap;

const MOZ_EXTENSION_PROTOCOL = "moz-extension:";
const EMBEDDED_IMAGE_BUTTON_MESSAGE = browser.i18n.getMessage("topPanelEmbeddedImageButton");
const SHARE_PAGE_BUTTON_MESSAGE = browser.i18n.getMessage("topPanelSharePageButton");
const SHARE_SELECTION_BUTTON_MESSAGE = browser.i18n.getMessage("topPanelShareSelectionButton");
const ERROR_TITLE_MESSAGE = browser.i18n.getMessage("topPanelError");
const COPY_DETAILS_BUTTON_MESSAGE = browser.i18n.getMessage("topPanelCopyDetailsButton");
const PENDING_RESOURCES_MESSAGE = browser.i18n.getMessage("topPanelPendingResources");
const SKIP_PENDING_RESOURCES_BUTTON_MESSAGE = browser.i18n.getMessage("topPanelSkipPendingResourcesButton");

const SINGLE_FILE_PREFIX = "single-file-";
const FILE_PROTOCOL = "file:";
const SAVED_PAGE_URL_REGEXP = /^ url: (.*?) *$/;
const WAIT_FOR_USERSCRIPT_PROPERTY_NAME = "_singleFile_waitForUserScript";
const ON_INIT_CAPTURE_EVENT_NAME = SINGLE_FILE_PREFIX + "on-init-capture";
const PENDING_RESOURCES_DELAY = 10000;

let processor, processing, downloadParser, openFileInfobar, pendingResourcesWatcher, scrollY, transform, overflow, lastStep;

setLabels({
	EMBEDDED_IMAGE_BUTTON_MESSAGE,
	SHARE_PAGE_BUTTON_MESSAGE,
	SHARE_SELECTION_BUTTON_MESSAGE,
	ERROR_TITLE_MESSAGE,
	COPY_DETAILS_BUTTON_MESSAGE
});

if (!bootstrap || !bootstrap.initializedSingleFile) {
	singlefile.init({ fetch, frameFetch });
	browser.runtime.onMessage.addListener(message => {
		if (message.method == "content.save" ||
			message.method == "content.capture" ||
			message.method == "content.cancelSave" ||
			message.method == "content.skipPendingResources" ||
			message.method == "content.download" ||
			message.method == "content.getSelectedLinks" ||
			message.method == "content.error" ||
			message.method == "content.prompt" ||
			message.method == "content.beginScrollTo" ||
			message.method == "content.scrollTo" ||
			message.method == "content.endScrollTo") {
			return onMessage(message).catch(error => rejectWithStack(error));
		}
	});
	if (bootstrap) {
		bootstrap.initializedSingleFile = true;
	} else {
		globalThis.singlefileBootstrap = { initializedSingleFile: true };
		addEventListener("keydown", cancelSaveKeyListener, true);
		addEventListener("keyup", cancelSaveKeyListener, true);
	}
}

async function onMessage(message) {
	if (!location.href.startsWith(MOZ_EXTENSION_PROTOCOL)) {
		if (message.method == "content.save") {
			return { taskEnded: await savePage(message) };
		}
		if (message.method == "content.capture") {
			return capturePage(message);
		}
		if (message.method == "content.cancelSave") {
			if (processor) {
				processor.cancel();
				processor.skipPendingResources();
				ui.onEndPage();
				if (openFileInfobar) {
					openFileInfobar.cancel();
					openFileInfobar = null;
				}
				if (pendingResourcesWatcher) {
					pendingResourcesWatcher.stop();
				}
				browser.runtime.sendMessage({ method: "ui.processCancelled" });
			}
			if (message.options.loadDeferredContent) {
				singlefile.processors.lazy.resetZoomLevel(message.options);
			}
			return {};
		}
		if (message.method == "content.skipPendingResources") {
			if (pendingResourcesWatcher) {
				pendingResourcesWatcher.skip();
			}
			return {};
		}
		if (message.method == "content.getSelectedLinks") {
			return {
				urls: ui.getSelectedLinks()
			};
		}
		if (message.method == "content.download") {
			if (!downloadParser) {
				downloadParser = yabson.getParser();
			}
			const result = await downloadParser.next(message.data);
			if (result.done) {
				downloadParser = null;
				try {
					const saved = await download.downloadPageForeground(result.value, {
						foregroundSave: result.value.foregroundSave,
						sharePage: result.value.sharePage,
					});
					return { cancelled: !saved };
				} catch (error) {
					return {
						error: error && (error.message || error.toString())
					};
				} finally {
					await browser.runtime.sendMessage({ method: "downloads.end", taskId: result.value.taskId });
				}
			}
			return {};
		}
		if (message.method == "content.error") {
			const [errorMessage, ...stackLines] = String(message.error).split("\n");
			const stack = stackLines.concat(message.stack || []).join("\n");
			onError(errorMessage, message.link, getErrorDetails({ message: errorMessage, stack }));
			return {};
		}
		if (message.method == "content.prompt") {
			return ui.prompt(message.message, message.value);
		}
		if (message.method == "content.beginScrollTo") {
			scrollY = globalThis.scrollY;
			transform = document.documentElement.style.getPropertyValue("transform");
			overflow = document.documentElement.style.getPropertyValue("overflow");
			globalThis.scrollTo(0, 0);
			document.documentElement.style.setProperty("transform", "translateY(0px)");
			document.documentElement.style.setProperty("overflow", "hidden");
			return {};
		}
		if (message.method == "content.scrollTo") {
			document.documentElement.style.setProperty("transform", "translateY(-" + message.y + "px)");
			await new Promise(resolve => setTimeout(resolve, 500));
			return {};
		}
		if (message.method == "content.endScrollTo") {
			globalThis.scrollTo(0, scrollY);
			document.documentElement.style.setProperty("transform", transform);
			document.documentElement.style.setProperty("overflow", overflow);
			return {};
		}
	}
}

async function savePage(message) {
	const pingInterval = setInterval(() => {
		browser.runtime.sendMessage({ method: "ping" }).then(() => { });
	}, 15000);
	const options = message.options;
	let selectionFound, downloading, taskEnded = true;
	if (options.selected || options.optionallySelected) {
		selectionFound = await ui.markSelection(options.optionallySelected);
	}
	if (!processing && (!bootstrap || !bootstrap.pageInfo.processing)) {
		options.visitDate = bootstrap ? bootstrap.pageInfo.visitDate : new Date();
		if (options.optionallySelected && selectionFound) {
			options.selected = true;
		}
		if (!options.selected || selectionFound) {
			if (bootstrap) {
				bootstrap.pageInfo.processing = true;
			}
			processing = true;
			addEventListener("pagehide", onPageHide);
			try {
				const pageData = await processPage(options);
				if (pageData) {
					const savedPageURL = getSavedPageURL();
					if (savedPageURL) {
						pageData.url = savedPageURL;
					}
					downloading = true;
					await download.downloadPage(pageData, options);
					taskEnded = false;
				}
			} catch (error) {
				if (!processor || !processor.cancelled) {
					console.error(error); // eslint-disable-line no-console
					const errorMessage = error && (error.message || error.toString());
					const errorDetails = getErrorDetails(error);
					browser.runtime.sendMessage({ method: "ui.processError", error: errorMessage, details: errorDetails });
					onError(errorMessage, undefined, errorDetails);
				}
			} finally {
				removeEventListener("pagehide", onPageHide);
				ui.onEndPage();
			}
		} else {
			browser.runtime.sendMessage({ method: "ui.processCancelled" });
		}
		processing = false;
		if (bootstrap) {
			bootstrap.pageInfo.processing = false;
		}
	}
	clearInterval(pingInterval);
	return taskEnded;

	function onPageHide() {
		if (processor && !downloading) {
			processor.cancel();
		}
		browser.runtime.sendMessage({ method: "downloads.pageLeft", taskId: options.taskId }).catch(() => {
			// ignored
		});
	}
}

function getPendingResourcesWatcher(processor, { taskId, skipPendingResources }) {
	const pendingResourcesBar = getPendingResourcesBar({ message: PENDING_RESOURCES_MESSAGE, buttonLabel: SKIP_PENDING_RESOURCES_BUTTON_MESSAGE });
	let started, timeoutId, notified;
	return {
		start() {
			started = true;
			wait();
		},
		onProgress() {
			if (started) {
				wait();
			}
		},
		skip,
		stop
	};

	function wait() {
		clearTimeout(timeoutId);
		pendingResourcesBar.hide();
		notify(0);
		timeoutId = setTimeout(onTimeout, PENDING_RESOURCES_DELAY);
	}

	function stop() {
		started = false;
		clearTimeout(timeoutId);
		pendingResourcesBar.hide();
		notify(0);
	}

	function skip() {
		if (started) {
			wait();
		}
		processor.skipPendingResources();
	}

	async function onTimeout() {
		if (!processor.getPendingResourcesCount()) {
			wait();
		} else if (skipPendingResources) {
			skip();
		} else {
			notify(PENDING_RESOURCES_DELAY);
			const closed = await pendingResourcesBar.display();
			if (closed) {
				started = false;
			} else {
				skip();
			}
		}
	}

	function notify(delay) {
		if (taskId && Boolean(delay) != Boolean(notified)) {
			notified = delay;
			browser.runtime.sendMessage({ method: "downloads.resourcesPending", taskId, delay }).catch(() => {
				// ignored
			});
		}
	}
}

function getSavedPageURL() {
	if (location.protocol == FILE_PROTOCOL) {
		const helper = singlefile.helper;
		const firstChild = document.documentElement.firstChild;
		if (firstChild && firstChild.nodeType == firstChild.COMMENT_NODE &&
			(firstChild.textContent.includes(helper.COMMENT_HEADER) || firstChild.textContent.includes(helper.COMMENT_HEADER_LEGACY))) {
			const urlData = firstChild.textContent.split("\n")[2];
			const urlMatch = urlData && urlData.match(SAVED_PAGE_URL_REGEXP);
			return urlMatch && urlMatch[1];
		}
	}
}

function cancelSave() {
	browser.runtime.sendMessage({ method: "downloads.cancel" });
}

function getErrorDetails(error) {
	const details = ["SingleFile " + browser.runtime.getManifest().version, navigator.userAgent, location.href];
	if (lastStep !== undefined) {
		details.push(lastStep < 3 ? "Step " + (lastStep + 1) + " / 3" : "Steps completed");
	}
	if (error) {
		const errorMessage = error.message || error.toString();
		let errorText = (error.name ? error.name + ": " : "") + errorMessage;
		if (error.stack) {
			errorText = error.stack.includes(errorMessage) ? error.stack : errorText + "\n" + error.stack;
		}
		if (error.remoteStack) {
			errorText += "\n" + error.remoteStack;
		}
		details.push(errorText);
	}
	return details.join("\n");
}

async function sendMessage(message) {
	try {
		return await browser.runtime.sendMessage(message);
	} catch (error) {
		const [errorMessage, ...stackLines] = String(error && (error.message || error.toString())).split("\n");
		const wrappedError = new Error(errorMessage + " (" + message.method + ")");
		wrappedError.remoteStack = stackLines.join("\n");
		throw wrappedError;
	}
}

function rejectWithStack(error) {
	const message = (error && (error.message || error.toString())) || "Unexpected error";
	const wrappedError = new Error(error && error.stack ? message + "\n" + error.stack : message);
	wrappedError.__singleFileError = true;
	return Promise.reject(wrappedError);
}

function cancelSaveKeyListener(event) {
	if (event.key == "Escape" && globalThis.singlefileBootstrap.cancelSave) {
		event.preventDefault();
		event.stopPropagation();
		if (event.type == "keyup") {
			globalThis.singlefileBootstrap.cancelSave();
		}
	}
}

async function capturePage(message) {
	const pingInterval = setInterval(() => {
		browser.runtime.sendMessage({ method: "ping" }).then(() => { });
	}, 15000);
	const options = message.options;
	let selectionFound;
	if (options.selected || options.optionallySelected) {
		selectionFound = await ui.markSelection(options.optionallySelected);
	}
	if (processing || bootstrap && bootstrap.pageInfo.processing) {
		clearInterval(pingInterval);
		throw new Error("SingleFile is already processing this page");
	}
	options.visitDate = bootstrap ? bootstrap.pageInfo.visitDate : new Date();
	if (options.optionallySelected && selectionFound) {
		options.selected = true;
	}
	if (options.selected && !selectionFound) {
		clearInterval(pingInterval);
		throw new Error("No selected content found");
	}
	if (bootstrap) {
		bootstrap.pageInfo.processing = true;
	}
	processing = true;
	try {
		return await processPage(options);
	} finally {
		processing = false;
		if (bootstrap) {
			bootstrap.pageInfo.processing = false;
		}
		clearInterval(pingInterval);
	}
}

async function processPage(options) {
	try {
		return await getPage(options);
	} finally {
		if (options.selected || options.optionallySelected) {
			ui.unmarkSelection();
		}
	}
}

async function getPage(options) {
	const frames = singlefile.processors.frameTree;
	let framesSessionId;
	singlefile.helper.initDoc(document);
	ui.onStartPage(options, cancelSave);
	lastStep = undefined;
	const manifest = browser.runtime.getManifest();
	options.applicationName = manifest.name;
	options.applicationVersion = manifest.version;
	processor = new singlefile.SingleFile(options);
	pendingResourcesWatcher = getPendingResourcesWatcher(processor, options);
	const preInitializationPromises = [];
	let index = 0, maxIndex = 0, initializing;
	options.onprogress = async event => {
		const { options } = event.detail;
		if (!processor.cancelled) {
			pendingResourcesWatcher.onProgress();
			if (event.type == event.RESOURCES_INITIALIZING) {
				if (!initializing && options.insertEmbeddedScreenshotImage && options.compressContent) {
					initializing = true;
					ui.setVisible(false);
					const screenshotBlobURI = await sendMessage({
						method: "tabs.getScreenshot",
						width: document.documentElement.scrollWidth,
						height: document.documentElement.scrollHeight,
						innerHeight: globalThis.innerHeight
					});
					ui.setVisible(true);
					ui.onInsertingEmbeddedImage(options);
					options.embeddedImage = new Uint8Array(await (await fetch(screenshotBlobURI)).arrayBuffer());
					URL.revokeObjectURL(screenshotBlobURI);
					ui.onInsertEmbeddedImage(options);
				}
			}
			if (event.type == event.RESOURCES_INITIALIZED) {
				maxIndex = event.detail.max;
				if (options.loadDeferredContent) {
					singlefile.processors.lazy.resetZoomLevel(options);
				}
			}
			if (event.type == event.RESOURCES_INITIALIZED || event.type == event.RESOURCE_LOADED) {
				if (event.type == event.RESOURCE_LOADED) {
					index++;
				}
				if (!options.silent) {
					await sendMessage({ method: "ui.processProgress", index, maxIndex });
				}
				ui.onLoadResource(index, maxIndex, options);
			} else if (!event.detail.frame) {
				if (event.type == event.PAGE_LOADING) {
					ui.onPageLoading();
				} else if (event.type == event.PAGE_LOADED) {
					ui.onLoadPage();
				} else if (event.type == event.STAGE_STARTED) {
					if (event.detail.step < 3) {
						lastStep = event.detail.step;
						ui.onStartStage(event.detail.step, options);
					}
				} else if (event.type == event.STAGE_ENDED) {
					if (event.detail.step < 3) {
						lastStep = event.detail.step + 1;
						ui.onEndStage(event.detail.step, options);
					}
				}
			}
		}
	};
	const waitForUserScript = globalThis[WAIT_FOR_USERSCRIPT_PROPERTY_NAME];
	if (options.userScriptEnabled && waitForUserScript) {
		await waitForUserScript(ON_INIT_CAPTURE_EVENT_NAME, options);
	}
	const cancelProcessor = processor.cancel.bind(processor);
	if (options.insertEmbeddedImage && options.compressContent) {
		ui.onInsertingEmbeddedImage(options);
		openFileInfobar = getOpenFileBar();
		const cancelled = await openFileInfobar.display();
		if (!cancelled) {
			options.embeddedImage = await openFile({ accept: "image/*" });
			openFileInfobar.hide();
		}
		ui.onInsertEmbeddedImage(options);
	}
	if (!options.saveRawPage && !processor.cancelled) {
		let lazyLoadPromise;
		if (options.loadDeferredContent) {
			lazyLoadPromise = singlefile.processors.lazy.process(options);
			ui.onLoadingDeferResources(options);
			lazyLoadPromise.then(() => {
				if (!processor.cancelled) {
					ui.onLoadDeferResources(options);
				}
			});
			if (options.loadDeferredContentBeforeFrames) {
				await lazyLoadPromise;
			}
		}
		if (!options.removeFrames && frames && globalThis.frames) {
			let frameTreePromise;
			if (options.loadDeferredContent) {
				frameTreePromise = new Promise(resolve => globalThis.setTimeout(() => resolve(frames.getAsync(options)), options.loadDeferredContentBeforeFrames || !options.loadDeferredContent ? 0 : options.loadDeferredContentMaxIdleTime));
			} else {
				frameTreePromise = frames.getAsync(options);
			}
			ui.onLoadingFrames(options);
			frameTreePromise.then(() => {
				if (!processor.cancelled) {
					ui.onLoadFrames(options);
				}
			});
			if (options.loadDeferredContentBeforeFrames) {
				options.frames = await new Promise(resolve => {
					processor.cancel = function () {
						cancelProcessor();
						resolve([]);
					};
					frameTreePromise.then(resolve);
				});
			} else {
				preInitializationPromises.push(frameTreePromise);
			}
		}
		if (options.loadDeferredContent && !options.loadDeferredContentBeforeFrames) {
			preInitializationPromises.push(lazyLoadPromise);
		}
	}
	if (!options.loadDeferredContentBeforeFrames && !processor.cancelled) {
		[options.frames] = await new Promise(resolve => {
			const preInitializationAllPromises = Promise.all(preInitializationPromises);
			processor.cancel = function () {
				cancelProcessor();
				resolve([[]]);
			};
			preInitializationAllPromises.then(() => resolve(preInitializationAllPromises));
		});
	}
	if (options.delayBeforeProcessing) {
		await new Promise(resolve => setTimeout(resolve, options.delayBeforeProcessing * 1000));
	}
	framesSessionId = options.frames && options.frames.sessionId;
	const selectedFrame = options.frames && options.frames.find(frameData => frameData.requestedFrame);
	options.win = globalThis;
	if (selectedFrame) {
		options.content = selectedFrame.content;
		options.url = selectedFrame.baseURI;
		options.canvases = selectedFrame.canvases;
		options.fonts = selectedFrame.fonts;
		options.stylesheets = selectedFrame.stylesheets;
		options.images = selectedFrame.images;
		options.posters = selectedFrame.posters;
		options.videos = selectedFrame.videos;
		options.usedFonts = selectedFrame.usedFonts;
		options.usedFontsCharacters = selectedFrame.usedFontsCharacters;
		options.shadowRoots = selectedFrame.shadowRoots;
		options.adoptedStyleSheets = selectedFrame.adoptedStyleSheets;
		options.worklets = selectedFrame.worklets;
	} else {
		options.doc = document;
	}
	if (!processor.cancelled) {
		try {
			if (!options.silent) {
				pendingResourcesWatcher.start();
			}
			await processor.run();
		} finally {
			pendingResourcesWatcher.stop();
		}
	}
	if (framesSessionId) {
		frames.cleanup(framesSessionId);
	}
	let page;
	if (!processor.cancelled) {
		if (options.confirmInfobarContent) {
			options.infobarContent = await ui.promptInfobarContent(options.infobarContent) || "";
		}
		page = await processor.getPageData();
		ui.onEndPage();
		if (options.displayStats) {
			console.log("SingleFile stats"); // eslint-disable-line no-console
			console.table(page.stats); // eslint-disable-line no-console
		}
	}
	if (options.delayAfterProcessing) {
		await new Promise(resolve => setTimeout(resolve, options.delayAfterProcessing * 1000));
	}
	return page;
}
