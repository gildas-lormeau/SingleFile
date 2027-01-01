/* global Response */

import test from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/lib/github/github.js";

async function uploadWithConflict(initialPath, existingPaths) {
	const uploadedPaths = [];
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (url, options = {}) => {
		const prefix = "https://api.github.com/repos/owner/repo/contents/";
		const pathPart = url.slice(prefix.length).split("?")[0];
		if (options.method == "PUT") {
			if (existingPaths.has(pathPart)) {
				return new Response(JSON.stringify({ message: "sha wasn't supplied" }), { status: 422 });
			}
			uploadedPaths.push(pathPart);
			return new Response(JSON.stringify({ content: { path: pathPart } }), { status: 201 });
		}
		return new Response(JSON.stringify({ sha: existingPaths.has(pathPart) ? "existing-sha" : undefined }), { status: existingPaths.has(pathPart) ? 200 : 404 });
	};
	try {
		const client = new GitHub("token", "owner", "repo", "main");
		const result = await client.upload(initialPath, "<!DOCTYPE html>", { filenameConflictAction: "uniquify" });
		return { uploadedPaths, result };
	} finally {
		globalThis.fetch = originalFetch;
	}
}

test("GitHub uniquify ignores dots in folder names when splitting extension", async () => {
	const { uploadedPaths, result } = await uploadWithConflict("archive.v1/page", new Set(["archive.v1/page"]));
	assert.deepEqual(uploadedPaths, ["archive.v1/page (1)"]);
	assert.equal(result.url, "https://github.com/owner/repo/blob/main/archive.v1/page (1)");
});

test("GitHub uniquify increments existing index when folder name contains a dot", async () => {
	const { uploadedPaths, result } = await uploadWithConflict("archive.v1/page (1)", new Set(["archive.v1/page (1)"]));
	assert.deepEqual(uploadedPaths, ["archive.v1/page (2)"]);
	assert.equal(result.url, "https://github.com/owner/repo/blob/main/archive.v1/page (2)");
});

test("GitHub uniquify keeps leading dot in dotfile names inside folders", async () => {
	const { uploadedPaths } = await uploadWithConflict("dir/.hidden", new Set(["dir/.hidden"]));
	assert.deepEqual(uploadedPaths, ["dir/.hidden (1)"]);
});

test("GitHub uniquify keeps leading dot in root dotfile names", async () => {
	const { uploadedPaths } = await uploadWithConflict(".hidden", new Set([".hidden"]));
	assert.deepEqual(uploadedPaths, [".hidden (1)"]);
});

test("GitHub uniquify preserves extension when folder and file both contain dots", async () => {
	const { uploadedPaths } = await uploadWithConflict("dir/sub.dir/page.tar.gz", new Set(["dir/sub.dir/page.tar.gz"]));
	assert.deepEqual(uploadedPaths, ["dir/sub.dir/page.tar (1).gz"]);
});
