/* global EventTarget, CustomEvent, Response, URL, queueMicrotask */

import test from "node:test";
import assert from "node:assert/strict";

// The order of the attempts made for one resource, and what ends it. Each rule below was measured
// on 2026-12-12 with a local server recording the requests of real saves in Firefox and Chromium
// (60 resources under 20 server conditions): the rule states what the measure showed was lost or
// wasted before.

// a resource without a policy of its own is fetched without one, which leaves the choice to the document
const DOCUMENT_POLICY = "undefined";
const calls = [];
let hostAnswer, contentAnswer, backgroundAnswer, messageListeners = [];

// the page side of the host fetch: the hook answers the two events of the content script
const document = new EventTarget();
document.addEventListener("single-file-request-fetch-supported", () => document.dispatchEvent(new CustomEvent("single-file-response-fetch-supported")));
document.addEventListener("single-file-request-fetch", event => {
	const { url, options } = JSON.parse(event.detail);
	calls.push("page:" + options.referrerPolicy);
	const answer = hostAnswer(options);
	const detail = answer.error ? { url, error: answer.error } : { url, response: new ArrayBuffer(1), status: answer.status, headers: [], responseURL: url };
	document.dispatchEvent(new CustomEvent("single-file-response-fetch", { detail }));
});
globalThis.document = document;
globalThis.browser = {
	runtime: {
		onMessage: { addListener: listener => messageListeners.push(listener) },
		// the background answers a fetch with a separate message carrying the response
		sendMessage: async message => {
			calls.push("background");
			const answer = backgroundAnswer();
			queueMicrotask(() => messageListeners.forEach(listener => listener({
				method: "singlefile.fetchResponse", requestId: message.requestId, status: answer.status, error: answer.error, array: [1], headers: [], url: message.url
			})));
			return {};
		}
	}
};

// content-fetch.js reads window.wrappedJSObject once, when it is loaded: it exists in Firefox only,
// and decides whether a save with the Referer option fetches from the page or from the content script
async function load(browserName) {
	globalThis.window = {
		wrappedJSObject: browserName == "firefox" ? {} : undefined,
		fetch: async (url, options) => {
			calls.push("content:" + options.referrerPolicy);
			const answer = contentAnswer(options);
			if (answer.error) {
				throw new TypeError(answer.error);
			}
			return new Response("x", { status: answer.status });
		}
	};
	messageListeners = [];
	return import("../src/lib/single-file/fetch/content/content-fetch.js?" + browserName + Math.random());
}

function reset() {
	calls.length = 0;
	hostAnswer = contentAnswer = backgroundAnswer = () => ({ status: 200 });
}

const URL_TEST = "https://cdn.example.com/image.png";

test("an attempt that throws is not repeated without a referrer", async () => {
	// A response without CORS header, a blocked request and a failing service worker all throw, and
	// none of them depends on the Referer: the repeat saved nothing in any measured case, and on a
	// page whose service worker took 106 s to fail it cost 106 s more.
	const { fetch } = await load("firefox");
	reset();
	hostAnswer = () => ({ error: "NetworkError" });
	const response = await fetch(URL_TEST, {});
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
	assert.equal(response.status, 200);
});

test("a refusal is tried again without a referrer", async () => {
	// the one case this retry is for: a host that refuses any Referer
	const { fetch } = await load("firefox");
	reset();
	hostAnswer = options => ({ status: options.referrerPolicy == "no-referrer" ? 200 : 403 });
	const response = await fetch(URL_TEST, {});
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "page:no-referrer"]);
	assert.equal(response.status, 200);
});

test("a refusal that stands goes to the background", async () => {
	// The page never sends the cookies of another origin and the background does. A resource behind
	// a cookie whose host sends CORS headers answered a readable 403 twice and was lost, because a
	// response with a status used to end the attempts.
	for (const status of [401, 403, 404]) {
		const { fetch } = await load("firefox");
		reset();
		hostAnswer = () => ({ status });
		const response = await fetch(URL_TEST, {});
		assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "page:no-referrer", "background"], "status " + status);
		assert.equal(response.status, 200);
	}
});

