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

/* global browser, document, navigator, getComputedStyle, Image, OffscreenCanvas, createImageBitmap, btoa */

const singlefile = globalThis.singlefile;

const CLOSE_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABhmlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AYht+mSlUqHewg4hChOogFURFHqWIRLJS2QqsOJpf+CE0akhQXR8G14ODPYtXBxVlXB1dBEPwBcXNzUnSREr9LCi1ivOO4h/e+9+XuO0Col5lqdowDqmYZqXhMzOZWxMAruhGiOYohiZl6Ir2Qgef4uoeP73dRnuVd9+foVfImA3wi8SzTDYt4nXh609I57xOHWUlSiM+Jxwy6IPEj12WX3zgXHRZ4ZtjIpOaIw8RisY3lNmYlQyWeIo4oqkb5QtZlhfMWZ7VcZc178hcG89pymuu0BhHHIhJIQoSMKjZQhoUo7RopJlJ0HvPwDzj+JLlkcm2AkWMeFaiQHD/4H/zurVmYnHCTgjGg88W2P4aBwC7QqNn297FtN04A/zNwpbX8lTow80l6raVFjoDQNnBx3dLkPeByB+h/0iVDciQ/LaFQAN7P6JtyQN8t0LPq9q15jtMHIEO9WroBDg6BkSJlr3m8u6u9b//WNPv3A6mTcr3f/E/sAAAABmJLR0QAigCKAIrj2uckAAAACXBIWXMAAC4jAAAuIwF4pT92AAAAB3RJTUUH5QkPDysvCdPVuwAAABl0RVh0Q29tbWVudABDcmVhdGVkIHdpdGggR0lNUFeBDhcAAAELSURBVHja7ZpLFsIwDAPj3v/OsGHDe1BIa8tKO7Mnlkw+dpoxAAAAAGCfx4ur6Yx/B337UUS4mp/VuWUEcjSfOgO+BXCZCWe0hSqQo/npBLglIUNLdAV2MH84Ad1JyIwdLkK6YoabIHWscBWmihHuAqvHtv+XqmdXOK9TxdKy3axUm2vZkXXGgPJksTuz1bVFeeU2Y6ijsLIpXbtKa1kDs2ews69o7+A+ihJ2lvI+/lcS1G21zUVG18XKNm4OS4BNkGOQQohSmGaIdpgLESvzyiRwKepsXjE2H0ZWMF8Zi4+jK5mviM0DiRXNZ2rhkdTK5jO0xermz2o8dCnq+FS2XNNVH0sDAAAA3JYnre9cH8BZmhEAAAAASUVORK5CYII=";

const SINGLE_FILE_UI_ELEMENT_CLASS = singlefile.helper.SINGLE_FILE_UI_ELEMENT_CLASS;
const ERROR_BAR_TAGNAME = "singlefile-error-bar";
const OPEN_FILE_BAR_TAGNAME = "singlefile-open-file-bar";
const SHARE_PAGE_BAR_TAGNAME = "singlefile-share-page-bar";
const PENDING_RESOURCES_BAR_TAGNAME = "singlefile-pending-resources-bar";
let EMBEDDED_IMAGE_BUTTON_MESSAGE, SHARE_PAGE_BUTTON_MESSAGE, SHARE_SELECTION_BUTTON_MESSAGE, ERROR_TITLE_MESSAGE, COPY_DETAILS_BUTTON_MESSAGE;

const CSS_PROPERTIES = new Set(Array.from(getComputedStyle(document.documentElement)));
let UI_DIRECTION = "ltr";
let backdropStyleElement;
try {
	UI_DIRECTION = browser.i18n.getMessage("@@bidi_dir");
	// eslint-disable-next-line no-unused-vars
} catch (error) {
	// ignored
}

export {
	setLabels,
	openFile,
	getOpenFileBar,
	getSharePageBar,
	getPendingResourcesBar,
	onError
};

