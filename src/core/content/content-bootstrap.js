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

/* global browser, document, location, setTimeout, clearTimeout, addEventListener, XMLHttpRequest, Node, DOMParser, Blob, URL, Image, OffscreenCanvas, CustomEvent, TextDecoder, MutationObserver */

const MAX_CONTENT_SIZE = 32 * (1024 * 1024);
const AUTO_SAVE_LOAD_TIMEOUT = 30 * 1000;
const ARCHIVE_SCAN_LENGTH = 1024 * 1024;

const LOCAL_PAGE_PROTOCOLS = ["file:", "content:", "moz-extension:", "chrome-extension:", "safari-web-extension:"];
const LOCAL_PAGE_HOSTNAMES = ["localhost", "127.0.0.1", "[::1]"];
const singlefile = globalThis.singlefileBootstrap;
const pendingResponses = new Map();

let unloadListenerAdded, optionsAutoSave, tabId, tabIndex, incognito, cookieStoreId, autoSaveEnabled, autoSaveTimeout, autoSavingPage, pageAutoSaved, pageCapturedBeforeUnload, previousLocationHref, savedPageDetected, savedPageDetectionComplete, compressContent, extractDataFromPageTags, insertTextBody, insertMetaCSP;
singlefile.pageInfo = {
	visitDate: new Date()
};
browser.runtime.sendMessage({ method: "bootstrap.init" }).then(message => {
	optionsAutoSave = message.optionsAutoSave;
	const options = message.options;
	tabId = message.tabId;
	tabIndex = message.tabIndex;
	incognito = message.incognito;
	cookieStoreId = message.cookieStoreId;
	autoSaveEnabled = message.autoSaveEnabled;
	if (options && options.autoOpenEditor && detectSavedPage(document)) {
		if (document.readyState == "loading") {
			document.addEventListener("DOMContentLoaded", () => openEditor(document));
		} else {
			openEditor(document);
		}
	} else {
		refresh();
		if (options && options.autoOpenEditor && document.readyState == "loading") {
			document.addEventListener("DOMContentLoaded", () => {
				if (detectSavedPage(document)) {
					openEditor(document);
				}
			});
		}
	}
});
browser.runtime.onMessage.addListener(message => {
	if ((autoSaveEnabled && message.method == "content.autosave") ||
		message.method == "content.maybeInit" ||
		message.method == "content.init" ||
		message.method == "content.openEditor" ||
		message.method == "singlefile.fetchResponse") {
		return onMessage(message);
	}
});
addEventListener("keydown", cancelSaveKeyListener, true);
addEventListener("keyup", cancelSaveKeyListener, true);
document.addEventListener("DOMContentLoaded", init, false);
if (globalThis.window == globalThis.top && location && location.href && (location.href.startsWith("file://") || location.href.startsWith("content://"))) {
	if (document.readyState == "loading") {
		document.addEventListener("DOMContentLoaded", extractFile, false);
	} else {
		extractFile();
	}
}

function cancelSaveKeyListener(event) {
	if (event.key == "Escape" && singlefile.cancelSave) {
		event.preventDefault();
		event.stopPropagation();
		if (event.type == "keyup") {
			singlefile.cancelSave();
		}
	}
}

async function extractFile() {
	if (isSelfExtractingPage(document)) {
		const data = await getContent();
		document.querySelectorAll("#sfz-error-message").forEach(element => element.remove());
		executeBootstrap(data);
	} else {
		if ((document.body && document.body.childNodes.length == 1 && document.body.childNodes[0].tagName == "PRE" && /<html[^>]* data-sfz[^>]*>/i.test(document.body.childNodes[0].textContent))) {
			const doc = (new DOMParser()).parseFromString(document.body.childNodes[0].textContent, "text/html");
			document.replaceChild(doc.documentElement, document.documentElement);
			document.querySelectorAll("script").forEach(element => {
				const scriptElement = document.createElement("script");
				scriptElement.textContent = element.textContent;
				element.parentElement.replaceChild(scriptElement, element);
			});
			await extractFile();
		}
	}
}

