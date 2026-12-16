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

/* global browser, fetch, Blob, URL */

import { createProof, upgradeProof, DEFAULT_CALENDAR_WHITELIST, PROOF_FILENAME_SUFFIX } from "single-file-core/core/opentimestamps.js";
import * as woleet from "./../../lib/woleet/woleet.js";
import * as proofsStore from "./proofs-store.js";
import { download } from "./download-util.js";
import * as ui from "./../../ui/bg/index.js";

const METHOD_OPENTIMESTAMPS = "opentimestamps";
const PROOF_MIME_TYPE = "application/octet-stream";
const PROOF_NOT_SAVED_MESSAGE = "proofFileNotSavedError";
const FETCH_OPTIONS = { credentials: "omit" };
const PATH_SEPARATOR_REGEXP = /[\\/]/;
const HEX_BYTE_REGEXP = /[\da-f]{2}/gi;
const HEX_RADIX = 16;
const REQUESTED_PATH_SEPARATOR = "/";
const ATTESTATION_TYPE_BITCOIN = "bitcoin";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN_AGE_AUTOMATIC_UPGRADE = HOUR;
const MAX_SERVER_FAILURES = 3;
const NOT_FOUND_STATUS = 404;
const HTTP_STATUS_MESSAGE = "HTTP status ";

export {
	onMessage,
	add,
	isSavedWithPage
};

async function onMessage(message) {
	if (message.method.endsWith(".getProofs")) {
		return (await proofsStore.getProofs()).map(({ id, hash, url, title, filename, date, complete, height }) => ({ id, hash, url, title, filename, date, complete, height }));
	}
	if (message.method.endsWith(".getData")) {
		const storedProof = await proofsStore.get(message.id);
		return storedProof ? { filename: storedProof.filename + PROOF_FILENAME_SUFFIX, data: Array.from(storedProof.proof) } : {};
	}
	if (message.method.endsWith(".remove")) {
		await proofsStore.remove(message.id);
		if (!(await proofsStore.count())) {
			await ui.refreshMenus();
		}
		return {};
	}
	if (message.method.endsWith(".clear")) {
		await proofsStore.clear();
		await ui.refreshMenus();
		return {};
	}
	if (message.method.endsWith(".upgrade")) {
		return upgrade(message.all);
	}
}

function isSavedWithPage(options) {
	return options.proofMethod == METHOD_OPENTIMESTAMPS;
}

async function add(hash, options, pageDownload) {
	if (isSavedWithPage(options)) {
		const downloadedFilename = pageDownload && pageDownload.downloadedFilename;
		if (!downloadedFilename && options.incognito) {
			throw new Error(browser.i18n.getMessage(PROOF_NOT_SAVED_MESSAGE));
		}
		const proofOptions = { digest: getDigest(hash), fetchOptions: FETCH_OPTIONS };
		if (options.proofCalendarUrls && options.proofCalendarUrls.length) {
			proofOptions.calendarUrls = options.proofCalendarUrls;
		}
		const { proof } = await createProof(undefined, proofOptions);
		if (!options.incognito) {
			await proofsStore.add({
				hash,
				proof,
				url: options.originalUrl,
				title: options.title,
				filename: downloadedFilename ? getBasename(downloadedFilename) : getBasename(options.filename || ""),
				date: Date.now(),
				complete: false,
				calendarUrls: proofOptions.calendarUrls
			});
			if ((await proofsStore.count()) == 1) {
				await ui.refreshMenus();
			}
		}
		if (downloadedFilename) {
			await downloadProof(proof, options, pageDownload);
		}
	} else {
		await woleet.anchor(hash, options.woleetKey);
	}
}

async function upgrade(all) {
	const failures = new Set();
	const checkDate = Date.now();
	const fetchResource = getServerFetch(new Map());
	for (const storedProof of await proofsStore.getProofs()) {
		if (!storedProof.complete && (all || isCheckDue(storedProof, checkDate))) {
			const properties = { lastCheckDate: checkDate };
			try {
				const { proof, changed, complete, attestations, failures: proofFailures } = await upgradeProof(storedProof.proof, {
					calendarWhitelist: DEFAULT_CALENDAR_WHITELIST.concat(storedProof.calendarUrls || []),
					fetchOptions: FETCH_OPTIONS,
					fetch: fetchResource
				});
				if (changed) {
					const blockAttestation = attestations.find(attestation => attestation.type == ATTESTATION_TYPE_BITCOIN);
					Object.assign(properties, { proof, complete, height: blockAttestation && blockAttestation.height });
				}
				proofFailures.forEach(({ url, message }) => failures.add(url + " (" + message + ")"));
			} catch (error) {
				failures.add(error.message || String(error));
			}
			await proofsStore.update(storedProof.id, properties);
		}
	}
	return { failures: Array.from(failures) };
}

function isCheckDue({ date, lastCheckDate }, checkDate) {
	const age = checkDate - date;
	if (age < MIN_AGE_AUTOMATIC_UPGRADE) {
		return false;
	}
	return !lastCheckDate || checkDate - lastCheckDate >= (age < DAY ? HOUR : DAY);
}

function getServerFetch(serverFailures) {
	return async (url, options) => {
		const { origin } = new URL(url);
		const serverFailure = serverFailures.get(origin) || { count: 0 };
		serverFailures.set(origin, serverFailure);
		if (serverFailure.count >= MAX_SERVER_FAILURES) {
			throw serverFailure.error;
		}
		try {
			const response = await fetch(url, options);
			if (!response.ok && response.status != NOT_FOUND_STATUS) {
				serverFailure.count++;
				serverFailure.error = new Error(HTTP_STATUS_MESSAGE + response.status);
			}
			return response;
		} catch (error) {
			serverFailure.count++;
			serverFailure.error = error;
			throw error;
		}
	};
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
	return directory + getBasename(downloadedFilename) + PROOF_FILENAME_SUFFIX;
}

function getBasename(filename) {
	return filename.split(PATH_SEPARATOR_REGEXP).pop();
}

function getDigest(hash) {
	return Uint8Array.from(hash.match(HEX_BYTE_REGEXP) || [], byte => parseInt(byte, HEX_RADIX));
}