function setLabels(labels) {
	({ EMBEDDED_IMAGE_BUTTON_MESSAGE, SHARE_PAGE_BUTTON_MESSAGE, SHARE_SELECTION_BUTTON_MESSAGE, ERROR_TITLE_MESSAGE, COPY_DETAILS_BUTTON_MESSAGE } = labels);
}

function onError(message, link, details) {
	console.error("SingleFile", details || message, link); // eslint-disable-line no-console
	const barElement = document.querySelector(ERROR_BAR_TAGNAME);
	if (barElement) {
		barElement.remove();
	}
	displayBar(ERROR_BAR_TAGNAME, ERROR_TITLE_MESSAGE + message, { link, details });
}

function getOpenFileBar() {
	let resolvePromise;
	return {
		display: async function () {
			return new Promise(resolve => {
				resolvePromise = resolve;
				displayBar(OPEN_FILE_BAR_TAGNAME, "", { buttonLabel: EMBEDDED_IMAGE_BUTTON_MESSAGE, buttonOnclick: resolve });
			});
		},
		hide: function () {
			const barElement = document.querySelector(OPEN_FILE_BAR_TAGNAME);
			if (barElement) {
				barElement.remove();
			}
		},
		cancel: function () {
			this.hide();
			if (resolvePromise) {
				resolvePromise(true);
			}
		}
	};
}

function getSharePageBar() {
	let resolvePromise;
	return {
		display: async function (selectedContent) {
			return new Promise(resolve => {
				resolvePromise = resolve;
				displayBar(SHARE_PAGE_BAR_TAGNAME, "", {
					buttonLabel: selectedContent ? SHARE_SELECTION_BUTTON_MESSAGE : SHARE_PAGE_BUTTON_MESSAGE,
					buttonOnclick: resolve
				});
				const barElement = document.querySelector(SHARE_PAGE_BAR_TAGNAME);
				if (barElement) {
					barElement.shadowRoot.querySelector("button").focus({ preventScroll: true });
				}
			});
		},
		hide: function () {
			const barElement = document.querySelector(SHARE_PAGE_BAR_TAGNAME);
			if (barElement) {
				barElement.remove();
			}
		},
		cancel: function () {
			this.hide();
			if (resolvePromise) {
				resolvePromise(true);
			}
		}
	};
}

function getPendingResourcesBar({ message, buttonLabel }) {
	return {
		display: function () {
			return new Promise(resolve => displayBar(PENDING_RESOURCES_BAR_TAGNAME, message, { buttonLabel, buttonOnclick: resolve }));
		},
		hide: function () {
			const barElement = document.querySelector(PENDING_RESOURCES_BAR_TAGNAME);
			if (barElement) {
				barElement.remove();
			}
		}
	};
}

function openFile({ accept } = { accept: "image/*" }) {
	const inputElement = document.createElement("input");
	inputElement.type = "file";
	inputElement.accept = accept;
	inputElement.click();
	return new Promise(resolve => {
		inputElement.addEventListener("change", async event => {
			if (event.target.files.length) {
				const file = event.target.files[0];
				try {
					if (file.type == "image/png") {
						resolve(new Uint8Array(await getArrayBuffer(file)));
					} else {
						const dataURI = await getDataURI(file);
						const imageBitmap = await createImageBitmap(file);
						const image = new Image();
						image.src = dataURI;
						await new Promise((resolve, reject) => {
							image.addEventListener("load", resolve, false);
							image.addEventListener("error", reject, false);
						});
						const canvas = new OffscreenCanvas(image.width, image.height);
						const context = canvas.getContext("2d");
						context.drawImage(imageBitmap, 0, 0);
						const blob = await canvas.convertToBlob({ type: "image/png" });
						resolve(new Uint8Array(await getArrayBuffer(blob)));
					}
				} catch {
					resolve();
				}
			} else {
				resolve();
			}
		});
		inputElement.addEventListener("cancel", () => resolve());
	});
}

