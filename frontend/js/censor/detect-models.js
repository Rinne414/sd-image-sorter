/**
 * Censor Editor - detection model UI (split VERBATIM from censor-edit.js; god-file decomposition).
 * Backend model status, capability panel, legacy model select/help, SAM3 common-words popup, recommended-mode marker.
 * Shared top-level bindings (CensorState, ...) are declared in censor/state.js;
 * classic-script global lexical scoping keeps them single instances across parts.
 * Load order is pinned in index.html - see censor/state.js for the full note.
 */
// MODELS-05: surface the backend-recommended detector inline on the
// #censor-model-type dropdown so a new user can see which mode to pick without
// reading the separate "Recommended mode" banner. The option text is owned by
// i18n (data-i18n -> textContent on every languageChanged), so we recompute the
// base label from the data-i18n key and re-append the marker; this runs after
// i18n.applyToDOM() because the languageChanged event is dispatched last.
function markRecommendedDetectorMode() {
    const select = document.getElementById('censor-model-type');
    if (!select) return;
    const recommended = CensorState.backendModelStatus?.recommended_backend || '';
    const label = censorT('censor.recommendedTag', null, 'Recommended');
    Array.from(select.options).forEach((option) => {
        const key = option.getAttribute('data-i18n');
        const base = key && window.I18n?.t ? window.I18n.t(key) : option.textContent.replace(/\s+\([^)]*\)\s*$/, '');
        // A label that already carries the recommended word is not marked twice.
        const alreadyMarked = base.includes(label);
        option.textContent = (recommended && option.value === recommended && !alreadyMarked)
            ? `${base} (${label})`
            : base;
    });
}

let followedCensorBackend = '';
let censorModelChanges = 0;

// A model set up in the Model Center counts at once, not only after the page is opened anew.
document.addEventListener('model-status-changed', () => {
    censorModelChanges += 1;
    if (!CensorState.backendModelStatus) return;
    CensorState.backendModelStatus = null;
    loadCensorModelStatus();
});

async function loadCensorModelStatus() {
    if (CensorState.backendModelStatus) {
        return CensorState.backendModelStatus;
    }
    if (censorModelStatusPromise) {
        return censorModelStatusPromise;
    }

    CensorState.modelStatusError = '';
    CensorState.modelStatusLoading = true;
    renderCensorCapabilityPanel({ loading: true });

    censorModelStatusPromise = (async () => {
        try {
            let result;
            let changesBefore;
            do {
                // An answer asked for before a model came does not know it: ask again.
                changesBefore = censorModelChanges;
                result = await window.App.API.get('/api/censor/models');
            } while (changesBefore !== censorModelChanges);
            CensorState.backendModelStatus = result;

            const legacy = (result.models || []).find(model => model.id === 'legacy');
            CensorState.availableLegacyModels = legacy?.files || [];
            const modelTypeSelect = document.getElementById('censor-model-type');
            // Only a new recommendation moves the choice; the same one again leaves what was picked.
            if (modelTypeSelect && result.recommended_backend && result.recommended_backend !== followedCensorBackend) {
                modelTypeSelect.value = result.recommended_backend;
                followedCensorBackend = result.recommended_backend;
            }
        } catch (e) {
            CensorState.modelStatusError = e?.message || censorT('censor.modelReadinessLoadFailed', null, 'Model readiness could not be loaded right now.');
        } finally {
            CensorState.modelStatusLoading = false;
            censorModelStatusPromise = null;
        }
        if (CensorState.backendModelStatus?.has_anime_pair) useAnimePairFromNowOn();
        // After the loading mark is off, or a failure would read "Checking…" for good.
        showCensorModelStatus();
        return CensorState.backendModelStatus;
    })();

    return censorModelStatusPromise;
}

/** Everything the page says about the detectors, in the language of the page (again after it was changed). */
function showCensorModelStatus() {
    markRecommendedDetectorMode();
    if (!CensorState.backendModelStatus) {
        renderCensorCapabilityPanel();
        return;
    }
    populateCensorModelSelect(CensorState.backendModelStatus.models?.find(model => model.id === 'legacy'));
    updateDetectionModelInputs();
}

