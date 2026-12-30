/* global setTimeout, Buffer, Blob, ReadableStream, TextEncoder, Response, URL */

// A page is saved only when the server accepted the file: an upload which is refused has to be an
// error, never a silent success, and it must not delete the file that is already on the server.

import test from "node:test";
import assert from "node:assert/strict";
import { WebDAV } from "../src/lib/webdav/webdav.js";
import { S3 } from "../src/lib/s3/s3.js";
import { MCP } from "../src/lib/mcp/mcp.js";
import { GitHub } from "../src/lib/github/github.js";
import { Dropbox } from "../src/lib/dropbox/dropbox.js";
import { GDrive } from "../src/lib/gdrive/gdrive.js";
import { RestFormApi } from "../src/lib/rest-form-api/index.js";

const MAX_REQUESTS = 20;
let requests;

// the Google Drive client clears its cache of folders with a timer that would keep the process alive
globalThis.setInterval = () => { };

function serve(handler) {
	requests = [];
	globalThis.fetch = async (url, { method, body } = {}) => {
		const { pathname, searchParams } = new URL(url);
		requests.push(method + " " + pathname);
		if (requests.length > MAX_REQUESTS) {
			throw new Error("too many requests");
		}
		const [status, data = null] = await handler({ method, path: pathname, searchParams, body });
		return new Response(data && JSON.stringify(data), { status });
	};
}

// WebDAV: a file can only be created in a folder that exists
function serveWebDAV({ files = {}, folders = [], putStatus }) {
	files = new Map(Object.entries(files));
	folders = new Set(["", ...folders]);
	serve(async ({ method, path, body }) => {
		const parent = path.substring(0, path.lastIndexOf("/"));
		if (method == "PUT") {
			if (putStatus) {
				return [putStatus];
			}
			if (!folders.has(parent)) {
				return [409];
			}
			const exists = files.has(path);
			files.set(path, await body.text());
			return [exists ? 204 : 201];
		}
		if (method == "DELETE") {
			return [files.delete(path) ? 204 : 404];
		}
		if (method == "MKCOL") {
			folders.add(path);
			return [201];
		}
		if (method == "PROPFIND") {
			return [folders.has(path) ? 207 : 404];
		}
		return [files.has(path) ? 200 : 404];
	});
	return files;
}

const getPage = () => new Blob(["new"], { type: "text/html" });
const uploadToWebDAV = (path, filenameConflictAction) => new WebDAV("https://dav.test/", "user", "password").upload(path, getPage(), { filenameConflictAction });
const uploadToS3 = filenameConflictAction => new S3("region", "bucket", "key", "secret", "s3.test").upload("page.html", getPage(), { filenameConflictAction });
const uploadToMCP = () => new MCP("https://mcp.test/", "").upload("page.html", getPage(), { filenameConflictAction: "uniquify" });
const uploadToGitHub = () => new GitHub("token", "user", "repo", "my/pages").upload("page.html", getPage(), { filenameConflictAction: "overwrite" });

for (const path of ["page.html", "folder/page.html"]) {
	test("WebDAV: the existing file is kept when the new one is refused: " + path, async () => {
		const files = serveWebDAV({ files: { ["/" + path]: "old" }, folders: ["/folder"], putStatus: 507 });
		await assert.rejects(uploadToWebDAV(path, "overwrite"), { message: "Error 507" });
		assert.deepEqual([...files], [["/" + path, "old"]]);
	});

	test("WebDAV: a refused file is an error: " + path, async () => {
		serveWebDAV({ folders: ["/folder"], putStatus: 507 });
		await assert.rejects(uploadToWebDAV(path, "uniquify"), { message: "Error 507" });
	});
}

test("WebDAV: the existing file is overwritten", async () => {
	const files = serveWebDAV({ files: { "/page.html": "old" } });
	const response = await uploadToWebDAV("page.html", "overwrite");
	assert.equal(response.status, 204);
	assert.deepEqual([...files], [["/page.html", "new"]]);
	assert.deepEqual(requests, ["PUT /page.html"]);
});