async function getDataURI(blob) {
	if (globalThis.FileReader) {
		const fileReader = new globalThis.FileReader();
		fileReader.readAsDataURL(blob);
		return new Promise((resolve, reject) => {
			fileReader.addEventListener("load", () => resolve(fileReader.result), false);
			fileReader.addEventListener("error", reject, false);
		});
	} else {
		const bytes = new Uint8Array(await blob.arrayBuffer());
		let content = "";
		for (let offset = 0; offset < bytes.length; offset += 8192) {
			content += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
		}
		return "data:" + (blob.type || "application/octet-stream") + ";base64," + btoa(content);
	}
}

function getArrayBuffer(blob) {
	if (globalThis.FileReader) {
		const fileReader = new globalThis.FileReader();
		fileReader.readAsArrayBuffer(blob);
		return new Promise((resolve, reject) => {
			fileReader.addEventListener("load", () => resolve(fileReader.result), false);
			fileReader.addEventListener("error", reject, false);
		});
	} else {
		return blob.arrayBuffer();
	}
}

function displayBar(tagName, message, { link, details, buttonLabel, buttonOnclick } = {}) {
	try {
		const barElement = document.querySelector(tagName);
		if (!barElement) {
			const barElement = createElement(tagName);
			const shadowRoot = barElement.attachShadow({ mode: "open" });
			const styleElement = document.createElement("style");
			styleElement.textContent = `
				.container {
					background-color: #ff6c00;
					color: white;
					display: flex;
					position: fixed;
					top: 0px;
					left: 0px;
					right: 0px;
					height: auto;
					width: auto;
					min-height: 24px;
					min-width: 24px;					
					z-index: 2147483647;
					margin: 0;
					padding: 2px;
					font-family: Arial;
				}
				.singlefile-open-file-bar.container, .singlefile-share-page-bar.container, .singlefile-pending-resources-bar.container {
					background-color: gainsboro;
					border-block-end: gray 1px solid;
				}
				.singlefile-pending-resources-bar.container {
					color: #1c1b22;
				}
				.text {
					flex: 1;
					display: flex;
					flex-wrap: wrap;
					align-items: center;
					gap: 4px 8px;
					padding-top: 4px;
					padding-bottom: 4px;
					padding-left: 8px;					
				}
				button {
					background-color: grey;
					color: white;
					border: 1px solid darkgrey;
					padding: 3px;
					padding-left: 8px;
					padding-right: 8px;
					border-radius: 4px;
					cursor: pointer;
				}
				.close-button {
					opacity: .7;
					padding-left: 8px;
					padding-right: 8px;
					cursor: pointer;
					transition: opacity 250ms;
					height: 16px;
					font-size: 13px;
					align-self: center;
				}
				.singlefile-open-file-bar button, .singlefile-share-page-bar button, .singlefile-pending-resources-bar button{
					background-color: dimgrey;
				}
				.details-button {
					background-color: white;
					color: #d35400;
					border: 1px solid white;
					font-weight: bold;
				}
				.details-button:hover {
					background-color: #ffe8d6;
				}
				.singlefile-open-file-bar .close-button, .singlefile-share-page-bar .close-button, .singlefile-pending-resources-bar .close-button{
					filter: invert(1);
				}
				@media (prefers-color-scheme: dark) {
					.singlefile-open-file-bar.container, .singlefile-share-page-bar.container, .singlefile-pending-resources-bar.container {
						background-color: #1c1b22;
						border-block-end: #4a4a55 1px solid;
					}
					.singlefile-pending-resources-bar.container {
						color: white;
					}
					.singlefile-open-file-bar a, .singlefile-share-page-bar a {
						color: #8ab4f8;
					}
					.singlefile-open-file-bar .close-button, .singlefile-share-page-bar .close-button, .singlefile-pending-resources-bar .close-button {
						filter: none;
					}
				}
				a {
					color: #303036;
				}
				.close-button:hover {
					opacity: 1;
				}
			`;
			shadowRoot.appendChild(styleElement);
			const containerElement = document.createElement("div");
			containerElement.classList.add(tagName);
			containerElement.classList.add("container");
			const textElement = document.createElement("span");
			textElement.classList.add("text");
			const content = message.split("__DOC_LINK__");
			if (message) {
				const messageElement = document.createElement("span");
				messageElement.textContent = content[0];
				if (link && content.length == 2) {
					const linkElement = document.createElement("a");
					linkElement.textContent = link;
					linkElement.href = link;
					linkElement.target = "_blank";
					messageElement.appendChild(linkElement);
					messageElement.appendChild(document.createTextNode(content[1]));
				}
				textElement.appendChild(messageElement);
			}
			if (buttonLabel && buttonOnclick) {
				const buttonElement = document.createElement("button");
				buttonElement.textContent = buttonLabel;
				buttonElement.onclick = () => buttonOnclick();
				textElement.appendChild(buttonElement);
			}
			if (details) {
				const buttonElement = document.createElement("button");
				buttonElement.classList.add("details-button");
				buttonElement.textContent = COPY_DETAILS_BUTTON_MESSAGE;
				buttonElement.onclick = async () => {
					await copyText(details, shadowRoot);
					buttonElement.textContent = COPY_DETAILS_BUTTON_MESSAGE + " ✓";
				};
				textElement.appendChild(buttonElement);
			}
			containerElement.appendChild(textElement);
			const closeElement = document.createElement("img");
			closeElement.classList.add("close-button");
			containerElement.appendChild(closeElement);
			shadowRoot.appendChild(containerElement);
			closeElement.src = CLOSE_ICON;
			closeElement.onclick = event => {
				if (event.button === 0) {
					if (buttonOnclick) {
						buttonOnclick(true);
					}
					barElement.remove();
				}
			};
			document.documentElement.appendChild(barElement);
			showInTopLayer(barElement);
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// iignored
	}
}

function showInTopLayer(element) {
	if (element.showPopover) {
		try {
			if (!backdropStyleElement) {
				backdropStyleElement = document.createElement("style");
				backdropStyleElement.className = SINGLE_FILE_UI_ELEMENT_CLASS;
				backdropStyleElement.textContent = `
					.${SINGLE_FILE_UI_ELEMENT_CLASS}::backdrop { background: transparent !important; backdrop-filter: none !important; }
					.${SINGLE_FILE_UI_ELEMENT_CLASS}::before, .${SINGLE_FILE_UI_ELEMENT_CLASS}::after { content: none !important; }
				`;
			}
			if (!backdropStyleElement.isConnected) {
				document.documentElement.appendChild(backdropStyleElement);
			}
			element.setAttribute("popover", "manual");
			element.style.setProperty("position", "fixed", "important");
			element.style.setProperty("top", "0", "important");
			element.style.setProperty("left", "0", "important");
			element.showPopover();
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			element.removeAttribute("popover");
		}
	}
}

async function copyText(text, shadowRoot) {
	try {
		await navigator.clipboard.writeText(text);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		const textareaElement = document.createElement("textarea");
		textareaElement.value = text;
		textareaElement.style.setProperty("position", "fixed");
		textareaElement.style.setProperty("opacity", "0");
		shadowRoot.appendChild(textareaElement);
		textareaElement.select();
		document.execCommand("copy");
		textareaElement.remove();
	}
}

function createElement(tagName, parentElement) {
	const element = document.createElement(tagName);
	element.className = SINGLE_FILE_UI_ELEMENT_CLASS;
	if (parentElement) {
		parentElement.appendChild(element);
	}
	CSS_PROPERTIES.forEach(property => element.style.setProperty(property, "initial", "important"));
	element.style.setProperty("direction", UI_DIRECTION, "important");
	return element;
}