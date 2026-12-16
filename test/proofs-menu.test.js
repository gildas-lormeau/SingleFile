// The entry "View the proofs of existence..." opens the page listing the OpenTimestamps proofs kept
// by SingleFile. With some destinations (Google Drive, a foreground save...) that copy is the only
// one, so the page must be reachable without the menu editor. The entry is in the default menus,
// but it is created only when it has a use:
// - a profile adds proofs with OpenTimestamps, whatever the profile of the current tab is, because
//   the menus are not tied to a profile, or
// - a proof is stored, so that disabling the option does not lock the stored proofs away.
//
// The menus are also rebuilt when the first proof is stored and when the last one is removed: no
// option changes at that moment, so nothing else would rebuild them.
//
// Only the browser APIs, IndexedDB and the calendar server are replaced here.

/* global queueMicrotask, TextEncoder, Response */

import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

const LABEL_KEY = "menuViewProofs";
const DEFAULT_PROFILE_NAME = "__Default_Settings__";
const CALENDAR_URL = "https://calendar.test";
const PENDING_ATTESTATION_TAG = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];
const HASH = "ab".repeat(32);
const stored = { rules: [] };
const items = new Map();
const records = new Map();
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
const menusApi = {
	onClicked: listener,
	create(item) { items.set(item.id, { ...item }); },
	async update(id, changes) { Object.assign(items.get(id), changes); },
	async removeAll() { items.clear(); }
};
let lastRecordId = 0;
let storeAvailable = true;
// The Manifest V2 and V3 extensions name the button and the menus API differently: both names are
// provided so that this file is the same in the two repositories.
globalThis.browser = {
	storage: { local: storage, session: storage, onChanged: listener },
	tabs: { async query() { return []; }, onActivated: listener, onUpdated: listener, onRemoved: listener, onReplaced: listener },
	runtime: { onMessage: listener, onInstalled: listener, getURL(path) { return path; } },
	i18n: { getMessage(key) { return key; } },
	commands: { onCommand: listener },
	action: { onClicked: listener, async setIcon() { }, async setBadgeText() { }, async setBadgeBackgroundColor() { }, async setTitle() { } },
	browserAction: { onClicked: listener, async setIcon() { }, async setBadgeText() { }, async setBadgeBackgroundColor() { }, async setTitle() { } },
	contextMenus: menusApi,
	menus: menusApi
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
	const url = new TextEncoder().encode(CALENDAR_URL);
	return new Response(new Uint8Array([0x00, ...PENDING_ATTESTATION_TAG, url.length + 1, url.length, ...url]));
};

const config = await import("../src/core/bg/config.js");
const { getDefaultLayout } = await import("../src/ui/common/menu-layout.js");
await config.getProfiles();
const menus = await import("../src/ui/bg/ui-menus.js");
const proof = await import("../src/core/bg/proof.js");
await setImmediate();

test("the default menus hold the entry after \"View pending saves...\"", () => {
	const defaultLayout = getDefaultLayout();
	Object.keys(defaultLayout).forEach(surface => {
		const actions = defaultLayout[surface].map(entry => entry.action);
		assert.equal(actions.indexOf("view-proofs"), actions.indexOf("view-pendings") + 1, surface);
		assert.equal(actions.filter(action => action == "view-proofs").length, 1, surface);
	});
});

test("the entry is not created when no profile uses OpenTimestamps and no proof is stored", async () => {
	await setOptions(DEFAULT_PROFILE_NAME, { addProof: false, proofMethod: "woleet" });
	await menus.refreshMenus();
	assert.deepEqual(getEntryItems(), []);
	assert.equal(getItems("menuViewPendingSaves").length > 0, true, "control: the entry \"View pending saves...\" is created");
});

test("the entry is not created for proofs added with Woleet", async () => {
	await setOptions(DEFAULT_PROFILE_NAME, { addProof: true, proofMethod: "woleet" });
	await menus.refreshMenus();
	assert.deepEqual(getEntryItems(), []);
});

