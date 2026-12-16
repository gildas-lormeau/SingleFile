/* global browser, document, fetch, window */

import { NORMANDY_BACKEND_URL } from "virtual:normandy-env";

const OTHER_ITEM_VALUE = "__other__";

const loginForm = document.getElementById("loginForm");
const usernameInput = document.getElementById("usernameInput");
const passwordInput = document.getElementById("passwordInput");
const loginButton = document.getElementById("loginButton");
const saveForm = document.getElementById("saveForm");
const clientSelect = document.getElementById("clientSelect");
const itemSelect = document.getElementById("itemSelect");
const customItemFields = document.getElementById("customItemFields");
const customItemInput = document.getElementById("customItemInput");
const saveButton = document.getElementById("saveButton");
const status = document.getElementById("status");

let auth;
let apiUrl;
let savedSelection;
let clientOptions = [];
let itemLoadVersion = 0;

loginForm.addEventListener("submit", login);
saveForm.addEventListener("submit", savePage);
clientSelect.addEventListener("change", clientChanged);
itemSelect.addEventListener("change", itemChanged);
customItemInput.addEventListener("input", refreshSaveButton);

initialize();

async function initialize() {
	apiUrl = NORMANDY_BACKEND_URL;
	const stored = await browser.storage.local.get(["nbClipperAuth", "nbClipperPopupSelection"]);
	auth = stored.nbClipperAuth;
	savedSelection = stored.nbClipperPopupSelection;
	if (auth && isCurrentJwt(auth.token)) {
		await showSaveForm();
	} else {
		if (auth) {
			await browser.storage.local.remove("nbClipperAuth");
		}
		showLoginForm();
	}
}

function showLoginForm(message) {
	auth = null;
	saveForm.hidden = true;
	loginForm.hidden = false;
	setStatus(message || "Log in with your Normandy account.");
	usernameInput.focus();
}

async function showSaveForm() {
	loginForm.hidden = true;
	saveForm.hidden = false;
	setStatus("Loading clients...");
	setSelectMessage(clientSelect, "Loading clients...");
	setSelectMessage(itemSelect, "Select a client first");
	try {
		const clients = await fetchRoute("save-locations",
			["displayName", "name"],
			["projectId", "name"],
			"folders");
		clientOptions = clients;
		const previousFolder = savedSelection && (savedSelection.folderName || savedSelection.client);
		const previousClients = clients.filter(client => client.name == previousFolder);
		const previousProject = savedSelection && savedSelection.projectId ||
			(previousClients.length == 1 ? previousClients[0].value : undefined);
		fillSelect(clientSelect, clients, "Select a client", previousProject);
		setStatus("");
		if (clientSelect.value) {
			await loadItems(clientSelect.value, savedSelection &&
				(savedSelection.subFolderName || savedSelection.item));
		}
	} catch (error) {
		await handleRequestError(error, "Could not load clients.");
	}
}

async function login(event) {
	event.preventDefault();
	setLoginPending(true);
	setStatus("Logging in...");
	const username = usernameInput.value.trim();
	try {
		const response = await fetch(`${apiUrl}/auth/login`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				username,
				// Older Normandy deployments use the email property for the same field.
				email: username,
				password: passwordInput.value
			})
		});
		const body = await readResponse(response, "Login failed.");
		if (!body.token) {
			throw new Error("The backend did not return a login token.");
		}
		if (!isCurrentJwt(body.token)) {
			throw new Error("The backend returned an invalid or expired login token.");
		}
		auth = {
			token: body.token,
			username: body.username || username,
			email: body.email || username
		};
		const stored = await browser.storage.local.get("nbClipperAuth");
		if (stored.nbClipperAuth &&
			(stored.nbClipperAuth.username || stored.nbClipperAuth.email) != (auth.username || auth.email)) {
			await browser.storage.local.remove(["nbClipperSaveLocation", "nbClipperPopupSelection"]);
			savedSelection = null;
		}
		await browser.storage.local.set({ nbClipperAuth: auth });
		passwordInput.value = "";
		await showSaveForm();
	} catch (error) {
		setStatus(error.message || "Could not log in.", true);
	} finally {
		setLoginPending(false);
	}
}

async function clientChanged() {
	const client = clientSelect.value;
	itemLoadVersion++;
	saveButton.disabled = true;
	hideCustomItemInput();
	if (!client) {
		setSelectMessage(itemSelect, "Select a client first");
		return;
	}
	await loadItems(client);
}

async function loadItems(client, selectedItem) {
	const loadVersion = ++itemLoadVersion;
	const selectedClient = clientOptions.find(option => option.value == client);
	saveButton.disabled = true;
	hideCustomItemInput();
	if (!selectedClient || !selectedClient.projectId) {
		setSelectMessage(itemSelect, "Select a project first");
		setStatus("Choose a job-specific client entry to load its allowance worksheet items.");
		return;
	}
	console.info("[NB Clipper] Loading allowance worksheet items", { projectId: selectedClient.projectId }); // eslint-disable-line no-console
	setSelectMessage(itemSelect, "Loading items...");
	setStatus("Loading items...");
	try {
		const route = `subfolders?projectId=${encodeURIComponent(selectedClient.projectId)}&folderName=${encodeURIComponent(selectedClient.name)}`;
		const items = await fetchRoute(route,
			["subFolderName", "displayName", "name"],
			["subFolderName", "_id"],
			"items");
		if (loadVersion != itemLoadVersion) return;
		console.info("[NB Clipper] Allowance worksheet items loaded", { projectId: selectedClient.projectId, itemCount: items.length }); // eslint-disable-line no-console
		fillSelect(itemSelect, items, "Select an item", selectedItem);
		itemSelect.add(new Option("Other", OTHER_ITEM_VALUE));
		itemSelect.disabled = false;
		if (selectedItem && !items.some(item => item.value == selectedItem)) {
			itemSelect.value = OTHER_ITEM_VALUE;
			customItemInput.value = selectedItem;
		}
		itemChanged();
		setStatus(items.length ? "" : "No saved allowance worksheet items for this project. Add items to its worksheet or choose Other.");
	} catch (error) {
		if (loadVersion != itemLoadVersion) return;
		console.error("[NB Clipper] Could not load allowance worksheet items", { projectId: selectedClient.projectId, message: error.message }); // eslint-disable-line no-console
		await handleRequestError(error, "Could not load items.");
	}
}

