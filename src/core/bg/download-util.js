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

/* global browser */

const STATE_DOWNLOAD_COMPLETE = "complete";
const STATE_DOWNLOAD_INTERRUPTED = "interrupted";
const STATE_ERROR_CANCELED_CHROMIUM = "USER_CANCELED";
const ERROR_DOWNLOAD_CANCELED_GECKO = "canceled";
const ERROR_CONFLICT_ACTION_GECKO = "conflictaction prompt not yet implemented";
const ERROR_INCOGNITO_GECKO = "'incognito'";
const ERROR_INCOGNITO_GECKO_ALT = "\"incognito\"";
const ERROR_INVALID_FILENAME_GECKO = "illegal characters";
const ERROR_INVALID_FILENAME_CHROMIUM = "invalid filename";
const ILLEGAL_CHARACTERS = ["\\", ":", "*", "?", "\"", "<", ">", "|", "%"];
const ILLEGAL_CHARACTERS_MOBILE = [";", "+", "=", "[", "]"];

export {
	download
};

async function download(downloadInfo, options) {
	const replacementCharacter = options.filenameReplacementCharacter;
	const promptConflictingFilename = options.promptConflictingFilename;
	let downloadId;
	const result = new Promise((resolve, reject) => {
		browser.downloads.onChanged.addListener(onChanged);

		function onChanged(event) {
			if (event.id == downloadId && event.state) {
				if (event.state.current == STATE_DOWNLOAD_COMPLETE) {
					browser.downloads.search({ id: downloadId })
						.then(downloadItems => resolve({ filename: downloadItems[0] && downloadItems[0].filename, requestedFilename: downloadInfo.filename }))
						.catch(() => resolve({}));
					browser.downloads.onChanged.removeListener(onChanged);
				}
				if (event.state.current == STATE_DOWNLOAD_INTERRUPTED) {
					if (event.error && event.error.current == STATE_ERROR_CANCELED_CHROMIUM) {
						resolve({ cancelled: true });
					} else {
						reject(new Error(event.state.current));
					}
					browser.downloads.onChanged.removeListener(onChanged);
				}
			}
		}
	});
	try {
		downloadId = await browser.downloads.download(downloadInfo);
	} catch (error) {
		if (error.message) {
			const errorMessage = error.message.toLowerCase();
			const invalidFilename = errorMessage.includes(ERROR_INVALID_FILENAME_GECKO) || errorMessage.includes(ERROR_INVALID_FILENAME_CHROMIUM);
			const sanitizedFilename = sanitizeFilename(downloadInfo.filename, replacementCharacter);
			if (invalidFilename && downloadInfo.filename.startsWith(".")) {
				downloadInfo.filename = replacementCharacter + downloadInfo.filename;
				return download(downloadInfo, options);
			} else if (invalidFilename && downloadInfo.filename.includes(",")) {
				downloadInfo.filename = downloadInfo.filename.replace(/,/g, replacementCharacter);
				return download(downloadInfo, options);
			} else if (invalidFilename && sanitizedFilename != downloadInfo.filename) {
				downloadInfo.filename = sanitizedFilename;
				return download(downloadInfo, options);
			} else if (invalidFilename && containsCharacters(downloadInfo.filename, ILLEGAL_CHARACTERS)) {
				downloadInfo.filename = replaceIllegalCharacters(downloadInfo.filename, ILLEGAL_CHARACTERS, options);
				return download(downloadInfo, options);
			} else if (invalidFilename && containsCharacters(downloadInfo.filename, ILLEGAL_CHARACTERS_MOBILE)) {
				downloadInfo.filename = replaceIllegalCharacters(downloadInfo.filename, ILLEGAL_CHARACTERS_MOBILE, options);
				return download(downloadInfo, options);
			} else if (invalidFilename && !downloadInfo.filename.match(/^[\x00-\x7F]+$/)) { // eslint-disable-line  no-control-regex
				downloadInfo.filename = downloadInfo.filename.replace(/[^\x00-\x7F]+/g, replacementCharacter); // eslint-disable-line  no-control-regex
				return download(downloadInfo, options);
			} else if ((errorMessage.includes(ERROR_INCOGNITO_GECKO) || errorMessage.includes(ERROR_INCOGNITO_GECKO_ALT)) && downloadInfo.incognito) {
				delete downloadInfo.incognito;
				return download(downloadInfo, options);
			} else if (errorMessage == ERROR_CONFLICT_ACTION_GECKO && downloadInfo.conflictAction) {
				delete downloadInfo.conflictAction;
				if (promptConflictingFilename && !downloadInfo.saveAs) {
					const filename = await promptConflictingFilename(downloadInfo.filename);
					if (!filename) {
						return { cancelled: true };
					}
					downloadInfo.filename = filename;
				}
				return download(downloadInfo, options);
			} else if (errorMessage.includes(ERROR_DOWNLOAD_CANCELED_GECKO)) {
				return { cancelled: true };
			} else {
				throw error;
			}
		} else {
			throw error;
		}
	}
	return result;
}

function containsCharacters(filename, characters) {
	return characters.some(character => filename.includes(character));
}

function replaceIllegalCharacters(filename, illegalCharacters, options) {
	const replacedCharacters = options.filenameReplacedCharacters || [];
	const replacementCharacters = options.filenameReplacementCharacters || [];
	illegalCharacters.forEach(character => {
		const index = replacedCharacters.findIndex(characters => matchesCharacterClass(character, characters));
		const replacement = index == -1 ? "" : replacementCharacters[index];
		filename = filename.replaceAll(character, replacement && replacement != character ? replacement : options.filenameReplacementCharacter);
	});
	return filename;
}

function matchesCharacterClass(character, characters) {
	const pattern = "[" + characters + "]";
	try {
		return new RegExp(pattern, "u").test(character);
	} catch {
		try {
			return new RegExp(pattern).test(character);
		} catch {
			return false;
		}
	}
}

function sanitizeFilename(filename, replacementCharacter) {
	return filename
		.replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\uFEFF]/g, " ")
		.replace(/\p{Cf}/gu, replacementCharacter)
		.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, "") // eslint-disable-line no-control-regex
		.split("/")
		.map(component => component.replace(/^[\s.\u180E]+|[\s.\u180E]+$/g, ""))
		.join("/");
}