import test from "node:test";
import assert from "node:assert/strict";

// The timers of the deferred-content pass run in the background for the content scripts of every
// frame of a tab. The background used to notify the whole tab when a timer fired, so the timer of
// one frame ran the callback of the same type in every other frame, the top window included, and
// ended their pass early. It also kept the timers of the first frame of a tab only: those of the
// other frames were never replaced nor cleared, and all of them fired.

const timers = new Map();
const sentMessages = [];
let listener, lastTimerId = 0;

globalThis.setTimeout = (callback, delay) => {
	lastTimerId++;
	timers.set(lastTimerId, { callback, delay });
	return lastTimerId;
};
globalThis.clearTimeout = timerId => timers.delete(timerId);
globalThis.browser = {
	runtime: {
		onMessage: {
			addListener(messageListener) {
				listener = messageListener;
			}
		}
	},
	tabs: {
		onRemoved: {
			addListener() {
			}
		},
		sendMessage(tabId, message, options) {
			sentMessages.push({ tabId, message, options });
			return Promise.resolve({});
		}
	}
};

await import("../src/lib/single-file/lazy/bg/lazy-timeout.js");

const TOP_FRAME = { tab: { id: 1 }, frameId: 0 };
const CHILD_FRAME = { tab: { id: 1 }, frameId: 5 };

function setTimer(sender, type, id, delay = 1000) {
	listener({ method: "singlefile.lazyTimeout.setTimeout", type, delay, id }, sender);
	return lastTimerId;
}

function clearTimer(sender, type) {
	listener({ method: "singlefile.lazyTimeout.clearTimeout", type }, sender);
}

async function fire(timerId) {
	const timer = timers.get(timerId);
	timers.delete(timerId);
	await timer.callback();
}

test("a timer notifies only the frame that set it, with the id it was given", async () => {
	const topTimerId = setTimer(TOP_FRAME, "maxTimeout", 11);
	const childTimerId = setTimer(CHILD_FRAME, "maxTimeout", 12);
	await fire(childTimerId);
	assert.deepEqual(sentMessages.splice(0), [{
		tabId: 1,
		message: { method: "singlefile.lazyTimeout.onTimeout", type: "maxTimeout", id: 12 },
		options: { frameId: 5 }
	}]);
	assert.ok(timers.has(topTimerId), "the timer of the top window is still armed");
	await fire(topTimerId);
	assert.deepEqual(sentMessages.splice(0).map(({ options }) => options), [{ frameId: 0 }]);
});

test("a frame that is not the first of its tab replaces a timer it sets again", () => {
	setTimer(TOP_FRAME, "idleTimeout", 21);
	const firstChildTimerId = setTimer(CHILD_FRAME, "idleTimeout", 22);
	const secondChildTimerId = setTimer(CHILD_FRAME, "idleTimeout", 23);
	assert.ok(!timers.has(firstChildTimerId), "the first timer is cleared");
	assert.ok(timers.has(secondChildTimerId), "the second timer is armed");
	clearTimer(CHILD_FRAME, "idleTimeout");
	clearTimer(TOP_FRAME, "idleTimeout");
});

test("a frame that is not the first of its tab clears its timers", () => {
	const topTimerId = setTimer(TOP_FRAME, "loadTimeout", 31);
	const childTimerId = setTimer(CHILD_FRAME, "loadTimeout", 32);
	clearTimer(CHILD_FRAME, "loadTimeout");
	assert.ok(!timers.has(childTimerId), "the timer of the frame is cleared");
	assert.ok(timers.has(topTimerId), "the timer of the top window is not");
	clearTimer(TOP_FRAME, "loadTimeout");
	assert.equal(timers.size, 0);
});

test("clearing a timer that was never set does nothing", () => {
	clearTimer({ tab: { id: 2 }, frameId: 0 }, "maxTimeout");
	clearTimer({ tab: { id: 1 }, frameId: 9 }, "maxTimeout");
	assert.equal(timers.size, 0);
});