function getLegacyModelRecordByPath(path) {
    const normalized = String(path || '').trim();
    if (!normalized) return null;
    return CensorState.availableLegacyModels.find(file => file?.path === normalized) || null;
}

function getSelectedLegacyModelRecord() {
    const manualPath = String(document.getElementById('censor-model-path')?.value || '').trim();
    const selectedPath = manualPath || String(document.getElementById('censor-model-file')?.value || '').trim();
    const legacy = (CensorState.backendModelStatus?.models || []).find(model => model.id === 'legacy');
    return getLegacyModelRecordByPath(selectedPath) || getLegacyModelRecordByPath(legacy?.default_model_path);
}

/** What a local model is for: a word for its badge and one sentence, by the kind the server found. */
function describeLocalDetector(model) {
    const caps = model?.capabilities || {};
    if (model?.is_anime_pair) {
        return {
            kind: censorT('censor.detectorPrivacy', null, 'Private parts only'),
            note: censorT('censor.detectorAnimePair', null, 'Two models for anime pictures that look together; they leave out the least. Outlines where they can draw one, boxes elsewhere. Nothing to type.'),
        };
    }
    switch (model?.profile) {
        case 'privacy-censor':
            return {
                kind: censorT('censor.detectorPrivacy', null, 'Private parts only'),
                note: caps.supports_mask_output
                    ? censorT('censor.detectorPrivacyMasks', null, 'Finds private parts and censors along their outline. Nothing to type.')
                    : censorT('censor.detectorPrivacyBoxes', null, 'Finds private parts and censors them with boxes. Nothing to type.'),
            };
        case 'general-object':
            return {
                kind: censorT('censor.detectorGeneral', null, 'Everyday objects'),
                note: censorT('censor.detectorGeneralNote', { count: model.class_count || 80 }, 'Knows {count} kinds of everyday objects, not private parts. Only good for compatibility tests.'),
            };
        case 'unknown':
            return {
                kind: censorT('censor.detectorUnknown', null, 'Purpose unknown'),
                note: censorT('censor.detectorUnknownNote', null, 'No way to tell what this model finds. Try it on one picture first.'),
            };
        default:
            return { kind: model?.profile_label || '', note: caps.plain_english || model?.message || '' };
    }
}

/** One detector: its name, a badge, and a sentence (or several) about it. */
function buildCapabilityCardHtml(title, badge, notes, { recommended = false } = {}) {
    const cardClass = recommended
        ? 'censor-capability-card is-recommended'
        : 'censor-capability-card';
    return `
        <div class="${cardClass}">
            <div class="censor-capability-title">
                <span>${escapeHtml(title)}</span>
                ${badge ? `<span class="censor-capability-badge">${escapeHtml(badge)}</span>` : ''}
            </div>
            ${[].concat(notes).filter(Boolean).map(note => `<div class="censor-capability-note">${escapeHtml(note)}</div>`).join('')}
        </div>
    `;
}