function getContent() {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open("GET", location.href);
		xhr.send();
		xhr.responseType = "arraybuffer";
		xhr.onload = () => resolve(new Uint8Array(xhr.response));
		xhr.onerror = () => {
			const errorMessageElement = document.getElementById("sfz-error-message");
			if (errorMessageElement) {
				errorMessageElement.remove();
			}
			const requestId = pendingResponses.size;
			pendingResponses.set(requestId, { resolve, reject });
			browser.runtime.sendMessage({ method: "singlefile.fetch", requestId, url: location.href });
		};
	});
}

function executeBootstrap(data) {
	document.dispatchEvent(new CustomEvent("single-file-bootstrap", { detail: { data } }));
}

async function onMessage(message) {
	if (autoSaveEnabled && message.method == "content.autosave") {
		const response = { pageAutoSaved: Boolean(pageAutoSaved) };
		initAutoSavePage(message);
		return response;
	}
	if (message.method == "content.maybeInit") {
		init();
		return {};
	}
	if (message.method == "content.init") {
		optionsAutoSave = message.options;
		autoSaveEnabled = message.autoSaveEnabled;
		refresh();
		return {};
	}
	if (message.method == "content.openEditor") {
		if (detectSavedPage(document)) {
			openEditor(document);
		} else {
			refresh();
		}
		return {};
	}
	if (message.method == "singlefile.fetchResponse") {
		return await onFetchResponse(message);
	}
}

async function onFetchResponse(message) {
	const pendingResponse = pendingResponses.get(message.requestId);
	if (pendingResponse) {
		if (message.error) {
			pendingResponse.reject(new Error(message.error));
			pendingResponses.delete(message.requestId);
		} else {
			if (message.truncated) {
				if (!pendingResponse.blocks) {
					pendingResponse.blocks = [];
				}
				pendingResponse.blocks.push(message.array instanceof Uint8Array ? message.array : Uint8Array.from(message.array));
				if (message.finished) {
					const length = pendingResponse.blocks.reduce((total, block) => total + block.length, 0);
					message.array = new Uint8Array(length);
					let offset = 0;
					pendingResponse.blocks.forEach(block => {
						message.array.set(block, offset);
						offset += block.length;
					});
				}
			}
			if (!message.truncated || message.finished) {
				pendingResponse.resolve(message.array);
				pendingResponses.delete(message.requestId);
			}
		}
		return {};
	}
}

function init() {
	const legacyInfobarElement = document.querySelector("singlefile-infobar");
	if (legacyInfobarElement) {
		legacyInfobarElement.remove();
	}
	if (previousLocationHref != location.href && !singlefile.pageInfo.processing) {
		pageAutoSaved = false;
		previousLocationHref = location.href;
		browser.runtime.sendMessage({ method: "tabs.init", savedPageDetected: detectSavedPage(document), pageDate: singlefile.pageInfo.visitDate.getTime() }).catch(() => { });
		browser.runtime.sendMessage({ method: "ui.processInit" }).catch(() => { });
	}
}

async function initAutoSavePage(message) {
	optionsAutoSave = message.options;
	if (document.readyState != "complete") {
		await waitForDocumentComplete();
	}
	await autoSavePage();
	if (optionsAutoSave.autoSaveRepeat) {
		setTimeout(() => {
			if (autoSaveEnabled && !autoSavingPage) {
				pageAutoSaved = false;
				optionsAutoSave.autoSaveDelay = 0;
				onMessage(message);
			}
		}, optionsAutoSave.autoSaveRepeatDelay * 1000);
	}
}

function waitForDocumentComplete() {
	return new Promise(resolve => {
		let timeoutReached;
		const timeout = setTimeout(() => {
			timeoutReached = true;
			onReadyStateChange();
		}, AUTO_SAVE_LOAD_TIMEOUT);
		document.addEventListener("readystatechange", onReadyStateChange);

		function onReadyStateChange() {
			if (document.readyState == "complete" || (timeoutReached && document.readyState == "interactive")) {
				clearTimeout(timeout);
				document.removeEventListener("readystatechange", onReadyStateChange);
				setTimeout(resolve);
			}
		}
	});
}

