/* global setTimeout */

import test from "node:test";
import assert from "node:assert/strict";

// Resources fetched by the background are sent to the page as Uint8Array blocks: an Array of numbers
// takes 8 bytes per byte in the messages and in the page (Firefox passes extension messages by
// structured clone, so a Uint8Array is received as it is)

const BLOCK_SIZE = 8 * 1024 * 1024;

async function sendFromBackground(size, getBrowserInfo) {
	const listeners = [];
	const sentMessages = [];
	globalThis.browser = {
		runtime: { getBrowserInfo, onMessage: { addListener: listener => listeners.push(listener) } },
		tabs: { sendMessage: async (tabId, message) => sentMessages.push(message) }
	};
	globalThis.XMLHttpRequest = class {
		static DONE = 4;
		open() { }
		setRequestHeader() { }
		getAllResponseHeaders() { return ""; }
		send() {
			const data = new Uint8Array(size);
			data[0] = 1;
			data[BLOCK_SIZE] = 2;
			data[size - 1] = 3;
			Object.assign(this, { readyState: 4, status: 200, response: data.buffer, responseURL: "https://example.com/a.png" });
			this.onreadystatechange();
		}
	};
	await import("../src/lib/single-file/fetch/bg/fetch.js?" + Math.random());
	await listeners[0]({ method: "singlefile.fetch", url: "https://example.com/a.png", requestId: 1 }, { tab: { id: 1 } });
	return sentMessages;
}

test("the background sends the bytes as Uint8Array blocks with their own buffer", async () => {
	const sentMessages = await sendFromBackground(2 * BLOCK_SIZE + 10, () => { });
	assert.equal(sentMessages.length, 3);
	sentMessages.forEach(message => {
		assert.ok(message.array instanceof Uint8Array);
		// a view (subarray) would carry the whole buffer in each message
		assert.equal(message.array.byteLength, message.array.buffer.byteLength);
	});
	assert.deepEqual(sentMessages.map(message => message.array.length), [BLOCK_SIZE, BLOCK_SIZE, 10]);
	assert.deepEqual(sentMessages.map(message => message.finished), [false, false, true]);
	assert.equal(sentMessages[1].array[0], 2);
	assert.equal(sentMessages[2].array[9], 3);
});

test("the background sends Arrays of numbers when the messages are passed as JSON (Safari)", async () => {
	const sentMessages = await sendFromBackground(BLOCK_SIZE + 10);
	const blocks = sentMessages.map(message => JSON.parse(JSON.stringify(message)).array);
	assert.deepEqual(blocks.map(block => [Array.isArray(block), block.length]), [[true, BLOCK_SIZE], [true, 10]]);
	assert.deepEqual([blocks[0][0], blocks[1][0], blocks[1][9]], [1, 2, 3]);
});

async function loadContentFetch(sendBlocks) {
	const messageListeners = [];
	globalThis.window = {
		wrappedJSObject: undefined,
		fetch: async () => {
			throw new TypeError("NetworkError");
		}
	};
	globalThis.document = { addEventListener() { }, dispatchEvent() { } };
	globalThis.browser = {
		runtime: {
			onMessage: { addListener: listener => messageListeners.push(listener) },
			sendMessage: async message => {
				setTimeout(async () => {
					for (const block of sendBlocks()) {
						await Promise.all(messageListeners.map(listener => listener({ method: "singlefile.fetchResponse", requestId: message.requestId, status: 200, headers: [], url: message.url, ...block })));
					}
				});
				return {};
			}
		}
	};
	return import("../src/lib/single-file/fetch/content/content-fetch.js?" + Math.random());
}

test("the page joins the Uint8Array blocks once", async () => {
	const { fetch } = await loadContentFetch(() => [
		{ truncated: true, finished: false, array: new Uint8Array([1, 2, 3]) },
		{ truncated: true, finished: false, array: new Uint8Array([4, 5]) },
		{ truncated: true, finished: true, array: new Uint8Array([6]) }
	]);
	const response = await fetch("https://example.com/a.png", {});
	assert.equal(response.status, 200);
	assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3, 4, 5, 6]);
});

test("an Array of numbers is still accepted", async () => {
	const { fetch } = await loadContentFetch(() => [{ array: [7, 8, 9] }]);
	const response = await fetch("https://example.com/a.png", {});
	assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [7, 8, 9]);
});

test("a Uint8Array view is copied, not returned with the whole buffer", async () => {
	const buffer = new Uint8Array([0, 1, 2, 3, 0]);
	const { fetch } = await loadContentFetch(() => [{ array: buffer.subarray(1, 4) }]);
	const response = await fetch("https://example.com/a.png", {});
	assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);
});