function renderCensorCapabilityPanel(options = {}) {
    const panel = document.getElementById('censor-capability-panel');
    const targetHelp = document.getElementById('censor-target-region-help');
    const promptHelp = document.getElementById('censor-text-prompt-help');
    const promptInput = document.getElementById('censor-text-prompt');
    const segmentButton = document.getElementById('btn-segment-text-current');
    const batchRefineButton = document.getElementById('btn-sam3-batch-refine');
    const targetGroup = document.getElementById('censor-target-region-group');
    const targetChecks = Array.from(document.querySelectorAll('.target-region-check'));

    if (!panel) return;

    const isLoading = Boolean(options.loading || CensorState.modelStatusLoading);
    const loadError = String(CensorState.modelStatusError || '').trim();

    if (!CensorState.backendModelStatus) {
        panel.innerHTML = buildCapabilityCardHtml(
            censorT('censor.modelReadinessTitle', null, 'Model readiness'),
            isLoading ? censorT('common.loading', null, 'Loading...') : censorT('censor.unavailable', null, 'Unavailable'),
            isLoading
                ? [
                    censorT('censor.modelReadinessChecking', null, 'Checking local YOLO, NudeNet, and SAM3 availability...'),
                    censorT('censor.modelReadinessPendingHint', null, 'Details appear here once the check finishes.'),
                ]
                : [
                    loadError || censorT('censor.modelReadinessLoadFailed', null, 'Model readiness could not be loaded right now.'),
                    censorT('censor.modelReadinessReloadHint', null, 'Reopen this dialog once the app has finished loading.'),
                ]
        );

        const state = isLoading
            ? censorT('censor.modelReadinessButtonLoading', null, 'Loading model readiness…')
            : censorT('censor.modelReadinessButtonUnavailable', null, 'Model readiness is unavailable right now.');
        targetChecks.forEach(input => {
            input.disabled = true;
        });
        if (targetGroup) {
            targetGroup.style.display = '';
            targetGroup.classList.add('is-disabled');
        }
        if (targetHelp) targetHelp.textContent = state;
        if (promptHelp) promptHelp.textContent = state;
        if (promptInput) {
            promptInput.readOnly = false;
            promptInput.removeAttribute('disabled');
            promptInput.setAttribute('aria-disabled', 'false');
        }
        for (const button of [segmentButton, batchRefineButton]) {
            if (!button) continue;
            button.disabled = true;
            button.title = state;
        }
        return;
    }

    const models = CensorState.backendModelStatus?.models || [];
    const legacy = models.find(model => model.id === 'legacy');
    const nudenet = models.find(model => model.id === 'nudenet');
    const sam3 = models.find(model => model.id === 'sam3');
    const selectedLegacy = getSelectedLegacyModelRecord();
    const modelType = document.getElementById('censor-model-type')?.value || 'legacy';

    const cards = [];
    if (selectedLegacy) {
        const about = describeLocalDetector(selectedLegacy);
        cards.push(buildCapabilityCardHtml(
            selectedLegacy.name,
            about.kind,
            about.note,
            { recommended: Boolean(selectedLegacy.recommended_for_censor) }
        ));
    }

    if (nudenet) {
        cards.push(buildCapabilityCardHtml(
            nudenet.name,
            nudenet.available ? censorT('common.ready', null, 'Ready') : censorT('censor.downloadsOnFirstUse', null, 'Downloads on first detect'),
            censorT('censor.detectorNudenetNote', null, 'Another model that finds private parts, with boxes. It helps an older local model; the anime pair does not need it.'),
            { recommended: Boolean(nudenet.recommended) && !CensorState.backendModelStatus?.has_anime_pair }
        ));
    }

    if (sam3) {
        cards.push(buildCapabilityCardHtml(
            sam3.name,
            sam3.available ? censorT('common.ready', null, 'Ready') : censorT('censor.detectorNotSetUp', null, 'Not set up'),
            censorT('censor.detectorSam3Note', null, 'Finds what you describe in words, tattoo for example, and follows its outline. On its own it misses a lot, so use it to add what the others missed. Needs an NVIDIA card.'),
            { recommended: Boolean(sam3.available) }
        ));
    }

    panel.innerHTML = cards.join('');

    const quickFilterEnabled = shouldUseQuickTargetFilters(modelType);
    const quickFilterDisabled = shouldDisableQuickTargetFilters(modelType);
    targetChecks.forEach(input => {
        input.disabled = quickFilterDisabled;
    });
    if (targetGroup) {
        targetGroup.style.display = '';
        targetGroup.classList.toggle('is-disabled', quickFilterDisabled);
    }

    if (targetHelp) {
        if (!quickFilterEnabled) {
            targetHelp.textContent = censorT('censor.quickTargetsGeneralModelHelp', null, 'This model does not know these parts, so ticking them changes nothing. Switch back to the recommended model or to Both.');
        } else if (modelType === 'legacy' && selectedLegacy?.profile !== 'privacy-censor') {
            targetHelp.textContent = censorT('censor.quickTargetsFallbackHelp', null, 'This model does not know these parts. Quick Auto Censor uses the recommended model instead.');
        } else {
            targetHelp.textContent = censorT('censor.quickTargetsHelp', null, 'Only the parts you tick are censored.');
        }
    }

    if (promptHelp) {
        promptHelp.textContent = sam3?.available
            ? censorT('censor.promptHelpSam3Ready', null, 'Finds these in the open picture and covers them. Separate several with commas.')
            : censorT('censor.promptHelpSam3Unavailable', null, 'You can type now, but SAM3 isn\'t set up on this computer yet. Prepare it in Model Center (needs an NVIDIA card).');
    }

    if (promptInput) {
        promptInput.readOnly = false;
        promptInput.removeAttribute('disabled');
        promptInput.setAttribute('aria-disabled', 'false');
    }
    if (segmentButton) {
        segmentButton.disabled = !sam3?.available || CensorState.detectionBusy;
        segmentButton.title = sam3?.available
            ? ''
            : censorT('censor.sam3UnavailableMessage', null, 'SAM3 isn\'t set up on this computer. Prepare it in Model Center (needs an NVIDIA card).');
    }
    if (batchRefineButton) {
        batchRefineButton.disabled = !sam3?.available || CensorState.detectionBusy;
        batchRefineButton.title = sam3?.available
            ? ''
            : censorT('censor.sam3BatchUnavailableMessage', null, 'SAM3 batch refine isn\'t available yet. Prepare SAM3 in Model Center first (needs an NVIDIA card).');
    }

}

