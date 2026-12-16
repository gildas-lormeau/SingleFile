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

/* global browser, document, setInterval, confirm, URL, Blob, MouseEvent, crypto */

import * as zip from "../../../lib/single-file-zip.js";

const REFRESH_DELAY = 1000;
const EXPORT_FILENAME = "singlefile-proofs.zip";
const EXPORT_MIME_TYPE = "application/zip";
const PROOF_MIME_TYPE = "application/octet-stream";
const HASH_ALGORITHM = "SHA-256";
const MATCH_CLASS = "proof-match";
const FILENAME_EXTENSION_REGEXP = /(\.[^.]*)?$/;

document.documentElement.dir = browser.i18n.getMessage("@@bidi_dir");

const proofsTable = document.getElementById("proofsTable");
const checkFileButton = document.getElementById("checkFileButton");
const checkButton = document.getElementById("checkButton");
const exportButton = document.getElementById("exportButton");
const removeAllButton = document.getElementById("removeAllButton");
const fileInput = document.getElementById("fileInput");
const messageLabel = document.getElementById("messageLabel");
const errorLabel = document.getElementById("errorLabel");
const noProofsText = browser.i18n.getMessage("proofsNoProofs");
const pendingText = browser.i18n.getMessage("proofsStatePending");
const downloadText = browser.i18n.getMessage("proofsDownloadButton");
const removeText = browser.i18n.getMessage("proofsRemoveButton");
document.title = browser.i18n.getMessage("proofsTitle");
document.getElementById("proofsLabel").textContent = browser.i18n.getMessage("proofsTitle");
checkFileButton.textContent = browser.i18n.getMessage("proofsCheckFileButton");
checkButton.textContent = browser.i18n.getMessage("proofsCheckButton");
exportButton.textContent = browser.i18n.getMessage("proofsExportButton");
removeAllButton.textContent = browser.i18n.getMessage("proofsRemoveAllButton");

let proofs = [], previousState, checking, matchedHash;

checkFileButton.onclick = () => fileInput.click();
fileInput.onchange = checkFile;
checkButton.onclick = () => check(true);
exportButton.onclick = exportProofs;
removeAllButton.onclick = async () => {
	if (confirm(browser.i18n.getMessage("proofsRemoveAllConfirm"))) {
		await browser.runtime.sendMessage({ method: "proofs.clear" });
		await refresh();
	}
};
init();

async function init() {
	setInterval(refresh, REFRESH_DELAY);
	await refresh();
	await check();
}

async function refresh() {
	const results = await browser.runtime.sendMessage({ method: "proofs.getProofs" });
	const currentState = JSON.stringify(results);
	if (previousState != currentState) {
		previousState = currentState;
		proofs = results;
		updateTable();
	}
	removeAllButton.disabled = exportButton.disabled = !proofs.length;
	checkButton.disabled = checking || !proofs.some(proof => !proof.complete);
}

function updateTable() {
	proofsTable.innerHTML = "";
	proofs.forEach(proof => proofsTable.appendChild(getRow(proof)));
	if (!proofs.length) {
		const row = document.createElement("div");
		row.className = "proof-row no-proof";
		row.textContent = noProofsText;
		proofsTable.appendChild(row);
	}
}

function getRow(proof) {
	const row = document.createElement("div");
	const cellTitle = document.createElement("span");
	const cellState = document.createElement("span");
	const cellButtons = document.createElement("span");
	const labelName = document.createElement("span");
	const labelURL = document.createElement("span");
	const labelState = document.createElement("span");
	const labelDate = document.createElement("span");
	const buttonDownload = document.createElement("button");
	const buttonRemove = document.createElement("button");
	row.className = "proof-row";
	row.dataset.hash = proof.hash;
	row.classList.toggle(MATCH_CLASS, proof.hash == matchedHash);
	cellTitle.className = "proof-title";
	cellState.className = "proof-state";
	cellButtons.className = "proof-buttons";
	labelName.className = "proof-name";
	labelURL.className = "proof-url";
	labelDate.className = "proof-date";
	labelName.textContent = labelName.title = proof.title || proof.filename || "";
	labelName.dir = "auto";
	labelURL.textContent = labelURL.title = proof.url || "";
	labelURL.dir = "ltr";
	labelState.textContent = proof.complete ? browser.i18n.getMessage("proofsStateComplete", [String(proof.height)]) : pendingText;
	labelDate.textContent = formatDate(proof.date);
	buttonDownload.textContent = "↓";
	buttonDownload.title = downloadText;
	buttonDownload.onclick = () => downloadProof(proof.id);
	buttonRemove.textContent = "×";
	buttonRemove.title = removeText;
	buttonRemove.onclick = () => remove(proof.id);
	cellTitle.appendChild(labelName);
	cellTitle.appendChild(labelURL);
	cellState.appendChild(labelState);
	cellState.appendChild(labelDate);
	cellButtons.appendChild(buttonDownload);
	cellButtons.appendChild(buttonRemove);
	row.appendChild(cellTitle);
	row.appendChild(cellState);
	row.appendChild(cellButtons);
	return row;
}

