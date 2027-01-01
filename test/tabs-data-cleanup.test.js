// src/core/bg/tabs-data.js keeps per-tab persistent state (such as autoSave) in
// browser.storage.local and runs a one-time cleanup when the background script starts.
// Querying only the highlighted tab in the current window caused cleanup to delete the
// state of every other open tab across windows whenever the background context restarted.

import test from "node:test";
import assert from "node:assert/strict";

const OPEN_TABS = [
	{ id: 1, windowId: 1, highlighted: true },
	{ id: 2, windowId: 1, highlighted: false },
	{ id: 3, windowId: 2, highlighted: true }
];
const CURRENT_WINDOW_ID = 1;

const stored = {
	tabsData: {
		autoSaveAll: false,
		autoSaveUnpinned: false,
		profileName: "default",
		1: { autoSave: true },
		2: { autoSave: true },
		3: { autoSave: true },
		99: { autoSave: true }
	}
};

let resolveCleanupWrite;
const cleanupWritten = new Promise(resolve => resolveCleanupWrite = resolve);
const queryCalls = [];

globalThis.browser = {
	storage: {
		local: {
			async get() {
				return { tabsData: JSON.parse(JSON.stringify(stored.tabsData)) };
			},
			async set(items) {
				stored.tabsData = JSON.parse(JSON.stringify(items.tabsData));
				resolveCleanupWrite();
			}
		}
	},
	tabs: {
		async query(queryInfo = {}) {
			queryCalls.push(queryInfo);
			return OPEN_TABS.filter(tab => {
				if (queryInfo.currentWindow && tab.windowId != CURRENT_WINDOW_ID) {
					return false;
				}
				if (queryInfo.highlighted !== undefined && tab.highlighted != queryInfo.highlighted) {
					return false;
				}
				return true;
			});
		}
	}
};

const tabsData = await import("../src/core/bg/tabs-data.js");

test("cleanup keeps persistent data for all open tabs and removes closed tabs", async () => {
	await tabsData.get();
	await cleanupWritten;
	assert.deepEqual(stored.tabsData, {
		autoSaveAll: false,
		autoSaveUnpinned: false,
		profileName: "default",
		1: { autoSave: true },
		2: { autoSave: true },
		3: { autoSave: true }
	});
	assert.deepEqual(queryCalls, [{}]);
});