function formatLegacyModelOptionLabel(file) {
    const kind = describeLocalDetector(file).kind;
    const purpose = file?.recommended_for_censor
        ? censorT('censor.recommendedPrivacyRoute', null, 'Recommended')
        : censorT('censor.advancedTestOnly', null, 'For tests only');
    return [`${file.name} (${file.size_mb} MB)`, kind, purpose].filter(Boolean).join(' · ');
}

function getVisibleLegacyModels(files, currentValue = '') {
    return files.filter((file) => {
        if (!file?.path) return false;
        if (CensorState.showAdvancedLegacyModels) return true;
        if (file.recommended_for_censor) return true;
        return Boolean(currentValue) && file.path === currentValue;
    });
}

function syncAdvancedLegacyModelUi(legacyModel) {
    const toggle = document.getElementById('censor-show-advanced-models');
    const help = document.getElementById('censor-advanced-models-help');
    if (toggle) {
        toggle.checked = CensorState.showAdvancedLegacyModels;
    }
    if (!help) return;
    help.removeAttribute('data-i18n');

    const generalCount = Number(legacyModel?.general_model_count || 0);
    if (generalCount <= 0) {
        help.textContent = censorT('censor.noAdvancedModelsFound', null, 'No other local models on this computer.');
        return;
    }

    help.textContent = CensorState.showAdvancedLegacyModels
        ? censorT('censor.advancedModelsVisible', { count: generalCount }, 'Models for everyday objects also listed: {count}. They are for tests; censoring does not need them.')
        : censorT('censor.advancedModelsHidden', { count: generalCount }, 'Models for everyday objects hidden: {count}. Censoring does not need them.');
}

function updateSelectedLegacyModelHelp(legacyModel) {
    const help = document.getElementById('censor-model-file-help');
    if (!help) return;
    help.removeAttribute('data-i18n');

    const manualPath = String(document.getElementById('censor-model-path')?.value || '').trim();
    if (manualPath) {
        help.textContent = censorT('censor.customPathActiveHelp', null, 'A custom path is in use. Clear it to let the app pick the recommended local privacy model.');
        return;
    }

    const selectedPath = String(document.getElementById('censor-model-file')?.value || '').trim();
    const selectedFile = getLegacyModelRecordByPath(selectedPath) || getLegacyModelRecordByPath(legacyModel?.default_model_path);
    if (!selectedFile) {
        help.textContent = censorT('censor.noLocalYoloFound', null, 'No local YOLO model found. NudeNet still works if it\'s installed.');
        updateSelectedLegacyModelStatus(null);
        return;
    }

    help.textContent = [
        censorT('censor.selectedModel', { name: selectedFile.name }, 'Selected: {name}'),
        describeLocalDetector(selectedFile).kind,
    ].filter(Boolean).join(' · ');
    updateSelectedLegacyModelStatus(selectedFile);
}

