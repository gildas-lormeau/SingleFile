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

/* global browser, window, document, setInterval, location */

document.documentElement.dir = browser.i18n.getMessage("@@bidi_dir");

const URLLabel = document.getElementById("URLLabel");
const titleLabel = document.getElementById("titleLabel");
const resultsTable = document.getElementById("resultsTable");
const cancelAllButton = document.getElementById("cancelAllButton");
const pauseButton = document.getElementById("pauseButton");
const progressLabel = document.getElementById("progressLabel");
const addUrlsButton = document.getElementById("addUrlsButton");
const viewArchiveButton = document.getElementById("viewArchiveButton");
document.title = browser.i18n.getMessage("pendingsTitle");
cancelAllButton.textContent = browser.i18n.getMessage("pendingsCancelAllButton");
const pauseText = browser.i18n.getMessage("pendingsPauseButton");
const resumeText = browser.i18n.getMessage("pendingsResumeButton");
pauseButton.textContent = pauseText;
addUrlsButton.textContent = browser.i18n.getMessage("pendingsAddUrlsButton");
viewArchiveButton.textContent = browser.i18n.getMessage("menuViewArchive");
URLLabel.textContent = browser.i18n.getMessage("pendingsURLTitle");
titleLabel.textContent = browser.i18n.getMessage("pendingsTitleTitle");
document.getElementById("statusLabel").textContent = browser.i18n.getMessage("pendingsStatusTitle");
const statusText = {
	pending: browser.i18n.getMessage("pendingsPendingStatus"),
	processing: browser.i18n.getMessage("pendingsProcessingStatus"),
	cancelling: browser.i18n.getMessage("pendingsCancellingStatus"),
	waiting: browser.i18n.getMessage("pendingsWaitingStatus")
};
const continueText = browser.i18n.getMessage("pendingsContinueButton");
const WAITING_DELAY = 10000;
const waitingLabels = new Map();
const noPendingsText = browser.i18n.getMessage("pendingsNoPendings");
cancelAllButton.onclick = async () => {
	await browser.runtime.sendMessage({ method: "downloads.cancelAll" });
	await refresh();
};
let paused = false;
pauseButton.onclick = async () => {
	await browser.runtime.sendMessage({ method: paused ? "downloads.resume" : "downloads.pause" });
	await refresh();
};
addUrlsButton.onclick = () => window.open("batch-save-urls.html", "sf-add-urls");
viewArchiveButton.onclick = () => window.open("archive.html", "sf-archive");
if (location.href.endsWith("#side-panel")) {
	document.documentElement.classList.add("side-panel");
}
let URLDisplayed = true;
document.getElementById("URLTitleLabel").onclick = () => {
	URLDisplayed = !URLDisplayed;
	refresh(true);
};
let previousState;
setInterval(refresh, 1000);
refresh();

function resetTable() {
	resultsTable.innerHTML = "";
	waitingLabels.clear();
}

function updateTable(results) {
	if (results.length) {
		results.sort((taskInfo1, taskInfo2) => taskInfo1.index - taskInfo2.index);
		results.forEach((taskInfo) => {
			const row = document.createElement("div");
			const cellURL = document.createElement("span");
			const cellStatus = document.createElement("span");
			const cellCancel = document.createElement("span");
			const buttonCancel = document.createElement("button");
			row.className = "result-row";
			if (URLDisplayed) {
				cellURL.textContent = taskInfo.url;
				cellURL.dir = "ltr";
			} else {
				cellURL.textContent = taskInfo.title;
				cellURL.dir = "auto";
			}
			cellURL.className = "result-url-title";
			cellURL.onclick = () => selectTab(taskInfo.tabId);
			if (taskInfo.cancelled) {
				cellStatus.textContent = statusText.cancelling;
			} else {
				if (taskInfo.waiting) {
					const waitingLabel = document.createElement("div");
					const buttonContinue = document.createElement("button");
					buttonContinue.textContent = continueText;
					buttonContinue.onclick = () => continueSave(taskInfo.id);
					cellStatus.append(waitingLabel, buttonContinue);
					waitingLabels.set(taskInfo.id, waitingLabel);
				} else {
					cellStatus.textContent = statusText[taskInfo.status];
				}
				buttonCancel.textContent = "×";
				buttonCancel.onclick = () => cancel(taskInfo.id);
				cellCancel.appendChild(buttonCancel);
			}
			cellStatus.className = "result-status";
			cellCancel.className = "result-cancel";
			row.appendChild(cellURL);
			row.appendChild(cellStatus);
			row.appendChild(cellCancel);
			resultsTable.appendChild(row);
		});
	}
}

async function cancel(taskId) {
	await browser.runtime.sendMessage({ method: "downloads.cancel", taskId });
	await refresh();
}

async function continueSave(taskId) {
	await browser.runtime.sendMessage({ method: "downloads.continue", taskId });
	await refresh();
}

function updateWaitingLabels(waitingDates) {
	waitingLabels.forEach((waitingLabel, taskId) => {
		waitingLabel.textContent = statusText.waiting + " (" + Math.floor((Date.now() - waitingDates.get(taskId)) / 1000) + " s)";
	});
}

async function selectTab(tabId) {
	await browser.runtime.sendMessage({ method: "tabs.activate", tabId });
	await refresh();
}

async function refresh(force) {
	const tasksInfo = await browser.runtime.sendMessage({ method: "downloads.getInfo" });
	const waitingDates = new Map(tasksInfo.tasks.map(({ id, waitingDate }) => [id, waitingDate]));
	const results = tasksInfo.tasks.map(({ waitingDate, ...taskInfo }) => ({ ...taskInfo, waiting: Date.now() - waitingDate >= WAITING_DELAY }));
	const currentState = JSON.stringify(results);
	paused = tasksInfo.paused;
	pauseButton.textContent = paused ? resumeText : pauseText;
	pauseButton.disabled = !results.length;
	progressLabel.textContent = results.length ? tasksInfo.endedTasksCount + " / " + (tasksInfo.endedTasksCount + results.length) : "";
	if (previousState != currentState || force) {
		previousState = currentState;
		resetTable();
		if (URLDisplayed) {
			URLLabel.className = "";
			titleLabel.className = "unselected";
		} else {
			URLLabel.className = "unselected";
			titleLabel.className = "";
		}
		updateTable(results);
		if (!results.length) {
			const row = document.createElement("div");
			row.className = "result-row";
			const cell = document.createElement("span");
			cell.colSpan = 3;
			cell.className = "no-result";
			cell.textContent = noPendingsText;
			row.appendChild(cell);
			resultsTable.appendChild(row);
		}
	}
	updateWaitingLabels(waitingDates);
	cancelAllButton.disabled = !results.length;
}