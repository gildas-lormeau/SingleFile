/* global browser, setImmediate, Blob, Response, URL */

// "#", "&" and "'" are kept in the file names. The name is a part of the URL for WebDAV, GitHub and
// S3, so "#" and "%" have to be encoded there. It is sent as JSON to Google Drive, Dropbox and MCP servers,
// where "%23" would end up in the name of the file. Google Drive also looks for the existing files
// with a query, in which the name is a quoted string.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";

const stored = { rules: [], authInfo: { accessToken: "token" }, dropboxAuthInfo: { accessToken: "token" } };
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
const errors = [], promptedNames = [];
const tabEvents = Object.fromEntries(["onActivated", "onCreated", "onRemoved", "onReplaced", "onUpdated"].map(name => [name, event]));
globalThis.browser = {
	storage: { local: storage, onChanged: event },
	runtime: { onMessage: event, getURL: path => path, getManifest: () => ({}) },
	tabs: { ...tabEvents, async query() { return []; }, async sendMessage(tabId, { method, value }) {
		if (method == "content.prompt") {
			promptedNames.push(value);
			return "C# 2? 100%.html";
		}
	} },
	i18n: { getMessage: key => key },
	browserAction: { onClicked: event },
	menus: { onClicked: event, create() { }, async update() { }, async removeAll() { } }
};
globalThis.window = { fetch() { } };
globalThis.document = { addEventListener() { } };
// the Google Drive client clears its cache of folders with a timer that would keep the process alive
globalThis.setInterval = () => { };
console.error = (...args) => errors.push(args); // eslint-disable-line no-console

const config = await import("../src/core/bg/config.js");
const downloads = await import("../src/core/bg/downloads.js");
const autosave = await import("../src/core/bg/autosave.js");
const yabson = await import("../src/lib/yabson/yabson.js");

const TAB = { id: 1, index: 0, url: "https://example.com/", incognito: false };
const FILENAMES = ["C# in depth.html", "Q&A.html", "Don't panic.html", "R&D's #1 (100% + ü).html", "a\\'b.html"];

const PAGE = { content: "<!DOCTYPE html>", mimeType: "text/html" };
const S3_OPTIONS = { saveToS3: true, S3Domain: "s3.test", S3Region: "region", S3Bucket: "bucket", S3AccessKey: "key", S3SecretKey: "secret" };
const SAVE_METHODS = {
	"manual save": (filename, options) => downloads.onMessage({ method: "downloads.download", backgroundSave: true, filename, ...PAGE, ...options }, { tab: TAB }),
	"compressed save": async (filename, options) => {
		globalThis.singlefile = { processors: { compression: { process: async () => new Blob([PAGE.content]) } } };
		const blob = new Blob([await yabson.serialize({ mimeType: PAGE.mimeType })]);
		await downloads.onMessage({ method: "downloads.download", backgroundSave: true, compressContent: true, filename, blob, ...options }, { tab: TAB });
	},
	"auto-save": async (filename, options) => {
		await config.onMessage({ method: "config.resetProfile", profileName: config.DEFAULT_PROFILE_NAME });
		await config.onMessage({ method: "config.updateProfile", profileName: config.DEFAULT_PROFILE_NAME, profile: { ...options } });
		globalThis.singlefile = { getPageData: async () => ({ filename, ...PAGE }) };
		await autosave.onMessage({ method: "autosave.save" }, { tab: TAB });
	}
};

async function save(filename, options, method = "manual save") {
	errors.length = 0;
	await SAVE_METHODS[method](filename, { filenameConflictAction: "uniquify", ...options });
	assert.deepEqual(errors, []);
}

// Google Drive: the files are found with a query made of "name = '...'" and other terms, in which
// "'" and "\" are escaped with "\". A query that cannot be parsed is an error.
function getGDrive() {
	const files = [];
	return {
		files,
		getPaths: () => files.filter(({ isFolder }) => !isFolder).map(getPath),
		async fetch(url, { method = "GET", body } = {}) {
			const { pathname, searchParams, origin } = new URL(url);
			if (origin == "https://upload.test") {
				return Response.json({});
			}
			if (method == "GET") {
				const query = searchParams.get("q");
				if (!/^(?:(?:^| and )(?:(?:name|mimeType) = '(?:[^'\\]|\\['\\])*'|trashed != true|'[^']*' in parents))+$/.test(query)) {
					return Response.json({ error: { code: 400, message: "Invalid Value" } }, { status: 400 });
				}
				const name = query.match(/name = '((?:[^'\\]|\\.)*)'/)[1].replace(/\\(.)/g, "$1");
				const parent = query.match(/'([^']*)' in parents/)[1];
				const isFolder = query.includes("mimeType = ");
				return Response.json({ files: files.filter(file => file.name == name && file.parent == parent && (!isFolder || file.isFolder)) });
			}
			const { name, parents, mimeType } = JSON.parse(body);
			if (method == "PATCH") {
				files.find(({ id }) => id == pathname.split("/").pop()).updated = true;
			} else {
				files.push({ id: "id" + files.length, name, parent: parents[0], isFolder: mimeType == "application/vnd.google-apps.folder" });
			}
			return Response.json(files.at(-1), { headers: { Location: "https://upload.test/" } });
		}
	};

	function getPath({ name, parent }) {
		const folder = files.find(({ id }) => id == parent);
		return (folder ? getPath(folder) + "/" : "") + name;
	}
}

