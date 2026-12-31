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

/* global browser, document, prompt, getComputedStyle, addEventListener, removeEventListener, requestAnimationFrame, setTimeout, getSelection, Node, NodeFilter, URL */

const singlefile = globalThis.singlefile;

const SELECTED_CONTENT_ATTRIBUTE_NAME = singlefile.helper.SELECTED_CONTENT_ATTRIBUTE_NAME;
const SELECTED_TEXT_ATTRIBUTE_NAME = singlefile.helper.SELECTED_TEXT_ATTRIBUTE_NAME;

const MASK_TAGNAME = "singlefile-mask";
const MASK_CONTENT_CLASSNAME = "singlefile-mask-content";
const CANCEL_BUTTON_CLASSNAME = "singlefile-cancel-button";
const PROGRESSBAR_CLASSNAME = "singlefile-progress-bar";
const PROGRESSBAR_CONTENT_CLASSNAME = "singlefile-progress-bar-content";
const SELECTION_ZONE_TAGNAME = "single-file-selection-zone";
const LOGS_WINDOW_TAGNAME = "singlefile-logs-window";
const PROMPT_TAGNAME = "singlefile-prompt";
const LOGS_CLASSNAME = "singlefile-logs";
const LOGS_LINE_CLASSNAME = "singlefile-logs-line";
const LOGS_LINE_TEXT_ELEMENT_CLASSNAME = "singlefile-logs-line-text";
const LOGS_LINE_STATUS_ELEMENT_CLASSNAME = "singlefile-logs-line-icon";
const LOGS_LINE_STATUS_DONE_CLASSNAME = "singlefile-logs-line-icon-done";
const SINGLE_FILE_UI_ELEMENT_CLASS = singlefile.helper.SINGLE_FILE_UI_ELEMENT_CLASS;
const SELECT_PX_THRESHOLD = 8;
const REPLACED_ELEMENTS_SELECTOR = "img, picture, video, audio, canvas, svg, iframe, object, embed, input, textarea, select, button, hr";
const TEXT_FIELD_TAG_NAMES = ["INPUT", "TEXTAREA"];
const CSS_PROPERTIES = new Set(Array.from(getComputedStyle(document.documentElement)));
const UI_DIRECTION = getMessage("@@bidi_dir", "ltr");
const LOG_PANEL_WIDTH = getMessage("logPanelWidth", "122");
const LOG_PANEL_DEFERRED_CONTENT_MESSAGE = getMessage("logPanelDeferredContent", "Deferred content");
const LOG_PANEL_FRAME_CONTENTS_MESSAGE = getMessage("logPanelFrameContents", "Frame contents");
const LOG_PANEL_EMBEDDED_IMAGE_MESSAGE = getMessage("logPanelEmbeddedImage", "Embedded image");
const LOG_PANEL_STEP_MESSAGE = getMessage("logPanelStep", "Step");
const MASK_CANCEL_BUTTON_MESSAGE = getMessage("maskCancelButton", "Cancel (Esc)");
const PROMPT_OK_BUTTON_MESSAGE = getMessage("buttonOKBadge", "OK");
const INFOBAR_PROMPT_MESSAGE = getMessage("editorEditInfobar", "Edit the infobar message");

function getMessage(messageName, defaultMessage) {
	try {
		return browser.i18n.getMessage(messageName) || defaultMessage;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return defaultMessage;
	}
}

const markedElements = new Set();
const selectedTextNodes = new Set();

let selectedAreaElement, logsWindowElement, backdropStyleElement, progressBarWidthRatio = 1;
createLogsWindowElement();

export {
	getSelectedLinks,
	markSelection,
	unmarkSelection,
	promptMessage as prompt,
	promptInfobarContent,
	setVisible,
	onStartPage,
	onEndPage,
	onLoadResource,
	onInsertingEmbeddedImage,
	onInsertEmbeddedImage,
	onLoadingDeferResources,
	onLoadDeferResources,
	onLoadingFrames,
	onLoadFrames,
	onStartStage,
	onEndStage,
	onPageLoading,
	onLoadPage
};

function promptMessage(message, defaultValue) {
	return prompt(message, defaultValue);
}

async function promptInfobarContent(defaultValue = "") {
	const promptElements = openPromptDialog(INFOBAR_PROMPT_MESSAGE, defaultValue.replace(/\\n/g, "\n"));
	if (promptElements) {
		const bootstrap = globalThis.singlefileBootstrap;
		const cancelSave = bootstrap && bootstrap.cancelSave;
		setCancelSaveShortcut(null);
		try {
			return await getPromptResult(promptElements);
		} finally {
			promptElements.hostElement.remove();
			setCancelSaveShortcut(cancelSave);
		}
	} else {
		return prompt(INFOBAR_PROMPT_MESSAGE, defaultValue);
	}
}

function getViewportInfo() {
	const viewport = globalThis.visualViewport;
	if (viewport && viewport.scale > 0) {
		const probeElement = createElement("div", document.documentElement);
		["position:fixed", "top:0", "left:0", "width:100%", "height:100%", "visibility:hidden", "pointer-events:none"].forEach(declaration => {
			const [property, value] = declaration.split(":");
			probeElement.style.setProperty(property, value, "important");
		});
		const { width, height } = probeElement.getBoundingClientRect();
		probeElement.remove();
		const zoom = viewport.scale < 1 ? 1 / viewport.scale : 1;
		return {
			zoom,
			top: viewport.offsetTop / zoom,
			left: viewport.offsetLeft / zoom,
			bottom: Math.max(0, height - viewport.offsetTop - viewport.height) / zoom,
			right: Math.max(0, width - viewport.offsetLeft - viewport.width) / zoom,
			maxWidth: (viewport.width * .9 / zoom) + "px",
			maxHeight: (viewport.height * .9 / zoom) + "px",
			widthRatio: Math.min(1, viewport.width / width) || 1
		};
	} else {
		return { zoom: 1, top: 0, left: 0, bottom: 0, right: 0, maxWidth: "90vw", maxHeight: "90vh", widthRatio: 1 };
	}
}