for (const filenameConflictAction of ["overwrite", "uniquify"]) {
	test("WebDAV: the missing folders are created: " + filenameConflictAction, async () => {
		const files = serveWebDAV({});
		const response = await uploadToWebDAV("a/b/page.html", filenameConflictAction);
		assert.equal(response.status, 201);
		assert.deepEqual([...files], [["/a/b/page.html", "new"]]);
	});

	test("S3: a refused file is an error: " + filenameConflictAction, async () => {
		serve(({ method }) => [method == "PUT" ? 403 : 404]);
		await assert.rejects(uploadToS3(filenameConflictAction), { message: "Error 403" });
	});

	test("S3: an accepted file is not an error: " + filenameConflictAction, async () => {
		serve(({ method }) => [method == "PUT" ? 200 : 404]);
		assert.equal((await uploadToS3(filenameConflictAction)).status, 200);
	});
}

function serveMCP(writeResult) {
	serve(({ body }) => {
		const { params, id } = JSON.parse(body);
		return [200, { jsonrpc: "2.0", id, result: params.name == "write_file" ? writeResult : { isError: true } }];
	});
}

test("MCP: an error of the tool is an error", async () => {
	serveMCP({ isError: true, content: [{ type: "text", text: "Access denied" }] });
	await assert.rejects(uploadToMCP(), { message: "Access denied" });
});

test("MCP: an error of the tool without a text is an error", async () => {
	serveMCP({ isError: true });
	await assert.rejects(uploadToMCP(), { message: "Failed to write file via MCP" });
});

test("MCP: an accepted file is not an error", async () => {
	serveMCP({ content: [{ type: "text", text: "Successfully wrote to page.html" }] });
	assert.deepEqual(await uploadToMCP(), { url: "page.html" });
});

// GitHub: the "sha" of the existing file is mandatory, and is read on the default branch without "ref"
function serveGitHub(shas, getSha = () => shas["my/pages"]) {
	serve(({ method, searchParams, body }) => {
		if (method == "PUT") {
			return JSON.parse(body).sha == getSha() ? [200, {}] : [422, { message: "\"sha\" wasn't supplied." }];
		}
		const sha = shas[searchParams.get("ref") || "main"];
		return sha ? [200, { sha }] : [404, { message: "Not Found" }];
	});
}

test("GitHub: the file is overwritten on a branch that is not the default one", async () => {
	serveGitHub({ "my/pages": "sha" });
	await uploadToGitHub();
	assert.deepEqual(requests.map(request => request.split(" ")[0]), ["PUT", "GET", "PUT"]);
});

test("GitHub: a file that is always refused is an error", async () => {
	serveGitHub({ "my/pages": "sha" }, () => "other");
	await assert.rejects(uploadToGitHub(), { message: "\"sha\" wasn't supplied." });
	serveGitHub({}, () => "other");
	await assert.rejects(uploadToGitHub(), { message: "\"sha\" wasn't supplied." });
});

test("GitHub: the files are sent one by one, even after a refused one", async () => {
	let running = 0, maxRunning = 0;
	serve(async ({ path }) => {
		maxRunning = Math.max(maxRunning, ++running);
		await new Promise(resolve => setTimeout(resolve, 5));
		running--;
		return path.endsWith("/1.html") ? [403, { message: "refused" }] : [201, {}];
	});
	const results = await Promise.allSettled(["1.html", "2.html", "3.html"].map(path =>
		new GitHub("token", "user", "repo", "main").upload(path, getPage(), { filenameConflictAction: "uniquify" })));
	assert.deepEqual(results.map(({ status }) => status), ["rejected", "fulfilled", "fulfilled"]);
	assert.equal(requests.length, 3);
	assert.equal(maxRunning, 1);
});

test("GitHub: a cancelled save does not block the next ones", async () => {
	const signals = [];
	globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => {
		signals.push(signal);
		if (url.endsWith("/1.html")) {
			signal.addEventListener("abort", () => reject(signal.reason));
		} else {
			resolve(new Response("{}", { status: 201 }));
		}
	});
	const client = new GitHub("token", "user", "repo", "main");
	const uploads = [client, new GitHub("token", "user", "repo", "main")].map((client, index) =>
		client.upload((index + 1) + ".html", "page", { filenameConflictAction: "uniquify" }));
	await new Promise(resolve => setTimeout(resolve, 5));
	assert.equal(signals.length, 1);
	client.abort();
	await Promise.all(uploads);
	assert.equal(signals.length, 2);
});

