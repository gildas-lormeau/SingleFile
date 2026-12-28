// With the option "add proof of existence", the hash of a page is sent to a proof service. It must
// only be sent for a file the user has. For a page saved as HTML, it was sent at the end of the save
// whatever happened to the file: skipped because it exists, dialog cancelled, upload refused. With
// OpenTimestamps this only remained when the file name was cancelled in a foreground save. Measured in
// Firefox and Chromium on 2026-12-28, with local servers in place of the services.
//
// The functional suite cannot cover Woleet: its address is not an option, and the service must not
// be asked by a test. Here the code of the page and the code of the background are the real ones,
// linked by their messages. The browser APIs, the page and the servers are replaced.

/* global Response, queueMicrotask, URL */

import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

const TAB = { id: 1, index: 0, windowId: 1, incognito: false, url: "https://example.com/" };
const HASH = "cd".repeat(32);
const UPLOAD_URL = "https://upload.test/";
const CALENDAR_URL = "https://calendar.test";
const WOLEET_HOST = "api.woleet.io";
const PAGE = { content: "<p>page</p>", filename: "page.html", mimeType: "text/html", title: "page", hash: HASH };
const DOWNLOAD_COMPLETE = { state: { current: "complete" } };
const DOWNLOAD_CANCELLED = { state: { current: "interrupted" }, error: { current: "USER_CANCELED" } };
const UPLOAD_OPTIONS = { saveToRestFormApi: true, saveToRestFormApiUrl: UPLOAD_URL };
const nodeFetch = globalThis.fetch;
const nodeSetInterval = globalThis.setInterval;
const downloadListeners = new Set();
const proofRequests = [];
let downloadEnd, existingFiles, uploadStatus, promptAnswer, downloads, openedTabs;

const browser = createStub({
	runtime: createStub({
		async sendMessage(message) {
			if (message.method == "downloads.download" || message.method == "downloads.end") {
				return backgroundDownloads.onMessage(message, { tab: TAB });
			}
			return message.method == "getBlobURL" ? "blob:page" : {};
		},
		getManifest: () => ({}),
		getURL: path => path,
		async getContexts() { return [{}]; }
	}),
	i18n: { getMessage: key => key },
	storage: createStub({ local: createStorage(), session: createStorage() }),
	tabs: createStub({ async query() { return []; }, async sendMessage() { return {}; } }),
	downloads: {
		onChanged: {
			addListener(callback) { downloadListeners.add(callback); },
			removeListener(callback) { downloadListeners.delete(callback); }
		},
		async download() {
			const id = ++downloads;
			// after the caller received the id, as the browser does
			setImmediate().then(() => downloadListeners.forEach(callback => callback({ id, ...downloadEnd })));
			return id;
		},
		async search({ id }) { return id ? [{ filename: "/downloads/page.html" }] : existingFiles; }
	}
});
globalThis.window = globalThis;
globalThis.browser = browser;
globalThis.singlefile = createStub({});
globalThis.document = createStub({});
globalThis.location = new URL(TAB.url);
globalThis.getComputedStyle = () => [];
globalThis.MouseEvent = class { };
globalThis.prompt = () => promptAnswer;
globalThis.open = () => openedTabs++;
// the background starts a timer when it is loaded, which would keep the test running
globalThis.setInterval = (...args) => nodeSetInterval(...args).unref();
globalThis.indexedDB = {
	open() {
		const request = {};
		queueMicrotask(() => request.onerror ? request.onerror() : undefined);
		return request;
	}
};
globalThis.fetch = async (url, options) => {
	if (String(url).startsWith("blob:")) {
		return nodeFetch(url, options);
	}
	if (url == UPLOAD_URL) {
		return new Response("{}", { status: uploadStatus });
	}
	proofRequests.push(new URL(url).host);
	return new Response("{}");
};