function openPromptDialog(message, defaultValue) {
	const dialogElement = document.createElement("dialog");
	if (dialogElement.showModal) {
		const hostElement = createElement(PROMPT_TAGNAME, document.documentElement);
		try {
			const shadowRoot = hostElement.attachShadow({ mode: "closed" });
			const styleElement = document.createElement("style");
			const viewportInfo = getViewportInfo();
			styleElement.textContent = `
				dialog {
					zoom: ${viewportInfo.zoom};
					box-sizing: border-box;
					inset: ${viewportInfo.top}px ${viewportInfo.right}px ${viewportInfo.bottom}px ${viewportInfo.left}px;
					width: 480px;
					max-width: ${viewportInfo.maxWidth};
					max-height: ${viewportInfo.maxHeight};
					margin: auto;
					padding: 16px;
					border: 1px solid rgba(0, 0, 0, .3);
					border-radius: 4px;
					background-color: white;
					color: black;
					font-family: arial, sans-serif;
					font-size: 13px;
					line-height: normal;
					text-align: start;
				}
				dialog::backdrop {
					background-color: rgba(0, 0, 0, .15);
				}
				label {
					display: block;
				}
				textarea {
					display: block;
					box-sizing: border-box;
					width: 100%;
					height: 160px;
					margin: 8px 0 0;
					padding: 6px;
					border: 1px solid rgba(0, 0, 0, .3);
					border-radius: 4px;
					background-color: white;
					color: black;
					font: inherit;
					resize: vertical;
				}
				@media (pointer: coarse) {
					textarea {
						font-size: 16px;
					}
				}
				div {
					display: flex;
					justify-content: flex-end;
					gap: 8px;
					margin-top: 12px;
				}
				button {
					margin: 0;
					padding: 6px 12px;
					border: 1px solid rgba(0, 0, 0, .3);
					border-radius: 4px;
					background-color: white;
					color: black;
					font: inherit;
					cursor: pointer;
				}
				@media (prefers-color-scheme: dark) {
					dialog, textarea, button {
						border-color: rgba(238, 238, 238, .3);
						background-color: #1c1b22;
						color: #eeeeee;
					}
				}
			`;
			const labelElement = document.createElement("label");
			const textareaElement = document.createElement("textarea");
			const buttonsElement = document.createElement("div");
			const cancelButtonElement = document.createElement("button");
			const okButtonElement = document.createElement("button");
			labelElement.textContent = message;
			textareaElement.value = defaultValue;
			cancelButtonElement.type = okButtonElement.type = "button";
			cancelButtonElement.textContent = MASK_CANCEL_BUTTON_MESSAGE;
			okButtonElement.textContent = PROMPT_OK_BUTTON_MESSAGE;
			labelElement.appendChild(textareaElement);
			buttonsElement.appendChild(cancelButtonElement);
			buttonsElement.appendChild(okButtonElement);
			dialogElement.appendChild(labelElement);
			dialogElement.appendChild(buttonsElement);
			shadowRoot.appendChild(styleElement);
			shadowRoot.appendChild(dialogElement);
			dialogElement.showModal();
			textareaElement.focus();
			textareaElement.setSelectionRange(defaultValue.length, defaultValue.length);
			return { hostElement, dialogElement, textareaElement, cancelButtonElement, okButtonElement };
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			hostElement.remove();
		}
	}
}

function getPromptResult({ dialogElement, textareaElement, cancelButtonElement, okButtonElement }) {
	return new Promise(resolve => {
		okButtonElement.onclick = () => resolve(textareaElement.value);
		cancelButtonElement.onclick = () => resolve(null);
		dialogElement.oncancel = () => resolve(null);
		dialogElement.onfocus = () => textareaElement.focus();
		dialogElement.onkeypress = dialogElement.onkeyup = event => event.stopPropagation();
		dialogElement.onkeydown = event => {
			event.stopPropagation();
			if (event.key == "Enter" && (event.ctrlKey || event.metaKey)) {
				event.preventDefault();
				resolve(textareaElement.value);
			}
		};
	});
}

function setVisible(visible) {
	const maskElement = document.querySelector(MASK_TAGNAME);
	if (maskElement) {
		maskElement.style.setProperty("display", visible ? "block" : "none", "important");
	}
	if (logsWindowElement) {
		logsWindowElement.style.setProperty("display", visible ? "block" : "none", "important");
	}
}

function onStartPage(options, cancelSave) {
	let maskElement = document.querySelector(MASK_TAGNAME);
	if (!maskElement) {
		if (options.shadowEnabled) {
			const maskElement = createMaskElement();
			if (options.progressBarEnabled) {
				createProgressBarElement(maskElement);
			}
			if (!options.silent) {
				createCancelButtonElement(maskElement, cancelSave);
			}
		}
		if (options.logsEnabled) {
			createLogsWindowElement();
			document.documentElement.appendChild(logsWindowElement);
			showInTopLayer(logsWindowElement);
		}
		if (!options.silent) {
			setCancelSaveShortcut(cancelSave);
		}
	}
}