for (const cancelledMethod of ["HEAD", "PUT"]) {
	test("S3: a cancelled upload is stopped: " + cancelledMethod, async () => {
		const client = new S3("region", "bucket", "key", "secret", "s3.test");
		const methods = [];
		let aborted;
		globalThis.fetch = async (url, { method, signal }) => {
			methods.push(method);
			if (method == cancelledMethod) {
				client.abort();
				aborted = signal && signal.aborted;
				signal.throwIfAborted();
			}
			return new Response(null, { status: method == "PUT" ? 200 : 404 });
		};
		assert.equal(await client.upload("page.html", getPage(), { filenameConflictAction: "uniquify" }), undefined);
		assert.equal(aborted, true);
		assert.equal(methods.at(-1), cancelledMethod);
	});
}

test("S3: an upload cancelled while the name is asked is not sent", async () => {
	const client = new S3("region", "bucket", "key", "secret", "s3.test");
	const sent = [];
	globalThis.fetch = async (url, { method, signal }) => {
		signal.throwIfAborted();
		sent.push(method);
		return new Response(null, { status: url.endsWith("/page.html") ? 200 : 404 });
	};
	await client.upload("page.html", getPage(), {
		filenameConflictAction: "prompt",
		prompt: async () => {
			client.abort();
			return "other.html";
		}
	});
	assert.deepEqual(sent, ["HEAD"]);
});

// Dropbox: the search covers the content of all the files, in all the folders
function serveDropbox(files) {
	globalThis.fetch = async (url, { headers, body }) => {
		const route = url.split("/").pop();
		if (route == "search_v2") {
			return Response.json({ matches: [{ metadata: {} }] });
		}
		if (route == "get_metadata") {
			return files.has(JSON.parse(body).path) ? Response.json({}) : Response.json({ error_summary: "path/not_found/" }, { status: 409 });
		}
		if (route == "finish") {
			files.add(JSON.parse(headers["Dropbox-API-Arg"]).commit.path);
		}
		return Response.json({ session_id: "id" });
	};
	return files;
}

const uploadToDropbox = options => new Dropbox("id", "key").upload("folder/page.html", getPage(), options);

test("Dropbox: a page is skipped only if the same file exists", async () => {
	const files = serveDropbox(new Set(["/page.html", "/other/page.html"]));
	await uploadToDropbox({ filenameConflictAction: "skip" });
	assert.deepEqual([...files], ["/page.html", "/other/page.html", "/folder/page.html"]);
	const { fetch } = globalThis;
	globalThis.fetch = (url, options) => {
		assert.ok(url.endsWith("/get_metadata"));
		return fetch(url, options);
	};
	await uploadToDropbox({ filenameConflictAction: "skip" });
});

test("Dropbox: the name is asked until it is free", async () => {
	const files = serveDropbox(new Set(["/folder/page.html", "/folder/used.html"]));
	const asked = [], answers = ["folder/used.html", "folder/free.html"];
	await uploadToDropbox({
		filenameConflictAction: "prompt",
		prompt: async name => {
			asked.push(name);
			return answers.shift();
		}
	});
	assert.deepEqual(asked, ["folder/page.html", "folder/used.html"]);
	assert.deepEqual([...files], ["/folder/page.html", "/folder/used.html", "/folder/free.html"]);
});

test("Dropbox: nothing is sent when no name is given", async () => {
	const files = serveDropbox(new Set(["/folder/page.html"]));
	await uploadToDropbox({ filenameConflictAction: "prompt", prompt: async () => "" });
	assert.equal(files.size, 1);
});

test("Dropbox: an expired token is reported while looking for the file", async () => {
	globalThis.fetch = async () => new Response(null, { status: 401 });
	await assert.rejects(uploadToDropbox({ filenameConflictAction: "skip" }), { message: "invalid_token" });
});