test("the entry is not created when OpenTimestamps is chosen but no proof is added", async () => {
	await setOptions(DEFAULT_PROFILE_NAME, { addProof: false, proofMethod: "opentimestamps" });
	await menus.refreshMenus();
	assert.deepEqual(getEntryItems(), []);
});

test("the entry is created when the default profile adds proofs with OpenTimestamps", async () => {
	await setOptions(DEFAULT_PROFILE_NAME, { addProof: true, proofMethod: "opentimestamps" });
	await menus.refreshMenus();
	assert.equal(getEntryItems().length > 0, true);
	await setOptions(DEFAULT_PROFILE_NAME, { addProof: false, proofMethod: "woleet" });
});

test("the entry is created when another profile adds proofs with OpenTimestamps", async () => {
	await config.onMessage({ method: "config.createProfile", profileName: "Proofs" });
	await setOptions("Proofs", { addProof: true, proofMethod: "opentimestamps" });
	await menus.refreshMenus();
	assert.equal(getEntryItems().length > 0, true);
	await setOptions("Proofs", { addProof: false, proofMethod: "woleet" });
	await menus.refreshMenus();
	assert.deepEqual(getEntryItems(), []);
});

test("the entry appears when the first proof is stored and stays when the option is disabled", async () => {
	assert.deepEqual(getEntryItems(), []);
	await proof.add(HASH, { proofMethod: "opentimestamps", proofCalendarUrls: [CALENDAR_URL], filename: "page.html", title: "page", originalUrl: "https://example.com/" });
	assert.equal(records.size, 1, "control: the proof is stored");
	assert.equal(getEntryItems().length > 0, true);
	await menus.refreshMenus();
	assert.equal(getEntryItems().length > 0, true);
});

test("the entry stays while a proof is left and disappears with the last one", async () => {
	await proof.add(HASH, { proofMethod: "opentimestamps", proofCalendarUrls: [CALENDAR_URL], filename: "other.html", title: "other", originalUrl: "https://example.com/other" });
	const [firstId, secondId] = [...records.keys()];
	await proof.onMessage({ method: "proofs.remove", id: firstId });
	assert.equal(getEntryItems().length > 0, true);
	await proof.onMessage({ method: "proofs.remove", id: secondId });
	assert.deepEqual(getEntryItems(), []);
});

test("the entry disappears when all the proofs are removed", async () => {
	await proof.add(HASH, { proofMethod: "opentimestamps", proofCalendarUrls: [CALENDAR_URL], filename: "page.html", title: "page", originalUrl: "https://example.com/" });
	assert.equal(getEntryItems().length > 0, true);
	await proof.onMessage({ method: "proofs.clear" });
	assert.deepEqual(getEntryItems(), []);
});

// Firefox refuses IndexedDB to an extension when the history is never remembered: the menus must
// still be built, without the entry.
test("the menus are built when the proofs cannot be read", async () => {
	records.set(++lastRecordId, {});
	storeAvailable = false;
	try {
		await menus.refreshMenus();
		assert.deepEqual(getEntryItems(), []);
		assert.equal(getItems("menuViewPendingSaves").length > 0, true);
	} finally {
		storeAvailable = true;
		records.clear();
	}
});

function createTransaction() {
	if (!storeAvailable) {
		throw new Error("IndexedDB is not available");
	}
	const transaction = {
		objectStore() {
			return {
				add: value => run(() => {
					records.set(++lastRecordId, value);
					return lastRecordId;
				}),
				count: () => run(() => records.size),
				delete: id => run(() => records.delete(id)),
				clear: () => run(() => records.clear())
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

function getEntryItems() {
	return getItems(LABEL_KEY);
}

function getItems(title) {
	return [...items.values()].filter(item => item.title == title);
}

async function setOptions(profileName, options) {
	const profiles = await config.getProfiles();
	const profile = Object.assign({}, profiles[profileName], options);
	await config.onMessage({ method: "config.updateProfile", profileName, profile });
}