function onEndPage() {
	setCancelSaveShortcut(null);
	const maskElement = document.querySelector(MASK_TAGNAME);
	if (maskElement) {
		maskElement.remove();
	}
	if (logsWindowElement) {
		logsWindowElement.remove();
	}
	if (backdropStyleElement) {
		backdropStyleElement.remove();
	}
	clearLogs();
}

function setCancelSaveShortcut(cancelSave) {
	const bootstrap = globalThis.singlefileBootstrap;
	if (bootstrap) {
		bootstrap.cancelSave = cancelSave;
	}
}

function onLoadResource(index, maxIndex, options) {
	if (options.shadowEnabled && options.progressBarEnabled) {
		updateProgressBar(index, maxIndex);
	}
}

function onLoadingDeferResources(options) {
	updateLog("load-deferred-content", LOG_PANEL_DEFERRED_CONTENT_MESSAGE, "…", options);
}

function onLoadDeferResources(options) {
	updateLog("load-deferred-content", LOG_PANEL_DEFERRED_CONTENT_MESSAGE, "✓", options);
}

function onInsertingEmbeddedImage(options) {
	updateLog("insert-embedded-image", LOG_PANEL_EMBEDDED_IMAGE_MESSAGE, "…", options);
}

function onInsertEmbeddedImage(options) {
	updateLog("insert-embedded-image", LOG_PANEL_EMBEDDED_IMAGE_MESSAGE, "✓", options);
}

function onLoadingFrames(options) {
	updateLog("load-frames", LOG_PANEL_FRAME_CONTENTS_MESSAGE, "…", options);
}

function onLoadFrames(options) {
	updateLog("load-frames", LOG_PANEL_FRAME_CONTENTS_MESSAGE, "✓", options);
}

function onStartStage(step, options) {
	updateLog("step-" + step, `${LOG_PANEL_STEP_MESSAGE} ${step + 1} / 3`, "…", options);
}

function onEndStage(step, options) {
	updateLog("step-" + step, `${LOG_PANEL_STEP_MESSAGE} ${step + 1} / 3`, "✓", options);
}

function onPageLoading() { }

function onLoadPage() { }

function getSelectedLinks() {
	let selectionFound;
	const links = [];
	const selectedRanges = getSelectedRanges();
	for (let indexRange = 0; indexRange < selectedRanges.length; indexRange++) {
		let range = selectedRanges[indexRange];
		if (range && range.commonAncestorContainer) {
			const startTextSelected = range.startContainer.nodeType != Node.TEXT_NODE || range.startOffset < range.startContainer.data.length;
			if (!range.collapsed && startTextSelected) {
				const startElement = range.startContainer.nodeType == Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
				const startLinkElement = startElement && startElement.closest("a");
				if (startLinkElement && startLinkElement.tagName == "A" && startLinkElement.href) {
					const url = new URL(startLinkElement.href);
					url.hash = "";
					links.push(url.href);
				}
			}
			const treeWalker = document.createTreeWalker(range.commonAncestorContainer);
			let rangeSelectionFound = false;
			let finished = false;
			while (!finished) {
				if (rangeSelectionFound || treeWalker.currentNode == range.startContainer || treeWalker.currentNode == range.endContainer) {
					rangeSelectionFound = true;
					if (range.startContainer != range.endContainer || range.startOffset != range.endOffset) {
						selectionFound = true;
						if (treeWalker.currentNode.tagName == "A" && treeWalker.currentNode.href) {
							const url = new URL(treeWalker.currentNode.href);
							url.hash = "";
							links.push(url.href);
						}
					}
				}
				if (treeWalker.currentNode == range.endContainer) {
					finished = true;
				} else {
					treeWalker.nextNode();
				}
			}
			if (selectionFound && treeWalker.currentNode == range.endContainer && treeWalker.currentNode.querySelectorAll) {
				treeWalker.currentNode.querySelectorAll("*").forEach(descendantElement => {
					if (descendantElement.tagName == "A" && descendantElement.href) {
						const url = new URL(descendantElement.href);
						url.hash = "";
						links.push(url.href);
					}
				});
			}
		}
	}
	return Array.from(new Set(links));
}

async function markSelection(optionallySelected) {
	let selectionFound = markSelectedContent();
	if (selectionFound || optionallySelected) {
		return selectionFound;
	} else {
		selectionFound = await selectArea();
		if (selectionFound) {
			return markSelectedContent();
		}
	}
}