test("the refusal is the answer when the background fails too", async () => {
	const { fetch } = await load("firefox");
	reset();
	hostAnswer = () => ({ status: 404 });
	backgroundAnswer = () => ({ error: "Empty response" });
	const response = await fetch(URL_TEST, {});
	assert.equal(response.status, 404);
});

test("the referrer option keeps the retry without a referrer", async () => {
	// With the option on the retry was skipped, and a host refusing any Referer was lost in images,
	// stylesheets, fonts and frames while the same save with the option off kept it.
	for (const [browserName, origin] of [["firefox", "page"], ["chromium", "content"]]) {
		const { fetch } = await load(browserName);
		reset();
		hostAnswer = contentAnswer = options => ({ status: options.referrerPolicy == "no-referrer" ? 200 : 403 });
		const response = await fetch(URL_TEST, { referrer: "https://example.com/" });
		assert.deepEqual(calls, [origin + ":" + DOCUMENT_POLICY, origin + ":no-referrer"], browserName);
		assert.equal(response.status, 200);
	}
});

test("a success is a single request", async () => {
	const { fetch } = await load("chromium");
	reset();
	const response = await fetch(URL_TEST, {});
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY]);
	assert.equal(response.status, 200);
});

// An image shown by the page without CORS is refused to the fetch of the page. Firefox asks the server
// before it refuses: each image was requested twice by a save (60 images, 120 requests, measured on
// 2026-12-28 with a local server, 66 since). Once the background got what the page could not, it is asked
// first for the same origin and kind of resource.
const IMAGE_OPTIONS = { headers: { accept: "image/*" } };

// In Chromium the page is always asked first: an image in the cache is refused, or given when it allows
// CORS, without a request. On an origin allowing it for half of 60 images, a save went from 30 to 55
// requests with the background asked first.
async function loadRefusedOrigin() {
	globalThis.location = new URL("https://example.com/page.html");
	const module = await load("firefox");
	reset();
	hostAnswer = () => ({ error: "NetworkError" });
	await module.fetch(URL_TEST, IMAGE_OPTIONS);
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
	calls.length = 0;
	return module;
}

test("the next resources of an origin refused to the page are asked once, to the background", async () => {
	const { fetch } = await loadRefusedOrigin();
	const response = await fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS);
	assert.deepEqual(calls, ["background"]);
	assert.equal(response.status, 200);
});

test("another origin, another kind of resource and the origin of the page still start from the page", async () => {
	const { fetch } = await loadRefusedOrigin();
	hostAnswer = () => ({ status: 200 });
	for (const [url, options] of [
		["https://img.example.com/image.png", IMAGE_OPTIONS],
		["https://cdn.example.com/font.woff2", { headers: { accept: "font/woff2" } }],
		["https://example.com/image.png", IMAGE_OPTIONS]
	]) {
		calls.length = 0;
		await fetch(url, options);
		assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY], url);
	}
});

test("no origin is remembered in Chromium", async () => {
	globalThis.location = new URL("https://example.com/page.html");
	const { fetch } = await load("chromium");
	reset();
	hostAnswer = () => ({ error: "NetworkError" });
	await fetch(URL_TEST, IMAGE_OPTIONS);
	calls.length = 0;
	await fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS);
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
});

test("the origin of the page is never remembered", async () => {
	globalThis.location = new URL("https://example.com/page.html");
	const { fetch } = await load("firefox");
	reset();
	hostAnswer = () => ({ error: "NetworkError" });
	await fetch("https://example.com/a.png", IMAGE_OPTIONS);
	calls.length = 0;
	await fetch("https://example.com/b.png", IMAGE_OPTIONS);
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
});

test("the page is asked when the background fails first, and the background is not asked again", async () => {
	for (const answer of [{ error: "Empty response" }, { status: 403 }, { status: 502 }]) {
		const { fetch } = await loadRefusedOrigin();
		backgroundAnswer = () => answer;
		hostAnswer = () => ({ status: 200 });
		const response = await fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS);
		assert.deepEqual(calls, ["background", "page:" + DOCUMENT_POLICY]);
		assert.equal(response.status, 200);
	}
});