async function autoSavePage() {
	const helper = singlefile.helper;
	if ((!autoSavingPage || autoSaveTimeout) && !pageAutoSaved) {
		autoSavingPage = true;
		if (optionsAutoSave.autoSaveDelay && !autoSaveTimeout) {
			await new Promise(resolve => autoSaveTimeout = setTimeout(resolve, optionsAutoSave.autoSaveDelay * 1000));
			await autoSavePage();
		} else {
			const waitForUserScript = globalThis[helper.WAIT_FOR_USERSCRIPT_PROPERTY_NAME];
			let frames = [];
			let framesSessionId;
			autoSaveTimeout = null;
			if (!optionsAutoSave.removeFrames && globalThis.frames && globalThis.frames.length) {
				frames = await singlefile.processors.frameTree.getAsync(optionsAutoSave);
			}
			framesSessionId = frames && frames.sessionId;
			if (optionsAutoSave.userScriptEnabled && waitForUserScript) {
				await waitForUserScript(helper.ON_BEFORE_CAPTURE_EVENT_NAME);
			}
			const docData = helper.preProcessDoc(document, globalThis, getPreProcessOptions());
			savePage(docData, frames);
			if (framesSessionId) {
				singlefile.processors.frameTree.cleanup(framesSessionId);
			}
			helper.postProcessDoc(document, docData.markedElements, docData.invalidElements);
			if (optionsAutoSave.userScriptEnabled && waitForUserScript) {
				await waitForUserScript(helper.ON_AFTER_CAPTURE_EVENT_NAME);
			}
			pageAutoSaved = true;
			autoSavingPage = false;
		}
	}
}

function refresh() {
	if (autoSaveEnabled && optionsAutoSave && (optionsAutoSave.autoSaveUnload || optionsAutoSave.autoSaveLoadOrUnload || optionsAutoSave.autoSaveDiscard || optionsAutoSave.autoSaveRemove)) {
		if (!unloadListenerAdded) {
			globalThis.addEventListener("beforeunload", onBeforeUnload);
			globalThis.addEventListener("unload", onUnload);
			document.addEventListener("visibilitychange", onVisibilityChange);
			unloadListenerAdded = true;
		}
	} else {
		globalThis.removeEventListener("beforeunload", onBeforeUnload);
		globalThis.removeEventListener("unload", onUnload);
		document.removeEventListener("visibilitychange", onVisibilityChange);
		unloadListenerAdded = false;
	}
}

function onVisibilityChange() {
	if (document.visibilityState == "hidden" && optionsAutoSave.autoSaveDiscard) {
		autoSaveUnloadedPage({ autoSaveDiscard: optionsAutoSave.autoSaveDiscard });
	}
}

function onBeforeUnload() {
	if (isUnloadedPageAutoSaved()) {
		autoSaveUnloadedPage({
			autoSaveUnload: optionsAutoSave.autoSaveUnload || optionsAutoSave.autoSaveLoadOrUnload,
			autoSaveDiscard: optionsAutoSave.autoSaveDiscard,
			autoSaveRemove: optionsAutoSave.autoSaveRemove,
			autoSaveBeforeUnload: true
		});
		pageCapturedBeforeUnload = true;
	}
}

function onUnload() {
	if (isUnloadedPageAutoSaved()) {
		if (pageCapturedBeforeUnload) {
			browser.runtime.sendMessage({ method: "autosave.unload", tabId });
		} else {
			autoSaveUnloadedPage({ autoSaveUnload: optionsAutoSave.autoSaveUnload || optionsAutoSave.autoSaveLoadOrUnload, autoSaveRemove: optionsAutoSave.autoSaveRemove });
		}
	}
}