function markSelectedContent() {
	const selectedRanges = getSelectedRanges();
	let selectionFound;
	for (let indexRange = 0; indexRange < selectedRanges.length; indexRange++) {
		let range = selectedRanges[indexRange];
		if (range && range.commonAncestorContainer) {
			const treeWalker = document.createTreeWalker(range.commonAncestorContainer);
			let rangeSelectionFound = false;
			let finished = false;
			while (!finished) {
				if (rangeSelectionFound || treeWalker.currentNode == range.startContainer || treeWalker.currentNode == range.endContainer) {
					rangeSelectionFound = true;
					if (range.startContainer != range.endContainer || range.startOffset != range.endOffset) {
						selectionFound = true;
						markSelectedNode(treeWalker.currentNode);
					}
					if (range.startContainer === range.endContainer && selectedRanges.length == 1 && range.startOffset == 0 && range.endOffset == 0) {
						if (range.startContainer.tagName === "IMG" || range.startContainer.tagName === "VIDEO") {
							selectionFound = true;
							markSelectedNode(treeWalker.currentNode);
						}
					}
				}
				if (selectionFound && treeWalker.currentNode == range.startContainer) {
					markSelectedParents(treeWalker.currentNode);
				}
				if (treeWalker.currentNode == range.endContainer) {
					finished = true;
				} else {
					treeWalker.nextNode();
				}
			}
			if (selectionFound && treeWalker.currentNode == range.endContainer && treeWalker.currentNode.querySelectorAll) {
				for (
					let offset = range.startContainer === range.endContainer ? range.startOffset : 0;
					offset < range.endOffset;
					offset++
				) {
					const node = range.endContainer.childNodes[offset];
					if (node) {
						markSelectedNode(node);
						if (node.querySelectorAll) {
							node.querySelectorAll("*").forEach(markSelectedNode);
							const textWalker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
							while (textWalker.nextNode()) {
								selectedTextNodes.add(textWalker.currentNode);
							}
						}
					}
				}
			}
		}
	}
	if (selectionFound) {
		markSelectedText();
	}
	return selectionFound;
}

function markSelectedText() {
	markedElements.forEach(element => {
		const selectedTextIndexes = [];
		let textIndex = 0, textFound = false, textSelected = false, unselectedTextFound = false;
		Array.from(element.childNodes).concat([null]).forEach(node => {
			if (node && node.nodeType == Node.TEXT_NODE) {
				textFound = textFound || /\S/.test(node.data);
				textSelected = textSelected || selectedTextNodes.has(node);
			} else {
				if (textFound) {
					if (textSelected) {
						selectedTextIndexes.push(textIndex);
					} else {
						unselectedTextFound = true;
					}
					textIndex++;
				}
				textFound = false;
				textSelected = false;
			}
		});
		if (unselectedTextFound) {
			element.setAttribute(SELECTED_TEXT_ATTRIBUTE_NAME, selectedTextIndexes.join(" "));
		} else {
			element.removeAttribute(SELECTED_TEXT_ATTRIBUTE_NAME);
		}
	});
}

function getSelectedRanges() {
	const selection = getSelection();
	const selectedRanges = [];
	for (let indexRange = 0; indexRange < selection.rangeCount; indexRange++) {
		selectedRanges.push(selection.getRangeAt(indexRange));
	}
	if (selectedRanges.length == 1 && selection.getComposedRanges) {
		const composedRange = getComposedRange(selection);
		if (composedRange) {
			selectedRanges[0] = composedRange;
		}
	}
	return selectedRanges;
}

function getComposedRange(selection) {
	const shadowRoots = [];
	let staticRange, shadowRootFound;
	do {
		shadowRootFound = false;
		staticRange = getComposedStaticRange(selection, shadowRoots);
		if (staticRange) {
			[
				staticRange.startContainer.childNodes[staticRange.startOffset],
				staticRange.endContainer.childNodes[staticRange.endOffset - 1]
			].forEach(node => {
				const shadowRoot = node && node.nodeType == Node.ELEMENT_NODE && singlefile.helper.getShadowRoot(node);
				if (shadowRoot && !shadowRoots.includes(shadowRoot)) {
					shadowRoots.push(shadowRoot);
					shadowRootFound = true;
				}
			});
		}
	} while (shadowRootFound);
	const boundaries = staticRange && !staticRange.collapsed && getSameTreeBoundaries(staticRange);
	if (boundaries && !isTextFieldRange(boundaries)) {
		const range = document.createRange();
		range.setStart(boundaries.startContainer, boundaries.startOffset);
		range.setEnd(boundaries.endContainer, boundaries.endOffset);
		return range;
	}
}

function getSameTreeBoundaries({ startContainer, startOffset, endContainer, endOffset }) {
	const innerEndBoundary = getInnerEndBoundary(startContainer, endContainer, endOffset);
	if (innerEndBoundary) {
		return { startContainer, startOffset, endContainer: innerEndBoundary.container, endOffset: innerEndBoundary.offset };
	}
	const endRootNodes = getRootNodes(endContainer);
	const rootNode = getRootNodes(startContainer).find(startRootNode => endRootNodes.includes(startRootNode));
	if (rootNode) {
		while (startContainer.getRootNode() != rootNode) {
			const hostElement = startContainer.getRootNode().host;
			startContainer = hostElement.parentNode;
			startOffset = Array.from(startContainer.childNodes).indexOf(hostElement);
		}
		while (endContainer.getRootNode() != rootNode) {
			const hostElement = endContainer.getRootNode().host;
			endContainer = hostElement.parentNode;
			endOffset = Array.from(endContainer.childNodes).indexOf(hostElement) + 1;
		}
		return { startContainer, startOffset, endContainer, endOffset };
	}
}

function getInnerEndBoundary(startContainer, endContainer, endOffset) {
	const shadowRoot = startContainer.getRootNode();
	const hostElement = shadowRoot.host;
	if (hostElement && endOffset == 0 && endContainer.getRootNode() == hostElement.getRootNode()) {
		const slotElements = Array.from(shadowRoot.querySelectorAll("slot")).filter(slotElement => startContainer.compareDocumentPosition(slotElement) & Node.DOCUMENT_POSITION_FOLLOWING);
		if (hostElement.contains(endContainer)) {
			const slotElement = slotElements.find(slotElement => slotElement.assignedNodes().find(node => node.contains(endContainer)));
			const firstAssignedNode = slotElement && slotElement.assignedNodes()[0];
			if (firstAssignedNode && testEmptyRange(firstAssignedNode.parentNode, getNodeIndex(firstAssignedNode), endContainer)) {
				return getLastBoundary(slotElement.parentNode, getNodeIndex(slotElement));
			}
		} else if (!slotElements.find(slotElement => slotElement.assignedNodes().find(testNodeContent)) &&
			testEmptyRange(hostElement.parentNode, getNodeIndex(hostElement) + 1, endContainer)) {
			return getLastBoundary(shadowRoot, shadowRoot.childNodes.length);
		}
	}
}

