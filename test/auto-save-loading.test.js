/* global setImmediate */

import test from "node:test";
import assert from "node:assert/strict";

// Auto-save waits for the end of the loading of the page. The "load" event may never come (loading
// stopped, script that never answers), so the wait follows `document.readyState` and has a limit.

const LOAD_TIMEOUT = 30000;

async function openPage(t, readyState) {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const messageListeners = [];
	const readyStateListeners = new Set();
	const page = { saved: 0, readyState };
	globalThis.addEventListener = () => { };
	globalThis.removeEventListener = () => { };
	globalThis.location = { href: "https://example.com/" };
	globalThis.document = {
		get readyState() { return page.readyState; },
		addEventListener: (type, listener) => type == "readystatechange" && readyStateListeners.add(listener),
		removeEventListener: (type, listener) => readyStateListeners.delete(listener)
	};
	globalThis.browser = {
		runtime: {
			onMessage: { addListener: listener => messageListeners.push(listener) },
			sendMessage: async message => {
				if (message.method == "bootstrap.init") {
					return { autoSaveEnabled: true, optionsAutoSave: {} };
				}
				if (message.method == "autosave.save") {
					page.saved++;
				}
			}
		}
	};
	globalThis.singlefileBootstrap = {
		helper: { preProcessDoc: () => ({}), postProcessDoc() { }, serialize: () => "" },
		processors: {}
	};
	await import("../src/core/content/content-bootstrap.js?" + Math.random());
	await settle();
	messageListeners.forEach(listener => listener({ method: "content.autosave", options: {} }));
	await settle();
	page.setReadyState = async value => {
		page.readyState = value;
		readyStateListeners.forEach(listener => listener());
		await settle();
	};
	page.wait = async delay => {
		t.mock.timers.tick(delay);
		await settle();
	};
	return page;
}

function settle() {
	return new Promise(resolve => setImmediate(resolve));
}

test("a page whose loading ends is saved once, after its own load handlers", async t => {
	const page = await openPage(t, "interactive");
	assert.equal(page.saved, 0);
	await page.setReadyState("complete");
	assert.equal(page.saved, 0, "saved before the load event, which follows this change of state");
	await page.wait(1);
	assert.equal(page.saved, 1);
	await page.wait(LOAD_TIMEOUT);
	assert.equal(page.saved, 1);
});

test("a page whose loading never ends is saved at the limit", async t => {
	const page = await openPage(t, "interactive");
	await page.wait(LOAD_TIMEOUT - 1);
	assert.equal(page.saved, 0);
	await page.wait(1);
	await page.wait(1);
	assert.equal(page.saved, 1);
});

test("a page still being received at the limit is saved once it is parsed", async t => {
	const page = await openPage(t, "loading");
	await page.wait(LOAD_TIMEOUT);
	await page.wait(1);
	assert.equal(page.saved, 0);
	await page.setReadyState("interactive");
	await page.wait(1);
	assert.equal(page.saved, 1);
});
