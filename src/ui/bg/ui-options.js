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

/* global browser, window, document, localStorage, location, fetch, TextDecoder, DOMParser, HTMLElement, MouseEvent, btoa, URLSearchParams, setInterval, clearInterval */

import {
	getReplacements,
	getReplacedCharactersOptions,
	replaceCharacters,
	formatCharacters,
	parseCharacters,
	testCharacters
} from "./../common/filename-replacement.js";

const REGEXP_RULE_PREFIX = "regexp:";
const EXTERNAL_CAPTURE_PING_DELAY = 15000;
const TAB_GROUPS_PERMISSION = "tabGroups";
const DEFAULT_CONTAINER_ID = "firefox-default";
const AUTO_SAVE_TABS_INPUT_CLASS = "auto-save-tabs-input";
const EXTERNAL_CAPTURE_PENDING_REQUEST_TIMEOUT = 300000;
const HELP_ICON_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAYAAACNiR0NAAABIUlEQVQ4y+2TsarCMBSGvxTBRdqiUZAWOrhJB9EXcPKFfCvfQYfulUKHDqXg4CYUJSioYO4mSDX3ttzt3n87fMlHTpIjlsulxpDZbEYYhgghSNOUOI5Ny2mZYBAELBYLer0eAJ7ncTweKYri4x7LJJRS0u12n7XrukgpjSc0CpVSXK/XZ32/31FKNW85z3PW6zXT6RSAJEnIsqy5UGvNZrNhu90CcDqd+C6tT6J+v//2Th+PB2VZ1hN2Oh3G4zGTyQTbtl/YbrdjtVpxu91+Ljyfz0RRhG3bzOfzF+Y4TvNXvlwuaK2pE4tfzr/wzwsty0IIURlL0998KxRCMBqN8H2/wlzXJQxD2u12vVkeDoeUZUkURRU+GAw4HA7s9/sK+wK6CWHasQ/S/wAAAABJRU5ErkJggg==";
const HELP_PAGE_PATH_PREFIX = "/src/ui/pages/help";
const HELP_PAGE_PATH_DEFAULT = "/src/ui/pages/help.html";
const HELP_PAGE_LANGUAGES = ["zh_CN", "it"];
const DEFAULT_ADD_PROOF_CONFIRM_MESSAGE = "optionsAddProofConfirm";
const ADD_PROOF_CONFIRM_MESSAGES = { opentimestamps: "optionsAddProofOpenTimestampsConfirm" };
let DEFAULT_PROFILE_NAME,
	DISABLED_PROFILE_NAME,
	CURRENT_PROFILE_NAME,
	BACKGROUND_SAVE_SUPPORTED,
	AUTOCLOSE_SUPPORTED,
	SYNC_SUPPORTED,
	AUTO_SAVE_SUPPORTED,
	AUTO_OPEN_EDITOR_SUPPORTED,
	INFOBAR_SUPPORTED,
	BOOKMARKS_API_SUPPORTED,
	IDENTITY_API_SUPPORTED,
	CLIPBOARD_API_SUPPORTED,
	NATIVE_API_API_SUPPORTED,
	WEB_BLOCKING_API_SUPPORTED,
	EXTERNAL_CAPTURE_SUPPORTED,
	SHARE_API_SUPPORTED,
	DEFAULT_FILENAME_REPLACED_CHARACTERS,
	DEFAULT_FILENAME_REPLACEMENT_CHARACTERS;