function getLastBoundary(container, offset) {
	let node = container.childNodes[offset - 1];
	if (node) {
		while (node.lastChild) {
			node = node.lastChild;
		}
		return { container: node, offset: node.nodeType == Node.TEXT_NODE ? node.data.length : 0 };
	}
}

function testEmptyRange(startContainer, startOffset, endContainer) {
	const range = document.createRange();
	range.setStart(startContainer, startOffset);
	range.setEnd(endContainer, 0);
	return !range.toString().trim() && !range.cloneContents().querySelector(REPLACED_ELEMENTS_SELECTOR);
}

function testNodeContent(node) {
	return node.nodeType == Node.ELEMENT_NODE ?
		Boolean(node.textContent.trim() || node.matches(REPLACED_ELEMENTS_SELECTOR) || node.querySelector(REPLACED_ELEMENTS_SELECTOR)) :
		Boolean(node.nodeType == Node.TEXT_NODE && node.data.trim());
}

function getNodeIndex(node) {
	return Array.from(node.parentNode.childNodes).indexOf(node);
}

function getRootNodes(node) {
	const rootNodes = [];
	let rootNode = node.getRootNode();
	while (rootNode) {
		rootNodes.push(rootNode);
		rootNode = rootNode.host && rootNode.host.getRootNode();
	}
	return rootNodes;
}

function isTextFieldRange(range) {
	const node = range.startContainer.childNodes[range.startOffset];
	return range.startContainer == range.endContainer && range.endOffset == range.startOffset + 1 &&
		node && node.nodeType == Node.ELEMENT_NODE && TEXT_FIELD_TAG_NAMES.includes(node.tagName);
}

function getComposedStaticRange(selection, shadowRoots) {
	try {
		return selection.getComposedRanges({ shadowRoots })[0];
	} catch {
		return selection.getComposedRanges(...shadowRoots)[0];
	}
}

function markSelectedNode(node) {
	const element = node.nodeType == Node.ELEMENT_NODE ? node : node.parentElement;
	if (node.nodeType == Node.TEXT_NODE) {
		selectedTextNodes.add(node);
	}
	if (element) {
		element.setAttribute(SELECTED_CONTENT_ATTRIBUTE_NAME, "");
		markedElements.add(element);
	}
}

function markSelectedParents(node) {
	const parentElement = node.parentElement || node.host || (node.parentNode && node.parentNode.host);
	if (parentElement) {
		markSelectedNode(node);
		markSelectedParents(parentElement);
	}
}

function unmarkSelection() {
	markedElements.forEach(selectedContent => {
		selectedContent.removeAttribute(SELECTED_CONTENT_ATTRIBUTE_NAME);
		selectedContent.removeAttribute(SELECTED_TEXT_ATTRIBUTE_NAME);
	});
	markedElements.clear();
	selectedTextNodes.clear();
	document.querySelectorAll("[" + SELECTED_CONTENT_ATTRIBUTE_NAME + "]").forEach(selectedContent => selectedContent.removeAttribute(SELECTED_CONTENT_ATTRIBUTE_NAME));
	document.querySelectorAll("[" + SELECTED_TEXT_ATTRIBUTE_NAME + "]").forEach(selectedContent => selectedContent.removeAttribute(SELECTED_TEXT_ATTRIBUTE_NAME));
}