test("the answer of the background stands when the page fails too", async () => {
	const { fetch } = await loadRefusedOrigin();
	backgroundAnswer = () => ({ status: 404 });
	assert.equal((await fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS)).status, 404);
	assert.deepEqual(calls, ["background", "page:" + DOCUMENT_POLICY]);
	backgroundAnswer = () => ({ error: "Empty response" });
	await assert.rejects(fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS), /Empty response/);
});

test("an origin the background does not get either is not remembered", async () => {
	globalThis.location = new URL("https://example.com/page.html");
	const { fetch } = await load("firefox");
	reset();
	hostAnswer = () => ({ error: "NetworkError" });
	backgroundAnswer = () => ({ status: 404 });
	await fetch(URL_TEST, IMAGE_OPTIONS);
	calls.length = 0;
	await fetch("https://cdn.example.com/other.png", IMAGE_OPTIONS);
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
});

test("a frame answers the fetch addressed to it", async () => {
	// The frame tree script stores the id on globalThis. In a Firefox content script `window` is
	// another object, the wrapper of the page's window, so a test on window.frameId never matched
	// and no resource was ever fetched from inside a frame there.
	await load("firefox");
	reset();
	globalThis.frameId = "0.1";
	try {
		const [listener] = messageListeners;
		const response = await listener({ method: "singlefile.fetchFrame", frameId: "0.1", url: URL_TEST });
		assert.equal(response.status, 200);
		assert.deepEqual(calls, ["content:strict-origin-when-cross-origin"]);
		assert.equal(listener({ method: "singlefile.fetchFrame", frameId: "0.2", url: URL_TEST }), undefined);
	} finally {
		delete globalThis.frameId;
	}
});

// An image without CORS shown in an <iframe> is refused to the fetch of the frame, then to the fetch of
// the page. In Chromium 20 images not kept in the cache cost 60 requests to a save, 40 since (measured on
// 2026-12-28 with a local server). In Firefox the frame gets them at the first request.
async function fetchAfterFrame(browserName, url, frameAnswer) {
	globalThis.location = new URL("https://example.com/page.html");
	const { fetch, frameFetch } = await load(browserName);
	reset();
	const { sendMessage } = globalThis.browser.runtime;
	globalThis.browser.runtime.sendMessage = async () => frameAnswer;
	try {
		await assert.rejects(frameFetch(url, { frameId: "0.0" }));
	} finally {
		globalThis.browser.runtime.sendMessage = sendMessage;
	}
	return fetch;
}

test("a resource refused to its frame is asked to the background first in Chromium, once", async () => {
	const fetch = await fetchAfterFrame("chromium", URL_TEST, { error: "Failed to fetch" });
	hostAnswer = () => ({ error: "Failed to fetch" });
	assert.equal((await fetch(URL_TEST, IMAGE_OPTIONS)).status, 200);
	assert.deepEqual(calls, ["background"]);
	calls.length = 0;
	await fetch(URL_TEST, IMAGE_OPTIONS);
	assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY, "background"]);
});

test("the page is asked when the background does not get the resource refused to its frame", async () => {
	const fetch = await fetchAfterFrame("chromium", URL_TEST, { error: "Failed to fetch" });
	backgroundAnswer = () => ({ status: 403 });
	assert.equal((await fetch(URL_TEST, IMAGE_OPTIONS)).status, 200);
	assert.deepEqual(calls, ["background", "page:" + DOCUMENT_POLICY]);
});

test("the page is asked first in Firefox, for a resource of its site, and when no frame answered", async () => {
	for (const [browserName, url, frameAnswer] of [
		["firefox", URL_TEST, { error: "NetworkError" }],
		["chromium", "https://example.com/image.png", { error: "Failed to fetch" }],
		["chromium", URL_TEST, undefined]
	]) {
		const fetch = await fetchAfterFrame(browserName, url, frameAnswer);
		await fetch(url, IMAGE_OPTIONS);
		assert.deepEqual(calls, ["page:" + DOCUMENT_POLICY]);
	}
});
