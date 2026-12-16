// The extension keeps a copy of every OpenTimestamps proof it makes, with the address and the
// title of the page, and lists them in the page "Proofs of existence". For a page of a private
// window that copy would be a record of the private browsing. So:
// - the proof file is downloaded next to the page, as a private download, and nothing is kept;
// - when there is no file next to the page (a foreground save, another destination), there would
//   be no proof at all: the save fails with a message, before any server is asked.
// A page of a normal window is the control: its proof is kept in both cases.
//
// The functional suite runs these cases in a real private window of Firefox only
// (single-file-tests, proof-private.spec.mjs): Chromium loses the extension when it is allowed in
// the private windows there. This file covers the decision itself, which is the same code in the
// two extensions. Only the browser APIs, IndexedDB and the calendar server are replaced.

/* global queueMicrotask, TextEncoder, Response */

import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

const CALENDAR_URL = "https://calendar.test";
const PENDING_ATTESTATION_TAG = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];
const HASH = "cd".repeat(32);
const NOT_SAVED_MESSAGE = "proofFileNotSavedError";
const PAGE_DOWNLOAD = { downloadedFilename: "/downloads/folder/page.html", requestedFilename: "folder/page.html" };
const OPTIONS = { proofMethod: "opentimestamps", proofCalendarUrls: [CALENDAR_URL], filename: "folder/page.html", title: "page", originalUrl: "https://example.com/" };
const stored = { rules: [] };
const records = new Map();
const downloads = [];
const downloadListeners = new Set();
const storage = {
	async get(keys) {
		return keys ? Object.fromEntries(keys.map(key => [key, stored[key]])) : { ...stored };
	},
	async set(values) {
		Object.assign(stored, values);
	},
	async remove(keys) {
		keys.forEach(key => delete stored[key]);
	}
};
const listener = { addListener() { } };
const menusApi = { onClicked: listener, create() { }, async update() { }, async removeAll() { } };
let lastRecordId = 0;
let calendarRequests = 0;
// The Manifest V2 and V3 extensions name some APIs differently, and the second one builds the URL
// of the proof in an offscreen document: both sets are provided so that this file is the same in
// the two repositories.
globalThis.browser = {
	storage: { local: storage, session: storage, onChanged: listener },
	tabs: { async query() { return []; }, onActivated: listener, onUpdated: listener, onRemoved: listener, onReplaced: listener },
	runtime: {
		onMessage: listener,
		onInstalled: listener,
		getURL(path) { return path; },
		async getContexts() { return [{}]; },
		async sendMessage({ method }) { return method == "getBlobURL" ? "blob:proof" : {}; }
	},
	i18n: { getMessage(key) { return key; } },
	commands: { onCommand: listener },
	action: { onClicked: listener, async setIcon() { }, async setBadgeText() { }, async setBadgeBackgroundColor() { }, async setTitle() { } },
	browserAction: { onClicked: listener, async setIcon() { }, async setBadgeText() { }, async setBadgeBackgroundColor() { }, async setTitle() { } },
	contextMenus: menusApi,
	menus: menusApi,
	downloads: {
		onChanged: {
			addListener(callback) { downloadListeners.add(callback); },
			removeListener(callback) { downloadListeners.delete(callback); }
		},
		async download(downloadInfo) {
			const id = downloads.push({ ...downloadInfo });
			// after the caller received the id, as the browser does
			setImmediate().then(() => downloadListeners.forEach(callback => callback({ id, state: { current: "complete" } })));
			return id;
		},
		async search({ id }) { return [{ filename: "/downloads/" + downloads[id - 1].filename }]; }
	}
};
globalThis.indexedDB = {
	open() {
		const request = {};
		queueMicrotask(() => {
			request.result = { transaction: createTransaction };
			request.onsuccess();
		});
		return request;
	}
};
// The calendar answers with a pending attestation, the smallest valid answer.
globalThis.fetch = async () => {
	calendarRequests++;
	const url = new TextEncoder().encode(CALENDAR_URL);
	return new Response(new Uint8Array([0x00, ...PENDING_ATTESTATION_TAG, url.length + 1, url.length, ...url]));
};

const config = await import("../src/core/bg/config.js");
await config.getProfiles();
const proof = await import("../src/core/bg/proof.js");
await setImmediate();

test("control: the proof of a page of a normal window is downloaded next to it and kept", async () => {
	reset();
	await proof.add(HASH, { ...OPTIONS }, PAGE_DOWNLOAD);
	assert.equal(calendarRequests, 1);
	assert.equal(downloads.length, 1);
	assert.equal(downloads[0].filename, "folder/page.html.ots");
	assert.equal(downloads[0].incognito, undefined);
	assert.equal(records.size, 1);
	assert.equal([...records.values()][0].url, OPTIONS.originalUrl);
});

test("control: the proof of a page of a normal window is kept when no file can be saved next to it", async () => {
	reset();
	await proof.add(HASH, { ...OPTIONS });
	assert.equal(calendarRequests, 1);
	assert.equal(downloads.length, 0);
	assert.equal(records.size, 1);
});

test("the proof of a private page is downloaded next to it as a private download and not kept", async () => {
	reset();
	await proof.add(HASH, { ...OPTIONS, incognito: true }, PAGE_DOWNLOAD);
	assert.equal(calendarRequests, 1);
	assert.equal(downloads.length, 1);
	assert.equal(downloads[0].filename, "folder/page.html.ots");
	assert.equal(downloads[0].incognito, true);
	assert.equal(records.size, 0);
});

test("a private page with no file next to it fails with a message before any server is asked", async () => {
	reset();
	await assert.rejects(proof.add(HASH, { ...OPTIONS, incognito: true }), { message: NOT_SAVED_MESSAGE });
	assert.equal(calendarRequests, 0);
	assert.equal(downloads.length, 0);
	assert.equal(records.size, 0);
});

function reset() {
	records.clear();
	downloads.length = 0;
	calendarRequests = 0;
}

function createTransaction() {
	const transaction = {
		objectStore() {
			return {
				add: value => run(() => {
					records.set(++lastRecordId, value);
					return lastRecordId;
				}),
				count: () => run(() => records.size)
			};
		}
	};
	let pendingRequests = 0;
	return transaction;

	function run(operation) {
		const request = {};
		pendingRequests++;
		queueMicrotask(() => {
			request.result = operation();
			if (request.onsuccess) {
				request.onsuccess();
			}
			pendingRequests--;
			if (!pendingRequests) {
				queueMicrotask(() => transaction.oncomplete());
			}
		});
		return request;
	}
}
