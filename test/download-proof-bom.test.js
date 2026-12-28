import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// The proof of a saved page is the SHA-256 hash of its file. The hash is computed on the content
// of the page before the download module adds the UTF-8 BOM (option "include the UTF-8 BOM"), and
// it was sent as it was: with both options on, the proof did not match the saved file, which is
// three bytes longer. The hash is computed again on the content the file is made of.
//
// The module is loaded with the few globals it reads when it is imported. The background is
// played by `browser.runtime.sendMessage`, which records what it receives.

const BOM = "﻿";
const CONTENT = "<!DOCTYPE html><html><body>café</body></html>";
const sentMessages = [];
const blobs = [];

globalThis.singlefile = {
	helper: {
		SELECTED_CONTENT_ATTRIBUTE_NAME: "data-single-file-selected-content",
		SELECTED_TEXT_ATTRIBUTE_NAME: "data-single-file-selected-text",
		SINGLE_FILE_UI_ELEMENT_CLASS: "single-file-ui-element",
		digest: async (algorithm, text) => sha256(text)
	}
};
globalThis.browser = {
	i18n: {
		getMessage: () => ""
	},
	runtime: {
		sendMessage(message) {
			sentMessages.push({ ...message });
			return Promise.resolve({});
		}
	}
};
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => [];
globalThis.Blob = class {
	constructor(parts) {
		blobs.push(parts.join(""));
	}
};
globalThis.URL.createObjectURL = () => "blob:test";
globalThis.URL.revokeObjectURL = () => { };

const download = await import("../src/core/common/download.js");

function sha256(text) {
	return createHash("sha256").update(text, "utf8").digest("hex");
}

async function save(options) {
	sentMessages.length = 0;
	blobs.length = 0;
	await download.downloadPage({ content: CONTENT, filename: "page.html", mimeType: "text/html", hash: sha256(CONTENT) }, { backgroundSave: true, addProof: true, ...options });
	return { hash: sentMessages.find(message => message.method == "downloads.download").hash, content: blobs[0] };
}

test("the proof of a page saved with a BOM is the hash of the file with its BOM", async () => {
	const { hash, content } = await save({ includeBOM: true });
	assert.equal(content, BOM + CONTENT, "the test does not save the content with a BOM");
	assert.equal(hash, sha256(BOM + CONTENT));
	assert.notEqual(hash, sha256(CONTENT));
});

test("control: without a BOM the hash is the one the page came with", async () => {
	const { hash, content } = await save({ includeBOM: false });
	assert.equal(content, CONTENT);
	assert.equal(hash, sha256(CONTENT));
});

test("control: a page without a hash gets none", async () => {
	sentMessages.length = 0;
	await download.downloadPage({ content: CONTENT, filename: "page.html", mimeType: "text/html" }, { backgroundSave: true, includeBOM: true });
	assert.equal(sentMessages.find(message => message.method == "downloads.download").hash, undefined);
});