function updateSelectedLegacyModelStatus(selectedFile) {
    const status = document.getElementById('censor-model-type-status');
    if (!status) return;
    status.removeAttribute('data-i18n');

    if (!selectedFile) {
        status.textContent = '';
        return;
    }

    status.textContent = censorT('censor.selectedModelOption', { name: selectedFile.name }, 'Use this file: {name}');
}

function populateCensorModelSelect(legacyModel) {
    const select = document.getElementById('censor-model-file');
    if (!select) return;

    const currentValue = CensorState.modelPath || '';
    const files = Array.isArray(legacyModel?.files) ? legacyModel.files : [];
    const visibleFiles = getVisibleLegacyModels(files, currentValue);
    const seen = new Set();
    const options = [`<option value="">${escapeHtml(censorT('censor.autoPickRecommendedLocalModel', null, 'Auto-pick the recommended local model'))}</option>`];

    visibleFiles.forEach(file => {
        if (!file?.path || seen.has(file.path)) return;
        seen.add(file.path);
        const label = formatLegacyModelOptionLabel(file);
        options.push(`<option value="${escapeHtml(file.path)}">${escapeHtml(label)}</option>`);
    });

    select.innerHTML = options.join('');
    if (currentValue && seen.has(currentValue)) {
        select.value = currentValue;
    } else {
        select.value = '';
    }

    const modelPathInput = document.getElementById('censor-model-path');
    if (modelPathInput) {
        modelPathInput.value = currentValue && !seen.has(currentValue) ? currentValue : '';
    }

    syncAdvancedLegacyModelUi(legacyModel);
    updateSelectedLegacyModelHelp(legacyModel);
    renderCensorCapabilityPanel();
}

function updateDetectionModelInputs() {
    const modelType = document.getElementById('censor-model-type')?.value || 'legacy';
    const needsLegacyPath = modelType === 'legacy' || modelType === 'both';
    const modelFileGroup = document.getElementById('censor-model-file')?.closest('.form-group');
    const modelPathGroup = document.getElementById('censor-model-path')?.closest('.form-group');
    const manualPath = String(document.getElementById('censor-model-path')?.value || '').trim();
    const showAdvancedInputs = CensorState.showAdvancedLegacyModels || Boolean(manualPath);

    if (modelFileGroup) modelFileGroup.style.display = needsLegacyPath ? '' : 'none';
    if (modelPathGroup) modelPathGroup.style.display = needsLegacyPath && showAdvancedInputs ? '' : 'none';

    const sam3PromptRow = document.getElementById('sam3-prompt-row');
    if (sam3PromptRow) sam3PromptRow.style.display = modelType === 'sam3' ? '' : 'none';

    const sam3Group = document.getElementById('sam3-confidence-group');
    if (sam3Group) {
        const sam3Model = (CensorState.backendModelStatus?.models || []).find(m => m.id === 'sam3');
        sam3Group.style.display = sam3Model?.available ? '' : 'none';
    }

    renderCensorCapabilityPanel();
}

// What people look for most, for the list behind the button. SAM3 is asked in
// English; the server puts Chinese and Japanese words into it.
const SAM3_COMMON_PROMPTS = [
    {
        key: 'censor.sam3WordsPrivate',
        name: 'Private parts',
        words: [
            'exposed female breast', 'exposed nipple', 'exposed female genitalia',
            'exposed male genitalia', 'exposed anus', 'exposed buttocks',
        ],
    },
    {
        key: 'censor.sam3WordsBody',
        name: 'Body',
        words: ['face', 'eyes', 'mouth', 'hands', 'feet', 'navel', 'armpit'],
    },
    {
        key: 'censor.sam3WordsThings',
        name: 'Clothes and marks',
        words: ['underwear', 'bra', 'bikini', 'tattoo', 'piercing', 'watermark', 'text', 'logo'],
    },
];