function selectArea() {
	return new Promise(resolve => {
		let selectedRanges = [];
		let hoveredElement, expandedElements = [];
		addEventListener("mousemove", mousemoveListener, true);
		addEventListener("click", clickListener, true);
		addEventListener("keydown", keydownListener, true);
		addEventListener("keyup", keypressListener, true);
		document.addEventListener("contextmenu", contextmenuListener, true);
		getSelection().removeAllRanges();

		function contextmenuListener(event) {
			selectedRanges = [];
			select();
			event.preventDefault();
		}

		function mousemoveListener(event) {
			const targetElement = getTarget(event);
			if (targetElement && targetElement != hoveredElement) {
				hoveredElement = selectedAreaElement = targetElement;
				expandedElements = [];
				moveAreaSelector(targetElement);
			}
		}

		function expandArea() {
			const enclosingElement = selectedAreaElement && getEnclosingElement(selectedAreaElement);
			if (enclosingElement) {
				expandedElements.push(selectedAreaElement);
				selectedAreaElement = enclosingElement;
				moveAreaSelector(enclosingElement);
			}
		}

		function reduceArea() {
			if (expandedElements.length) {
				selectedAreaElement = expandedElements.pop();
				moveAreaSelector(selectedAreaElement);
			}
		}

		function clickListener(event) {
			event.preventDefault();
			event.stopPropagation();
			if (event.button == 0) {
				select(selectedAreaElement, event.ctrlKey);
			} else {
				cancel();
			}
		}

		function keydownListener(event) {
			if (event.key == "Escape") {
				event.preventDefault();
				event.stopPropagation();
			}
			if (event.key == "Tab") {
				event.preventDefault();
				event.stopPropagation();
				if (event.shiftKey) {
					reduceArea();
				} else {
					expandArea();
				}
			}
		}

		function keypressListener(event) {
			if (event.key == "Escape") {
				event.preventDefault();
				event.stopPropagation();
				cancel();
			}
		}

		function cancel() {
			if (selectedRanges.length) {
				getSelection().removeAllRanges();
			}
			selectedRanges = [];
			cleanupAndResolve();
		}

		function select(selectedElement, multiSelect) {
			if (selectedElement) {
				if (!multiSelect) {
					restoreSelectedRanges();
				}
				const range = document.createRange();
				range.selectNodeContents(selectedElement);
				cleanupSelectionRanges();
				getSelection().addRange(range);
				saveSelectedRanges();
				if (!multiSelect) {
					cleanupAndResolve();
				}
			} else {
				cleanupAndResolve();
			}
		}

		function cleanupSelectionRanges() {
			const selection = getSelection();
			for (let indexRange = selection.rangeCount - 1; indexRange >= 0; indexRange--) {
				const range = selection.getRangeAt(indexRange);
				if (range.startOffset == range.endOffset) {
					selection.removeRange(range);
					indexRange--;
				}
			}
		}

		function cleanupAndResolve() {
			getAreaSelector().remove();
			removeEventListener("mousemove", mousemoveListener, true);
			removeEventListener("click", clickListener, true);
			removeEventListener("keydown", keydownListener, true);
			removeEventListener("keyup", keypressListener, true);
			selectedAreaElement = null;
			resolve(Boolean(selectedRanges.length));
			setTimeout(() => document.removeEventListener("contextmenu", contextmenuListener, true), 0);
		}

		function restoreSelectedRanges() {
			getSelection().removeAllRanges();
			selectedRanges.forEach(range => getSelection().addRange(range));
		}

		function saveSelectedRanges() {
			selectedRanges = [];
			for (let indexRange = 0; indexRange < getSelection().rangeCount; indexRange++) {
				const range = getSelection().getRangeAt(indexRange);
				selectedRanges.push(range);
			}
		}
	});
}

function getTarget(event) {
	let newTarget, target = event.target, boundingRect = target.getBoundingClientRect();
	newTarget = determineTargetElement("floor", target, event.clientX - boundingRect.left, getMatchedParents(target, "left"));
	if (newTarget == target) {
		newTarget = determineTargetElement("ceil", target, boundingRect.left + boundingRect.width - event.clientX, getMatchedParents(target, "right"));
	}
	if (newTarget == target) {
		newTarget = determineTargetElement("floor", target, event.clientY - boundingRect.top, getMatchedParents(target, "top"));
	}
	if (newTarget == target) {
		newTarget = determineTargetElement("ceil", target, boundingRect.top + boundingRect.height - event.clientY, getMatchedParents(target, "bottom"));
	}
	target = newTarget;
	while (target && target.clientWidth <= SELECT_PX_THRESHOLD && target.clientHeight <= SELECT_PX_THRESHOLD) {
		target = target.parentElement;
	}
	return target;
}

function getEnclosingElement(element) {
	const { width, height } = element.getBoundingClientRect();
	let parentElement = element.parentElement;
	while (parentElement && parentElement != document.body && parentElement != document.documentElement) {
		const boundingRect = parentElement.getBoundingClientRect();
		if (boundingRect.width > width || boundingRect.height > height) {
			return parentElement;
		}
		parentElement = parentElement.parentElement;
	}
}

function moveAreaSelector(target) {
	requestAnimationFrame(() => {
		const selectorElement = getAreaSelector();
		const boundingRect = target.getBoundingClientRect();
		const scrollingElement = document.scrollingElement || document.documentElement;
		selectorElement.style.setProperty("top", (scrollingElement.scrollTop + boundingRect.top - 10) + "px");
		selectorElement.style.setProperty("left", (scrollingElement.scrollLeft + boundingRect.left - 10) + "px");
		selectorElement.style.setProperty("width", (boundingRect.width + 20) + "px");
		selectorElement.style.setProperty("height", (boundingRect.height + 20) + "px");
	});
}

function getAreaSelector() {
	let selectorElement = document.querySelector(SELECTION_ZONE_TAGNAME);
	if (!selectorElement) {
		selectorElement = createElement(SELECTION_ZONE_TAGNAME, document.documentElement);
		selectorElement.style.setProperty("box-sizing", "border-box", "important");
		selectorElement.style.setProperty("background-color", "#3ea9d7", "important");
		selectorElement.style.setProperty("border", "10px solid #0b4892", "important");
		selectorElement.style.setProperty("border-radius", "2px", "important");
		selectorElement.style.setProperty("opacity", ".25", "important");
		selectorElement.style.setProperty("pointer-events", "none", "important");
		selectorElement.style.setProperty("position", "absolute", "important");
		selectorElement.style.setProperty("transition", "all 100ms", "important");
		selectorElement.style.setProperty("cursor", "pointer", "important");
		selectorElement.style.setProperty("z-index", "2147483647", "important");
		selectorElement.style.removeProperty("border-inline-end");
		selectorElement.style.removeProperty("border-inline-start");
		selectorElement.style.removeProperty("inline-size");
		selectorElement.style.removeProperty("block-size");
		selectorElement.style.removeProperty("inset-block-start");
		selectorElement.style.removeProperty("inset-inline-end");
		selectorElement.style.removeProperty("inset-block-end");
		selectorElement.style.removeProperty("inset-inline-start");
	}
	return selectorElement;
}

