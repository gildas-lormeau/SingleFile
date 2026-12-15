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

/* global browser, Blob, URL */

import { createProof, PROOF_FILENAME_SUFFIX } from "single-file-core/core/opentimestamps.js";
import * as woleet from "./../../lib/woleet/woleet.js";
import { download } from "./download-util.js";

const METHOD_OPENTIMESTAMPS = "opentimestamps";
const PROOF_MIME_TYPE = "application/octet-stream";
const PROOF_NOT_SAVED_MESSAGE = "proofFileNotSavedError";
const FETCH_OPTIONS = { credentials: "omit" };
const PATH_SEPARATOR_REGEXP = /[\\/]/;
const HEX_BYTE_REGEXP = /[\da-f]{2}/gi;
const HEX_RADIX = 16;
const REQUESTED_PATH_SEPARATOR = "/";

export {
	add,
	isSavedWithPage
};

function isSavedWithPage(options) {
	return options.proofMethod == METHOD_OPENTIMESTAMPS;
}

async function add(hash, options, pageDownload) {
	if (isSavedWithPage(options)) {
		if (!pageDownload || !pageDownload.downloadedFilename) {
			throw new Error(browser.i18n.getMessage(PROOF_NOT_SAVED_MESSAGE));
		}
		const proofOptions = { digest: getDigest(hash), fetchOptions: FETCH_OPTIONS };
		if (options.proofCalendarUrls && options.proofCalendarUrls.length) {
			proofOptions.calendarUrls = options.proofCalendarUrls;
		}
		const { proof } = await createProof(undefined, proofOptions);
		await downloadProof(proof, options, pageDownload);
	} else {
		await woleet.anchor(hash, options.woleetKey);
	}
}

async function downloadProof(proof, options, pageDownload) {
	const url = URL.createObjectURL(new Blob([proof], { type: PROOF_MIME_TYPE }));
	try {
		const downloadInfo = {
			url,
			saveAs: options.confirmFilename,
			filename: getProofFilename(pageDownload),
			conflictAction: options.filenameConflictAction
		};
		if (options.incognito) {
			downloadInfo.incognito = true;
		}
		await download(downloadInfo, options);
	} finally {
		URL.revokeObjectURL(url);
	}
}

function getProofFilename({ downloadedFilename, requestedFilename = "" }) {
	const directory = requestedFilename.substring(0, requestedFilename.lastIndexOf(REQUESTED_PATH_SEPARATOR) + 1);
	return directory + downloadedFilename.split(PATH_SEPARATOR_REGEXP).pop() + PROOF_FILENAME_SUFFIX;
}

function getDigest(hash) {
	return Uint8Array.from(hash.match(HEX_BYTE_REGEXP) || [], byte => parseInt(byte, HEX_RADIX));
}
