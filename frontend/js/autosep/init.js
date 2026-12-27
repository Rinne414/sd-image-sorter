/**
 * autosep/init.js — autosep.js decomposition.
 * Extracted VERBATIM (byte-identical) from frontend/js/autosep.js, pre-split
 * lines 355-489 + 1459-1464: initAutoSeparate (all DOM wiring; the
 * operation-radio handler literal is pinned by test_frontend_contract's
 * critical-action-settings test) plus the DOMContentLoaded →
 * initAutoSeparate boot, colocated with the function it invokes. Classic
 * script: the listener is registered at parse time and fires after every
 * family file has executed, so all cross-file callees are defined.
 */
// ============== Initialization ==============

function initAutoSeparate() {
    // Use direct selectors to avoid timing issues with window.App
    const $ = (sel) => document.querySelector(sel);
    loadAutoSepFilters();
    loadAutoSepScopeMeta();
    loadAutoSepSettings();
    applyAutoSepSettingsToUi();
    updateAutoSepSettingsSummary();
    loadAutoSepConfigs();
    renderAutoSepConfigControls();
    updateAutoSepSummary();

    // Edit Filters button - opens unified filter modal
    const filterBtn = $('#btn-autosep-filters');
    if (filterBtn) {
        filterBtn.addEventListener('click', () => {
            if (window.App && window.App.openFilterModal) {
                window.App.openFilterModal({
                    mode: 'auto-separate',
                    titleText: tKey('autosep.filterTitle', 'Auto-Separate Filters', '自动分类筛选'),
                    applyButtonText: tKey('autosep.applyFilters', 'Apply to Auto-Separate', '应用到自动分类'),
                    resetButtonText: tKey('autosep.resetFilters', 'Reset Auto-Separate Filters', '重置自动分类筛选'),
                    filterState: getAutoSepFilters(),
                    onApply: (filters) => {
                        setAutoSepFilters(filters);
                        markAutoSepScopeCustomized();
                        updateAutoSepSummary();
                        invalidateAutoSepPreview();
                        renderAutoSepConfigControls();
                    },
                    onReset: (filters) => {
                        setAutoSepFilters(filters);
                        markAutoSepScopeCustomized();
                        updateAutoSepSummary();
                        invalidateAutoSepPreview();
                        renderAutoSepConfigControls();
                    },
                });
            } else {
                Logger.error('openFilterModal not available');
            }
        });
    }

    // Preview button
    const previewBtn = $('#btn-preview-autosep');
    if (previewBtn) {
        previewBtn.addEventListener('click', updateAutoSepPreview);
    }
    // The page's first step, in the empty preview (an emptied one builds its own).
    $('#btn-preview-autosep-start')?.addEventListener('click', () => previewBtn?.click());

    $('#btn-autosep-use-gallery-scope')?.addEventListener('click', () => {
        syncAutoSepFiltersFromGallery({ toastKey: 'scope.copiedToast' });
    });
    $('#btn-autosep-resync-scope')?.addEventListener('click', () => {
        syncAutoSepFiltersFromGallery({ toastKey: 'scope.resyncedToast' });
    });
    $('#btn-autosep-keep-scope')?.addEventListener('click', keepAutoSepSavedScope);

    // Execute button
    const executeBtn = $('#btn-execute-autosep');
    if (executeBtn) {
        executeBtn.addEventListener('click', executeAutoSeparateWithProgress);
    }

    // Browse button for destination folder — real folder-browser widget (B3),
    // not a free-text prompt modal. Falls back to text input modal if the
    // browser widget is unavailable.
    const browseBtn = $('#btn-browse-destination');
    if (browseBtn) {
        browseBtn.addEventListener('click', async () => {
            const input = $('#autosep-destination');
            if (!input) return;
            if (typeof window.showFolderBrowser === 'function') {
                try {
                    await window.showFolderBrowser(input);
                    return;
                } catch (err) {
                    window.Logger?.warn?.('Auto-Sep folder browser failed, falling back to text modal', err);
                }
            }
            const currentPath = input.value || '';
            const path = await window.App.showInputModal(
                window.I18n?.t?.('autosep.destination') || 'Destination Folder',
                window.I18n?.t?.('autosep.destinationPrompt')
                    || 'Enter the destination folder path.\nExample: D:\\sorted\\my-folder',
                currentPath
            );
            if (path !== null) {
                input.value = path;
                persistAutoSepDestination(path);
                rememberAutoSepDestinationMru(path);
                updateAutoSepSettingsSummary();
                renderAutoSepDestinationMru();
            }
        });
    }

    $('#autosep-destination')?.addEventListener('input', (event) => {
        const value = String(event.target.value || '').trim();
        persistAutoSepDestination(value);
        updateAutoSepSettingsSummary();
        renderAutoSepDestinationMru();
    });
    // The folder browser writes the path and sends its own change event: that folder was chosen.
    // The browser's event after typing is a trusted one: a typed folder is remembered when it is used.
    $('#autosep-destination')?.addEventListener('change', (event) => {
        const value = String(event.target.value || '').trim();
        if (!value) return;
        persistAutoSepDestination(value);
        if (!event.isTrusted) rememberAutoSepDestinationMru(value);
        updateAutoSepSettingsSummary();
        renderAutoSepDestinationMru();
    });
    renderAutoSepDestinationMru();

    $('#btn-autosep-settings')?.addEventListener('click', openAutoSepSettingsModal);
    $('#btn-close-autosep-settings')?.addEventListener('click', closeAutoSepSettingsModal);
    $('#btn-cancel-autosep-settings')?.addEventListener('click', closeAutoSepSettingsModal);
    $('#autosep-settings-modal .modal-backdrop')?.addEventListener('click', closeAutoSepSettingsModal);
    $('#btn-close-autosep-overflow')?.addEventListener('click', () => window.App?.hideModal?.('autosep-overflow-modal'));
    $('#autosep-overflow-modal .modal-backdrop')?.addEventListener('click', () => window.App?.hideModal?.('autosep-overflow-modal'));
    $('#btn-save-autosep-settings')?.addEventListener('click', saveAutoSepSettingsFromUi);
    $('#btn-reset-autosep-settings')?.addEventListener('click', resetAutoSepSettings);
    document.querySelectorAll('input[data-autosep-operation-mode]').forEach((input) => {
        const handleOperationModeInput = () => {
            if (!input.checked) return;
            setAutoSepOperationMode(input.value, { persist: true });
        };
        input.addEventListener('input', handleOperationModeInput);
        input.addEventListener('change', handleOperationModeInput);
    });
    document.querySelectorAll('input[data-autosep-setting]').forEach((input) => {
        input.addEventListener('change', () => {
            setAutoSepBooleanSetting(input.dataset.autosepSetting, input.checked, { persist: true });
        });
    });
    $('#btn-autosep-new-config')?.addEventListener('click', createAutoSepConfig);
    $('#btn-autosep-save-config')?.addEventListener('click', saveCurrentAutoSepConfig);
    $('#btn-autosep-load-config')?.addEventListener('click', loadSelectedAutoSepConfig);
    $('#btn-autosep-rename-config')?.addEventListener('click', renameSelectedAutoSepConfig);
    $('#btn-autosep-delete-config')?.addEventListener('click', deleteSelectedAutoSepConfig);
    $('#autosep-config-select')?.addEventListener('change', renderAutoSepConfigControls);
    document.addEventListener('gallery-filters-changed', () => {
        updateAutoSepScopeStatus();
    });
    window.addEventListener('library-workspace-changed', forgetAutoSepPreview);
    document.addEventListener('languageChanged', () => {
        updateAutoSepSummary();
        updateAutoSepSettingsSummary();
        renderAutoSepConfigControls();
        updateAutoSepActionUi();
    });

    updateAutoSepActionUi();
    resumeAutosepMoveProgress();
}

// ============== Initialize ==============

document.addEventListener('DOMContentLoaded', () => {
    initAutoSeparate();
});