// The request during which the save is cancelled is the last one, and it is not an error. On Google
// Drive, the folders are created first and the search for the file is the first request to stop.
const DRIVE_REQUESTS = ["GET files", "POST files", "GET files", "POST files", "PUT session", "PUT session"];
const DROPBOX_REQUESTS = ["POST get_metadata", "POST start", "POST append_v2", "POST append_v2", "POST finish"];
for (const [name, getClient, expectedRequests, size] of [
	["Google Drive", () => new GDrive("id", "key", []), DRIVE_REQUESTS, 600 * 1024],
	["Dropbox", () => new Dropbox("id", "key"), DROPBOX_REQUESTS, 9 * 1024 * 1024]
]) {
	const uploadUntil = async cancelIndex => {
		const sent = [], progress = [];
		let cancel;
		globalThis.fetch = async (url, { method = "GET", headers, signal }) => {
			sent.push(method + " " + new URL(url).pathname.split("/").pop());
			if (sent.length == cancelIndex) {
				cancel();
				progress.length = 0;
			}
			if (signal) {
				signal.throwIfAborted();
			}
			if (url.endsWith("/get_metadata")) {
				return new Response(null, { status: 409 });
			}
			const range = headers["Content-Range"];
			if (range) {
				const [, end, size] = range.match(/\d+/g).map(Number);
				return end + 1 == size ? Response.json({}) : new Response(null, { status: 308, headers: { Range: "bytes=0-" + end } });
			}
			return Response.json({ files: [], id: "id", session_id: "id" }, { headers: { Location: "https://upload.test/session" } });
		};
		await getClient().upload("folder/page.html", new Blob([new Uint8Array(size)]), {
			filenameConflictAction: "skip",
			onProgress: offset => progress.push(offset)
		}, callback => cancel = callback);
		return { sent, progress };
	};

	test(name + ": a page is sent when it is not cancelled", async () => {
		assert.deepEqual((await uploadUntil()).sent, expectedRequests);
	});

	expectedRequests.forEach((request, index) => test(name + ": a cancelled save is stopped: " + (index + 1) + ", " + request, async () => {
		const { sent, progress } = await uploadUntil(index + 1);
		const isFolderRequest = name == "Google Drive" && index < 2;
		assert.deepEqual(sent, expectedRequests.slice(0, isFolderRequest ? 3 : index + 1));
		assert.deepEqual(progress, []);
	}));
}

test("GitHub: a name refused for another reason is an error", async () => {
	for (const filenameConflictAction of ["uniquify", "skip", "prompt"]) {
		serve(({ method }) => method == "PUT" ? [422, { message: "malformed path" }] : [404, { message: "Not Found" }]);
		await assert.rejects(new GitHub("token", "user", "repo", "main").upload("page.html", getPage(), { filenameConflictAction }), { message: "malformed path" });
		assert.equal(requests.length, 2);
	}
});

test("GitHub: a number is added when the file exists", async () => {
	const files = new Set(["page.html", "page (1).html"]);
	serve(({ method, path }) => {
		const name = decodeURIComponent(path.split("/").pop());
		if (method == "PUT") {
			return files.has(name) ? [422, { message: "sha" }] : [201, {}];
		}
		return files.has(name) ? [200, { sha: "sha" }] : [404, {}];
	});
	const { url } = await new GitHub("token", "user", "repo", "main").upload("page.html", getPage(), { filenameConflictAction: "uniquify" });
	assert.equal(url, "https://github.com/user/repo/blob/main/page (2).html");
});

test("Google Drive: a folder that is never found is an error", async () => {
	serve(({ method }) => method == "POST" ? [404] : [200, { files: [] }]);
	await assert.rejects(new GDrive("id", "key", []).upload("page.html", getPage(), { filenameConflictAction: "uniquify" }), { message: "path_not_found" });
	assert.equal(requests.length, 4);
});

test("Google Drive: a number is added to a name with or without an extension", async () => {
	for (const [name, expectedName] of [["page", "page (1)"], ["page.html", "page (1).html"]]) {
		let sentName;
		globalThis.fetch = async (url, { method, body }) => {
			if (method == "POST") {
				sentName = JSON.parse(body).name;
			}
			return Response.json({ files: url.includes("%281%29") ? [] : [{ id: "id" }] }, { headers: { Location: "https://upload.test/" } });
		};
		await new GDrive("id", "key", []).upload(name, getPage(), { filenameConflictAction: "uniquify" });
		assert.equal(sentName, expectedName);
	}
});