const config = await import("../src/core/bg/config.js");
await config.getProfiles();
const backgroundDownloads = await import("../src/core/bg/downloads.js");
const { downloadPage } = await import("../src/core/common/download.js");
await setImmediate();
// the background logs the failures that the tests cause
console.error = () => { }; // eslint-disable-line no-console

// what the user has after the save: a downloaded file, an uploaded file, or nothing
const SAVED = [
	["saved by the background", { backgroundSave: true }, {}],
	["uploaded", UPLOAD_OPTIONS, {}],
	["saved by a link of the page", { backgroundSave: false }, {}],
	["saved by a link of the page with the name the user gave", { backgroundSave: false, confirmFilename: true }, { promptAnswer: "other.html" }]
];
const NOT_SAVED = [
	["skipped because the file exists", { backgroundSave: true, filenameConflictAction: "skip" }, { existingFiles: [{}] }],
	["cancelled in the \"Save as\" dialog", { backgroundSave: true, confirmFilename: true }, { downloadEnd: DOWNLOAD_CANCELLED }],
	["refused by the server it is uploaded to", UPLOAD_OPTIONS, { uploadStatus: 500 }],
	["cancelled when the name of the uploaded file is asked", { ...UPLOAD_OPTIONS, confirmFilename: true }, { promptAnswer: null }],
	["cancelled when the name of the file saved by a link is asked", { backgroundSave: false, confirmFilename: true }, { promptAnswer: null }],
	["opened in the editor", { backgroundSave: true, openEditor: true }, {}]
];

for (const [label, options, state] of SAVED) {
	test("the hash of a page " + label + " is sent once to Woleet", async () => {
		await save(options, state);
		assert.deepEqual(proofRequests, [WOLEET_HOST]);
	});
}

for (const [label, options, state] of NOT_SAVED) {
	for (const proofMethod of ["woleet", "opentimestamps"]) {
		test("the hash of a page " + label + " is not sent (" + proofMethod + ")", async () => {
			await save({ ...options, proofMethod }, state);
			assert.deepEqual(proofRequests, []);
		});
	}
}

test("control: the hash of a saved page is sent to the OpenTimestamps server", async () => {
	for (const [, options, state] of SAVED) {
		await save({ ...options, proofMethod: "opentimestamps" }, state);
		assert.deepEqual(proofRequests, [new URL(CALENDAR_URL).host]);
	}
});

// "open saved pages in a new tab" opened the page of a foreground save although its name was cancelled
test("a page saved by a link is opened in a new tab only when it is saved", async () => {
	const options = { backgroundSave: false, confirmFilename: true, openSavedPage: true };
	await save(options, { promptAnswer: "other.html" });
	assert.equal(openedTabs, 1);
	await save(options, { promptAnswer: null });
	assert.equal(openedTabs, 0);
});

async function save(options, state) {
	({ downloadEnd, existingFiles, uploadStatus, promptAnswer } = { downloadEnd: DOWNLOAD_COMPLETE, existingFiles: [], uploadStatus: 200, promptAnswer: null, ...state });
	proofRequests.length = downloads = openedTabs = 0;
	await downloadPage({ ...PAGE }, { addProof: true, proofMethod: "woleet", woleetKey: "key", proofCalendarUrls: [CALENDAR_URL], url: TAB.url, ...options });
	await setImmediate();
}

function createStorage() {
	const stored = { rules: [] };
	return {
		async get(keys) { return keys ? Object.fromEntries([keys].flat().map(key => [key, stored[key]])) : { ...stored }; },
		async set(values) { Object.assign(stored, values); },
		async remove(keys) { [keys].flat().forEach(key => delete stored[key]); }
	};
}

// any property that is not given is a function returning another stub
function createStub(properties) {
	return new Proxy(function () { }, {
		get(target, name) {
			if (!(name in properties)) {
				properties[name] = name == "then" || typeof name == "symbol" ? undefined : createStub({});
			}
			return properties[name];
		},
		set(target, name, value) {
			properties[name] = value;
			return true;
		},
		apply: () => createStub({})
	});
}