async function check(all) {
	if (!checking && proofs.some(proof => !proof.complete)) {
		checking = true;
		checkButton.disabled = true;
		displayError();
		try {
			const { failures } = await browser.runtime.sendMessage({ method: "proofs.upgrade", all });
			if (failures && failures.length) {
				displayError(browser.i18n.getMessage("proofsCheckFailures", [failures.join(", ")]));
			}
		} catch (error) {
			displayError(error.message);
		} finally {
			checking = false;
			await refresh();
		}
	}
}

async function checkFile() {
	const [file] = fileInput.files;
	fileInput.value = "";
	if (file) {
		const hash = Array.from(new Uint8Array(await crypto.subtle.digest(HASH_ALGORITHM, await file.arrayBuffer())), byte => byte.toString(16).padStart(2, "0")).join("");
		const proof = proofs.find(proof => proof.hash == hash);
		matchedHash = proof && hash;
		Array.from(proofsTable.children).forEach(row => row.classList.toggle(MATCH_CLASS, Boolean(matchedHash) && row.dataset.hash == matchedHash));
		displayMessage(proof ? browser.i18n.getMessage("proofsFileMatch", [formatDate(proof.date)]) : browser.i18n.getMessage("proofsFileNoMatch"));
		const matchedRow = proofsTable.querySelector("." + MATCH_CLASS);
		if (matchedRow) {
			matchedRow.scrollIntoView({ block: "nearest" });
		}
	}
}

async function downloadProof(id) {
	const { filename, data } = await browser.runtime.sendMessage({ method: "proofs.getData", id });
	if (data) {
		download(filename, new Blob([new Uint8Array(data)], { type: PROOF_MIME_TYPE }));
	}
}

async function exportProofs() {
	exportButton.disabled = true;
	try {
		const zipWriter = new zip.ZipWriter(new zip.BlobWriter(EXPORT_MIME_TYPE), { useWebWorkers: false, level: 0 });
		const filenames = new Set();
		for (const proof of proofs) {
			const { filename, data } = await browser.runtime.sendMessage({ method: "proofs.getData", id: proof.id });
			if (data) {
				await zipWriter.add(getUniqueFilename(filename, filenames), new zip.Uint8ArrayReader(new Uint8Array(data)), { lastModDate: new Date(proof.date) });
			}
		}
		download(EXPORT_FILENAME, await zipWriter.close());
	} catch (error) {
		displayError(error.message);
	} finally {
		await refresh();
	}
}

function getUniqueFilename(filename, filenames) {
	let uniqueFilename = filename, index = 1;
	while (filenames.has(uniqueFilename)) {
		uniqueFilename = filename.replace(FILENAME_EXTENSION_REGEXP, " (" + index + ")$1");
		index++;
	}
	filenames.add(uniqueFilename);
	return uniqueFilename;
}

async function remove(id) {
	await browser.runtime.sendMessage({ method: "proofs.remove", id });
	await refresh();
}

function download(filename, blob) {
	const link = document.createElement("a");
	link.download = filename;
	link.href = URL.createObjectURL(blob);
	link.dispatchEvent(new MouseEvent("click"));
	URL.revokeObjectURL(link.href);
}

function displayMessage(message) {
	messageLabel.hidden = !message;
	messageLabel.textContent = message || "";
}

function displayError(message) {
	errorLabel.hidden = !message;
	errorLabel.textContent = message || "";
}

function formatDate(date) {
	return new Date(date).toLocaleString();
}
