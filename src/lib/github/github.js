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

/* global fetch, btoa, Blob, AbortController */

const EMPTY_STRING = "";
const CONFLICT_ACTION_SKIP = "skip";
const CONFLICT_ACTION_UNIQUIFY = "uniquify";
const CONFLICT_ACTION_OVERWRITE = "overwrite";
const CONFLICT_ACTION_PROMPT = "prompt";
const AUTHORIZATION_HEADER = "Authorization";
const BEARER_PREFIX_AUTHORIZATION = "Bearer ";
const ACCEPT_HEADER = "Accept";
const GITHUB_API_CONTENT_TYPE = "application/vnd.github+json";
const GITHUB_API_VERSION_HEADER = "X-GitHub-Api-Version";
const GITHUB_API_VERSION = "2026-03-10";
const EXTENSION_SEPARATOR = ".";
const INDEX_FILENAME_PREFIX = " (";
const INDEX_FILENAME_SUFFIX = ")";
const INDEX_FILENAME_REGEXP = /\s\((\d+)\)$/;
const ABORT_ERROR_NAME = "AbortError";
const GET_METHOD = "GET";
const PUT_METHOD = "PUT";
const GITHUB_URL = "https://github.com";
const GITHUB_API_URL = "https://api.github.com";
const BLOB_PATH = "blob";
const REPOS_PATH = "repos";
const CONTENTS_PATH = "contents";

export { GitHub };

let pendingPush = Promise.resolve();

class GitHub {
	constructor(token, userName, repositoryName, branch) {
		this.headers = new Map([
			[AUTHORIZATION_HEADER, BEARER_PREFIX_AUTHORIZATION + token],
			[ACCEPT_HEADER, GITHUB_API_CONTENT_TYPE],
			[GITHUB_API_VERSION_HEADER, GITHUB_API_VERSION]
		]);
		this.userName = userName;
		this.repositoryName = repositoryName;
		this.branch = branch;
	}

	async upload(path, content, options) {
		this.controller = new AbortController();
		options.signal = this.controller.signal;
		options.headers = this.headers;
		const base64Content = content instanceof Blob ? await blobToBase64(content) : btoa(unescape(encodeURIComponent(content)));
		return upload(this.userName, this.repositoryName, this.branch, path, base64Content, options);
	}

	abort() {
		if (this.controller) {
			this.controller.abort();
		}
	}
}

function encodePath(path) {
	return path.replace(/[%#?]/g, encodeURIComponent);
}

async function upload(userName, repositoryName, branch, path, content, options) {
	const { filenameConflictAction, prompt, signal, headers } = options;
	let uploadedPath = path;
	const response = await createContent({ path, content });
	return {
		skipped: Boolean(response && response.skipped),
		url: `${GITHUB_URL}/${userName}/${repositoryName}/${BLOB_PATH}/${branch}/${encodePath(uploadedPath)}`
	};

	async function createContent({ path, content, message = EMPTY_STRING, sha }) {
		uploadedPath = path;
		try {
			const response = await pushContentData(JSON.stringify({
				content,
				message,
				branch,
				sha
			}));
			const responseData = await response.json();
			if (response.status == 422) {
				const existingSha = await getExistingSha();
				if (existingSha) {
					if (filenameConflictAction == CONFLICT_ACTION_OVERWRITE) {
						if (existingSha != sha) {
							return await createContent({ path, content, message, sha: existingSha });
						}
					} else if (filenameConflictAction == CONFLICT_ACTION_UNIQUIFY || (filenameConflictAction == CONFLICT_ACTION_PROMPT && !prompt)) {
						const { filenameWithoutExtension, extension, indexFilename } = splitFilename(path);
						options.indexFilename = indexFilename + 1;
						path = getFilename(filenameWithoutExtension, extension);
						return await createContent({ path, content, message });
					} else if (filenameConflictAction == CONFLICT_ACTION_SKIP) {
						return { skipped: true };
					} else if (filenameConflictAction == CONFLICT_ACTION_PROMPT) {
						path = await prompt(path);
						return path ? await createContent({ path, content, message }) : responseData;
					}
				}
			}
			if (response.status < 400) {
				return responseData;
			} else {
				throw new Error(responseData.message);
			}
		} catch (error) {
			if (error.name != ABORT_ERROR_NAME) {
				throw error;
			}
		}

		async function getExistingSha() {
			const response = await fetchContentData(GET_METHOD, undefined, `?ref=${encodeURIComponent(branch)}`);
			return (await response.json()).sha;
		}

		function pushContentData(body) {
			const push = pendingPush.then(() => fetchContentData(PUT_METHOD, body));
			pendingPush = push.catch(() => { });
			return push;
		}

		function fetchContentData(method, body, search = EMPTY_STRING) {
			return fetch(`${GITHUB_API_URL}/${REPOS_PATH}/${userName}/${repositoryName}/${CONTENTS_PATH}/${encodePath(path)}${search}`, {
				method,
				headers,
				body,
				signal
			});
		}
	}

	function splitFilename(filename) {
		let filenameWithoutExtension = filename;
		let extension = EMPTY_STRING;
		const indexPathSeparator = filename.lastIndexOf("/");
		const indexExtensionSeparator = filename.lastIndexOf(EXTENSION_SEPARATOR);
		if (indexExtensionSeparator > indexPathSeparator + 1) {
			filenameWithoutExtension = filename.substring(0, indexExtensionSeparator);
			extension = filename.substring(indexExtensionSeparator + 1);
		}
		let indexFilename;
		({ filenameWithoutExtension, indexFilename } = extractIndexFilename(filenameWithoutExtension));
		return { filenameWithoutExtension, extension, indexFilename };
	}

	function extractIndexFilename(filenameWithoutExtension) {
		const indexFilenameMatch = filenameWithoutExtension.match(INDEX_FILENAME_REGEXP);
		let indexFilename = 0;
		if (indexFilenameMatch && indexFilenameMatch.length > 1) {
			const parsedIndexFilename = Number(indexFilenameMatch[indexFilenameMatch.length - 1]);
			if (!Number.isNaN(parsedIndexFilename)) {
				indexFilename = parsedIndexFilename;
				filenameWithoutExtension = filenameWithoutExtension.replace(INDEX_FILENAME_REGEXP, EMPTY_STRING);
			}
		}
		return { filenameWithoutExtension, indexFilename };
	}

	function getFilename(filenameWithoutExtension, extension) {
		return filenameWithoutExtension +
			INDEX_FILENAME_PREFIX + options.indexFilename + INDEX_FILENAME_SUFFIX +
			(extension ? EXTENSION_SEPARATOR + extension : EMPTY_STRING);
	}
}

async function blobToBase64(blob) {
	if (globalThis.FileReader) {
		const reader = new globalThis.FileReader();
		reader.readAsDataURL(blob);
		const dataURI = await new Promise((resolve, reject) => {
			reader.addEventListener("load", () => resolve(reader.result), false);
			reader.addEventListener("error", reject, false);
		});
		return dataURI.match(/^data:[^,]*,(.*)$/)[1];
	} else {
		const bytes = new Uint8Array(await blob.arrayBuffer());
		let content = "";
		for (let offset = 0; offset < bytes.length; offset += 8192) {
			content += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
		}
		return btoa(content);
	}
}