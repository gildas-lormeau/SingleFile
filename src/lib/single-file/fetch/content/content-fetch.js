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

/* global browser, window, document, CustomEvent, Headers, URL */

const FETCH_SUPPORTED_REQUEST_EVENT = "single-file-request-fetch-supported";
const FETCH_SUPPORTED_RESPONSE_EVENT = "single-file-response-fetch-supported";
const FETCH_REQUEST_EVENT = "single-file-request-fetch";
const FETCH_RESPONSE_EVENT = "single-file-response-fetch";
const ERR_HOST_FETCH = "Host fetch error (SingleFile)";
const USE_HOST_FETCH = Boolean(window.wrappedJSObject);
const HTTP_PROTOCOLS = ["http:", "https:"];
const DOWNGRADE_EMPTY_POLICIES = ["no-referrer-when-downgrade", "strict-origin", "strict-origin-when-cross-origin"];
const NO_REFERRER_POLICY = "no-referrer";
const REFUSED_STATUSES = [401, 403, 404];
const MIN_ERROR_STATUS = 400;
const REFERRER_POLICIES = ["no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin", "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"];

const fetch = window.fetch.bind(window);

const backgroundOrigins = new Set();
const urlsRefusedToFrame = new Set();

let requestId = 0, pendingResponses = new Map(), hostFetchSupported;

browser.runtime.onMessage.addListener(message => {
	if (message.method == "singlefile.fetchFrame" && globalThis.frameId && globalThis.frameId == message.frameId) {
		return onFetchFrame(message);
	}
	if (message.method == "singlefile.fetchResponse") {
		return onFetchResponse(message);
	}
});

async function onFetchFrame(message) {
	try {
		const response = await fetch(message.url, { cache: message.cache || "force-cache", headers: message.headers, referrerPolicy: "strict-origin-when-cross-origin" });
		return {
			status: response.status,
			url: response.url,
			headers: [...response.headers],
			array: new Uint8Array(await response.arrayBuffer())
		};
	} catch (error) {
		return {
			error: error && (error.message || error.toString())
		};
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
				// blocks are kept apart and joined once at the end (no Array.concat copies)
				if (!pendingResponse.blocks) {
					pendingResponse.blocks = [];
				}
				pendingResponse.blocks.push(message.array);
				if (message.finished) {
					message.array = joinBlocks(pendingResponse.blocks);
				}
			}
			if (!message.truncated || message.finished) {
				const array = message.array;
				pendingResponse.resolve({
					status: message.status,
					url: message.url,
					headers: getHeaders(message.headers),
					arrayBuffer: async () => toArrayBuffer(array)
				});
				pendingResponses.delete(message.requestId);
			}
		}
	}
	return {};
}

async function hostFetch(url, options) {
	if (hostFetchSupported === undefined) {
		hostFetchSupported = false;
		document.addEventListener(FETCH_SUPPORTED_RESPONSE_EVENT, () => hostFetchSupported = true, false);
		document.dispatchEvent(new CustomEvent(FETCH_SUPPORTED_REQUEST_EVENT));
	}
	if (hostFetchSupported) {
		const result = new Promise((resolve, reject) => {
			document.addEventListener(FETCH_RESPONSE_EVENT, onResponseFetch, false);
			document.dispatchEvent(new CustomEvent(FETCH_REQUEST_EVENT, { detail: JSON.stringify({ url, options }) }));

			function onResponseFetch(event) {
				if (event.detail) {
					if (event.detail.url == url) {
						document.removeEventListener(FETCH_RESPONSE_EVENT, onResponseFetch, false);
						if (event.detail.response) {
							resolve({
								status: event.detail.status,
								url: event.detail.responseURL,
								headers: getHeaders(event.detail.headers),
								arrayBuffer: async () => event.detail.response
							});
						} else {
							reject(new Error(event.detail.error));
						}
					}
				} else {
					document.removeEventListener(FETCH_RESPONSE_EVENT, onResponseFetch, false);
					reject(new Error(ERR_HOST_FETCH));
				}
			}
		});
		return result;
	} else {
		throw new Error(ERR_HOST_FETCH);
	}
}

export {
	fetchResource as fetch,
	frameFetch
};