for (const filename of FILENAMES) {
	test("Google Drive: the name is kept and the existing file is found: " + filename, async () => {
		const gDrive = getGDrive();
		globalThis.fetch = gDrive.fetch;
		await save(filename, { saveToGDrive: true });
		assert.deepEqual(gDrive.getPaths(), [filename]);
		await save(filename, { saveToGDrive: true, filenameConflictAction: "skip" });
		assert.deepEqual(gDrive.getPaths(), [filename]);
		await save(filename, { saveToGDrive: true, filenameConflictAction: "overwrite" });
		assert.deepEqual(gDrive.getPaths(), [filename]);
		assert.ok(gDrive.files[0].updated);
		await save(filename, { saveToGDrive: true });
		await save(filename, { saveToGDrive: true });
		assert.deepEqual(gDrive.getPaths(), [filename, filename.replace(".html", " (1).html"), filename.replace(".html", " (2).html")]);
	});
}

test("Google Drive: the names of the folders are kept", async () => {
	const gDrive = getGDrive();
	globalThis.fetch = gDrive.fetch;
	const paths = ["C#/Q&A/1.html", "C#/Don't/2.html", "C#/Don't/3.html"];
	for (const path of paths) {
		await save(path, { saveToGDrive: true });
	}
	assert.deepEqual(gDrive.getPaths(), paths);
	assert.deepEqual(gDrive.files.filter(({ isFolder }) => isFolder).map(({ name }) => name), ["C#", "Q&A", "Don't"]);
});

async function getDropboxPaths(filename, method) {
	const paths = [];
	globalThis.fetch = async (url, { headers, body }) => {
		if (url.endsWith("/get_metadata")) {
			paths.push(JSON.parse(body).path);
			return Response.json({}, { status: 409 });
		} else if (url.endsWith("/finish")) {
			paths.push(JSON.parse(headers["Dropbox-API-Arg"]).commit.path);
		}
		return Response.json({ session_id: "id" });
	};
	await save(filename, { saveToDropbox: true, filenameConflictAction: "skip" }, method);
	return paths;
}

async function getMCPCalls(filename, method) {
	const calls = [];
	globalThis.fetch = async (url, { body }) => {
		const { params } = JSON.parse(body);
		calls.push([params.name, params.arguments.path]);
		return Response.json({ result: { isError: params.name == "get_file_info" } });
	};
	await save(filename, { saveWithMCP: true, mcpServerUrl: "https://mcp.test/" }, method);
	return calls;
}

for (const filename of FILENAMES) {
	test("Dropbox and MCP: the name is kept: " + filename, async () => {
		assert.deepEqual(await getDropboxPaths(filename), ["/" + filename, "/" + filename]);
		assert.deepEqual(await getMCPCalls(filename), [["get_file_info", filename], ["write_file", filename]]);
	});
}

for (const method of Object.keys(SAVE_METHODS)) {
	const filename = "C#.html";

	test(method + ": \"#\" is kept when the name is sent as JSON", async () => {
		const gDrive = getGDrive();
		globalThis.fetch = gDrive.fetch;
		await save(filename, { saveToGDrive: true }, method);
		assert.deepEqual(gDrive.getPaths(), [filename]);
		assert.deepEqual(await getDropboxPaths(filename, method), ["/" + filename, "/" + filename]);
		assert.deepEqual((await getMCPCalls(filename, method)).at(-1), ["write_file", filename]);
	});

	for (const [destination, options, pathnames] of [
		["WebDAV", { saveWithWebDAV: true, webDAVURL: "https://dav.test/", webDAVUser: "user", webDAVPassword: "password" }, ["/C%23.html", "/C%23.html"]],
		["GitHub", { saveToGitHub: true, githubToken: "token", githubUser: "user", githubRepository: "repo", githubBranch: "main" }, ["/repos/user/repo/contents/C%23.html"]],
		["S3", S3_OPTIONS, ["/C%23.html", "/C%23.html"]]
	]) {
		test(method + ": \"#\" is encoded in the URL of the file on " + destination, async () => {
			const urls = [];
			globalThis.fetch = async (url, { method }) => {
				urls.push(new URL(url).pathname);
				return Response.json({}, { status: method == "HEAD" ? 404 : 201 });
			};
			await save(filename, options, method);
			assert.deepEqual(urls, pathnames);
		});
	}
}