browser.runtime.sendMessage({ method: "config.getConstants" }).then(data => {
	({
		DEFAULT_PROFILE_NAME,
		DISABLED_PROFILE_NAME,
		CURRENT_PROFILE_NAME,
		BACKGROUND_SAVE_SUPPORTED,
		AUTOCLOSE_SUPPORTED,
		SYNC_SUPPORTED,
		AUTO_SAVE_SUPPORTED,
		AUTO_OPEN_EDITOR_SUPPORTED,
		INFOBAR_SUPPORTED,
		BOOKMARKS_API_SUPPORTED,
		IDENTITY_API_SUPPORTED,
		CLIPBOARD_API_SUPPORTED,
		NATIVE_API_API_SUPPORTED,
		WEB_BLOCKING_API_SUPPORTED,
		EXTERNAL_CAPTURE_SUPPORTED,
		SHARE_API_SUPPORTED,
		DEFAULT_FILENAME_REPLACED_CHARACTERS,
		DEFAULT_FILENAME_REPLACEMENT_CHARACTERS
	} = data);
	init();
});
const removeHiddenElementsLabel = document.getElementById("removeHiddenElementsLabel");
const removedElementsSelectorLabel = document.getElementById("removedElementsSelectorLabel");
const removeUnusedStylesLabel = document.getElementById("removeUnusedStylesLabel");
const removeUnusedFontsLabel = document.getElementById("removeUnusedFontsLabel");
const removeUnusedGlyphsLabel = document.getElementById("removeUnusedGlyphsLabel");
const removeFramesLabel = document.getElementById("removeFramesLabel");
const blockScriptsLabel = document.getElementById("blockScriptsLabel");
const blockAudiosLabel = document.getElementById("blockAudiosLabel");
const blockVideosLabel = document.getElementById("blockVideosLabel");
const blockFontsLabel = document.getElementById("blockFontsLabel");
const blockStylesheetsLabel = document.getElementById("blockStylesheetsLabel");
const blockImagesLabel = document.getElementById("blockImagesLabel");
const linkBlockedImagesLabel = document.getElementById("linkBlockedImagesLabel");
const acceptHeaderDocumentLabel = document.getElementById("acceptHeaderDocumentLabel");
const acceptHeaderScriptLabel = document.getElementById("acceptHeaderScriptLabel");
const acceptHeaderAudioLabel = document.getElementById("acceptHeaderAudioLabel");
const acceptHeaderVideoLabel = document.getElementById("acceptHeaderVideoLabel");
const acceptHeaderFontLabel = document.getElementById("acceptHeaderFontLabel");
const acceptHeaderStylesheetLabel = document.getElementById("acceptHeaderStylesheetLabel");
const acceptHeaderImageLabel = document.getElementById("acceptHeaderImageLabel");
const saveRawPageLabel = document.getElementById("saveRawPageLabel");
const insertMetaCSPLabel = document.getElementById("insertMetaCSPLabel");
const insertCanonicalLinkLabel = document.getElementById("insertCanonicalLinkLabel");
const saveToClipboardLabel = document.getElementById("saveToClipboardLabel");
const saveToFilesystemLabel = document.getElementById("saveToFilesystemLabel");
const sharePageLabel = document.getElementById("sharePageLabel");
const addProofLabel = document.getElementById("addProofLabel");
const proofMethodLabel = document.getElementById("proofMethodLabel");
const woleetKeyLabel = document.getElementById("woleetKeyLabel");
const saveToGDriveLabel = document.getElementById("saveToGDriveLabel");
const saveToDropboxLabel = document.getElementById("saveToDropboxLabel");
const saveWithWebDAVLabel = document.getElementById("saveWithWebDAVLabel");
const webDAVURLLabel = document.getElementById("webDAVURLLabel");
const webDAVUserLabel = document.getElementById("webDAVUserLabel");
const webDAVPasswordLabel = document.getElementById("webDAVPasswordLabel");
const saveWithMCPLabel = document.getElementById("saveWithMCPLabel");
const mcpServerUrlLabel = document.getElementById("mcpServerUrlLabel");
const mcpAuthTokenLabel = document.getElementById("mcpAuthTokenLabel");
const saveToGitHubLabel = document.getElementById("saveToGitHubLabel");
const githubTokenLabel = document.getElementById("githubTokenLabel");
const githubUserLabel = document.getElementById("githubUserLabel");
const githubRepositoryLabel = document.getElementById("githubRepositoryLabel");
const githubBranchLabel = document.getElementById("githubBranchLabel");
const saveWithCompanionLabel = document.getElementById("saveWithCompanionLabel");
const saveToS3Label = document.getElementById("saveToS3Label");
const S3DomainLabel = document.getElementById("S3DomainLabel");
const S3RegionLabel = document.getElementById("S3RegionLabel");
const S3BucketLabel = document.getElementById("S3BucketLabel");
const S3AccessKeyLabel = document.getElementById("S3AccessKeyLabel");
const S3SecretKeyLabel = document.getElementById("S3SecretKeyLabel");
const compressHTMLLabel = document.getElementById("compressHTMLLabel");
const insertTextBodyLabel = document.getElementById("insertTextBodyLabel");
const insertEmbeddedImageLabel = document.getElementById("insertEmbeddedImageLabel");
const insertEmbeddedCustomImageLabel = document.getElementById("insertEmbeddedCustomImageLabel");
const insertEmbeddedScreenshotImageLabel = document.getElementById("insertEmbeddedScreenshotImageLabel");
const groupDuplicateStylesheetsLabel = document.getElementById("groupDuplicateStylesheetsLabel");
const moveStylesInHeadLabel = document.getElementById("moveStylesInHeadLabel");
const customStylesheetLabel = document.getElementById("customStylesheetLabel");
const imageReductionFactorLabel = document.getElementById("imageReductionFactorLabel");
const imageQualityLabel = document.getElementById("imageQualityLabel");
const loadDeferredContentLabel = document.getElementById("loadDeferredContentLabel");
const loadDeferredContentMaxIdleTimeLabel = document.getElementById("loadDeferredContentMaxIdleTimeLabel");
const loadDeferredContentKeepZoomLevelLabel = document.getElementById("loadDeferredContentKeepZoomLevelLabel");
const loadDeferredContentKeepEmulatedScreenSizeLabel = document.getElementById("loadDeferredContentKeepEmulatedScreenSizeLabel");
const loadDeferredContentDispatchScrollEventLabel = document.getElementById("loadDeferredContentDispatchScrollEventLabel");
const loadDeferredContentBeforeFramesLabel = document.getElementById("loadDeferredContentBeforeFramesLabel");
const addMenuEntryLabel = document.getElementById("addMenuEntryLabel");
const filenameTemplateLabel = document.getElementById("filenameTemplateLabel");
const filenameMaxLengthLabel = document.getElementById("filenameMaxLengthLabel");
const filenameMaxLengthBytesUnitLabel = document.getElementById("filenameMaxLengthBytesUnitLabel");
const filenameMaxLengthCharsUnitLabel = document.getElementById("filenameMaxLengthCharsUnitLabel");
const filenameReplacementCharacterLabel = document.getElementById("filenameReplacementCharacterLabel");
const filenameReplacementsLabel = document.getElementById("filenameReplacementsLabel");
const filenameReplacedCharactersLabel = document.getElementById("filenameReplacedCharactersLabel");
const filenameReplacementCharactersLabel = document.getElementById("filenameReplacementCharactersLabel");
const filenameReplacementsPreviewLabel = document.getElementById("filenameReplacementsPreviewLabel");
const filenameReplacementsPreviewResultLabel = document.getElementById("filenameReplacementsPreviewResultLabel");
const replaceEmojisInFilenameLabel = document.getElementById("replaceEmojisInFilenameLabel");
const saveFilenameTemplateDataLabel = document.getElementById("saveFilenameTemplateDataLabel");
const shadowEnabledLabel = document.getElementById("shadowEnabledLabel");
const setMaxResourceSizeLabel = document.getElementById("setMaxResourceSizeLabel");
const maxResourceSizeLabel = document.getElementById("maxResourceSizeLabel");
const setMaxResourceDelayLabel = document.getElementById("setMaxResourceDelayLabel");
const maxResourceDelayLabel = document.getElementById("maxResourceDelayLabel");
const confirmFilenameLabel = document.getElementById("confirmFilenameLabel");
const filenameConflictActionLabel = document.getElementById("filenameConflictActionLabel");
const filenameConflictActionUniquifyLabel = document.getElementById("filenameConflictActionUniquifyLabel");
const filenameConflictActionOverwriteLabel = document.getElementById("filenameConflictActionOverwriteLabel");
const filenameConflictActionPromptLabel = document.getElementById("filenameConflictActionPromptLabel");
const filenameConflictActionSkipLabel = document.getElementById("filenameConflictActionSkipLabel");
const displayInfobarLabel = document.getElementById("displayInfobarLabel");
const userScriptEnabledLabel = document.getElementById("userScriptEnabledLabel");
const displayStatsLabel = document.getElementById("displayStatsLabel");
const backgroundSaveLabel = document.getElementById("backgroundSaveLabel");
const autoSaveDelayLabel = document.getElementById("autoSaveDelayLabel");
const autoSaveLoadLabel = document.getElementById("autoSaveLoadLabel");
const autoSaveUnloadLabel = document.getElementById("autoSaveUnloadLabel");
const autoSaveLoadOrUnloadLabel = document.getElementById("autoSaveLoadOrUnloadLabel");
const autoSaveDiscardLabel = document.getElementById("autoSaveDiscardLabel");
const autoSaveRemoveLabel = document.getElementById("autoSaveRemoveLabel");
const autoSaveRepeatLabel = document.getElementById("autoSaveRepeatLabel");
const autoSaveRepeatDelayLabel = document.getElementById("autoSaveRepeatDelayLabel");
const autoSaveExternalSaveLabel = document.getElementById("autoSaveExternalSaveLabel");
const removeAlternativeFontsLabel = document.getElementById("removeAlternativeFontsLabel");
const removeAlternativeImagesLabel = document.getElementById("removeAlternativeImagesLabel");
const removeAlternativeMediasLabel = document.getElementById("removeAlternativeMediasLabel");
const applyPrintStylesheetsLabel = document.getElementById("applyPrintStylesheetsLabel");
const saveCreatedBookmarksLabel = document.getElementById("saveCreatedBookmarksLabel");
const passReferrerOnErrorLabel = document.getElementById("passReferrerOnErrorLabel");
const replaceBookmarkURLLabel = document.getElementById("replaceBookmarkURLLabel");
const allowedBookmarkFoldersLabel = document.getElementById("allowedBookmarkFoldersLabel");
const ignoredBookmarkFoldersLabel = document.getElementById("ignoredBookmarkFoldersLabel");
const createRootDirectoryLabel = document.getElementById("createRootDirectoryLabel");
const archiveDedupPagesLabel = document.getElementById("archiveDedupPagesLabel");
const archiveTableOfContentsLabel = document.getElementById("archiveTableOfContentsLabel");
const archiveMarkUnarchivedLinksLabel = document.getElementById("archiveMarkUnarchivedLinksLabel");
const archivePageTransitionsLabel = document.getElementById("archivePageTransitionsLabel");
const archivePageTransitionsAutoLabel = document.getElementById("archivePageTransitionsAutoLabel");
const archivePageTransitionsFadeLabel = document.getElementById("archivePageTransitionsFadeLabel");
const archivePageTransitionsNoneLabel = document.getElementById("archivePageTransitionsNoneLabel");
const disableCompressionLabel = document.getElementById("disableCompressionLabel");
const preventAppendedDataLabel = document.getElementById("preventAppendedDataLabel");
const passwordLabel = document.getElementById("passwordLabel");
const titleLabel = document.getElementById("titleLabel");
const optionsNewWindowLink = document.getElementById("optionsNewWindowLink");
const optionsEditorLink = document.getElementById("optionsEditorLink");
const userInterfaceLabel = document.getElementById("userInterfaceLabel");
const filenameLabel = document.getElementById("filenameLabel");
const htmlContentLabel = document.getElementById("htmlContentLabel");
const fileFormatLabel = document.getElementById("fileFormatLabel");
const fileFormatSelectHTMLLabel = document.getElementById("fileFormatSelectHTMLLabel");
const fileFormatSelectSelfExtractingUniversalLabel = document.getElementById("fileFormatSelectSelfExtractingUniversalLabel");
const fileFormatSelectSelfExtractingLabel = document.getElementById("fileFormatSelectSelfExtractingLabel");
const fileFormatSelectZIPLabel = document.getElementById("fileFormatSelectZIPLabel");
const fileFormatSelectLabel = document.getElementById("fileFormatSelectLabel");
const infobarLabel = document.getElementById("infobarLabel");
const imagesLabel = document.getElementById("imagesLabel");
const stylesheetsLabel = document.getElementById("stylesheetsLabel");
const deferredContentLabel = document.getElementById("deferredContentLabel");
const fontsLabel = document.getElementById("fontsLabel");
const networkLabel = document.getElementById("networkLabel");
const blockResourcesLabel = document.getElementById("blockResourcesLabel");
const acceptHeadersLabel = document.getElementById("acceptHeadersLabel");
const destinationLabel = document.getElementById("destinationLabel");
const bookmarksLabel = document.getElementById("bookmarksLabel");
const autoSaveLabel = document.getElementById("autoSaveLabel");
const autoSettingsLabel = document.getElementById("autoSettingsLabel");
const globalSettingsLabel = document.getElementById("globalSettingsLabel");
const autoSaveTabsLabel = document.getElementById("autoSaveTabsLabel");
const autoSaveTabsDescriptionLabel = document.getElementById("autoSaveTabsDescriptionLabel");
const autoSaveTabGroupsLabel = document.getElementById("autoSaveTabGroupsLabel");
const autoSaveTabGroupsEmptyLabel = document.getElementById("autoSaveTabGroupsEmptyLabel");
const autoSaveContainersLabel = document.getElementById("autoSaveContainersLabel");
const autoSettingsUrlLabel = document.getElementById("autoSettingsUrlLabel");
const autoSettingsProfileLabel = document.getElementById("autoSettingsProfileLabel");
const autoSettingsAutoSaveProfileLabel = document.getElementById("autoSettingsAutoSaveProfileLabel");
const showAllProfilesLabel = document.getElementById("showAllProfilesLabel");
const showAutoSaveProfileLabel = document.getElementById("showAutoSaveProfileLabel");
const groupDuplicateImagesLabel = document.getElementById("groupDuplicateImagesLabel");
const confirmInfobarLabel = document.getElementById("confirmInfobarLabel");
const autoCloseLabel = document.getElementById("autoCloseLabel");
const buttonSaveSelectionLabel = document.getElementById("buttonSaveSelectionLabel");
const editorLabel = document.getElementById("editorLabel");
const openEditorLabel = document.getElementById("openEditorLabel");
const openSavedPageLabel = document.getElementById("openSavedPageLabel");
const autoOpenEditorLabel = document.getElementById("autoOpenEditorLabel");
const defaultEditorModeLabel = document.getElementById("defaultEditorModeLabel");
const applySystemThemeLabel = document.getElementById("applySystemThemeLabel");
const contentWidthLabel = document.getElementById("contentWidthLabel");
const warnUnsavedPageLabel = document.getElementById("warnUnsavedPageLabel");
const displayInfobarInEditorLabel = document.getElementById("displayInfobarInEditorLabel");
const infobarTemplateLabel = document.getElementById("infobarTemplateLabel");
const blockMixedContentLabel = document.getElementById("blockMixedContentLabel");
const saveOriginalURLsLabel = document.getElementById("saveOriginalURLsLabel");
const includeInfobarLabel = document.getElementById("includeInfobarLabel");
const openInfobarLabel = document.getElementById("openInfobarLabel");
const animateInfobarLabel = document.getElementById("animateInfobarLabel");
const removeInfobarSavedDateLabel = document.getElementById("removeInfobarSavedDateLabel");
const miscLabel = document.getElementById("miscLabel");
const externalCapturePermissionsLabel = document.getElementById("externalCapturePermissionsLabel");
const externalCaptureAllowedIdsLabel = document.getElementById("externalCaptureAllowedIdsLabel");
const externalCaptureDeniedIdsLabel = document.getElementById("externalCaptureDeniedIdsLabel");
const helpLabel = document.getElementById("helpLabel");
const synchronizeLabel = document.getElementById("synchronizeLabel");
const customShortcutLabel = document.getElementById("customShortcutLabel");
const customShortcutDefaultLabel = document.getElementById("customShortcutDefaultLabel");
const customShortcut1Label = document.getElementById("customShortcut0Label");
const customShortcut2Label = document.getElementById("customShortcut1Label");
const customShortcut3Label = document.getElementById("customShortcut2Label");
const customShortcut4Label = document.getElementById("customShortcut3Label");
const customShortcut5Label = document.getElementById("customShortcut4Label");
const customShortcut6Label = document.getElementById("customShortcut5Label");
const customShortcut7Label = document.getElementById("customShortcut6Label");
const customShortcut8Label = document.getElementById("customShortcut7Label");
const customShortcut9Label = document.getElementById("customShortcut8Label");
const customShortcut10Label = document.getElementById("customShortcut9Label");
const addProfileButton = document.getElementById("addProfileButton");
const deleteProfileButton = document.getElementById("deleteProfileButton");
const renameProfileButton = document.getElementById("renameProfileButton");
const resetButton = document.getElementById("resetButton");
const exportButton = document.getElementById("exportButton");
const importButton = document.getElementById("importButton");
const fileInput = document.getElementById("fileInput");
const profileNamesInput = document.getElementById("profileNamesInput");
const customShortcutInput = document.getElementById("customShortcutInput");
const removeHiddenElementsInput = document.getElementById("removeHiddenElementsInput");
const removedElementsSelectorInput = document.getElementById("removedElementsSelectorInput");
const removeUnusedStylesInput = document.getElementById("removeUnusedStylesInput");
const removeUnusedFontsInput = document.getElementById("removeUnusedFontsInput");
const removeUnusedGlyphsInput = document.getElementById("removeUnusedGlyphsInput");
const removeFramesInput = document.getElementById("removeFramesInput");
const blockScriptsInput = document.getElementById("blockScriptsInput");
const blockVideosInput = document.getElementById("blockVideosInput");
const blockAudiosInput = document.getElementById("blockAudiosInput");
const blockFontsInput = document.getElementById("blockFontsInput");
const blockStylesheetsInput = document.getElementById("blockStylesheetsInput");
const blockImagesInput = document.getElementById("blockImagesInput");
const linkBlockedImagesInput = document.getElementById("linkBlockedImagesInput");
const acceptHeaderDocumentInput = document.getElementById("acceptHeaderDocumentInput");
const acceptHeaderScriptInput = document.getElementById("acceptHeaderScriptInput");
const acceptHeaderAudioInput = document.getElementById("acceptHeaderAudioInput");
const acceptHeaderVideoInput = document.getElementById("acceptHeaderVideoInput");
const acceptHeaderFontInput = document.getElementById("acceptHeaderFontInput");
const acceptHeaderStylesheetInput = document.getElementById("acceptHeaderStylesheetInput");
const acceptHeaderImageInput = document.getElementById("acceptHeaderImageInput");
const saveRawPageInput = document.getElementById("saveRawPageInput");
const insertMetaCSPInput = document.getElementById("insertMetaCSPInput");
const insertCanonicalLinkInput = document.getElementById("insertCanonicalLinkInput");
const saveToClipboardInput = document.getElementById("saveToClipboardInput");
const addProofInput = document.getElementById("addProofInput");
const proofMethodInput = document.getElementById("proofMethodInput");
const woleetKeyInput = document.getElementById("woleetKeyInput");
const saveToGDriveInput = document.getElementById("saveToGDriveInput");
const saveToDropboxInput = document.getElementById("saveToDropboxInput");
const saveWithWebDAVInput = document.getElementById("saveWithWebDAVInput");
const webDAVURLInput = document.getElementById("webDAVURLInput");
const webDAVUserInput = document.getElementById("webDAVUserInput");
const webDAVPasswordInput = document.getElementById("webDAVPasswordInput");
const saveWithMCPInput = document.getElementById("saveWithMCPInput");
const mcpServerUrlInput = document.getElementById("mcpServerUrlInput");
const mcpAuthTokenInput = document.getElementById("mcpAuthTokenInput");
const saveToGitHubInput = document.getElementById("saveToGitHubInput");
const saveToS3Input = document.getElementById("saveToS3Input");
const githubTokenInput = document.getElementById("githubTokenInput");
const githubUserInput = document.getElementById("githubUserInput");
const githubRepositoryInput = document.getElementById("githubRepositoryInput");
const githubBranchInput = document.getElementById("githubBranchInput");
const saveWithCompanionInput = document.getElementById("saveWithCompanionInput");
const sharePageInput = document.getElementById("sharePageInput");
const saveToFilesystemInput = document.getElementById("saveToFilesystemInput");
const compressHTMLInput = document.getElementById("compressHTMLInput");
const insertTextBodyInput = document.getElementById("insertTextBodyInput");
const insertEmbeddedImageInput = document.getElementById("insertEmbeddedImageInput");
const insertEmbeddedCustomImageInput = document.getElementById("insertEmbeddedCustomImageInput");
const insertEmbeddedScreenshotImageInput = document.getElementById("insertEmbeddedScreenshotImageInput");
const groupDuplicateStylesheetsInput = document.getElementById("groupDuplicateStylesheetsInput");
const imageReductionFactorInput = document.getElementById("imageReductionFactorInput");
const imageQualityInput = document.getElementById("imageQualityInput");
const moveStylesInHeadInput = document.getElementById("moveStylesInHeadInput");
const customStylesheetInput = document.getElementById("customStylesheetInput");
const loadDeferredContentInput = document.getElementById("loadDeferredContentInput");
const loadDeferredContentMaxIdleTimeInput = document.getElementById("loadDeferredContentMaxIdleTimeInput");
const loadDeferredContentKeepZoomLevelInput = document.getElementById("loadDeferredContentKeepZoomLevelInput");
const loadDeferredContentKeepEmulatedScreenSizeInput = document.getElementById("loadDeferredContentKeepEmulatedScreenSizeInput");
const loadDeferredContentDispatchScrollEventInput = document.getElementById("loadDeferredContentDispatchScrollEventInput");
const loadDeferredContentBeforeFramesInput = document.getElementById("loadDeferredContentBeforeFramesInput");
const contextMenuEnabledInput = document.getElementById("contextMenuEnabledInput");
const filenameTemplateInput = document.getElementById("filenameTemplateInput");
const filenameMaxLengthInput = document.getElementById("filenameMaxLengthInput");
const filenameMaxLengthUnitInput = document.getElementById("filenameMaxLengthUnitInput");
const filenameReplacementCharacterInput = document.getElementById("filenameReplacementCharacterInput");
const replacementsContainerElement = document.querySelector(".replacements-table-container");
const replacementsDataElement = replacementsContainerElement.querySelector(".replacements-data");
const replacementViewElement = replacementsContainerElement.querySelector(".replacement-view");
const replacementCreateElement = replacementsContainerElement.querySelector(".replacement-create");
const replacementCharactersInput = document.getElementById("replacementCharactersInput");
const replacementCharacterInput = document.getElementById("replacementCharacterInput");
const replacementAddButton = document.getElementById("replacementAddButton");
const filenameReplacementsPreviewInput = document.getElementById("filenameReplacementsPreviewInput");
const filenameReplacementsPreviewOutput = document.getElementById("filenameReplacementsPreviewOutput");
const filenameReplacementsResetButton = document.getElementById("filenameReplacementsResetButton");
const replaceEmojisInFilenameInput = document.getElementById("replaceEmojisInFilenameInput");
const saveFilenameTemplateDataInput = document.getElementById("saveFilenameTemplateDataInput");
const shadowEnabledInput = document.getElementById("shadowEnabledInput");
const maxResourceSizeInput = document.getElementById("maxResourceSizeInput");
const maxResourceSizeEnabledInput = document.getElementById("maxResourceSizeEnabledInput");
const maxResourceDelayInput = document.getElementById("maxResourceDelayInput");
const maxResourceDelayEnabledInput = document.getElementById("maxResourceDelayEnabledInput");
const confirmFilenameInput = document.getElementById("confirmFilenameInput");
const filenameConflictActionInput = document.getElementById("filenameConflictActionInput");
const displayInfobarInput = document.getElementById("displayInfobarInput");
const userScriptEnabledInput = document.getElementById("userScriptEnabledInput");
const displayStatsInput = document.getElementById("displayStatsInput");
const externalCapturePermissionsSection = document.getElementById("externalCapturePermissionsSection");
const externalCapturePendingRequest = document.getElementById("externalCapturePendingRequest");
const externalCapturePendingRequestLabel = document.getElementById("externalCapturePendingRequestLabel");
const externalCaptureApproveButton = document.getElementById("externalCaptureApproveButton");
const externalCaptureDenyButton = document.getElementById("externalCaptureDenyButton");
const externalCaptureAllowedIdsInput = document.getElementById("externalCaptureAllowedIdsInput");
const externalCaptureDeniedIdsInput = document.getElementById("externalCaptureDeniedIdsInput");
let externalCapturePingInterval;
const backgroundSaveInput = document.getElementById("backgroundSaveInput");
const autoSaveDelayInput = document.getElementById("autoSaveDelayInput");
const autoSaveLoadInput = document.getElementById("autoSaveLoadInput");
const autoSaveUnloadInput = document.getElementById("autoSaveUnloadInput");
const autoSaveDiscardInput = document.getElementById("autoSaveDiscardInput");
const autoSaveRemoveInput = document.getElementById("autoSaveRemoveInput");
const autoSaveLoadOrUnloadInput = document.getElementById("autoSaveLoadOrUnloadInput");
const autoSaveRepeatInput = document.getElementById("autoSaveRepeatInput");
const autoSaveRepeatDelayInput = document.getElementById("autoSaveRepeatDelayInput");
const autoSaveExternalSaveInput = document.getElementById("autoSaveExternalSaveInput");
const removeAlternativeFontsInput = document.getElementById("removeAlternativeFontsInput");
const removeAlternativeImagesInput = document.getElementById("removeAlternativeImagesInput");
const removeAlternativeMediasInput = document.getElementById("removeAlternativeMediasInput");
const applyPrintStylesheetsInput = document.getElementById("applyPrintStylesheetsInput");
const saveCreatedBookmarksInput = document.getElementById("saveCreatedBookmarksInput");
const passReferrerOnErrorInput = document.getElementById("passReferrerOnErrorInput");
const replaceBookmarkURLInput = document.getElementById("replaceBookmarkURLInput");
const allowedBookmarkFoldersInput = document.getElementById("allowedBookmarkFoldersInput");
const ignoredBookmarkFoldersInput = document.getElementById("ignoredBookmarkFoldersInput");
const fileFormatSelectInput = document.getElementById("fileFormatSelectInput");
const createRootDirectoryInput = document.getElementById("createRootDirectoryInput");
const archiveDedupPagesInput = document.getElementById("archiveDedupPagesInput");
const archiveTableOfContentsInput = document.getElementById("archiveTableOfContentsInput");
const archiveMarkUnarchivedLinksInput = document.getElementById("archiveMarkUnarchivedLinksInput");
const archivePageTransitionsInput = document.getElementById("archivePageTransitionsInput");
const disableCompressionInput = document.getElementById("disableCompressionInput");
const preventAppendedDataInput = document.getElementById("preventAppendedDataInput");
const passwordInput = document.getElementById("passwordInput");
const groupDuplicateImagesInput = document.getElementById("groupDuplicateImagesInput");
const infobarTemplateInput = document.getElementById("infobarTemplateInput");
const blockMixedContentInput = document.getElementById("blockMixedContentInput");
const saveOriginalURLsInput = document.getElementById("saveOriginalURLsInput");
const includeInfobarInput = document.getElementById("includeInfobarInput");
const openInfobarInput = document.getElementById("openInfobarInput");
const animateInfobarInput = document.getElementById("animateInfobarInput");
const removeInfobarSavedDateInput = document.getElementById("removeInfobarSavedDateInput");
const confirmInfobarInput = document.getElementById("confirmInfobarInput");
const autoCloseInput = document.getElementById("autoCloseInput");
const buttonSaveSelectionInput = document.getElementById("buttonSaveSelectionInput");
const openEditorInput = document.getElementById("openEditorInput");
const openSavedPageInput = document.getElementById("openSavedPageInput");
const autoOpenEditorInput = document.getElementById("autoOpenEditorInput");
const defaultEditorModeInput = document.getElementById("defaultEditorModeInput");
const defaultEditorModeNormalLabel = document.getElementById("defaultEditorModeNormalLabel");
const defaultEditorModeEditLabel = document.getElementById("defaultEditorModeEditLabel");
const defaultEditorModeFormatLabel = document.getElementById("defaultEditorModeFormatLabel");
const defaultEditorModeCutLabel = document.getElementById("defaultEditorModeCutLabel");
const defaultEditorModeCutExternalLabel = document.getElementById("defaultEditorModeCutExternalLabel");
const applySystemThemeInput = document.getElementById("applySystemThemeInput");
const contentWidthInput = document.getElementById("contentWidthInput");
const warnUnsavedPageInput = document.getElementById("warnUnsavedPageInput");
const displayInfobarInEditorInput = document.getElementById("displayInfobarInEditorInput");
const expandAllButton = document.getElementById("expandAllButton");
const rulesDeleteAllButton = document.getElementById("rulesDeleteAllButton");
const ruleUrlInput = document.getElementById("ruleUrlInput");
const ruleProfileInput = document.getElementById("ruleProfileInput");
const ruleAutoSaveProfileInput = document.getElementById("ruleAutoSaveProfileInput");
const ruleEditProfileInput = document.getElementById("ruleEditProfileInput");
const ruleEditAutoSaveProfileInput = document.getElementById("ruleEditAutoSaveProfileInput");
const ruleAddButton = document.getElementById("ruleAddButton");
const ruleCancelButton = document.getElementById("ruleCancelButton");
const rulesElement = document.querySelector("#autoSettingsSection .rules-table");
const autoSaveTabsSection = document.getElementById("autoSaveTabsSection");
const autoSaveTabGroupsOptions = document.getElementById("autoSaveTabGroupsOptions");
const autoSaveTabGroupsPermissionButton = document.getElementById("autoSaveTabGroupsPermissionButton");
const autoSaveTabGroupsList = document.getElementById("autoSaveTabGroupsList");
const autoSaveContainersOptions = document.getElementById("autoSaveContainersOptions");
const autoSaveContainersList = document.getElementById("autoSaveContainersList");
const rulesContainerElement = document.querySelector("#autoSettingsSection .rules-table-container");
const ruleEditUrlInput = document.getElementById("ruleEditUrlInput");
const ruleEditButton = document.getElementById("ruleEditButton");
const createURLElement = rulesElement.querySelector(".rule-create");
const showAllProfilesInput = document.getElementById("showAllProfilesInput");
const showAutoSaveProfileInput = document.getElementById("showAutoSaveProfileInput");
const synchronizeInput = document.getElementById("synchronizeInput");
const resetAllButton = document.getElementById("resetAllButton");
const resetCurrentButton = document.getElementById("resetCurrentButton");
const resetCancelButton = document.getElementById("resetCancelButton");
const confirmButton = document.getElementById("confirmButton");
const cancelButton = document.getElementById("cancelButton");
const promptInput = document.getElementById("promptInput");
const promptCancelButton = document.getElementById("promptCancelButton");
const promptConfirmButton = document.getElementById("promptConfirmButton");
const manifest = browser.runtime.getManifest();
const requestPermissionIdentity = manifest.optional_permissions && manifest.optional_permissions.includes("identity");
const saveToRestFormApiLabel = document.getElementById("saveToRestFormApiLabel");
const saveToRestFormApiUrlLabel = document.getElementById("saveToRestFormApiUrlLabel");
const saveToRestFormApiFileFieldNameLabel = document.getElementById("saveToRestFormApiFileFieldNameLabel");
const saveToRestFormApiUrlFieldNameLabel = document.getElementById("saveToRestFormApiUrlFieldNameLabel");
const saveToRestFormApiTokenLabel = document.getElementById("saveToRestFormApiTokenLabel");
const saveToRestFormApiInput = document.getElementById("saveToRestFormApiInput");
const saveToRestFormApiUrlInput = document.getElementById("saveToRestFormApiUrlInput");
const saveToRestFormApiFileFieldNameInput = document.getElementById("saveToRestFormApiFileFieldNameInput");
const saveToRestFormApiUrlFieldNameInput = document.getElementById("saveToRestFormApiUrlFieldNameInput");
const saveToRestFormApiTokenInput = document.getElementById("saveToRestFormApiTokenInput");
const S3DomainInput = document.getElementById("S3DomainInput");
const S3RegionInput = document.getElementById("S3RegionInput");
const S3BucketInput = document.getElementById("S3BucketInput");
const S3AccessKeyInput = document.getElementById("S3AccessKeyInput");
const S3SecretKeyInput = document.getElementById("S3SecretKeyInput");