function isUnloadedPageAutoSaved() {
	return !pageAutoSaved && document.body && (optionsAutoSave.autoSaveUnload || optionsAutoSave.autoSaveLoadOrUnload || optionsAutoSave.autoSaveRemove);
}

function getPreProcessOptions() {
	return optionsAutoSave.applyPrintStylesheets ? { ...optionsAutoSave, removeHiddenElements: false } : optionsAutoSave;
}

function autoSaveUnloadedPage({ autoSaveUnload, autoSaveDiscard, autoSaveRemove, autoSaveBeforeUnload }) {
	const helper = singlefile.helper;
	const waitForUserScript = globalThis[helper.WAIT_FOR_USERSCRIPT_PROPERTY_NAME];
	let frames = [];
	if (!optionsAutoSave.removeFrames && globalThis.frames && globalThis.frames.length) {
		frames = singlefile.processors.frameTree.getSync(optionsAutoSave);
	}
	if (optionsAutoSave.userScriptEnabled && waitForUserScript) {
		waitForUserScript(helper.ON_BEFORE_CAPTURE_EVENT_NAME);
	}
	const docData = helper.preProcessDoc(document, globalThis, getPreProcessOptions());
	savePage(docData, frames, { autoSaveUnload, autoSaveDiscard, autoSaveRemove, autoSaveBeforeUnload });
	if (frames && frames.sessionId) {
		singlefile.processors.frameTree.cleanup(frames.sessionId);
	}
	helper.postProcessDoc(document, docData.markedElements, docData.invalidElements);
}

function savePage(docData, frames, { autoSaveUnload, autoSaveDiscard, autoSaveRemove, autoSaveBeforeUnload } = {}) {
	const helper = singlefile.helper;
	const visitDate = singlefile.pageInfo.visitDate.getTime();
	browser.runtime.sendMessage({
		method: "autosave.save",
		tabId,
		tabIndex,
		taskId: optionsAutoSave.taskId,
		content: helper.serialize(document),
		canvases: docData.canvases,
		fonts: docData.fonts,
		stylesheets: docData.stylesheets,
		images: docData.images,
		posters: docData.posters,
		usedFonts: docData.usedFonts,
		usedFontsCharacters: docData.usedFontsCharacters,
		shadowRoots: docData.shadowRoots,
		videos: docData.videos,
		referrer: docData.referrer,
		adoptedStyleSheets: docData.adoptedStyleSheets,
		worklets: docData.worklets,
		frames: frames,
		url: location.href,
		incognito,
		cookieStoreId,
		visitDate,
		autoSaveUnload,
		autoSaveDiscard,
		autoSaveRemove,
		autoSaveBeforeUnload
	});
}

async function openEditor(document) {
	let content;
	if (compressContent) {
		content = await getContent();
		detectArchiveOptions(content);
	} else {
		singlefile.helper.markInvalidNesting(document);
		serializeShadowRoots(document);
		content = singlefile.helper.serialize(document);
	}
	for (let blockIndex = 0; blockIndex * MAX_CONTENT_SIZE < content.length; blockIndex++) {
		const message = {
			method: "editor.open",
			filename: decodeURIComponent(location.href.match(/^.*\/(.*)$/)[1]),
			compressContent,
			extractDataFromPageTags,
			insertTextBody,
			insertMetaCSP,
			selfExtractingArchive: compressContent
		};
		message.truncated = content.length > MAX_CONTENT_SIZE;
		if (message.truncated) {
			message.finished = (blockIndex + 1) * MAX_CONTENT_SIZE >= content.length;
			if (content instanceof Uint8Array) {
				message.content = Array.from(content.subarray(blockIndex * MAX_CONTENT_SIZE, (blockIndex + 1) * MAX_CONTENT_SIZE));
			} else {
				message.content = content.substring(blockIndex * MAX_CONTENT_SIZE, (blockIndex + 1) * MAX_CONTENT_SIZE);
			}
		} else {
			message.embeddedImage = await extractEmbeddedImage(content);
			message.content = content instanceof Uint8Array ? Array.from(content) : content;
		}
		if (compressContent && (!message.truncated || message.finished)) {
			new MutationObserver(() => browser.runtime.sendMessage({ method: "editor.reopen" }).catch(() => { })).observe(document, { childList: true });
		}
		await browser.runtime.sendMessage(message);
	}
}

