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

/* global browser, setTimeout, clearTimeout */

const timeouts = new Map();

browser.runtime.onMessage.addListener((message, sender) => {
	if (message.method == "singlefile.lazyTimeout.setTimeout") {
		const frameTimeouts = getFrameTimeouts(sender, true);
		const previousTimeoutId = frameTimeouts.get(message.type);
		if (previousTimeoutId) {
			clearTimeout(previousTimeoutId);
		}
		const timeoutId = setTimeout(async () => {
			if (frameTimeouts.get(message.type) == timeoutId) {
				frameTimeouts.delete(message.type);
			}
			try {
				await browser.tabs.sendMessage(sender.tab.id, { method: "singlefile.lazyTimeout.onTimeout", type: message.type, id: message.id }, { frameId: sender.frameId });
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}, message.delay);
		frameTimeouts.set(message.type, timeoutId);
		return Promise.resolve({});
	}
	if (message.method == "singlefile.lazyTimeout.clearTimeout") {
		const frameTimeouts = getFrameTimeouts(sender);
		if (frameTimeouts) {
			const timeoutId = frameTimeouts.get(message.type);
			if (timeoutId) {
				clearTimeout(timeoutId);
			}
			frameTimeouts.delete(message.type);
		}
		return Promise.resolve({});
	}
});

browser.tabs.onRemoved.addListener(tabId => timeouts.delete(tabId));

function getFrameTimeouts(sender, create) {
	let tabTimeouts = timeouts.get(sender.tab.id);
	if (!tabTimeouts && create) {
		tabTimeouts = new Map();
		timeouts.set(sender.tab.id, tabTimeouts);
	}
	let frameTimeouts = tabTimeouts && tabTimeouts.get(sender.frameId);
	if (!frameTimeouts && create) {
		frameTimeouts = new Map();
		tabTimeouts.set(sender.frameId, frameTimeouts);
	}
	return frameTimeouts;
}