function createMaskElement() {
	try {
		let maskElement = document.querySelector(MASK_TAGNAME);
		if (!maskElement) {
			maskElement = createElement(MASK_TAGNAME, document.documentElement);
			showInTopLayer(maskElement);
			const shadowRoot = maskElement.attachShadow({ mode: "open" });
			const styleElement = document.createElement("style");
			const viewportInfo = getViewportInfo();
			const cancelButtonInlinePosition = UI_DIRECTION == "rtl" ? `left: ${viewportInfo.left + 8}px` : `right: ${viewportInfo.right + 8}px`;
			progressBarWidthRatio = viewportInfo.widthRatio;
			styleElement.textContent = `
				@keyframes single-file-progress { 
					0% { 
						left: -50px;
					} 
					100% { 
						left: 0;
					}
				}
				.${PROGRESSBAR_CLASSNAME} {
					zoom: ${viewportInfo.zoom};
					position: fixed;
					top: ${viewportInfo.top}px;
					left: ${viewportInfo.left}px;
					width: 0;
					height: 8px;
					z-index: 2147483646;
					opacity: .5;
					overflow: hidden;					
					transition: width 200ms ease-in-out;
				}
				.${PROGRESSBAR_CONTENT_CLASSNAME} {
					position: absolute;
					left: 0;
					animation: single-file-progress 3s linear infinite reverse;
					background: 
						white 
						linear-gradient(-45deg, rgba(0, 0, 0, 0.075) 25%, 
							transparent 25%, 
							transparent 50%, 
							rgba(0, 0, 0, 0.075) 50%, 
							rgba(0, 0, 0, 0.075) 75%, 
							transparent 75%, transparent)
						repeat scroll 0% 0% / 50px 50px padding-box border-box;
					width: calc(100% + 50px);
					height: 100%;					
				}
				.${MASK_CONTENT_CLASSNAME} {
					position: fixed;
					top: 0;
					left: 0;
					width: 100%;
					height: 100%;
					z-index: 2147483646;
					opacity: 0;
					background-color: black;
					transition: opacity 250ms;
				}
				.${CANCEL_BUTTON_CLASSNAME} {
					zoom: ${viewportInfo.zoom};
					position: fixed;
					bottom: ${viewportInfo.bottom + 24}px;
					${cancelButtonInlinePosition};
					width: max-content;
					z-index: 2147483647;
					margin: 0;
					padding: 6px 12px;
					border: 1px solid rgba(0, 0, 0, .3);
					border-radius: 4px;
					background-color: white;
					color: black;
					font-family: arial, sans-serif;
					font-size: 13px;
					cursor: pointer;
					opacity: .9;
					transition: opacity 250ms;
				}
				.${CANCEL_BUTTON_CLASSNAME}:hover {
					opacity: 1;
				}
				@media (prefers-color-scheme: dark) {
					.${CANCEL_BUTTON_CLASSNAME} {
						border-color: rgba(238, 238, 238, .3);
						background-color: #1c1b22;
						color: #eeeeee;
					}
				}
			`;
			shadowRoot.appendChild(styleElement);
			let maskElementContent = document.createElement("div");
			maskElementContent.classList.add(MASK_CONTENT_CLASSNAME);
			shadowRoot.appendChild(maskElementContent);
			maskElement.offsetWidth;
			maskElementContent.style.setProperty("opacity", .3);
			maskElement.offsetWidth;
		}
		return maskElement;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function createProgressBarElement(maskElement) {
	try {
		let progressBarElement = maskElement.shadowRoot.querySelector("." + PROGRESSBAR_CLASSNAME);
		if (!progressBarElement) {
			let progressBarContent = document.createElement("div");
			progressBarContent.classList.add(PROGRESSBAR_CLASSNAME);
			maskElement.shadowRoot.appendChild(progressBarContent);
			const progressBarContentElement = document.createElement("div");
			progressBarContentElement.classList.add(PROGRESSBAR_CONTENT_CLASSNAME);
			progressBarContent.appendChild(progressBarContentElement);
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function createCancelButtonElement(maskElement, cancelSave) {
	try {
		let cancelButtonElement = maskElement.shadowRoot.querySelector("." + CANCEL_BUTTON_CLASSNAME);
		if (!cancelButtonElement) {
			cancelButtonElement = document.createElement("button");
			cancelButtonElement.classList.add(CANCEL_BUTTON_CLASSNAME);
			cancelButtonElement.textContent = MASK_CANCEL_BUTTON_MESSAGE;
			cancelButtonElement.onclick = event => {
				if (event.button === 0) {
					cancelSave();
				}
			};
			maskElement.shadowRoot.appendChild(cancelButtonElement);
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function createLogsWindowElement() {
	try {
		logsWindowElement = document.querySelector(LOGS_WINDOW_TAGNAME);
		if (!logsWindowElement) {
			logsWindowElement = createElement(LOGS_WINDOW_TAGNAME);
			const shadowRoot = logsWindowElement.attachShadow({ mode: "open" });
			const styleElement = document.createElement("style");
			const viewportInfo = getViewportInfo();
			styleElement.textContent = `
				@keyframes single-file-pulse { 
					0% { 
						opacity: .25;
					} 
					100% { 
						opacity: 1;
					} 
				}
				.${LOGS_CLASSNAME} {
					zoom: ${viewportInfo.zoom};
					position: fixed;
					bottom: ${viewportInfo.bottom + 24}px;
					left: ${viewportInfo.left + 8}px;
					z-index: 2147483647;
					opacity: 0.9;
					padding: 4px;
					border-radius: 4px;
					background-color: white;
					min-width: ${LOG_PANEL_WIDTH}px;
					min-height: 16px;
					transition: height 100ms;
				}
				.${LOGS_LINE_CLASSNAME} {
					display: flex;
					justify-content: space-between;
					padding: 2px;
					font-family: arial, sans-serif;
					color: black;
					background-color: white;
				}
				.${LOGS_LINE_TEXT_ELEMENT_CLASSNAME} {
					font-size: 13px;
					opacity: 1;
					transition: opacity 200ms;
				}
				.${LOGS_LINE_STATUS_ELEMENT_CLASSNAME} {
					font-size: 11px;
					min-width: 15px;
					text-align: center;
					position: relative;
					top: 1px;
					color: black;
				}
				.${LOGS_LINE_STATUS_ELEMENT_CLASSNAME}.${LOGS_LINE_STATUS_DONE_CLASSNAME} {
					color: #055000;
				}
				@media (prefers-color-scheme: dark) {
					.${LOGS_CLASSNAME} {
						background-color: #1c1b22;
					}
					.${LOGS_LINE_CLASSNAME} {
						color: #eeeeee;
						background-color: #1c1b22;
					}
					.${LOGS_LINE_STATUS_ELEMENT_CLASSNAME} {
						color: #eeeeee;
					}
					.${LOGS_LINE_STATUS_ELEMENT_CLASSNAME}.${LOGS_LINE_STATUS_DONE_CLASSNAME} {
						color: #7dc67d;
					}
				}
			`;
			shadowRoot.appendChild(styleElement);
			const logsContentElement = document.createElement("div");
			logsContentElement.classList.add(LOGS_CLASSNAME);
			shadowRoot.appendChild(logsContentElement);
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function updateLog(id, textContent, textStatus, options) {
	try {
		if (options.logsEnabled) {
			const logsContentElement = logsWindowElement.shadowRoot.querySelector("." + LOGS_CLASSNAME);
			let lineElement = logsContentElement.querySelector("[data-id='" + id + "']");
			if (!lineElement) {
				lineElement = document.createElement("div");
				lineElement.classList.add(LOGS_LINE_CLASSNAME);
				logsContentElement.appendChild(lineElement);
				lineElement.setAttribute("data-id", id);
				const textElement = document.createElement("div");
				textElement.classList.add(LOGS_LINE_TEXT_ELEMENT_CLASSNAME);
				lineElement.appendChild(textElement);
				textElement.textContent = textContent;
				const statusElement = document.createElement("div");
				statusElement.classList.add(LOGS_LINE_STATUS_ELEMENT_CLASSNAME);
				lineElement.appendChild(statusElement);
			}
			updateLogLine(lineElement, textContent, textStatus);
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function updateLogLine(lineElement, textContent, textStatus) {
	const textElement = lineElement.childNodes[0];
	const statusElement = lineElement.childNodes[1];
	textElement.textContent = textContent;
	statusElement.classList.toggle(LOGS_LINE_STATUS_DONE_CLASSNAME, textStatus == "✓");
	if (textStatus == "✓") {
		textElement.style.setProperty("opacity", ".5");
		statusElement.style.setProperty("opacity", ".5");
		statusElement.style.setProperty("animation", "none");
	} else {
		statusElement.style.setProperty("animation", "1s ease-in-out 0s infinite alternate none running single-file-pulse");
	}
	statusElement.textContent = textStatus;
}

function updateProgressBar(index, maxIndex) {
	try {
		const maskElement = document.querySelector(MASK_TAGNAME);
		if (maskElement) {
			const progressBarElement = maskElement.shadowRoot.querySelector("." + PROGRESSBAR_CLASSNAME);
			if (progressBarElement && maxIndex) {
				const width = Math.floor((index / maxIndex) * 100 * progressBarWidthRatio) + "%";
				if (progressBarElement.style.getPropertyValue("width") != width) {
					progressBarElement.style.setProperty("width", width);
					progressBarElement.offsetWidth;
				}
			}
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function clearLogs() {
	createLogsWindowElement();
}

function getMatchedParents(target, property) {
	let element = target, matchedParent, parents = [];
	do {
		const boundingRect = element.getBoundingClientRect();
		if (element.parentElement) {
			const parentBoundingRect = element.parentElement.getBoundingClientRect();
			matchedParent = Math.abs(parentBoundingRect[property] - boundingRect[property]) <= SELECT_PX_THRESHOLD;
			if (matchedParent) {
				if (element.parentElement.clientWidth > SELECT_PX_THRESHOLD && element.parentElement.clientHeight > SELECT_PX_THRESHOLD &&
					((element.parentElement.clientWidth - element.clientWidth > SELECT_PX_THRESHOLD) || (element.parentElement.clientHeight - element.clientHeight > SELECT_PX_THRESHOLD))) {
					parents.push(element.parentElement);
				}
				element = element.parentElement;
			}
		} else {
			matchedParent = false;
		}
	} while (matchedParent && element);
	return parents;
}

function determineTargetElement(roundingMethod, target, widthDistance, parents) {
	if (Math[roundingMethod](widthDistance / SELECT_PX_THRESHOLD) <= parents.length) {
		target = parents[parents.length - Math[roundingMethod](widthDistance / SELECT_PX_THRESHOLD) - 1];
	}
	return target;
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