async function extractEmbeddedImage(content) {
	if (content[0] == 0x89 && content[1] == 0x50 && content[2] == 0x4E && content[3] == 0x47) {
		let blob = new Blob([new Uint8Array(content)], { type: "image/png" });
		const blobURI = URL.createObjectURL(blob);
		const image = new Image();
		image.src = blobURI;
		await new Promise((resolve, reject) => {
			image.onload = resolve;
			image.onerror = reject;
		});
		const canvas = new OffscreenCanvas(image.width, image.height);
		const context = canvas.getContext("2d");
		context.drawImage(image, 0, 0);
		blob = await canvas.convertToBlob({ type: "image/png" });
		const arrayBuffer = await blob.arrayBuffer();
		return Array.from(new Uint8Array(arrayBuffer));
	}
}

// the markers of a self-extracting archive live in the prologue and in the data appended
// after it, and both are removed from the document while the page extracts itself, so they
// are read from the bytes of the file instead of from the document
function detectArchiveOptions(content) {
	const bytes = content instanceof Uint8Array ? content : new Uint8Array(content);
	const decoder = new TextDecoder("windows-1252");
	const prologue = decoder.decode(bytes.subarray(0, ARCHIVE_SCAN_LENGTH));
	const appendedData = bytes.length > ARCHIVE_SCAN_LENGTH ?
		decoder.decode(bytes.subarray(bytes.length - ARCHIVE_SCAN_LENGTH)) : "";
	extractDataFromPageTags = prologue.includes("<sfz-extra-data>") || appendedData.includes("<sfz-extra-data>");
	insertTextBody = prologue.includes("<main hidden>");
	insertMetaCSP = prologue.includes("http-equiv=content-security-policy");
}

function isSelfExtractingPage(document) {
	const { dataset } = document.documentElement;
	return Boolean(dataset && dataset.sfz !== undefined) ||
		Boolean(document.getElementById("sfz-wait-message") && document.getElementById("sfz-error-message"));
}

function testLocalPage() {
	return LOCAL_PAGE_PROTOCOLS.includes(location.protocol) || LOCAL_PAGE_HOSTNAMES.includes(location.hostname);
}

function detectSavedPage(document) {
	if (!savedPageDetected && !savedPageDetectionComplete) {
		savedPageDetectionComplete = document.readyState != "loading";
		const helper = singlefile.helper;
		const firstDocumentChild = document.documentElement.firstChild;
		compressContent = isSelfExtractingPage(document);
		extractDataFromPageTags = Boolean(document.querySelector("sfz-extra-data"));
		insertTextBody = Boolean(document.querySelector("body > main[hidden]"));
		insertMetaCSP = Boolean(document.querySelector("meta[http-equiv=content-security-policy]"));
		savedPageDetected = testLocalPage() && (compressContent || (
			firstDocumentChild.nodeType == Node.COMMENT_NODE &&
			(firstDocumentChild.textContent.includes(helper.COMMENT_HEADER) || firstDocumentChild.textContent.includes(helper.COMMENT_HEADER_LEGACY))));
	}
	return savedPageDetected;
}

function serializeShadowRoots(node) {
	const SHADOWROOT_ATTRIBUTE_NAME = "shadowrootmode";
	node.querySelectorAll("*").forEach(element => {
		const shadowRoot = singlefile.helper.getShadowRoot(element);
		if (shadowRoot) {
			serializeShadowRoots(shadowRoot);
			const templateElement = document.createElement("template");
			templateElement.setAttribute(SHADOWROOT_ATTRIBUTE_NAME, "open");
			Array.from(shadowRoot.childNodes).forEach(childNode => templateElement.appendChild(childNode));
			element.appendChild(templateElement);
		}
	});
}
