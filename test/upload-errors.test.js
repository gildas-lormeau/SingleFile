/* global Blob, Response, URL */

// A page is saved only when the server accepted the file: an upload which is refused has to be an
// error, never a silent success, and it must not delete the file that is already on the server.

import test from "node:test";
import assert from "node:assert/strict";
import { WebDAV } from "../src/lib/webdav/webdav.js";
import { S3 } from "../src/lib/s3/s3.js";
import { MCP } from "../src/lib/mcp/mcp.js";
import { GitHub } from "../src/lib/github/github.js";

const MAX_REQUESTS = 20;
let requests;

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