test("WebDAV: the user name and the password are sent in UTF-8", async () => {
	for (const password of ["password", "p\u00e4ss", "p\u20acss", "\u043f\u0430\u0440\u043e\u043b\u044c"]) {
		let credentials;
		globalThis.fetch = async (url, { method, headers }) => {
			credentials = Buffer.from(headers.Authorization.replace("Basic ", ""), "base64").toString("utf8");
			return new Response(null, { status: method == "HEAD" ? 404 : 201 });
		};
		await new WebDAV("https://dav.test/", "us\u00e9r", password).upload("page.html", getPage(), { filenameConflictAction: "uniquify" });
		assert.equal(credentials, "us\u00e9r:" + password);
	}
});

test("WebDAV: a file is found whatever the successful status", async () => {
	for (const status of [200, 204]) {
		serve(({ method, path }) => [method == "PUT" ? 201 : path == "/page.html" ? status : 404]);
		await uploadToWebDAV("page.html", "uniquify");
		assert.equal(requests.at(-1), "PUT /page%20(1).html");
	}
});

test("REST form API: an accepted file is not an error, whatever the answer", async () => {
	for (const [body, expectedResponse] of [["", {}], ["OK", {}], ["{\"url\":\"https://rest.test/1\"}", { url: "https://rest.test/1" }]]) {
		globalThis.fetch = async () => new Response(body, { status: 201 });
		assert.deepEqual(await new RestFormApi("token", "https://rest.test/", "file", "url").upload("page.html", getPage(), "https://example.com/"), expectedResponse);
	}
	globalThis.fetch = async () => new Response("refused", { status: 400 });
	await assert.rejects(new RestFormApi("token", "https://rest.test/", "file", "url").upload("page.html", getPage(), "https://example.com/"), { message: "refused" });
});

// MCP: the answer can be an event stream, which holds other messages and is not always closed
function serveMCPEvents(getEvents, { chunkSize = 7, closed = false } = {}) {
	let cancelledStreams = 0;
	globalThis.fetch = async (url, { body }) => {
		const { id, params } = JSON.parse(body);
		const bytes = new TextEncoder().encode(getEvents(id, params.name == "write_file"));
		return new Response(new ReadableStream({
			start(controller) {
				for (let offset = 0; offset < bytes.length; offset += chunkSize) {
					controller.enqueue(bytes.slice(offset, offset + chunkSize));
				}
				if (closed) {
					controller.close();
				}
			},
			cancel() {
				cancelledStreams++;
			}
		}), { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
	};
	return () => cancelledStreams;
}

for (const lineEnd of ["\n", "\r\n"]) {
	test("MCP: the answer is read in an event stream: " + JSON.stringify(lineEnd), async () => {
		const getEvents = (id, isWrite) => [
			": comment", "",
			"event: message", "data: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/message\",\"params\":{}}", "",
			"event: message", "data: {\"jsonrpc\":\"2.0\",", "data: \"id\":" + id + ",\"result\":{\"isError\":" + !isWrite + ",\"content\":[]}}", "", ""
		].join(lineEnd);
		const getCancelledStreams = serveMCPEvents(getEvents);
		assert.deepEqual(await uploadToMCP(), { url: "page.html" });
		assert.equal(getCancelledStreams(), 2);
		serveMCPEvents(getEvents, { closed: true, chunkSize: 1000 });
		assert.deepEqual(await uploadToMCP(), { url: "page.html" });
	});
}

test("MCP: an error in an event stream is an error", async () => {
	serveMCPEvents(id => "data: " + JSON.stringify({ id, result: { isError: true, content: [{ type: "text", text: "Acc\u00e8s refus\u00e9" }] } }) + "\n\n", { chunkSize: 1 });
	await assert.rejects(uploadToMCP(), { message: "Acc\u00e8s refus\u00e9" });
	serveMCPEvents(() => ": nothing\n\n", { closed: true });
	await assert.rejects(uploadToMCP(), { message: "MCP server error: no response in the event stream" });
});