async function fetchResource(url, options = {}) {
	const fetchOptions = {
		cache: options.cache || "force-cache",
		headers: options.headers,
		referrerPolicy: isStylesheetReferrerEmpty(url, options) ? NO_REFERRER_POLICY : options.referrerPolicy || undefined
	};
	const useHostFetch = !options.referrer || USE_HOST_FETCH;
	const backgroundOrigin = getBackgroundOrigin(url, options);
	let refusedResponse, documentFetchFailed, backgroundResponse, backgroundError;
	const refusedToFrame = urlsRefusedToFrame.delete(url);
	if (refusedToFrame || backgroundOrigins.has(backgroundOrigin)) {
		try {
			backgroundResponse = await backgroundFetch(url, options);
			if (backgroundResponse.status < MIN_ERROR_STATUS) {
				return backgroundResponse;
			}
		} catch (error) {
			backgroundError = error;
		}
	}
	try {
		let response = await documentFetch(url, fetchOptions, useHostFetch);
		if (REFUSED_STATUSES.includes(response.status) && fetchOptions.referrerPolicy != NO_REFERRER_POLICY) {
			refusedResponse = response;
			response = await documentFetch(url, { ...fetchOptions, referrerPolicy: NO_REFERRER_POLICY }, useHostFetch);
		}
		if (REFUSED_STATUSES.includes(response.status)) {
			refusedResponse = response;
		} else {
			return response;
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		documentFetchFailed = true;
	}
	try {
		if (backgroundError) {
			throw backgroundError;
		}
		if (!backgroundResponse) {
			backgroundResponse = await backgroundFetch(url, options);
			if (documentFetchFailed && backgroundOrigin && backgroundResponse.status < MIN_ERROR_STATUS) {
				backgroundOrigins.add(backgroundOrigin);
			}
		}
		return backgroundResponse;
	} catch (error) {
		if (refusedResponse) {
			return refusedResponse;
		} else {
			throw error;
		}
	}
}

function getBackgroundOrigin(url, options) {
	try {
		const { protocol, origin } = new URL(url);
		if (USE_HOST_FETCH && HTTP_PROTOCOLS.includes(protocol) && origin != globalThis.location.origin) {
			return JSON.stringify([origin, options.headers && options.headers.accept]);
		}
	} catch {
		// ignored
	}
}

function testBackgroundFirst(url) {
	try {
		const { protocol, origin } = new URL(url);
		return !USE_HOST_FETCH && HTTP_PROTOCOLS.includes(protocol) && origin != globalThis.location.origin;
	} catch {
		return false;
	}
}

async function documentFetch(url, fetchOptions, useHostFetch) {
	if (useHostFetch) {
		try {
			return await hostFetch(url, fetchOptions);
		} catch (error) {
			if (!error || error.message != ERR_HOST_FETCH) {
				throw error;
			}
		}
	}
	return fetch(url, fetchOptions);
}

async function backgroundFetch(url, options) {
	requestId++;
	const promise = new Promise((resolve, reject) => pendingResponses.set(requestId, { resolve, reject }));
	await sendMessage({ method: "singlefile.fetch", url, requestId, referrer: options.referrer, headers: options.headers, cache: options.cache, anonymous: options.anonymous });
	return promise;
}

async function frameFetch(url, options) {
	const response = await browser.runtime.sendMessage({ method: "singlefile.fetchFrame", url, frameId: options.frameId, referrer: options.referrer, headers: options.headers, cache: options.cache });
	if (response && response.error && testBackgroundFirst(url)) {
		urlsRefusedToFrame.add(url);
	}
	checkResponse(response);
	return {
		status: response.status,
		url: response.url,
		headers: getHeaders(response.headers),
		arrayBuffer: async () => toArrayBuffer(response.array)
	};
}

// the background sends a Uint8Array, an Array of numbers is still accepted
function toArrayBuffer(array) {
	if (array instanceof Uint8Array && array.byteOffset == 0 && array.byteLength == array.buffer.byteLength) {
		return array.buffer;
	}
	return new Uint8Array(array).buffer;
}

function joinBlocks(blocks) {
	const length = blocks.reduce((total, block) => total + block.length, 0);
	const result = new Uint8Array(length);
	let offset = 0;
	blocks.forEach(block => {
		result.set(block, offset);
		offset += block.length;
	});
	return result;
}

function isStylesheetReferrerEmpty(url, { stylesheetURL, stylesheetReferrerPolicy } = {}) {
	if (!stylesheetURL) {
		return false;
	}
	let stylesheetLocation, location;
	try {
		stylesheetLocation = new URL(stylesheetURL);
		location = new URL(url, stylesheetURL);
	} catch {
		return false;
	}
	if (!HTTP_PROTOCOLS.includes(stylesheetLocation.protocol) || !HTTP_PROTOCOLS.includes(location.protocol)) {
		return true;
	}
	let policy = "strict-origin-when-cross-origin";
	String(stylesheetReferrerPolicy || "").split(",").forEach(value => {
		value = value.trim().toLowerCase();
		if (REFERRER_POLICIES.includes(value)) {
			policy = value;
		}
	});
	const downgrade = stylesheetLocation.protocol == "https:" && location.protocol != "https:";
	return policy == "no-referrer" ||
		(policy == "same-origin" && location.origin != stylesheetLocation.origin) ||
		(downgrade && DOWNGRADE_EMPTY_POLICIES.includes(policy));
}

function getHeaders(headers) {
	return new Headers(headers ? Array.from(headers, header => [header[0], header[1]]) : []);
}

async function sendMessage(message) {
	const response = await browser.runtime.sendMessage(message);
	checkResponse(response);
	return response;
}

function checkResponse(response) {
	if (!response || response.error) {
		throw new Error(response && response.error && response.error.toString());
	}
}