/* global Blob, Response, setTimeout */

// A cancelled upload is not a save: the badge "OK" is not displayed, the saved page is not opened, no
// proof is added and no error is reported. The task is a real one and is cancelled like in the panel
// of the pending saves.

import test from "node:test";
import assert from "node:assert/strict";

const PAGE = { content: "<!DOCTYPE html>", mimeType: "text/html" };
const TAB = { id: 100, index: 0, url: "https://example.com/", incognito: false };
const stored = { rules: [], tabsData: { autoSaveAll: true }, authInfo: { accessToken: "token" }, dropboxAuthInfo: { accessToken: "token" } };
const storage = {
	async get(keys) {
		return keys ? Object.fromEntries([].concat(keys).map(key => [key, stored[key]])) : { ...stored };
	},
	async set(values) {
		Object.assign(stored, values);
	},
	async remove(keys) {
		[].concat(keys).forEach(key => delete stored[key]);
	}
};
const event = { addListener() { }, removeListener() { } };
const tabEvents = Object.fromEntries(["onActivated", "onCreated", "onRemoved", "onReplaced", "onUpdated"].map(name => [name, event]));
let badges, openedTabs, errors, proofs, serve;
globalThis.browser = {
	storage: { local: storage, onChanged: event },
	runtime: { onMessage: event, getURL: path => path, getManifest: () => ({}) },
	tabs: {
		...tabEvents,
		async query() { return [TAB]; },
		async get() { return TAB; },
		async create(properties) {
			openedTabs.push(properties.url);
			return { id: 2 };
		},
		async sendMessage(tabId, { method, error }) {
			if (method == "content.error") {
				errors.push(error);
			}
			return {};
		}
	},
	i18n: { getMessage: key => key },
	browserAction: { onClicked: event, async setBadgeText({ text }) { badges.push(text); } },
	menus: { onClicked: event, create() { }, async update() { }, async removeAll() { } }
};
globalThis.window = { fetch() { } };
globalThis.document = { addEventListener() { } };
globalThis.setInterval = () => { };
globalThis.fetch = async (url, options) => {
	if (url.startsWith("https://api.woleet.io/")) {
		proofs.push(JSON.parse(options.body).hash);
		return Response.json({});
	}
	return serve(url, options);
};
console.error = (...args) => errors.push(args.join(" ")); // eslint-disable-line no-console

const config = await import("../src/core/bg/config.js");
const business = await import("../src/core/bg/business.js");
const downloads = await import("../src/core/bg/downloads.js");
const autosave = await import("../src/core/bg/autosave.js");
const yabson = await import("../src/lib/yabson/yabson.js");

const DESTINATIONS = {
	"Google Drive": { saveToGDrive: true },
	Dropbox: { saveToDropbox: true },
	WebDAV: { saveWithWebDAV: true, webDAVURL: "https://dav.test/", webDAVUser: "user", webDAVPassword: "password" },
	MCP: { saveWithMCP: true, mcpServerUrl: "https://mcp.test/" },
	GitHub: { saveToGitHub: true, githubToken: "token", githubUser: "user", githubRepository: "repo", githubBranch: "main" },
	S3: { saveToS3: true, S3Domain: "s3.test", S3Region: "region", S3Bucket: "bucket", S3AccessKey: "key", S3SecretKey: "secret" },
	"REST form API": { saveToRestFormApi: true, saveToRestFormApiUrl: "https://rest.test/", saveToRestFormApiToken: "token", saveToRestFormApiFileFieldName: "file" }
};
const OPTIONS = { filename: "page.html", filenameConflictAction: "uniquify", openSavedPage: true };
const SAVE_METHODS = {
	"manual save": message => downloads.onMessage({ method: "downloads.download", backgroundSave: true, hash: "hash", ...PAGE, ...message }, { tab: TAB }),
	"compressed save": async message => {
		globalThis.singlefile = { processors: { compression: { process: async () => new Blob([PAGE.content]) } } };
		const blob = new Blob([await yabson.serialize({ mimeType: PAGE.mimeType })]);
		await downloads.onMessage({ method: "downloads.download", backgroundSave: true, compressContent: true, blob, ...message }, { tab: TAB });
	},
	"auto-save": async ({ taskId, ...options }) => {
		await config.onMessage({ method: "config.resetProfile", profileName: config.DEFAULT_PROFILE_NAME });
		await config.onMessage({ method: "config.updateProfile", profileName: config.DEFAULT_PROFILE_NAME, profile: options });
		globalThis.singlefile = { getPageData: async () => ({ filename: OPTIONS.filename, hash: "hash", ...PAGE }) };
		await autosave.onMessage({ method: "autosave.save", taskId }, { tab: TAB });
	}
};

async function save(saveMethod, destination, cancelled) {
	TAB.id++;
	badges = [];
	openedTabs = [];
	errors = [];
	proofs = [];
	await business.saveTabs([TAB], { autoSave: true });
	const { tasks: [{ id: taskId }] } = await business.getTasksInfo();
	let requested;
	serve = async (url, { method, signal, body }) => {
		if (cancelled && !requested) {
			await business.cancelTask(taskId);
			badges.length = 0;
		}
		requested = true;
		if (signal) {
			signal.throwIfAborted();
		}
		return Response.json({ files: [], session_id: "id", result: { isError: url.includes("mcp") && body.includes("get_file_info") } },
			{ status: method == "HEAD" ? 404 : 200, headers: { Location: "https://upload.test/" } });
	};
	await saveMethod({ taskId, ...OPTIONS, ...destination });
	await new Promise(resolve => setTimeout(resolve));
	assert.ok(requested);
	await business.cancelAllTasks();
	assert.deepEqual(errors, []);
}

for (const [methodName, saveMethod] of Object.entries(SAVE_METHODS)) {
	for (const [destinationName, destination] of Object.entries(DESTINATIONS)) {
		test(methodName + ", " + destinationName + ": a cancelled upload is not a save", async () => {
			await save(saveMethod, destination, true);
			assert.deepEqual(openedTabs, []);
			assert.deepEqual(proofs, []);
			assert.ok(!badges.includes("buttonOKBadge"));
		});

		test(methodName + ", " + destinationName + ": an upload that ends is a save", async () => {
			await save(saveMethod, destination);
			assert.equal(openedTabs.length, 1);
			assert.equal(proofs.length, methodName == "compressed save" ? 0 : 1);
			assert.equal(badges.includes("buttonOKBadge"), methodName != "auto-save");
		});
	}
}