let sidePanelDisplay, lastURLValue = "", lastProfileValue = "", lastAutoSaveProfileValue = "";
if (location.href.endsWith("#side-panel")) {
	sidePanelDisplay = true;
	document.querySelector(".options-title").remove();
	document.documentElement.classList.add("side-panel");
}
browser.runtime.onMessage.addListener(message => {
	if (message.method == "options.refresh" || (message.method == "options.refreshPanel" && sidePanelDisplay)) {
		refresh(message.profileName);
	}
});
let pendingSave = Promise.resolve();
let autoSaveProfileChanged;
let proofMethod;
ruleProfileInput.onchange = () => {
	if (!autoSaveProfileChanged && ruleProfileInput.value != CURRENT_PROFILE_NAME) {
		ruleAutoSaveProfileInput.value = ruleProfileInput.value;
	}
};
ruleAutoSaveProfileInput.onchange = () => {
	autoSaveProfileChanged = true;
};
rulesDeleteAllButton.addEventListener("click", async event => {
	if (await confirm(browser.i18n.getMessage("optionsDeleteDisplayedRulesConfirm"), event.clientY - 100)) {
		await browser.runtime.sendMessage({ method: "config.deleteRules", profileName: !showAllProfilesInput.checked && profileNamesInput.value });
		await refresh();
		await refreshExternalComponents();
	}
}, false);
createURLElement.onsubmit = async event => {
	event.preventDefault();
	if (await alertInvalidRule(ruleUrlInput)) {
		return;
	}
	try {
		await browser.runtime.sendMessage({ method: "config.addRule", url: ruleUrlInput.value, profileName: ruleProfileInput.value, autoSaveProfileName: ruleAutoSaveProfileInput.value });
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	ruleUrlInput.value = "";
	ruleProfileInput.value = ruleAutoSaveProfileInput.value = DEFAULT_PROFILE_NAME;
	autoSaveProfileChanged = false;
	await refresh();
	await refreshExternalComponents();
	ruleUrlInput.focus();
};
ruleUrlInput.onclick = ruleUrlInput.onkeyup = ruleUrlInput.onchange = async () => {
	ruleAddButton.disabled = !ruleUrlInput.value;
	const rules = await browser.runtime.sendMessage({ method: "config.getRules" });
	if (rules.find(rule => rule.url == ruleUrlInput.value)) {
		ruleAddButton.disabled = true;
	}
};
ruleEditUrlInput.onclick = ruleEditUrlInput.onkeyup = ruleEditUrlInput.onchange = async () => {
	ruleEditButton.disabled = !ruleEditUrlInput.value;
	const rules = await browser.runtime.sendMessage({ method: "config.getRules" });
	if (rules.find(rule => rule.url == ruleEditUrlInput.value)) {
		ruleEditButton.disabled = true;
	}
};
ruleCancelButton.onclick = async () => {
	ruleEditUrlInput.value = lastURLValue;
	ruleEditProfileInput.value = lastProfileValue;
	ruleEditAutoSaveProfileInput.value = lastAutoSaveProfileValue;
	lastURLValue = "";
	lastProfileValue = "";
	lastAutoSaveProfileValue = "";
};
if (getLocalStorageItem("optionShowAutoSaveProfile")) {
	showAutoSaveProfileInput.checked = true;
	rulesContainerElement.classList.remove("compact");
}
showAutoSaveProfileInput.addEventListener("click", () => {
	if (showAutoSaveProfileInput.checked) {
		setLocalStorageItem("optionShowAutoSaveProfile", 1);
		rulesContainerElement.classList.remove("compact");
	} else {
		removeLocalStorageItem("optionShowAutoSaveProfile");
		rulesContainerElement.classList.add("compact");
	}
}, false);
if (getLocalStorageItem("optionShowAllProfiles")) {
	showAllProfilesInput.checked = true;
}
showAllProfilesInput.addEventListener("click", () => {
	if (showAllProfilesInput.checked) {
		setLocalStorageItem("optionShowAllProfiles", 1);
	} else {
		removeLocalStorageItem("optionShowAllProfiles");
	}
}, false);
addProfileButton.addEventListener("click", async event => {
	const profileName = await prompt(browser.i18n.getMessage("profileAddPrompt"), event.clientY + 50);
	if (profileName) {
		try {
			await browser.runtime.sendMessage({ method: "config.createProfile", profileName, fromProfileName: profileNamesInput.value });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (sidePanelDisplay) {
			await refresh();
		} else {
			await refresh(profileName);
		}
		await refreshExternalComponents();
	}
}, false);
deleteProfileButton.addEventListener("click", async event => {
	if (await confirm(browser.i18n.getMessage("profileDeleteConfirm"), event.clientY + 50)) {
		try {
			await browser.runtime.sendMessage({ method: "config.deleteProfile", profileName: profileNamesInput.value });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		profileNamesInput.value = null;
		await refresh();
		await refreshExternalComponents();
	}
}, false);
renameProfileButton.addEventListener("click", async event => {
	const profileName = await prompt(browser.i18n.getMessage("profileRenamePrompt"), event.clientY + 50, profileNamesInput.value);
	if (profileName) {
		try {
			await browser.runtime.sendMessage({ method: "config.renameProfile", profileName: profileNamesInput.value, newProfileName: profileName });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		await refresh(profileName);
		await refreshExternalComponents();
	}
}, false);
resetButton.addEventListener("click", async event => {
	const choice = await reset(event.clientY - 250);
	if (choice) {
		if (choice == "all") {
			await browser.runtime.sendMessage({ method: "config.resetProfiles" });
			await refresh(DEFAULT_PROFILE_NAME);
			await refreshExternalComponents();
		}
		if (choice == "current") {
			await browser.runtime.sendMessage({ method: "config.resetProfile", profileName: profileNamesInput.value });
			await refresh();
			await refreshExternalComponents();
		}
		await update();
	}
}, false);
exportButton.addEventListener("click", async () => {
	const response = await browser.runtime.sendMessage({ method: "config.exportConfig" });
	if (response.filename && response.textContent) {
		const link = document.createElement("a");
		link.download = response.filename;
		link.href = "data:application/octet-stream;base64," + btoa(unescape(encodeURIComponent(response.textContent)));
		link.target = "_blank";
		link.dispatchEvent(new MouseEvent("click"));
	}
}, false);
importButton.addEventListener("click", event => {
	const positionY = event.clientY + 50;
	fileInput.onchange = async () => {
		if (fileInput.files.length) {
			const config = JSON.parse(await getText(fileInput.files[0]));
			Object.keys(config.profiles).forEach(profileName => {
				const profile = config.profiles[profileName];
				if (profile.saveToGDrive && !profile.forceWebAuthFlow) {
					profile.saveToGDrive = false;
				}
				profile.saveToClipboard = false;
				profile.saveWithCompanion = false;
				profile.saveCreatedBookmarks = false;
				profile.passReferrerOnError = false;
			});
			try {
				await browser.runtime.sendMessage({ method: "config.importConfig", config });
			} catch (error) {
				await alert(browser.i18n.getMessage("optionsImportError") + " " + error.message, positionY);
			}
			await refresh(DEFAULT_PROFILE_NAME);
			await refreshExternalComponents();
			fileInput.value = "";
		}
	};
	fileInput.click();
}, false);
autoSaveUnloadInput.addEventListener("click", async () => {
	if (!autoSaveLoadInput.checked && !autoSaveUnloadInput.checked) {
		autoSaveLoadOrUnloadInput.checked = true;
	}
}, false);
autoSaveLoadInput.addEventListener("click", async () => {
	if (!autoSaveLoadInput.checked && !autoSaveUnloadInput.checked) {
		autoSaveLoadOrUnloadInput.checked = true;
	}
}, false);
autoSaveLoadOrUnloadInput.addEventListener("click", async () => {
	if (autoSaveLoadOrUnloadInput.checked) {
		autoSaveUnloadInput.checked = autoSaveLoadInput.checked = false;
	} else {
		autoSaveUnloadInput.checked = false;
	}
}, false);
expandAllButton.addEventListener("click", () => {
	if (expandAllButton.className) {
		expandAllButton.className = "";
	} else {
		expandAllButton.className = "opened";
	}
	document.querySelectorAll("details").forEach(detailElement => detailElement.open = Boolean(expandAllButton.className));
}, false);
saveToFilesystemInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"]), false);
saveToClipboardInput.addEventListener("click", () => disableDestinationPermissions(["nativeMessaging"]), false);
saveWithCompanionInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite"]), false);
saveToGDriveInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"], false), false);
saveToDropboxInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"], true, false), false);
saveWithWebDAVInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"]), false);
saveWithMCPInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"]), false);
saveToRestFormApiInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"]), false);
sharePageInput.addEventListener("click", () => disableDestinationPermissions(["clipboardWrite", "nativeMessaging"]), false);
saveCreatedBookmarksInput.addEventListener("click", saveCreatedBookmarks, false);
passReferrerOnErrorInput.addEventListener("click", passReferrerOnError, false);
autoSaveExternalSaveInput.addEventListener("click", () => enableExternalSave(autoSaveExternalSaveInput), false);
saveWithCompanionInput.addEventListener("click", () => enableExternalSave(saveWithCompanionInput), false);
saveToClipboardInput.addEventListener("click", onClickSaveToClipboard, false);
saveToGDriveInput.addEventListener("click", onClickSaveToGDrive, false);
addProofInput.addEventListener("click", async event => {
	if (addProofInput.checked) {
		addProofInput.checked = false;
		if (await confirm(getAddProofConfirmMessage(), event.clientY - 100)) {
			addProofInput.checked = true;
			woleetKeyInput.disabled = false;
		}
		await update();
	}
});
proofMethodInput.addEventListener("change", async () => {
	if (addProofInput.checked && !(await confirm(getAddProofConfirmMessage(), proofMethodInput.getBoundingClientRect().top - 100))) {
		proofMethodInput.value = proofMethod;
	}
	proofMethod = proofMethodInput.value;
	await update();
}, false);
externalCaptureAllowedIdsInput.addEventListener("change", updateExternalCapturePermissions, false);
externalCaptureDeniedIdsInput.addEventListener("change", updateExternalCapturePermissions, false);
externalCaptureApproveButton.addEventListener("click", () => respondExternalCaptureRequest(true), false);
autoSaveTabGroupsPermissionButton.addEventListener("click", async () => {
	try {
		await browser.permissions.request({ permissions: [TAB_GROUPS_PERMISSION] });
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	await refreshAutoSaveTabs();
}, false);
autoSaveTabsSection.addEventListener("toggle", () => {
	if (autoSaveTabsSection.open) {
		refreshAutoSaveTabs();
	}
}, false);
externalCaptureDenyButton.addEventListener("click", () => respondExternalCaptureRequest(false), false);
browser.runtime.sendMessage({ method: "config.isSync" }).then(data => synchronizeInput.checked = data.sync);
synchronizeInput.addEventListener("click", async event => {
	if (synchronizeInput.checked) {
		try {
			await browser.runtime.sendMessage({ method: "config.enableSync" });
		} catch (error) {
			synchronizeInput.checked = false;
			await alert(browser.i18n.getMessage("optionSynchronizeError") + " " + error.message, event.clientY + 50);
		}
		await refresh(DEFAULT_PROFILE_NAME);
	} else {
		await browser.runtime.sendMessage({ method: "config.disableSync" });
		await refresh();
	}
}, false);
insertEmbeddedImageInput.addEventListener("click", () => {
	if (insertEmbeddedImageInput.checked) {
		insertEmbeddedScreenshotImageInput.checked = true;
	} else {
		insertEmbeddedScreenshotImageInput.checked = false;
		insertEmbeddedCustomImageInput.checked = false;
	}
}, false);
fileFormatSelectInput.addEventListener("change", () => {
	if (fileFormatSelectInput.value == "html") {
		insertEmbeddedScreenshotImageInput.checked = false;
		insertEmbeddedCustomImageInput.checked = false;
	} else if (saveToClipboardInput.checked) {
		saveToFilesystemInput.checked = true;
	}
}, false);
replacementCharactersInput.addEventListener("input", () => {
	const validCharacters = testReplacedCharacters(replacementCharactersInput.value);
	replacementCharactersInput.classList.toggle("invalid-characters", Boolean(replacementCharactersInput.value) && !validCharacters);
	replacementAddButton.disabled = !validCharacters;
}, false);
replacementCreateElement.onsubmit = async event => {
	event.preventDefault();
	if (testReplacedCharacters(replacementCharactersInput.value)) {
		const replacementElement = replacementViewElement.cloneNode(true);
		replacementElement.querySelector(".replacement-characters-input").value = replacementCharactersInput.value;
		replacementElement.querySelector(".replacement-character-input").value = replacementCharacterInput.value;
		replacementElement.hidden = false;
		replacementElement.className = "tr data";
		replacementsDataElement.appendChild(replacementElement);
		replacementCharactersInput.value = replacementCharacterInput.value = "";
		replacementCharactersInput.classList.remove("invalid-characters");
		replacementAddButton.disabled = true;
		await update();
		await refresh();
		replacementCharactersInput.focus();
	}
};
filenameReplacementsPreviewInput.addEventListener("input", displayReplacementsPreview, false);
filenameReplacementCharacterInput.addEventListener("input", () => {
	displayReplacementCharacterPlaceholders();
	displayReplacementsPreview();
}, false);
filenameReplacementsResetButton.addEventListener("click", async () => {
	displayReplacements(getReplacements({
		filenameReplacedCharacters: DEFAULT_FILENAME_REPLACED_CHARACTERS,
		filenameReplacementCharacters: DEFAULT_FILENAME_REPLACEMENT_CHARACTERS
	}));
	await update();
	await refresh();
}, false);
document.body.onchange = async event => {
	let target = event.target;
	if (target.classList.contains("replacement-input")) {
		return;
	}
	if (target.classList.contains(AUTO_SAVE_TABS_INPUT_CLASS)) {
		await updateAutoSaveTabs();
		return;
	}
	if (target != ruleUrlInput &&
		target != ruleProfileInput &&
		target != ruleAutoSaveProfileInput &&
		target != ruleEditUrlInput &&
		target != ruleEditProfileInput &&
		target != ruleEditAutoSaveProfileInput &&
		target != showAutoSaveProfileInput &&
		target != saveCreatedBookmarksInput &&
		target != proofMethodInput &&
		target != passReferrerOnErrorInput &&
		target != externalCaptureAllowedIdsInput &&
		target != externalCaptureDeniedIdsInput) {
		if (target != profileNamesInput && target != showAllProfilesInput) {
			await update();
		}
		if (target == profileNamesInput) {
			await refresh(profileNamesInput.value);
			if (sidePanelDisplay) {
				const tabsData = await browser.runtime.sendMessage({ method: "tabsData.get" });
				tabsData.profileName = profileNamesInput.value;
				await browser.runtime.sendMessage({ method: "tabsData.set", tabsData: tabsData });
				await browser.runtime.sendMessage({ method: "ui.refreshMenu" });
			}
		} else {
			if (target == contextMenuEnabledInput) {
				await browser.runtime.sendMessage({ method: "ui.refreshMenu" });
			}
			if (target == openEditorInput) {
				await browser.runtime.sendMessage({ method: "ui.refreshMenu" });
			}
			await refresh();
		}
	}
};

addProfileButton.title = browser.i18n.getMessage("profileAddButtonTooltip");
deleteProfileButton.title = browser.i18n.getMessage("profileDeleteButtonTooltip");
renameProfileButton.title = browser.i18n.getMessage("profileRenameButtonTooltip");
removeHiddenElementsLabel.textContent = browser.i18n.getMessage("optionRemoveHiddenElements");
removedElementsSelectorLabel.textContent = browser.i18n.getMessage("optionRemovedElementsSelector");
removeUnusedStylesLabel.textContent = browser.i18n.getMessage("optionRemoveUnusedStyles");
removeUnusedFontsLabel.textContent = browser.i18n.getMessage("optionRemoveUnusedFonts");
removeUnusedGlyphsLabel.textContent = browser.i18n.getMessage("optionRemoveUnusedGlyphs");
removeFramesLabel.textContent = browser.i18n.getMessage("optionRemoveFrames");
blockScriptsLabel.textContent = browser.i18n.getMessage("optionResourceScript");
blockAudiosLabel.textContent = browser.i18n.getMessage("optionResourceAudio");
blockVideosLabel.textContent = browser.i18n.getMessage("optionResourceVideo");
blockFontsLabel.textContent = browser.i18n.getMessage("optionResourceFont");
blockStylesheetsLabel.textContent = browser.i18n.getMessage("optionResourceStylesheet");
blockImagesLabel.textContent = browser.i18n.getMessage("optionResourceImage");
linkBlockedImagesLabel.textContent = browser.i18n.getMessage("optionLinkBlockedImages");
acceptHeaderDocumentLabel.textContent = browser.i18n.getMessage("optionResourceDocument");
acceptHeaderScriptLabel.textContent = browser.i18n.getMessage("optionResourceScript");
acceptHeaderAudioLabel.textContent = browser.i18n.getMessage("optionResourceAudio");
acceptHeaderVideoLabel.textContent = browser.i18n.getMessage("optionResourceVideo");
acceptHeaderFontLabel.textContent = browser.i18n.getMessage("optionResourceFont");
acceptHeaderStylesheetLabel.textContent = browser.i18n.getMessage("optionResourceStylesheet");
acceptHeaderImageLabel.textContent = browser.i18n.getMessage("optionResourceImage");
saveRawPageLabel.textContent = browser.i18n.getMessage("optionSaveRawPage");
insertMetaCSPLabel.textContent = browser.i18n.getMessage("optionInsertMetaCSP");
insertCanonicalLinkLabel.textContent = browser.i18n.getMessage("optionInsertCanonicalLink");
saveToClipboardLabel.textContent = browser.i18n.getMessage("optionSaveToClipboard");
saveToFilesystemLabel.textContent = browser.i18n.getMessage("optionSaveToFilesystem");
sharePageLabel.textContent = browser.i18n.getMessage("optionSharePage");
addProofLabel.textContent = browser.i18n.getMessage("optionAddProof");
proofMethodLabel.textContent = browser.i18n.getMessage("optionProofMethod");
woleetKeyLabel.textContent = browser.i18n.getMessage("optionWoleetKey");
saveToGDriveLabel.textContent = browser.i18n.getMessage("optionSaveToGDrive");
saveToDropboxLabel.textContent = browser.i18n.getMessage("optionSaveToDropbox");
saveWithWebDAVLabel.textContent = browser.i18n.getMessage("optionSaveWithWebDAV");
webDAVURLLabel.textContent = browser.i18n.getMessage("optionWebDAVURL");
webDAVUserLabel.textContent = browser.i18n.getMessage("optionWebDAVUser");
webDAVPasswordLabel.textContent = browser.i18n.getMessage("optionWebDAVPassword");
saveWithMCPLabel.textContent = browser.i18n.getMessage("optionSaveWithMCP");
mcpServerUrlLabel.textContent = browser.i18n.getMessage("optionMCPServerUrl");
mcpAuthTokenLabel.textContent = browser.i18n.getMessage("optionMCPAuthToken");
saveToGitHubLabel.textContent = browser.i18n.getMessage("optionSaveToGitHub");
githubTokenLabel.textContent = browser.i18n.getMessage("optionGitHubToken");
githubUserLabel.textContent = browser.i18n.getMessage("optionGitHubUser");
githubRepositoryLabel.textContent = browser.i18n.getMessage("optionGitHubRepository");
githubBranchLabel.textContent = browser.i18n.getMessage("optionGitHubBranch");
saveToS3Label.textContent = browser.i18n.getMessage("optionSaveToS3");
S3DomainLabel.textContent = browser.i18n.getMessage("optionS3Domain");
S3RegionLabel.textContent = browser.i18n.getMessage("optionS3Region");
S3BucketLabel.textContent = browser.i18n.getMessage("optionS3Bucket");
S3AccessKeyLabel.textContent = browser.i18n.getMessage("optionS3AccessKey");
S3SecretKeyLabel.textContent = browser.i18n.getMessage("optionS3SecretKey");
saveWithCompanionLabel.textContent = browser.i18n.getMessage("optionSaveWithCompanion");
compressHTMLLabel.textContent = browser.i18n.getMessage("optionCompressHTML");
insertTextBodyLabel.textContent = browser.i18n.getMessage("optionInsertTextBody");
insertEmbeddedImageLabel.textContent = browser.i18n.getMessage("optionInsertEmbeddedImage");
insertEmbeddedCustomImageLabel.textContent = browser.i18n.getMessage("optionInsertEmbeddedCustomImage");
insertEmbeddedScreenshotImageLabel.textContent = browser.i18n.getMessage("optionInsertEmbeddedScreenshotImage");
groupDuplicateStylesheetsLabel.textContent = browser.i18n.getMessage("optionGroupDuplicateStylesheets");
moveStylesInHeadLabel.textContent = browser.i18n.getMessage("optionMoveStylesInHead");
customStylesheetLabel.textContent = browser.i18n.getMessage("optionCustomStylesheet");
imageReductionFactorLabel.textContent = browser.i18n.getMessage("optionImageReductionFactor");
imageQualityLabel.textContent = browser.i18n.getMessage("optionImageQuality");
loadDeferredContentLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContent");
loadDeferredContentMaxIdleTimeLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContentMaxIdleTime");
loadDeferredContentKeepZoomLevelLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContentKeepZoomLevel");
loadDeferredContentKeepEmulatedScreenSizeLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContentKeepEmulatedScreenSize");
loadDeferredContentDispatchScrollEventLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContentDispatchScrollEvent");
loadDeferredContentBeforeFramesLabel.textContent = browser.i18n.getMessage("optionLoadDeferredContentBeforeFrames");
addMenuEntryLabel.textContent = browser.i18n.getMessage("optionAddMenuEntry");
filenameTemplateLabel.textContent = browser.i18n.getMessage("optionFilenameTemplate");
filenameMaxLengthLabel.textContent = browser.i18n.getMessage("optionFilenameMaxLength");
filenameMaxLengthBytesUnitLabel.textContent = browser.i18n.getMessage("optionFilenameMaxLengthBytesUnit");
filenameMaxLengthCharsUnitLabel.textContent = browser.i18n.getMessage("optionFilenameMaxLengthCharsUnit");
filenameReplacementCharacterLabel.textContent = browser.i18n.getMessage("optionFilenameReplacementCharacter");
filenameReplacementsLabel.textContent = browser.i18n.getMessage("optionFilenameReplacements");
filenameReplacedCharactersLabel.textContent = filenameReplacedCharactersLabel.title = browser.i18n.getMessage("optionsFilenameReplacedCharacters");
filenameReplacementCharactersLabel.textContent = filenameReplacementCharactersLabel.title = browser.i18n.getMessage("optionsFilenameReplacementCharacters");
filenameReplacementsPreviewLabel.textContent = filenameReplacementsPreviewLabel.title = browser.i18n.getMessage("optionsFilenameReplacementsPreviewFilename");
filenameReplacementsPreviewResultLabel.textContent = filenameReplacementsPreviewResultLabel.title = browser.i18n.getMessage("optionsFilenameReplacementsPreviewResult");
filenameReplacementsPreviewInput.placeholder = browser.i18n.getMessage("optionsFilenameReplacementsPreviewPlaceholder");
filenameReplacementsResetButton.textContent = browser.i18n.getMessage("optionsFilenameReplacementsResetButton");
replacementCharactersInput.placeholder = browser.i18n.getMessage("optionsFilenameReplacedCharactersPlaceholder");
replacementAddButton.title = browser.i18n.getMessage("optionsAddFilenameReplacementTooltip");
replaceEmojisInFilenameLabel.textContent = browser.i18n.getMessage("optionReplaceEmojisInFilename");
saveFilenameTemplateDataLabel.textContent = browser.i18n.getMessage("optionSaveFilenameTemplateData");
shadowEnabledLabel.textContent = browser.i18n.getMessage("optionDisplayShadow");
setMaxResourceSizeLabel.textContent = browser.i18n.getMessage("optionSetMaxResourceSize");
maxResourceSizeLabel.textContent = browser.i18n.getMessage("optionMaxResourceSize");
setMaxResourceDelayLabel.textContent = browser.i18n.getMessage("optionSetMaxResourceDelay");
maxResourceDelayLabel.textContent = browser.i18n.getMessage("optionMaxResourceDelay");
confirmFilenameLabel.textContent = browser.i18n.getMessage("optionConfirmFilename");
filenameConflictActionLabel.textContent = browser.i18n.getMessage("optionFilenameConflictAction");
filenameConflictActionUniquifyLabel.textContent = browser.i18n.getMessage("optionFilenameConflictActionUniquify");
filenameConflictActionOverwriteLabel.textContent = browser.i18n.getMessage("optionFilenameConflictActionOverwrite");
filenameConflictActionPromptLabel.textContent = browser.i18n.getMessage("optionFilenameConflictActionPrompt");
filenameConflictActionSkipLabel.textContent = browser.i18n.getMessage("optionFilenameConflictActionSkip");
displayInfobarLabel.textContent = browser.i18n.getMessage("optionDisplayInfobar");
userScriptEnabledLabel.textContent = browser.i18n.getMessage("optionUserScriptEnabled");
displayStatsLabel.textContent = browser.i18n.getMessage("optionDisplayStats");
backgroundSaveLabel.textContent = browser.i18n.getMessage("optionBackgroundSave");
autoSaveDelayLabel.textContent = browser.i18n.getMessage("optionAutoSaveDelay");
autoSaveLoadLabel.textContent = browser.i18n.getMessage("optionAutoSaveLoad");
autoSaveUnloadLabel.textContent = browser.i18n.getMessage("optionAutoSaveUnload");
autoSaveLoadOrUnloadLabel.textContent = browser.i18n.getMessage("optionAutoSaveLoadOrUnload");
autoSaveDiscardLabel.textContent = browser.i18n.getMessage("optionAutoSaveDiscard");
autoSaveRemoveLabel.textContent = browser.i18n.getMessage("optionAutoSaveRemove");
autoSaveRepeatLabel.textContent = browser.i18n.getMessage("optionAutoSaveRepeat");
autoSaveRepeatDelayLabel.textContent = browser.i18n.getMessage("optionAutoSaveRepeatDelay");
autoSaveExternalSaveLabel.textContent = browser.i18n.getMessage("optionAutoSaveExternalSave");
removeAlternativeFontsLabel.textContent = browser.i18n.getMessage("optionRemoveAlternativeFonts");
removeAlternativeImagesLabel.textContent = browser.i18n.getMessage("optionRemoveAlternativeImages");
removeAlternativeMediasLabel.textContent = browser.i18n.getMessage("optionRemoveAlternativeMedias");
applyPrintStylesheetsLabel.textContent = browser.i18n.getMessage("optionApplyPrintStylesheets");
saveCreatedBookmarksLabel.textContent = browser.i18n.getMessage("optionSaveCreatedBookmarks");
passReferrerOnErrorLabel.textContent = browser.i18n.getMessage("optionPassReferrerOnError");
replaceBookmarkURLLabel.textContent = browser.i18n.getMessage("optionReplaceBookmarkURL");
allowedBookmarkFoldersLabel.textContent = browser.i18n.getMessage("optionAllowedBookmarkFolders");
ignoredBookmarkFoldersLabel.textContent = browser.i18n.getMessage("optionIgnoredBookmarkFolders");
createRootDirectoryLabel.textContent = browser.i18n.getMessage("optionCreateRootDirectory");
archiveDedupPagesLabel.textContent = browser.i18n.getMessage("optionArchiveDedupPages");
archiveTableOfContentsLabel.textContent = browser.i18n.getMessage("optionArchiveTableOfContents");
archiveMarkUnarchivedLinksLabel.textContent = browser.i18n.getMessage("optionArchiveMarkUnarchivedLinks");
archivePageTransitionsLabel.textContent = browser.i18n.getMessage("optionArchivePageTransitions");
archivePageTransitionsAutoLabel.textContent = browser.i18n.getMessage("optionArchivePageTransitionsAuto");
archivePageTransitionsFadeLabel.textContent = browser.i18n.getMessage("optionArchivePageTransitionsFade");
archivePageTransitionsNoneLabel.textContent = browser.i18n.getMessage("optionArchivePageTransitionsNone");
disableCompressionLabel.textContent = browser.i18n.getMessage("optionDisableCompression");
preventAppendedDataLabel.textContent = browser.i18n.getMessage("optionPreventAppendedData");
passwordLabel.textContent = browser.i18n.getMessage("optionPassword");
groupDuplicateImagesLabel.textContent = browser.i18n.getMessage("optionGroupDuplicateImages");
titleLabel.textContent = browser.i18n.getMessage("optionsTitle");
setLinkLabel(optionsNewWindowLink, "optionsNewWindowLink");
setLinkLabel(optionsEditorLink, "optionsEditorLink");
userInterfaceLabel.textContent = browser.i18n.getMessage("optionsUserInterfaceSubTitle");
filenameLabel.textContent = browser.i18n.getMessage("optionsFileNameSubTitle");
htmlContentLabel.textContent = browser.i18n.getMessage("optionsHTMLContentSubTitle");
fileFormatLabel.textContent = browser.i18n.getMessage("optionsFileFormatSubTitle");
fileFormatSelectHTMLLabel.textContent = browser.i18n.getMessage("optionFileFormatSelectHTML");
fileFormatSelectSelfExtractingUniversalLabel.textContent = browser.i18n.getMessage("optionFileFormatSelectSelfExtractingUniversal");
fileFormatSelectSelfExtractingLabel.textContent = browser.i18n.getMessage("optionFileFormatSelectSelfExtracting");
fileFormatSelectZIPLabel.textContent = browser.i18n.getMessage("optionFileFormatSelectZIP");
fileFormatSelectLabel.textContent = browser.i18n.getMessage("optionFileFormat");
infobarLabel.textContent = browser.i18n.getMessage("optionsInfobarSubTitle");
imagesLabel.textContent = browser.i18n.getMessage("optionsImagesSubTitle");
stylesheetsLabel.textContent = browser.i18n.getMessage("optionsStylesheetsSubTitle");
deferredContentLabel.textContent = browser.i18n.getMessage("optionsDeferredContentSubTitle");
fontsLabel.textContent = browser.i18n.getMessage("optionsFontsSubTitle");
networkLabel.textContent = browser.i18n.getMessage("optionsNetworkSubTitle");
blockResourcesLabel.textContent = browser.i18n.getMessage("optionsBlockedResources");
acceptHeadersLabel.textContent = browser.i18n.getMessage("optionsAcceptHeaders");
destinationLabel.textContent = browser.i18n.getMessage("optionsDestinationSubTitle");
bookmarksLabel.textContent = browser.i18n.getMessage("optionsBookmarkSubTitle");
autoSaveLabel.textContent = browser.i18n.getMessage("optionsAutoSaveSubTitle");
miscLabel.textContent = browser.i18n.getMessage("optionsMiscSubTitle");
externalCapturePermissionsLabel.textContent = browser.i18n.getMessage("optionsExternalCapturePermissionsSubTitle");
externalCaptureAllowedIdsLabel.textContent = browser.i18n.getMessage("optionExternalCaptureAllowedIds");
externalCaptureDeniedIdsLabel.textContent = browser.i18n.getMessage("optionExternalCaptureDeniedIds");
helpLabel.textContent = browser.i18n.getMessage("optionsHelpLink");
infobarTemplateLabel.textContent = browser.i18n.getMessage("optionInfobarTemplate");
blockMixedContentLabel.textContent = browser.i18n.getMessage("optionBlockMixedContent");
saveOriginalURLsLabel.textContent = browser.i18n.getMessage("optionSaveOriginalURLs");
includeInfobarLabel.textContent = browser.i18n.getMessage("optionIncludeInfobar");
openInfobarLabel.textContent = browser.i18n.getMessage("optionOpenInfobar");
animateInfobarLabel.textContent = browser.i18n.getMessage("optionAnimateInfobar");
removeInfobarSavedDateLabel.textContent = browser.i18n.getMessage("optionRemoveInfobarSavedDate");
confirmInfobarLabel.textContent = browser.i18n.getMessage("optionConfirmInfobar");
autoCloseLabel.textContent = browser.i18n.getMessage("optionAutoClose");
buttonSaveSelectionLabel.textContent = browser.i18n.getMessage("optionButtonSaveSelection");
editorLabel.textContent = browser.i18n.getMessage("optionsEditorSubTitle");
openEditorLabel.textContent = browser.i18n.getMessage("optionOpenEditor");
openSavedPageLabel.textContent = browser.i18n.getMessage("optionOpenSavedPage");
autoOpenEditorLabel.textContent = browser.i18n.getMessage("optionAutoOpenEditor");
defaultEditorModeLabel.textContent = browser.i18n.getMessage("optionDefaultEditorMode");
defaultEditorModeNormalLabel.textContent = browser.i18n.getMessage("optionDefaultEditorModeNormal");
defaultEditorModeEditLabel.textContent = browser.i18n.getMessage("optionDefaultEditorModeEdit");
defaultEditorModeFormatLabel.textContent = browser.i18n.getMessage("optionDefaultEditorModeFormat");
defaultEditorModeCutLabel.textContent = browser.i18n.getMessage("optionDefaultEditorModeCut");
defaultEditorModeCutExternalLabel.textContent = browser.i18n.getMessage("optionDefaultEditorModeCutExternal");
applySystemThemeLabel.textContent = browser.i18n.getMessage("optionApplySystemTheme");
contentWidthLabel.textContent = browser.i18n.getMessage("optionContentWidth");
warnUnsavedPageLabel.textContent = browser.i18n.getMessage("optionWarnUnsavedPage");
displayInfobarInEditorLabel.textContent = browser.i18n.getMessage("optionDisplayInfobarInEditor");
resetButton.textContent = browser.i18n.getMessage("optionsResetButton");
exportButton.textContent = browser.i18n.getMessage("optionsExportButton");
importButton.textContent = browser.i18n.getMessage("optionsImportButton");
resetButton.title = browser.i18n.getMessage("optionsResetTooltip");
autoSettingsLabel.textContent = browser.i18n.getMessage("optionsAutoSettingsSubTitle");
globalSettingsLabel.textContent = browser.i18n.getMessage("optionsGlobalSettingsSubTitle");
autoSaveTabsLabel.textContent = browser.i18n.getMessage("optionsAutoSaveTabsSubTitle");
autoSaveTabsDescriptionLabel.textContent = browser.i18n.getMessage("optionAutoSaveTabsDescription");
autoSaveTabGroupsLabel.textContent = browser.i18n.getMessage("optionAutoSaveTabGroups");
autoSaveTabGroupsPermissionButton.textContent = browser.i18n.getMessage("optionAutoSaveTabGroupsPermission");
autoSaveTabGroupsEmptyLabel.textContent = browser.i18n.getMessage("optionAutoSaveTabGroupsEmpty");
autoSaveContainersLabel.textContent = browser.i18n.getMessage("optionAutoSaveContainers");
autoSettingsUrlLabel.textContent = autoSettingsUrlLabel.title = browser.i18n.getMessage("optionsAutoSettingsUrl");
autoSettingsProfileLabel.textContent = autoSettingsProfileLabel.title = browser.i18n.getMessage("optionsAutoSettingsProfile");
autoSettingsAutoSaveProfileLabel.textContent = autoSettingsAutoSaveProfileLabel.title = browser.i18n.getMessage("optionsAutoSettingsAutoSaveProfile");
ruleAddButton.title = browser.i18n.getMessage("optionsAddRuleTooltip");
ruleEditButton.title = browser.i18n.getMessage("optionsValidateChangesTooltip");
ruleCancelButton.title = browser.i18n.getMessage("optionsCancelChangesTooltip");
rulesDeleteAllButton.title = browser.i18n.getMessage("optionsDeleteRulesTooltip");
showAllProfilesLabel.textContent = browser.i18n.getMessage("optionsAutoSettingsShowAllProfiles");
showAutoSaveProfileLabel.textContent = browser.i18n.getMessage("optionsAutoSettingsShowAutoSaveProfile");
ruleUrlInput.placeholder = ruleEditUrlInput.placeholder = browser.i18n.getMessage("optionsAutoSettingsUrlPlaceholder");
synchronizeLabel.textContent = browser.i18n.getMessage("optionSynchronize");
customShortcutLabel.textContent = browser.i18n.getMessage("optionCustomShortcut");
customShortcutDefaultLabel.textContent = browser.i18n.getMessage("optionCustomShortcutDefault");
customShortcut1Label.textContent = browser.i18n.getMessage("commandCustomShortcut0");
customShortcut2Label.textContent = browser.i18n.getMessage("commandCustomShortcut1");
customShortcut3Label.textContent = browser.i18n.getMessage("commandCustomShortcut2");
customShortcut4Label.textContent = browser.i18n.getMessage("commandCustomShortcut3");
customShortcut5Label.textContent = browser.i18n.getMessage("commandCustomShortcut4");
customShortcut6Label.textContent = browser.i18n.getMessage("commandCustomShortcut5");
customShortcut7Label.textContent = browser.i18n.getMessage("commandCustomShortcut6");
customShortcut8Label.textContent = browser.i18n.getMessage("commandCustomShortcut7");
customShortcut9Label.textContent = browser.i18n.getMessage("commandCustomShortcut8");
customShortcut10Label.textContent = browser.i18n.getMessage("commandCustomShortcut9");
resetAllButton.textContent = browser.i18n.getMessage("optionsResetAllButton");
resetCurrentButton.textContent = browser.i18n.getMessage("optionsResetCurrentButton");
resetCancelButton.textContent = promptCancelButton.textContent = cancelButton.textContent = browser.i18n.getMessage("optionsCancelButton");
confirmButton.textContent = promptConfirmButton.textContent = browser.i18n.getMessage("optionsOKButton");
externalCaptureApproveButton.textContent = browser.i18n.getMessage("optionsExternalCaptureApproveButton");
externalCaptureDenyButton.textContent = browser.i18n.getMessage("optionsExternalCaptureDenyButton");
document.documentElement.lang = browser.i18n.getUILanguage();
document.documentElement.dir = browser.i18n.getMessage("@@bidi_dir");
document.getElementById("resetConfirmLabel").textContent = browser.i18n.getMessage("optionsResetConfirm");
saveToRestFormApiLabel.textContent = browser.i18n.getMessage("optionSaveToRestFormApi");
saveToRestFormApiUrlLabel.textContent = browser.i18n.getMessage("optionRestFormApiUrl");
saveToRestFormApiFileFieldNameLabel.textContent = browser.i18n.getMessage("optionRestFormApiFileFieldName");
saveToRestFormApiUrlFieldNameLabel.textContent = browser.i18n.getMessage("optionRestFormApiUrlFieldName");
saveToRestFormApiTokenLabel.textContent = browser.i18n.getMessage("optionRestFormApiToken");

if (location.href.endsWith("#")) {
	optionsNewWindowLink.remove();
	document.documentElement.classList.add("maximized");
}
let tabsData;
browser.runtime.sendMessage({ method: "tabsData.get" }).then(allTabsData => {
	tabsData = allTabsData;
	return refresh(tabsData.profileName);
});
getHelpContents();
initExternalCapturePermissions();
refreshAutoSaveTabs();

async function displayFileAccessWarning() {
	let fileAccessAllowed, firefoxVersion;
	try {
		fileAccessAllowed = await browser.extension.isAllowedFileSchemeAccess();
		if (browser.runtime.getBrowserInfo) {
			firefoxVersion = parseInt((await browser.runtime.getBrowserInfo()).version, 10);
		}
	} catch {
		fileAccessAllowed = true;
	}
	if (!fileAccessAllowed && (firefoxVersion === undefined || firefoxVersion >= 153)) {
		document.getElementById("fileAccessWarningLabel").textContent = browser.i18n.getMessage(firefoxVersion === undefined ? "optionDisplayInfobarFileAccessChromium" : "optionDisplayInfobarFileAccessFirefox");
		document.getElementById("fileAccessWarning").hidden = false;
	}
}

function setLinkLabel(linkElement, messageName) {
	const label = browser.i18n.getMessage(messageName);
	linkElement.title = label;
	linkElement.setAttribute("aria-label", label);
}

function init() {
	if (!AUTO_SAVE_SUPPORTED) {
		document.getElementById("autoSaveSection").hidden = true;
		document.getElementById("showAutoSaveProfileOption").hidden = true;
		rulesContainerElement.classList.add("compact");
	}
	if (!AUTOCLOSE_SUPPORTED) {
		document.getElementById("autoCloseOption").hidden = true;
	}
	if (!SYNC_SUPPORTED) {
		synchronizeInput.parentElement.hidden = true;
	}
	if (!BACKGROUND_SAVE_SUPPORTED) {
		document.getElementById("backgroundSaveOptions").hidden = true;
		document.getElementById("confirmFilenameOption").hidden = true;
		document.getElementById("filenameConflictAction").hidden = true;
	}
	if (!BOOKMARKS_API_SUPPORTED) {
		document.getElementById("bookmarksOptions").hidden = true;
	}
	if (!AUTO_OPEN_EDITOR_SUPPORTED) {
		document.getElementById("autoOpenEditorOption").hidden = true;
	}
	if (INFOBAR_SUPPORTED) {
		displayFileAccessWarning();
	} else {
		document.getElementById("displayInfobarOption").hidden = true;
	}
	if (!EXTERNAL_CAPTURE_SUPPORTED) {
		externalCapturePermissionsSection.hidden = true;
	}
	if (!IDENTITY_API_SUPPORTED) {
		document.getElementById("saveToGDriveOption").hidden = true;
		document.getElementById("saveToDropboxOption").hidden = true;
	}
	if (!CLIPBOARD_API_SUPPORTED) {
		document.getElementById("saveToClipboardOption").hidden = true;
	}
	if (!NATIVE_API_API_SUPPORTED) {
		document.getElementById("saveWithCompanionOption").hidden = true;
	}
	if (!WEB_BLOCKING_API_SUPPORTED) {
		document.getElementById("passReferrerOnErrorOption").hidden = true;
	}
	if (!SHARE_API_SUPPORTED) {
		document.getElementById("sharePageOption").hidden = true;
	}
}

async function refresh(profileName) {
	const [profiles, rules, companionState] = await Promise.all([
		browser.runtime.sendMessage({ method: "config.getProfiles" }),
		browser.runtime.sendMessage({ method: "config.getRules" }),
		browser.runtime.sendMessage({ method: "companion.state" })]);
	const selectedProfileName = profileName || profileNamesInput.value || DEFAULT_PROFILE_NAME;
	Array.from(profileNamesInput.childNodes).forEach(node => node.remove());
	profileNamesInput.options.length = 0;
	ruleProfileInput.options.length = 0;
	ruleAutoSaveProfileInput.options.length = 0;
	ruleEditProfileInput.options.length = 0;
	ruleEditAutoSaveProfileInput.options.length = 0;
	let optionElement = document.createElement("option");
	optionElement.value = DEFAULT_PROFILE_NAME;
	optionElement.textContent = browser.i18n.getMessage("profileDefaultSettings");
	[CURRENT_PROFILE_NAME].concat(...Object.keys(profiles)).forEach(profileName => {
		const optionElement = document.createElement("option");
		optionElement.value = optionElement.textContent = profileName;
		if (profileName == DEFAULT_PROFILE_NAME) {
			optionElement.textContent = browser.i18n.getMessage("profileDefaultSettings");
		}
		if (profileName != CURRENT_PROFILE_NAME) {
			profileNamesInput.appendChild(optionElement);
		}
		ruleProfileInput.appendChild(optionElement.cloneNode(true));
		ruleAutoSaveProfileInput.appendChild(optionElement.cloneNode(true));
		ruleEditProfileInput.appendChild(optionElement.cloneNode(true));
		ruleEditAutoSaveProfileInput.appendChild(optionElement.cloneNode(true));
	});
	profileNamesInput.disabled = profileNamesInput.options.length == 1;
	optionElement = document.createElement("option");
	optionElement.value = DISABLED_PROFILE_NAME;
	optionElement.textContent = browser.i18n.getMessage("profileDisabled");
	ruleEditProfileInput.appendChild(optionElement.cloneNode(true));
	ruleProfileInput.appendChild(optionElement.cloneNode(true));
	ruleAutoSaveProfileInput.appendChild(optionElement);
	ruleEditAutoSaveProfileInput.appendChild(optionElement.cloneNode(true));
	const rulesDataElement = rulesElement.querySelector(".rules-data");
	Array.from(rulesDataElement.childNodes).forEach(node => (!node.className || !node.className.includes("rule-edit")) && node.remove());
	const editURLElement = rulesElement.querySelector(".rule-edit");
	createURLElement.hidden = false;
	editURLElement.hidden = true;
	ruleProfileInput.value = ruleAutoSaveProfileInput.value = selectedProfileName;
	let rulesDisplayed;
	rules.forEach(rule => {
		if (showAllProfilesInput.checked || selectedProfileName == rule.profile || selectedProfileName == rule.autoSaveProfile) {
			rulesDisplayed = true;
			const ruleElement = rulesElement.querySelector(".rule-view").cloneNode(true);
			const ruleUrlElement = ruleElement.querySelector(".rule-url");
			const ruleProfileElement = ruleElement.querySelector(".rule-profile");
			const ruleAutoSaveProfileElement = ruleElement.querySelector(".rule-autosave-profile");
			ruleUrlElement.textContent = ruleUrlElement.title = rule.url;
			const ruleError = getRuleError(rule.url);
			if (ruleError) {
				ruleUrlElement.classList.add("rule-invalid");
				ruleUrlElement.title = ruleError;
			}
			ruleProfileElement.textContent = ruleProfileElement.title = getProfileText(rule.profile);
			ruleAutoSaveProfileElement.textContent = ruleAutoSaveProfileElement.title = getProfileText(rule.autoSaveProfile);
			ruleElement.hidden = false;
			ruleElement.className = "tr data";
			rulesDataElement.appendChild(ruleElement);
			const ruleDeleteButton = ruleElement.querySelector(".rule-delete-button");
			const ruleUpdateButton = ruleElement.querySelector(".rule-update-button");
			ruleDeleteButton.title = browser.i18n.getMessage("optionsDeleteRuleTooltip");
			ruleDeleteButton.addEventListener("click", async event => {
				if (await confirm(browser.i18n.getMessage("optionsDeleteRuleConfirm"), event.clientY - 100)) {
					await browser.runtime.sendMessage({ method: "config.deleteRule", url: rule.url });
					await refresh();
					await refreshExternalComponents();
				}
			}, false);
			ruleUpdateButton.title = browser.i18n.getMessage("optionsUpdateRuleTooltip");
			ruleUpdateButton.addEventListener("click", async () => {
				if (editURLElement.hidden) {
					createURLElement.hidden = true;
					editURLElement.hidden = false;
					rulesDataElement.replaceChild(editURLElement, ruleElement);
					ruleEditUrlInput.value = lastURLValue = rule.url;
					ruleEditProfileInput.value = lastProfileValue = rule.profile;
					ruleEditAutoSaveProfileInput.value = lastAutoSaveProfileValue = rule.autoSaveProfile;
					ruleEditUrlInput.focus();
					editURLElement.onsubmit = async event => {
						event.preventDefault();
						if (await alertInvalidRule(ruleEditUrlInput)) {
							return;
						}
						rulesElement.appendChild(editURLElement);
						await browser.runtime.sendMessage({ method: "config.updateRule", url: rule.url, newUrl: ruleEditUrlInput.value, profileName: ruleEditProfileInput.value, autoSaveProfileName: ruleEditAutoSaveProfileInput.value });
						await refresh();
						await refreshExternalComponents();
						ruleUrlInput.focus();
					};
					editURLElement.onkeyup = event => {
						if (event.key == "Escape") {
							ruleCancelButton.click();
						}
					};
				}
			}, false);
		}
	});
	rulesDeleteAllButton.disabled = !rulesDisplayed;
	rulesElement.appendChild(createURLElement);
	profileNamesInput.value = selectedProfileName;
	renameProfileButton.disabled = deleteProfileButton.disabled = profileNamesInput.value == DEFAULT_PROFILE_NAME;
	const profileOptions = profiles[selectedProfileName];
	removeHiddenElementsInput.checked = profileOptions.removeHiddenElements;
	removedElementsSelectorInput.value = profileOptions.removedElementsSelector;
	removeUnusedStylesInput.checked = profileOptions.removeUnusedStyles;
	removeUnusedFontsInput.checked = profileOptions.removeUnusedFonts;
	removeUnusedGlyphsInput.checked = profileOptions.removeUnusedGlyphs;
	removeFramesInput.checked = profileOptions.removeFrames;
	blockScriptsInput.checked = profileOptions.blockScripts;
	blockVideosInput.checked = profileOptions.blockVideos;
	blockAudiosInput.checked = profileOptions.blockAudios;
	blockFontsInput.checked = profileOptions.blockFonts;
	blockStylesheetsInput.checked = profileOptions.blockStylesheets;
	blockImagesInput.checked = profileOptions.blockImages;
	linkBlockedImagesInput.checked = profileOptions.linkBlockedImages;
	linkBlockedImagesInput.disabled = !profileOptions.blockImages;
	acceptHeaderDocumentInput.value = profileOptions.acceptHeaders.document;
	acceptHeaderScriptInput.value = profileOptions.acceptHeaders.script;
	acceptHeaderAudioInput.value = profileOptions.acceptHeaders.audio;
	acceptHeaderVideoInput.value = profileOptions.acceptHeaders.video;
	acceptHeaderFontInput.value = profileOptions.acceptHeaders.font;
	acceptHeaderStylesheetInput.value = profileOptions.acceptHeaders.stylesheet;
	acceptHeaderImageInput.value = profileOptions.acceptHeaders.image;
	saveRawPageInput.checked = profileOptions.saveRawPage;
	insertMetaCSPInput.checked = profileOptions.insertMetaCSP;
	insertCanonicalLinkInput.checked = profileOptions.insertCanonicalLink;
	saveToClipboardInput.checked = profileOptions.saveToClipboard && !profileOptions.compressContent;
	saveToClipboardInput.disabled = profileOptions.compressContent;
	addProofInput.checked = profileOptions.addProof;
	proofMethodInput.value = proofMethod = profileOptions.proofMethod;
	woleetKeyInput.value = profileOptions.woleetKey;
	woleetKeyInput.disabled = !profileOptions.addProof;
	saveToGDriveInput.checked = profileOptions.saveToGDrive;
	saveToDropboxInput.checked = profileOptions.saveToDropbox;
	saveWithWebDAVInput.checked = profileOptions.saveWithWebDAV;
	webDAVURLInput.value = profileOptions.webDAVURL;
	webDAVURLInput.disabled = !profileOptions.saveWithWebDAV;
	webDAVUserInput.value = profileOptions.webDAVUser;
	webDAVUserInput.disabled = !profileOptions.saveWithWebDAV;
	webDAVPasswordInput.value = profileOptions.webDAVPassword;
	webDAVPasswordInput.disabled = !profileOptions.saveWithWebDAV;
	saveWithMCPInput.checked = profileOptions.saveWithMCP;
	mcpServerUrlInput.value = profileOptions.mcpServerUrl;
	mcpServerUrlInput.disabled = !profileOptions.saveWithMCP;
	mcpAuthTokenInput.value = profileOptions.mcpAuthToken;
	mcpAuthTokenInput.disabled = !profileOptions.saveWithMCP;
	saveToGitHubInput.checked = profileOptions.saveToGitHub;
	githubTokenInput.value = profileOptions.githubToken;
	githubTokenInput.disabled = !profileOptions.saveToGitHub;
	githubUserInput.value = profileOptions.githubUser;
	githubUserInput.disabled = !profileOptions.saveToGitHub;
	githubRepositoryInput.value = profileOptions.githubRepository;
	githubRepositoryInput.disabled = !profileOptions.saveToGitHub;
	githubBranchInput.value = profileOptions.githubBranch;
	githubBranchInput.disabled = !profileOptions.saveToGitHub;
	saveWithCompanionInput.checked = profileOptions.saveWithCompanion;
	saveToRestFormApiInput.checked = profileOptions.saveToRestFormApi;
	saveToRestFormApiUrlInput.value = profileOptions.saveToRestFormApiUrl;
	saveToRestFormApiUrlInput.disabled = !profileOptions.saveToRestFormApi;
	saveToRestFormApiTokenInput.value = profileOptions.saveToRestFormApiToken;
	saveToRestFormApiTokenInput.disabled = !profileOptions.saveToRestFormApi;
	saveToRestFormApiFileFieldNameInput.value = profileOptions.saveToRestFormApiFileFieldName;
	saveToRestFormApiFileFieldNameInput.disabled = !profileOptions.saveToRestFormApi;
	saveToRestFormApiUrlFieldNameInput.value = profileOptions.saveToRestFormApiUrlFieldName;
	saveToRestFormApiUrlFieldNameInput.disabled = !profileOptions.saveToRestFormApi;
	saveToS3Input.checked = profileOptions.saveToS3;
	S3DomainInput.value = profileOptions.S3Domain;
	S3DomainInput.disabled = !profileOptions.saveToS3;
	S3RegionInput.value = profileOptions.S3Region;
	S3RegionInput.disabled = !profileOptions.saveToS3;
	S3BucketInput.value = profileOptions.S3Bucket;
	S3BucketInput.disabled = !profileOptions.saveToS3;
	S3AccessKeyInput.value = profileOptions.S3AccessKey;
	S3AccessKeyInput.disabled = !profileOptions.saveToS3;
	S3SecretKeyInput.value = profileOptions.S3SecretKey;
	S3SecretKeyInput.disabled = !profileOptions.saveToS3;
	sharePageInput.checked = profileOptions.sharePage;
	saveToFilesystemInput.checked = !profileOptions.saveToGDrive && !profileOptions.saveToGitHub && !profileOptions.saveToS3 && !profileOptions.saveWithCompanion && (!profileOptions.saveToClipboard || profileOptions.compressContent) && !profileOptions.saveWithWebDAV && !profileOptions.saveWithMCP && !profileOptions.saveToDropbox && !profileOptions.saveToRestFormApi && !profileOptions.sharePage;
	compressHTMLInput.checked = profileOptions.compressHTML;
	groupDuplicateStylesheetsInput.checked = profileOptions.groupDuplicateStylesheets;
	moveStylesInHeadInput.checked = profileOptions.moveStylesInHead;
	customStylesheetInput.value = profileOptions.customStylesheet;
	loadDeferredContentInput.checked = profileOptions.loadDeferredContent;
	loadDeferredContentMaxIdleTimeInput.value = profileOptions.loadDeferredContentMaxIdleTime;
	loadDeferredContentKeepZoomLevelInput.checked = profileOptions.loadDeferredContentKeepZoomLevel;
	loadDeferredContentKeepZoomLevelInput.disabled = !profileOptions.loadDeferredContent;
	loadDeferredContentKeepEmulatedScreenSizeInput.checked = profileOptions.loadDeferredContentKeepEmulatedScreenSize;
	loadDeferredContentKeepEmulatedScreenSizeInput.disabled = !profileOptions.loadDeferredContent;
	loadDeferredContentMaxIdleTimeInput.disabled = !profileOptions.loadDeferredContent;
	loadDeferredContentDispatchScrollEventInput.checked = profileOptions.loadDeferredContentDispatchScrollEvent;
	loadDeferredContentDispatchScrollEventInput.disabled = !profileOptions.loadDeferredContent;
	loadDeferredContentBeforeFramesInput.checked = profileOptions.loadDeferredContentBeforeFrames;
	loadDeferredContentBeforeFramesInput.disabled = !profileOptions.loadDeferredContent;
	contextMenuEnabledInput.checked = profileOptions.contextMenuEnabled;
	filenameTemplateInput.value = profileOptions.filenameTemplate;
	filenameMaxLengthInput.value = profileOptions.filenameMaxLength;
	filenameMaxLengthUnitInput.value = profileOptions.filenameMaxLengthUnit;
	filenameReplacementCharacterInput.value = profileOptions.filenameReplacementCharacter;
	displayReplacements(getReplacements(profileOptions));
	replaceEmojisInFilenameInput.checked = profileOptions.replaceEmojisInFilename;
	saveFilenameTemplateDataInput.checked = profileOptions.saveFilenameTemplateData;
	shadowEnabledInput.checked = profileOptions.shadowEnabled;
	maxResourceSizeEnabledInput.checked = profileOptions.maxResourceSizeEnabled;
	maxResourceSizeInput.value = profileOptions.maxResourceSizeEnabled ? profileOptions.maxResourceSize : 10;
	maxResourceSizeInput.disabled = !profileOptions.maxResourceSizeEnabled;
	maxResourceDelayEnabledInput.checked = Boolean(profileOptions.networkTimeout);
	maxResourceDelayInput.value = profileOptions.networkTimeout ? profileOptions.networkTimeout / 1000 : 60;
	maxResourceDelayInput.disabled = !profileOptions.networkTimeout;
	confirmFilenameInput.checked = profileOptions.confirmFilename;
	filenameConflictActionInput.value = profileOptions.filenameConflictAction;
	displayInfobarInput.checked = profileOptions.displayInfobar;
	userScriptEnabledInput.checked = profileOptions.userScriptEnabled;
	displayStatsInput.checked = profileOptions.displayStats;
	backgroundSaveInput.checked = profileOptions.backgroundSave;
	autoSaveDelayInput.value = profileOptions.autoSaveDelay;
	autoSaveLoadInput.checked = !profileOptions.autoSaveLoadOrUnload && profileOptions.autoSaveLoad;
	autoSaveLoadOrUnloadInput.checked = profileOptions.autoSaveLoadOrUnload;
	autoSaveUnloadInput.checked = !profileOptions.autoSaveLoadOrUnload && profileOptions.autoSaveUnload;
	autoSaveLoadInput.disabled = profileOptions.autoSaveLoadOrUnload;
	autoSaveUnloadInput.disabled = profileOptions.autoSaveLoadOrUnload;
	autoSaveDiscardInput.checked = profileOptions.autoSaveDiscard;
	autoSaveRemoveInput.checked = profileOptions.autoSaveRemove;
	autoSaveRepeatInput.checked = profileOptions.autoSaveRepeat;
	autoSaveRepeatDelayInput.value = profileOptions.autoSaveRepeatDelay;
	autoSaveRepeatDelayInput.disabled = !profileOptions.autoSaveRepeat;
	autoSaveExternalSaveInput.checked = profileOptions.autoSaveExternalSave;
	autoSaveExternalSaveInput.parentElement.hidden = !companionState.enabled;
	removeAlternativeFontsInput.checked = profileOptions.removeAlternativeFonts;
	removeAlternativeImagesInput.checked = profileOptions.removeAlternativeImages;
	groupDuplicateImagesInput.checked = profileOptions.groupDuplicateImages;
	imageReductionFactorInput.value = profileOptions.imageReductionFactor;
	imageQualityInput.value = profileOptions.imageQuality;
	imageQualityInput.disabled = !(profileOptions.imageReductionFactor > 1);
	customShortcutInput.value = profileOptions.customShortcut || "";
	removeAlternativeMediasInput.checked = profileOptions.removeAlternativeMedias;
	applyPrintStylesheetsInput.checked = profileOptions.applyPrintStylesheets;
	saveCreatedBookmarksInput.checked = profileOptions.saveCreatedBookmarks;
	passReferrerOnErrorInput.checked = profileOptions.passReferrerOnError;
	replaceBookmarkURLInput.checked = profileOptions.replaceBookmarkURL;
	replaceBookmarkURLInput.disabled = !profileOptions.saveCreatedBookmarks;
	allowedBookmarkFoldersInput.value = profileOptions.allowedBookmarkFolders.map(folder => folder.replace(/,/g, "\\,")).join(",");
	allowedBookmarkFoldersInput.disabled = !profileOptions.saveCreatedBookmarks;
	ignoredBookmarkFoldersInput.value = profileOptions.ignoredBookmarkFolders.map(folder => folder.replace(/,/g, "\\,")).join(",");
	ignoredBookmarkFoldersInput.disabled = !profileOptions.saveCreatedBookmarks;
	fileFormatSelectInput.value = profileOptions.compressContent ? profileOptions.selfExtractingArchive ? profileOptions.extractDataFromPage ?
		"self-extracting-zip-universal" : "self-extracting-zip" : "zip" : "html";
	createRootDirectoryInput.checked = profileOptions.createRootDirectory;
	createRootDirectoryInput.disabled = !profileOptions.compressContent;
	archiveDedupPagesInput.checked = profileOptions.archiveDedupPages;
	archiveTableOfContentsInput.checked = profileOptions.archiveTableOfContents;
	archiveMarkUnarchivedLinksInput.checked = profileOptions.archiveMarkUnarchivedLinks;
	archivePageTransitionsInput.value = profileOptions.archivePageTransitions;
	disableCompressionInput.checked = profileOptions.disableCompression;
	disableCompressionInput.disabled = !profileOptions.compressContent;
	preventAppendedDataInput.checked = profileOptions.preventAppendedData;
	preventAppendedDataInput.disabled = !profileOptions.compressContent && !profileOptions.selfExtractingArchive;
	passwordInput.value = profileOptions.password;
	passwordInput.disabled = !profileOptions.compressContent;
	insertTextBodyInput.checked = profileOptions.insertTextBody;
	insertTextBodyInput.disabled = !profileOptions.compressContent || (!profileOptions.selfExtractingArchive && !profileOptions.extractDataFromPage);
	insertEmbeddedCustomImageInput.checked = profileOptions.insertEmbeddedImage;
	insertEmbeddedCustomImageInput.disabled = !profileOptions.compressContent || (!profileOptions.insertEmbeddedImage && !profileOptions.insertEmbeddedScreenshotImage);
	insertEmbeddedScreenshotImageInput.checked = profileOptions.insertEmbeddedScreenshotImage;
	insertEmbeddedScreenshotImageInput.disabled = !profileOptions.compressContent || (!profileOptions.insertEmbeddedImage && !profileOptions.insertEmbeddedScreenshotImage);
	insertEmbeddedImageInput.checked = profileOptions.compressContent && (profileOptions.insertEmbeddedImage || profileOptions.insertEmbeddedScreenshotImage);
	insertEmbeddedImageInput.disabled = !profileOptions.compressContent;
	infobarTemplateInput.value = profileOptions.infobarTemplate;
	blockMixedContentInput.checked = profileOptions.blockMixedContent;
	saveOriginalURLsInput.checked = profileOptions.saveOriginalURLs;
	includeInfobarInput.checked = profileOptions.includeInfobar;
	openInfobarInput.checked = profileOptions.openInfobar;
	animateInfobarInput.checked = profileOptions.animateInfobar;
	removeInfobarSavedDateInput.checked = profileOptions.removeSavedDate;
	confirmInfobarInput.checked = profileOptions.confirmInfobarContent;
	autoCloseInput.checked = profileOptions.autoClose;
	buttonSaveSelectionInput.checked = profileOptions.buttonSaveSelection;
	openEditorInput.checked = profileOptions.openEditor;
	openSavedPageInput.checked = profileOptions.openSavedPage;
	autoOpenEditorInput.checked = profileOptions.autoOpenEditor;
	defaultEditorModeInput.value = profileOptions.defaultEditorMode;
	applySystemThemeInput.checked = profileOptions.applySystemTheme;
	contentWidthInput.value = profileOptions.contentWidth;
	warnUnsavedPageInput.checked = profileOptions.warnUnsavedPage;
	displayInfobarInEditorInput.checked = profileOptions.displayInfobarInEditor;
}

function displayReplacements(replacements) {
	Array.from(replacementsDataElement.childNodes).forEach(node => node.remove());
	replacements.forEach(replacement => {
		const replacementElement = replacementViewElement.cloneNode(true);
		const charactersInput = replacementElement.querySelector(".replacement-characters-input");
		const characterInput = replacementElement.querySelector(".replacement-character-input");
		charactersInput.value = formatCharacters(replacement.characters);
		characterInput.value = formatCharacters(replacement.replacement);
		charactersInput.title = browser.i18n.getMessage("optionsFilenameReplacedCharacters");
		characterInput.title = browser.i18n.getMessage("optionsFilenameReplacementCharacters");
		replacementElement.hidden = false;
		replacementElement.className = "tr data";
		replacementsDataElement.appendChild(replacementElement);
		const replacementDeleteButton = replacementElement.querySelector(".replacement-delete-button");
		replacementDeleteButton.title = browser.i18n.getMessage("optionsDeleteFilenameReplacementTooltip");
		replacementDeleteButton.addEventListener("click", async () => {
			replacementElement.remove();
			await update();
			await refresh();
		}, false);
		charactersInput.addEventListener("change", () => updateReplacement(charactersInput, replacement.characters), false);
		characterInput.addEventListener("change", () => updateReplacement(characterInput, replacement.replacement), false);
		charactersInput.addEventListener("input", displayReplacementsPreview, false);
		characterInput.addEventListener("input", displayReplacementsPreview, false);
	});
	displayReplacementCharacterPlaceholders();
	displayReplacementsPreview();
}

function displayReplacementCharacterPlaceholders() {
	replacementCharacterInput.placeholder = filenameReplacementCharacterInput.value;
	replacementsDataElement.querySelectorAll(".replacement-character-input")
		.forEach(characterInput => characterInput.placeholder = filenameReplacementCharacterInput.value);
}

function displayReplacementsPreview() {
	filenameReplacementsPreviewOutput.textContent = filenameReplacementsPreviewInput.value
		? replaceCharacters(filenameReplacementsPreviewInput.value, getDisplayedReplacements(), filenameReplacementCharacterInput.value)
		: "";
}

function getDisplayedReplacements() {
	return Array.from(replacementsDataElement.querySelectorAll(".tr")).map(replacementElement => ({
		characters: parseCharacters(replacementElement.querySelector(".replacement-characters-input").value),
		replacement: parseCharacters(replacementElement.querySelector(".replacement-character-input").value)
	}));
}

async function updateReplacement(input, previousValue) {
	if (input.classList.contains("replacement-characters-input") && !testReplacedCharacters(input.value)) {
		input.value = formatCharacters(previousValue);
	}
	await update();
	await refresh();
}

function testReplacedCharacters(value) {
	const characters = parseCharacters(value);
	return Boolean(characters) && testCharacters(characters);
}

function getProfileText(profileName) {
	return profileName == DEFAULT_PROFILE_NAME ? browser.i18n.getMessage("profileDefaultSettings") : profileName == DISABLED_PROFILE_NAME ? browser.i18n.getMessage("profileDisabled") : profileName;
}

async function update() {
	try {
		await pendingSave;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	const selectedProfileName = profileNamesInput.value;
	const selectedCustomShortcut = customShortcutInput.value || null;
	const { filenameReplacedCharacters, filenameReplacementCharacters } = getReplacedCharactersOptions(getDisplayedReplacements());
	if (selectedCustomShortcut) {
		try {
			const config = await browser.runtime.sendMessage({ method: "config.get" });
			const profiles = config.profiles || {};
			await Promise.all(Object.keys(profiles).map(profileName => {
				if (profileName != selectedProfileName && profiles[profileName].customShortcut == selectedCustomShortcut) {
					return browser.runtime.sendMessage({
						method: "config.updateProfile",
						profileName,
						profile: Object.assign({}, profiles[profileName], { customShortcut: null })
					});
				}
				return Promise.resolve();
			}));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
	pendingSave = browser.runtime.sendMessage({
		method: "config.updateProfile",
		profileName: selectedProfileName,
		profile: {
			removeHiddenElements: removeHiddenElementsInput.checked,
			removedElementsSelector: removedElementsSelectorInput.value,
			removeUnusedStyles: removeUnusedStylesInput.checked,
			removeUnusedFonts: removeUnusedFontsInput.checked,
			removeUnusedGlyphs: removeUnusedGlyphsInput.checked,
			removeFrames: removeFramesInput.checked,
			blockScripts: blockScriptsInput.checked,
			blockVideos: blockVideosInput.checked,
			blockAudios: blockAudiosInput.checked,
			blockFonts: blockFontsInput.checked,
			blockStylesheets: blockStylesheetsInput.checked,
			blockImages: blockImagesInput.checked,
			linkBlockedImages: linkBlockedImagesInput.checked,
			acceptHeaders: {
				document: acceptHeaderDocumentInput.value,
				script: acceptHeaderScriptInput.value,
				audio: acceptHeaderAudioInput.value,
				video: acceptHeaderVideoInput.value,
				font: acceptHeaderFontInput.value,
				stylesheet: acceptHeaderStylesheetInput.value,
				image: acceptHeaderImageInput.value
			},
			saveRawPage: saveRawPageInput.checked,
			insertMetaCSP: insertMetaCSPInput.checked,
			insertCanonicalLink: insertCanonicalLinkInput.checked,
			saveToClipboard: saveToClipboardInput.checked,
			addProof: addProofInput.checked,
			proofMethod: proofMethodInput.value,
			woleetKey: woleetKeyInput.value,
			saveToGDrive: saveToGDriveInput.checked,
			saveToDropbox: saveToDropboxInput.checked,
			saveWithWebDAV: saveWithWebDAVInput.checked,
			webDAVURL: webDAVURLInput.value,
			webDAVUser: webDAVUserInput.value,
			webDAVPassword: webDAVPasswordInput.value,
			saveWithMCP: saveWithMCPInput.checked,
			mcpServerUrl: mcpServerUrlInput.value,
			mcpAuthToken: mcpAuthTokenInput.value,
			saveToGitHub: saveToGitHubInput.checked,
			githubToken: githubTokenInput.value,
			githubUser: githubUserInput.value,
			githubRepository: githubRepositoryInput.value,
			githubBranch: githubBranchInput.value,
			saveWithCompanion: saveWithCompanionInput.checked,
			sharePage: sharePageInput.checked,
			compressHTML: compressHTMLInput.checked,
			insertTextBody: insertTextBodyInput.checked,
			insertEmbeddedImage: insertEmbeddedCustomImageInput.checked,
			insertEmbeddedScreenshotImage: insertEmbeddedScreenshotImageInput.checked,
			groupDuplicateStylesheets: groupDuplicateStylesheetsInput.checked,
			moveStylesInHead: moveStylesInHeadInput.checked,
			customStylesheet: customStylesheetInput.value,
			loadDeferredContent: loadDeferredContentInput.checked,
			loadDeferredContentMaxIdleTime: Math.max(loadDeferredContentMaxIdleTimeInput.value, 0),
			loadDeferredContentKeepZoomLevel: loadDeferredContentKeepZoomLevelInput.checked,
			loadDeferredContentKeepEmulatedScreenSize: loadDeferredContentKeepEmulatedScreenSizeInput.checked,
			loadDeferredContentDispatchScrollEvent: loadDeferredContentDispatchScrollEventInput.checked,
			loadDeferredContentBeforeFrames: loadDeferredContentBeforeFramesInput.checked,
			contextMenuEnabled: contextMenuEnabledInput.checked,
			filenameTemplate: filenameTemplateInput.value,
			filenameMaxLength: filenameMaxLengthInput.value,
			filenameMaxLengthUnit: filenameMaxLengthUnitInput.value,
			filenameReplacementCharacter: filenameReplacementCharacterInput.value,
			filenameReplacedCharacters,
			filenameReplacementCharacters,
			replaceEmojisInFilename: replaceEmojisInFilenameInput.checked,
			saveFilenameTemplateData: saveFilenameTemplateDataInput.checked,
			shadowEnabled: shadowEnabledInput.checked,
			maxResourceSizeEnabled: maxResourceSizeEnabledInput.checked,
			maxResourceSize: maxResourceSizeEnabledInput.checked ? Math.max(maxResourceSizeInput.value, 0) : 10,
			networkTimeout: maxResourceDelayEnabledInput.checked ? Math.max(maxResourceDelayInput.value * 1000, 60) : 0,
			confirmFilename: confirmFilenameInput.checked,
			filenameConflictAction: filenameConflictActionInput.value,
			displayInfobar: displayInfobarInput.checked,
			userScriptEnabled: userScriptEnabledInput.checked,
			displayStats: displayStatsInput.checked,
			backgroundSave: backgroundSaveInput.checked,
			autoSaveDelay: Math.max(autoSaveDelayInput.value, 0),
			autoSaveLoad: autoSaveLoadInput.checked,
			autoSaveUnload: autoSaveUnloadInput.checked,
			autoSaveDiscard: autoSaveDiscardInput.checked,
			autoSaveRemove: autoSaveRemoveInput.checked,
			autoSaveLoadOrUnload: autoSaveLoadOrUnloadInput.checked,
			autoSaveRepeat: autoSaveRepeatInput.checked,
			autoSaveRepeatDelay: Math.max(autoSaveRepeatDelayInput.value, 1),
			autoSaveExternalSave: autoSaveExternalSaveInput.checked,
			removeAlternativeFonts: removeAlternativeFontsInput.checked,
			removeAlternativeImages: removeAlternativeImagesInput.checked,
			removeAlternativeMedias: removeAlternativeMediasInput.checked,
			applyPrintStylesheets: applyPrintStylesheetsInput.checked,
			saveCreatedBookmarks: saveCreatedBookmarksInput.checked,
			passReferrerOnError: passReferrerOnErrorInput.checked,
			replaceBookmarkURL: replaceBookmarkURLInput.checked,
			allowedBookmarkFolders: allowedBookmarkFoldersInput.value.replace(/([^\\]),/g, "$1 ,").split(/[^\\],/).map(folder => folder.replace(/\\,/g, ",")),
			ignoredBookmarkFolders: ignoredBookmarkFoldersInput.value.replace(/([^\\]),/g, "$1 ,").split(/[^\\],/).map(folder => folder.replace(/\\,/g, ",")),
			compressContent: fileFormatSelectInput.value.includes("zip"),
			createRootDirectory: createRootDirectoryInput.checked,
			archiveDedupPages: archiveDedupPagesInput.checked,
			archiveTableOfContents: archiveTableOfContentsInput.checked,
			archiveMarkUnarchivedLinks: archiveMarkUnarchivedLinksInput.checked,
			archivePageTransitions: archivePageTransitionsInput.value,
			disableCompression: disableCompressionInput.checked,
			preventAppendedData: preventAppendedDataInput.checked,
			selfExtractingArchive: fileFormatSelectInput.value.includes("self-extracting"),
			extractDataFromPage: fileFormatSelectInput.value == "self-extracting-zip-universal",
			password: passwordInput.value,
			groupDuplicateImages: groupDuplicateImagesInput.checked,
			imageReductionFactor: imageReductionFactorInput.value,
			imageQuality: imageQualityInput.value === "" ? 0.8 : Math.min(Math.max(imageQualityInput.value, 0), 1),
			infobarTemplate: infobarTemplateInput.value,
			blockMixedContent: blockMixedContentInput.checked,
			saveOriginalURLs: saveOriginalURLsInput.checked,
			includeInfobar: includeInfobarInput.checked,
			openInfobar: openInfobarInput.checked,
			animateInfobar: animateInfobarInput.checked,
			removeSavedDate: removeInfobarSavedDateInput.checked,
			confirmInfobarContent: confirmInfobarInput.checked,
			autoClose: autoCloseInput.checked,
			buttonSaveSelection: buttonSaveSelectionInput.checked,
			openEditor: openEditorInput.checked,
			openSavedPage: openSavedPageInput.checked,
			autoOpenEditor: autoOpenEditorInput.checked,
			defaultEditorMode: defaultEditorModeInput.value,
			applySystemTheme: applySystemThemeInput.checked,
			contentWidth: contentWidthInput.value,
			warnUnsavedPage: warnUnsavedPageInput.checked,
			displayInfobarInEditor: displayInfobarInEditorInput.checked,
			saveToRestFormApi: saveToRestFormApiInput.checked,
			saveToRestFormApiUrl: saveToRestFormApiUrlInput.value,
			saveToRestFormApiToken: saveToRestFormApiTokenInput.value,
			saveToRestFormApiFileFieldName: saveToRestFormApiFileFieldNameInput.value,
			saveToRestFormApiUrlFieldName: saveToRestFormApiUrlFieldNameInput.value,
			saveToS3: saveToS3Input.checked,
			S3Domain: S3DomainInput.value,
			S3Region: S3RegionInput.value,
			S3Bucket: S3BucketInput.value,
			S3AccessKey: S3AccessKeyInput.value,
			S3SecretKey: S3SecretKeyInput.value,
			customShortcut: selectedCustomShortcut
		}
	});
	try {
		await pendingSave;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

async function refreshExternalComponents() {
	try {
		await browser.runtime.sendMessage({ method: "ui.refreshMenu" });
		if (sidePanelDisplay) {
			await browser.runtime.sendMessage({ method: "options.refresh", profileName: profileNamesInput.value });
		} else {
			await browser.runtime.sendMessage({ method: "options.refreshPanel", profileName: profileNamesInput.value });
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

async function saveCreatedBookmarks() {
	if (saveCreatedBookmarksInput.checked) {
		saveCreatedBookmarksInput.checked = false;
		try {
			const permissionGranted = await browser.permissions.request({ permissions: ["bookmarks"] });
			if (permissionGranted) {
				saveCreatedBookmarksInput.checked = true;
				await update();
				await refresh();
				await browser.runtime.sendMessage({ method: "bookmarks.saveCreatedBookmarks" });
			} else {
				await disableOption();
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			saveCreatedBookmarksInput.checked = false;
			await disableOption();
		}
	} else {
		try {
			await browser.permissions.remove({ permissions: ["bookmarks"] });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		await disableOption();
	}

	async function disableOption() {
		await update();
		await refresh();
		await browser.runtime.sendMessage({ method: "bookmarks.disable" });
	}
}

async function onClickSaveToClipboard() {
	if (saveToClipboardInput.checked) {
		saveToClipboardInput.checked = false;
		try {
			const permissionGranted = await browser.permissions.request({ permissions: ["clipboardWrite"] });
			if (permissionGranted) {
				saveToClipboardInput.checked = true;
				await browser.runtime.sendMessage({ method: "downloads.disableGDrive" });
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			saveToClipboardInput.checked = false;
		}
	}
	await update();
	await refresh();
}

async function initExternalCapturePermissions() {
	await refreshExternalCapturePermissions();
	const requestId = new URLSearchParams(location.search).get("externalCaptureRequestId");
	if (requestId) {
		const request = await browser.runtime.sendMessage({ method: "externalCapture.getPendingRequest", requestId });
		if (request) {
			const requestLabel = request.displayName
				? `${request.displayName} (${request.extensionId})`
				: request.extensionId;
			externalCapturePendingRequest.dataset.requestId = request.id;
			externalCapturePendingRequest.dataset.extensionId = request.extensionId;
			externalCapturePendingRequest.dataset.displayName = request.displayName || "";
			// the pending request is only kept in memory, keep the background page alive
			// while the user decides, until the request expires in the background page
			let pingCount = 0;
			externalCapturePingInterval = setInterval(() => {
				pingCount++;
				if (pingCount * EXTERNAL_CAPTURE_PING_DELAY >= EXTERNAL_CAPTURE_PENDING_REQUEST_TIMEOUT) {
					clearInterval(externalCapturePingInterval);
				} else {
					browser.runtime.sendMessage({ method: "ping" }).then(() => { });
				}
			}, EXTERNAL_CAPTURE_PING_DELAY);
			externalCapturePendingRequestLabel.textContent = browser.i18n.getMessage("optionsExternalCapturePendingRequest", requestLabel);
			externalCapturePendingRequest.hidden = false;
			externalCapturePermissionsSection.classList.add("external-capture-permissions--pending");
			externalCapturePermissionsSection.open = true;
			externalCapturePermissionsSection.scrollIntoView({ block: "center" });
			externalCaptureApproveButton.focus();
		}
	}
}

async function refreshAutoSaveTabs() {
	const { groups, containers } = await browser.runtime.sendMessage({ method: "autoSaveTabs.get" });
	const groupItems = [
		...groups.names.map(name => ({ id: name, name })),
		...groups.selected.filter(name => !groups.names.includes(name)).map(name => ({ id: name, name, unavailable: true, suffix: browser.i18n.getMessage("optionAutoSaveTabGroupNotOpen") }))
	];
	const containerItems = [
		{ id: DEFAULT_CONTAINER_ID, name: browser.i18n.getMessage("optionAutoSaveNoContainer"), localized: true },
		...containers.items,
		...containers.selected
			.filter(id => id != DEFAULT_CONTAINER_ID && !containers.items.find(item => item.id == id))
			.map(id => ({ id, name: id, unavailable: true }))
	];
	autoSaveTabsSection.hidden = !groups.supported && !containers.supported;
	autoSaveTabGroupsOptions.hidden = !groups.supported;
	autoSaveTabGroupsPermissionButton.hidden = groups.granted;
	autoSaveTabGroupsEmptyLabel.hidden = !groups.granted || Boolean(groupItems.length);
	autoSaveContainersOptions.hidden = !containers.supported;
	displayAutoSaveTabs(autoSaveTabGroupsList, groupItems, groups.selected);
	displayAutoSaveTabs(autoSaveContainersList, containerItems, containers.selected);
}

function displayAutoSaveTabs(listElement, items, selectedIds) {
	listElement.textContent = "";
	items.forEach((item, indexItem) => {
		const optionElement = document.createElement("div");
		const labelElement = document.createElement("label");
		const inputElement = document.createElement("input");
		optionElement.className = "option second-level";
		if (item.unavailable) {
			optionElement.classList.add("unavailable");
		}
		if (!item.localized) {
			optionElement.classList.add("verbatim");
		}
		inputElement.type = "checkbox";
		inputElement.id = listElement.id + "-" + indexItem;
		inputElement.className = AUTO_SAVE_TABS_INPUT_CLASS;
		inputElement.dataset.value = item.id;
		inputElement.checked = selectedIds.includes(item.id);
		labelElement.htmlFor = inputElement.id;
		labelElement.textContent = item.suffix ? item.name + " " + item.suffix : item.name;
		optionElement.append(labelElement, inputElement);
		listElement.append(optionElement);
	});
}

async function updateAutoSaveTabs() {
	const getSelectedIds = listElement => Array.from(listElement.querySelectorAll("input"))
		.filter(inputElement => inputElement.checked)
		.map(inputElement => inputElement.dataset.value);
	await browser.runtime.sendMessage({
		method: "autoSaveTabs.set",
		autoSaveTabs: { groups: getSelectedIds(autoSaveTabGroupsList), containers: getSelectedIds(autoSaveContainersList) }
	});
}

async function refreshExternalCapturePermissions() {
	const permissions = await browser.runtime.sendMessage({ method: "externalCapture.getPermissions" });
	externalCaptureAllowedIdsInput.value = formatExtensionEntries(permissions.allowedExtensions);
	externalCaptureDeniedIdsInput.value = formatExtensionEntries(permissions.deniedExtensions);
}

async function updateExternalCapturePermissions() {
	await browser.runtime.sendMessage({
		method: "externalCapture.setPermissions",
		permissions: {
			allowedExtensions: parseExtensionEntries(externalCaptureAllowedIdsInput.value),
			deniedExtensions: parseExtensionEntries(externalCaptureDeniedIdsInput.value)
		}
	});
	await refreshExternalCapturePermissions();
}

async function respondExternalCaptureRequest(approved) {
	const { requestId, extensionId, displayName } = externalCapturePendingRequest.dataset;
	if (requestId) {
		clearInterval(externalCapturePingInterval);
		const response = await browser.runtime.sendMessage({ method: "externalCapture.respondPendingRequest", requestId, approved });
		if (response && !response.found && extensionId) {
			// the request expired or the service worker restarted: store the decision anyway,
			// otherwise the button would silently do nothing
			await storeExternalCaptureDecision(extensionId, displayName, approved);
		}
		externalCapturePendingRequest.hidden = true;
		externalCapturePermissionsSection.classList.remove("external-capture-permissions--pending");
		delete externalCapturePendingRequest.dataset.requestId;
		delete externalCapturePendingRequest.dataset.extensionId;
		delete externalCapturePendingRequest.dataset.displayName;
		await refreshExternalCapturePermissions();
	}
}

async function storeExternalCaptureDecision(extensionId, displayName, approved) {
	const permissions = await browser.runtime.sendMessage({ method: "externalCapture.getPermissions" });
	const allowedExtensions = permissions.allowedExtensions.filter(extension => extension.id != extensionId);
	const deniedExtensions = permissions.deniedExtensions.filter(extension => extension.id != extensionId);
	const extension = { id: extensionId, name: displayName || "" };
	if (approved) {
		allowedExtensions.push(extension);
	} else {
		deniedExtensions.push(extension);
	}
	await browser.runtime.sendMessage({
		method: "externalCapture.setPermissions",
		permissions: { allowedExtensions, deniedExtensions }
	});
}

function formatExtensionEntries(extensionEntries = []) {
	return extensionEntries.map(entry => entry.name ? `${entry.id}\t${entry.name}` : entry.id).join("\n");
}

function parseExtensionEntries(value) {
	const entries = [];
	const knownIds = new Set();
	value.split(/\n+/).forEach(line => {
		const [id, ...nameParts] = line.trim().split(/\s+/);
		if (id && !knownIds.has(id)) {
			knownIds.add(id);
			entries.push({ id, name: nameParts.join(" ") });
		}
	});
	return entries;
}

async function onClickSaveToGDrive() {
	if (saveToGDriveInput.checked) {
		saveToGDriveInput.checked = false;
		try {
			if (requestPermissionIdentity) {
				const permissionGranted = await browser.permissions.request({ permissions: ["identity"] });
				if (permissionGranted) {
					saveToGDriveInput.checked = true;
				}
			} else {
				saveToGDriveInput.checked = true;
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			saveToGDriveInput.checked = false;
			await browser.runtime.sendMessage({ method: "downloads.disableGDrive" });
		}
	}
	await update();
	await refresh();
}

async function disableDestinationPermissions(permissions, disableGDrive = true, disableDropbox = true) {
	if (disableGDrive) {
		await browser.runtime.sendMessage({ method: "downloads.disableGDrive" });
	}
	if (disableDropbox) {
		await browser.runtime.sendMessage({ method: "downloads.disableDropbox" });
	}
	try {
		await browser.permissions.remove({ permissions });
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		//ignored
	}
}

async function passReferrerOnError() {
	if (passReferrerOnErrorInput.checked) {
		passReferrerOnErrorInput.checked = false;
		try {
			const permissionGranted = await browser.permissions.request({ permissions: ["webRequest", "webRequestBlocking"] });
			if (permissionGranted) {
				passReferrerOnErrorInput.checked = true;
				await update();
				await refresh();
				await browser.runtime.sendMessage({ method: "requests.enableReferrerOnError" });
			} else {
				await disableOption();
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			await disableOption();
		}
	} else {
		await disableOption();
	}

	async function disableOption() {
		await update();
		await refresh();
		await browser.runtime.sendMessage({ method: "requests.disableReferrerOnError" });
		await browser.permissions.remove({ permissions: ["webRequest", "webRequestBlocking"] });
	}
}

async function enableExternalSave(input) {
	if (input.checked) {
		input.checked = false;
		try {
			const permissionGranted = await browser.permissions.request({ permissions: ["nativeMessaging"] });
			if (permissionGranted) {
				input.checked = true;
				await refreshOption();
				if (window.chrome) {
					window.chrome.runtime.reload();
				}
			} else {
				await refreshOption();
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			input.checked = true;
			await refreshOption();
		}
	} else {
		await refreshOption();
	}

	async function refreshOption() {
		await update();
		await refresh();
	}
}

function getAddProofConfirmMessage() {
	return browser.i18n.getMessage(ADD_PROOF_CONFIRM_MESSAGES[proofMethodInput.value] || DEFAULT_ADD_PROOF_CONFIRM_MESSAGE);
}

async function confirm(message, positionY) {
	document.getElementById("confirmLabel").textContent = message;
	document.getElementById("formConfirmContainer").style.setProperty("display", "flex");
	document.querySelector("#formConfirmContainer .popup-content").style.setProperty("margin-top", positionY + "px");
	confirmButton.focus();
	document.body.style.setProperty("overflow-y", "hidden");
	return new Promise(resolve => {
		confirmButton.onclick = event => hideAndResolve(event, true);
		cancelButton.onclick = event => hideAndResolve(event);
		window.onkeyup = event => {
			if (event.key == "Escape") {
				hideAndResolve(event);
			}
		};

		function hideAndResolve(event, value) {
			event.preventDefault();
			document.getElementById("formConfirmContainer").style.setProperty("display", "none");
			document.body.style.setProperty("overflow-y", "");
			resolve(value);
		}
	});
}

function getRuleError(url) {
	if (url.toLowerCase().startsWith(REGEXP_RULE_PREFIX)) {
		try {
			new RegExp(url.substring(REGEXP_RULE_PREFIX.length));
		} catch (error) {
			return browser.i18n.getMessage("optionsInvalidRuleError") + " " + error.message;
		}
	}
}

async function alertInvalidRule(inputElement) {
	const ruleError = getRuleError(inputElement.value);
	if (ruleError) {
		await alert(ruleError, Math.max(inputElement.getBoundingClientRect().top - 100, 0));
		inputElement.focus();
	}
	return Boolean(ruleError);
}

async function alert(message, positionY) {
	cancelButton.hidden = true;
	try {
		await confirm(message, positionY);
	} finally {
		cancelButton.hidden = false;
	}
}

async function reset(positionY) {
	document.getElementById("formResetContainer").style.setProperty("display", "flex");
	document.querySelector("#formResetContainer .popup-content").style.setProperty("margin-top", positionY + "px");
	resetCancelButton.focus();
	document.body.style.setProperty("overflow-y", "hidden");
	return new Promise(resolve => {
		resetAllButton.onclick = event => hideAndResolve(event, "all");
		resetCurrentButton.onclick = event => hideAndResolve(event, "current");
		resetCancelButton.onclick = event => hideAndResolve(event);
		window.onkeyup = event => {
			if (event.key == "Escape") {
				hideAndResolve(event);
			}
		};

		function hideAndResolve(event, value) {
			event.preventDefault();
			document.getElementById("formResetContainer").style.setProperty("display", "none");
			document.body.style.setProperty("overflow-y", "");
			resolve(value);
		}
	});
}

async function prompt(message, positionY, defaultValue = "") {
	document.getElementById("promptLabel").textContent = message;
	document.getElementById("formPromptContainer").style.setProperty("display", "flex");
	document.querySelector("#formPromptContainer .popup-content").style.setProperty("margin-top", positionY + "px");
	promptInput.value = defaultValue;
	promptInput.focus();
	document.body.style.setProperty("overflow-y", "hidden");
	return new Promise(resolve => {
		promptConfirmButton.onclick = event => hideAndResolve(event, promptInput.value);
		promptCancelButton.onclick = event => hideAndResolve(event);
		window.onkeyup = event => {
			if (event.key == "Escape") {
				hideAndResolve(event);
			}
		};

		function hideAndResolve(event, value) {
			event.preventDefault();
			document.getElementById("formPromptContainer").style.setProperty("display", "none");
			document.body.style.setProperty("overflow-y", "");
			resolve(value);
		}
	});
}

async function getHelpContents() {
	const helpPageURL = await getHelpPageURL();
	helpLabel.href = helpPageURL;
	const helpPage = await fetch(helpPageURL);
	const content = new TextDecoder().decode(await helpPage.arrayBuffer());
	const doc = (new DOMParser()).parseFromString(content, "text/html");
	const items = doc.querySelectorAll("[data-options-label]");
	items.forEach(itemElement => {
		const optionLabel = document.getElementById(itemElement.dataset.optionsLabel);
		if (optionLabel) {
			const helpIconWrapper = document.createElement("span");
			const helpIconContainer = document.createElement("span");
			const helpIcon = document.createElement("img");
			helpIcon.src = HELP_ICON_URL;
			helpIconWrapper.className = "help-icon-wrapper";
			const labelWords = optionLabel.textContent.split(/\s+/);
			if (labelWords.length > 1) {
				helpIconWrapper.textContent = labelWords.pop();
				optionLabel.textContent = labelWords.join(" ") + " ";
			}
			helpIconContainer.className = "help-icon";
			helpIconContainer.onclick = () => {
				helpContent.hidden = !helpContent.hidden;
				return false;
			};
			helpIcon.tabIndex = 0;
			helpIconContainer.onkeyup = event => {
				if (event.code == "Enter") {
					helpContent.hidden = !helpContent.hidden;
					return false;
				}
			};
			helpIconContainer.appendChild(helpIcon);
			helpIconWrapper.appendChild(helpIconContainer);
			optionLabel.appendChild(helpIconWrapper);
			const helpContent = document.createElement("div");
			helpContent.hidden = true;
			helpContent.className = "help-content";
			itemElement.childNodes.forEach(node => {
				if (node instanceof HTMLElement && node.className != "option") {
					helpContent.appendChild(document.importNode(node, true));
				}
			});
			helpContent.querySelectorAll("a[href]").forEach(linkElement => {
				const hrefValue = linkElement.getAttribute("href");
				if (hrefValue.startsWith("#")) {
					linkElement.href = helpPageURL + hrefValue;
					linkElement.target = "_blank";
				}
			});
			optionLabel.parentElement.insertAdjacentElement("afterEnd", helpContent);
		}
	});
}

function getHelpPageURL() {
	const language = browser.i18n.getUILanguage().replace(/-/g, "_");
	const [languageCode, regionCode] = language.split("_");
	const helpPageLanguage = [language, languageCode, regionCode].find(candidate => HELP_PAGE_LANGUAGES.includes(candidate));
	return browser.runtime.getURL(helpPageLanguage ? HELP_PAGE_PATH_PREFIX + "_" + helpPageLanguage + ".html" : HELP_PAGE_PATH_DEFAULT);
}

function getText(blob) {
	if (globalThis.FileReader) {
		const reader = new globalThis.FileReader();
		reader.readAsText(blob);
		return new Promise((resolve, reject) => {
			reader.addEventListener("load", () => resolve(reader.result), false);
			reader.addEventListener("error", reject, false);
		});
	} else {
		return blob.text();
	}
}

function getLocalStorageItem(key) {
	try {
		return localStorage.getItem(key);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function setLocalStorageItem(key, value) {
	try {
		return localStorage.setItem(key, value);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function removeLocalStorageItem(key) {
	try {
		return localStorage.removeItem(key);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}