// The server signs the URL it receives and compares the result with the signature of the request
function getS3Signature(url, method, headers) {
	const hash = value => createHash("sha256").update(value).digest("hex");
	const hmac = (key, value) => createHmac("sha256", key).update(value).digest();
	const [, scope, signedHeaders] = headers.authorization.match(/Credential=key\/([^,]*),SignedHeaders=([^,]*),/);
	const path = new URL(url).pathname.replace(/[!'()*]/g, character => "%" + character.charCodeAt(0).toString(16).toUpperCase());
	const canonicalHeaders = signedHeaders.split(";").map(name => name + ":" + headers[name] + "\n").join("");
	const request = [method, path, "", canonicalHeaders, signedHeaders, headers["x-amz-content-sha256"]].join("\n");
	const key = scope.split("/").reduce(hmac, "AWS4secret");
	return hmac(key, ["AWS4-HMAC-SHA256", headers["x-amz-date"], scope, hash(request)].join("\n")).toString("hex");
}

for (const [filename, pathname] of [
	["page.html", "/page.html"],
	["C# in depth.html", "/C%23%20in%20depth.html"],
	["100% sure.html", "/100%25%20sure.html"],
	["50%20off.html", "/50%2520off.html"],
	["Don't panic (é).html", "/Don't%20panic%20(%C3%A9).html"],
	["Hello \u{1F600}.html", "/Hello%20%F0%9F%98%80.html"]
]) {
	test("S3: the request is signed for the name of the file: " + filename, async () => {
		const requests = [];
		globalThis.fetch = async (url, { method, headers }) => {
			requests.push(method + " " + new URL(url).pathname);
			assert.ok(headers.authorization.endsWith("Signature=" + getS3Signature(url, method, headers)));
			return new Response(null, { status: method == "HEAD" ? 404 : 200 });
		};
		await save(filename, S3_OPTIONS);
		assert.deepEqual(requests, ["HEAD " + pathname, "PUT " + pathname]);
	});
}

for (const [destination, options, folder] of [
	["WebDAV", { saveWithWebDAV: true, webDAVURL: "https://dav.test/", webDAVUser: "user", webDAVPassword: "password" }, "/"],
	["GitHub", { saveToGitHub: true, githubToken: "token", githubUser: "user", githubRepository: "repo", githubBranch: "main" }, "/repos/user/repo/contents/"]
]) {
	for (const filename of ["100% #1.html", "50%20off.html"]) {
		test(destination + ": the server receives the name of the file: " + filename, async () => {
			const names = new Set();
			globalThis.fetch = async (url, { method }) => {
				names.add(decodeURIComponent(new URL(url).pathname));
				return Response.json({}, { status: method == "HEAD" ? 404 : 201 });
			};
			await save(filename, options);
			assert.deepEqual([...names], [folder + filename]);
		});
	}
}

test("the URL of a page saved on the disk leads to its file", async () => {
	const path = "/home/user/100% #1 50%20off.html";
	let onChanged;
	browser.downloads = {
		onChanged: { addListener(listener) { onChanged = listener; }, removeListener() { } },
		async download() {
			setImmediate(() => onChanged({ id: 1, state: { current: "complete" } }));
			return 1;
		},
		async search() { return [{ filename: path }]; }
	};
	const { url } = await downloads.downloadPage({ url: "blob:page", filename: "page.html" }, {});
	assert.equal(decodeURIComponent(new URL(url).pathname), path);
});

for (const [destination, options, folder] of [
	["WebDAV", { saveWithWebDAV: true, webDAVURL: "https://dav.test/", webDAVUser: "user", webDAVPassword: "password" }, "/"],
	["GitHub", { saveToGitHub: true, githubToken: "token", githubUser: "user", githubRepository: "repo", githubBranch: "main" }, "/repos/user/repo/contents/"],
	["S3", S3_OPTIONS, "/"]
]) {
	test(destination + ": the names are not encoded when another name is asked", async () => {
		const sent = [];
		promptedNames.length = 0;
		globalThis.fetch = async (url, { method }) => {
			const name = decodeURIComponent(new URL(url).pathname);
			const exists = name == folder + "C# 100%.html";
			if (method == "PUT") {
				if (exists) {
					return Response.json({ message: "sha" }, { status: 422 });
				}
				sent.push(name);
			}
			return Response.json({ sha: "sha" }, { status: exists || method == "PUT" ? 200 : 404 });
		};
		await save("C# 100%.html", { ...options, filenameConflictAction: "prompt" });
		assert.deepEqual(promptedNames, ["C# 100%.html"]);
		assert.deepEqual(sent, [folder + "C# 2? 100%.html"]);
	});
}