async function fetchRoute(route, labelKeys, valueKeys, collectionKey) {
	const response = await fetch(`${apiUrl}/nb-clipper/${route}`, {
		method: "GET",
		headers: {
			Authorization: `Bearer ${auth.token}`
		}
	});
	const responseBody = await readResponse(response, `Request to ${route} failed.`);
	return normalizeOptions(responseBody[collectionKey] || [], labelKeys, valueKeys);
}

async function readResponse(response, fallbackMessage) {
	const text = await response.text();
	let body;
	try {
		body = text ? JSON.parse(text) : {};
	} catch {
		body = {};
	}
	if (!response.ok) {
		const error = new Error(body.message || `${fallbackMessage} (HTTP ${response.status})`);
		error.status = response.status;
		throw error;
	}
	return body;
}

function normalizeOptions(values, labelKeys, valueKeys) {
	if (!Array.isArray(values)) {
		return [];
	}
	return values.map(value => {
		if (typeof value == "string") {
			return { label: value, value };
		}
		const labelKey = labelKeys.find(key => value && value[key]);
		const valueKey = valueKeys.find(key => value && value[key]);
		return labelKey && valueKey ? {
			...value,
			label: String(value[labelKey]),
			value: String(value[valueKey])
		} : null;
	}).filter(Boolean);
}

function fillSelect(select, options, placeholder, selectedValue) {
	select.replaceChildren(new Option(placeholder, ""));
	for (const option of options) {
		select.add(new Option(option.label, option.value));
	}
	select.disabled = !options.length;
	if (options.some(option => option.value == selectedValue)) {
		select.value = selectedValue;
	}
}

function setSelectMessage(select, message) {
	select.replaceChildren(new Option(message, ""));
	select.disabled = true;
}

function itemChanged() {
	const customItemSelected = itemSelect.value == OTHER_ITEM_VALUE;
	customItemFields.hidden = !customItemSelected;
	customItemInput.required = customItemSelected;
	if (customItemSelected) {
		customItemInput.focus();
	} else {
		customItemInput.value = "";
	}
	refreshSaveButton();
}

function hideCustomItemInput() {
	customItemFields.hidden = true;
	customItemInput.required = false;
	customItemInput.value = "";
}

function refreshSaveButton() {
	const itemName = itemSelect.value == OTHER_ITEM_VALUE ?
		customItemInput.value.trim() : itemSelect.value;
	saveButton.disabled = !clientSelect.value || itemSelect.disabled || !itemName;
}

async function savePage(event) {
	event.preventDefault();
	setSavePending(true);
	setStatus("Starting save...");
	try {
		const itemName = itemSelect.value == OTHER_ITEM_VALUE ?
			customItemInput.value.trim() : itemSelect.value;
		const selectedClient = clientOptions.find(option => option.value == clientSelect.value);
		if (!selectedClient || !selectedClient.projectId || !itemName) {
			throw new Error("Select both a project and an item.");
		}
		const selection = {
			projectId: selectedClient.projectId,
			folderName: selectedClient.name,
			subFolderName: itemName
		};
		await browser.storage.local.set({ nbClipperPopupSelection: selection });
		const response = await browser.runtime.sendMessage({
			method: "ui.nbClipperPopup.save",
			selection
		});
		if (!response || !response.started) {
			throw new Error(response && response.error || "Could not start the save.");
		}
		window.close();
	} catch (error) {
		setStatus(error.message || "Could not start the save.", true);
		setSavePending(false);
	}
}

async function handleRequestError(error, fallbackMessage) {
	if (error.status == 401 || error.status == 403) {
		await browser.storage.local.remove("nbClipperAuth");
		showLoginForm("Your session expired. Please log in again.");
		return;
	}
	setStatus(error.message || fallbackMessage, true);
}

function setLoginPending(pending) {
	usernameInput.disabled = pending;
	passwordInput.disabled = pending;
	loginButton.disabled = pending;
}

function setSavePending(pending) {
	clientSelect.disabled = pending;
	itemSelect.disabled = pending;
	customItemInput.disabled = pending;
	saveButton.disabled = pending;
	if (!pending) {
		refreshSaveButton();
	}
}

function setStatus(message, error) {
	status.textContent = message;
	status.className = error ? "error" : "";
}

function isCurrentJwt(token) {
	if (typeof token != "string") {
		return false;
	}
	const parts = token.split(".");
	if (parts.length != 3) {
		return false;
	}
	try {
		const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
		const payload = JSON.parse(window.atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
		return typeof payload.exp == "number" && payload.exp > Math.floor(Date.now() / 1000);
	} catch {
		return false;
	}
}