function _showSam3CommonWordsPopup() {
    // Toggle: re-clicking the trigger while the popup is open closes it.
    // The previous design left users stranded — the popup had no close
    // button and was absolutely-positioned with no offsets, so it landed
    // at the parent's (0,0) and silently covered the censor sidebar
    // controls beneath it. Now: viewport-anchored, explicit close (✕),
    // Escape closes, click-outside closes.
    const existing = document.getElementById('sam3-common-popup');
    if (existing) {
        _closeSam3CommonWordsPopup(existing);
        return;
    }

    const btn = document.getElementById('btn-sam3-common-words');
    if (!btn) return;

    const popup = document.createElement('div');
    popup.id = 'sam3-common-popup';
    popup.className = 'sam3-common-popup visible';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', censorT('tip.commonPrompts', null, 'Common prompts'));

    const closeLabel = escapeHtml(censorT('censor.sam3CloseHint', null, 'Close'));
    const chip = (word) => `<button type="button" class="btn btn-secondary btn-small sam3-word-chip" data-word="${escapeHtml(word)}">${escapeHtml(word)}</button>`;
    const html = `
        <div class="sam3-words-head">
            <p>${escapeHtml(censorT('censor.sam3CommonHelp', null, 'Click to add. Separate multiple with commas.'))}</p>
            <button id="sam3-common-popup-close" type="button" class="btn btn-ghost btn-small btn-icon-only" aria-label="${closeLabel}" title="${closeLabel}">${window.UiIcon.html('i-close')}</button>
        </div>
        ${SAM3_COMMON_PROMPTS.map(({ key, name, words }) => `
            <h4>${escapeHtml(censorT(key, null, name))}</h4>
            <div class="sam3-words">${words.map(chip).join('')}</div>`).join('')}
    `;
    popup.innerHTML = html;
    document.body.appendChild(popup);

    const reposition = () => {
        window.PopupPosition?.place(popup, {
            anchor: btn,
            placement: 'bottom-end',
            gap: 8,
            maxHeight: Math.min(420, Math.max(160, window.innerHeight - 24)),
        });
    };
    reposition();

    // Chip click → add word into the prompt input.
    popup.addEventListener('click', (e) => {
        const chip = e.target.closest('.sam3-word-chip');
        if (!chip) return;
        const word = chip.dataset.word;
        const input = document.getElementById('sam3-custom-prompt');
        if (!input) return;
        const current = input.value.trim();
        if (current) {
            const existing = splitTypedList(current);
            if (!existing.includes(word)) {
                input.value = current + ', ' + word;
            }
        } else {
            input.value = word;
        }
    });

    document.getElementById('sam3-common-popup-close')?.addEventListener('click', (e) => {
        e.stopPropagation();
        _closeSam3CommonWordsPopup(popup);
    });

    // Defer the click-outside handler so the click that opened the popup
    // doesn't immediately close it on its trailing event.
    setTimeout(() => {
        const outside = (e) => {
            if (popup.contains(e.target)) return;
            if (e.target.id === 'btn-sam3-common-words' || e.target.closest?.('#btn-sam3-common-words')) return;
            _closeSam3CommonWordsPopup(popup);
        };
        const onKeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                _closeSam3CommonWordsPopup(popup);
            }
        };
        document.addEventListener('click', outside, true);
        document.addEventListener('keydown', onKeydown);
        window.addEventListener('resize', reposition);
        window.addEventListener('scroll', reposition, true);
        popup._sam3Cleanup = () => {
            document.removeEventListener('click', outside, true);
            document.removeEventListener('keydown', onKeydown);
            window.removeEventListener('resize', reposition);
            window.removeEventListener('scroll', reposition, true);
        };
    }, 0);
}

function _closeSam3CommonWordsPopup(popup) {
    const target = popup || document.getElementById('sam3-common-popup');
    if (!target) return;
    try { target._sam3Cleanup?.(); } catch (_err) {}
    target.remove();
}

