/**
 * app/tagging-flow.js — app.js decomposition, stage 5 (feature flows).
 * Extracted VERBATIM (byte-identical) from frontend/js/app.js, stage-5
 * pre-cut lines 5094-5794 (of 10,152): shared scan/tag progress state + tagging start/poll/resume.
 * Classic script: shares ONE global lexical environment with app.js and
 * the other app/ parts; index.html loads every app/ file BEFORE app.js
 * (tag order = original line order). No behavior change intended.
 */
// ============== Tagging ==============

let _tagProgressTimer = null;
let _tagPollingActive = false;
// Guards the window between a startTagging() click and the backend ack.
// _tagPollingActive only flips true AFTER the await, so without this a
// double-click would fire two concurrent start requests.
let _tagStartInFlight = false;
let _tagMinimizedToBackground = false;
// v3.4.1 AI job queue: true while our gallery-tag start sits in the unified
// pipeline queue (backend returned {"status":"queued"}). _tagQueuedSince
// timestamps the enqueue so a stale pipeline_queue.last_start_error from an
// older run is never mistaken for ours.
let _tagQueuedWaiting = false;
let _tagQueuedSince = 0;
let _tagLastProgressPercent = 0;
let _tagLastProgressText = '';
let _tagLastCurrent = 0;
let _tagLastTotal = 0;
let _scanProgressTracker = createProgressTracker();
let _scanBackgroundProgressTracker = createProgressTracker();
let _scanLastProgress = null;
let _scanLastLogPath = '';
let _scanLastLogPathRedacted = '';
const SCAN_DIAGNOSTICS_HOLD_MS = 10000;
let _scanDiagnosticsHoldUntil = 0;
let _scanLibraryReadyHandled = false;
let _scanLastAutoRefreshAt = 0;
// v3.5.0 audit: on tiny libraries library_ready fires <1s after the start
// toast — two stacked info toasts read as spam. Track when the start toast
// was shown so the ready toast can be skipped if it would stack.
let _scanStartToastAt = 0;
let _scanStartToast = null;
// v3.4.3: folder of the most recent scan, for the "Create collection" CTA —
// lets users keep each imported dataset separated without manual selection.
let _scanLastFolderPath = '';
// Each scan poller owns one backend run identity. Overlapping response timing
// cannot cancel another run's consumer; a changed identity is re-dispatched by
// source and duplicate pollers for the same run are coalesced.
const _scanPollersByIdentity = new Map();
let _reconnectPollTimer = null;
let _tagProgressTracker = createProgressTracker();
let _tagProgressMonitorDegraded = false;
const TAG_PROGRESS_RETRY_LIMIT = 3;
const TAG_PROGRESS_RETRY_DELAY_MS = 1000;
const TAG_PROGRESS_DEGRADED_POLL_MS = 5000;

function clearTagProgressTimer() {
    if (_tagProgressTimer) {
        clearTimeout(_tagProgressTimer);
        _tagProgressTimer = null;
    }
}

function scheduleTagProgressPoll(delay = 500, retryCount = 0) {
    clearTagProgressTimer();
    _tagProgressTimer = setTimeout(() => pollTagProgress(retryCount), delay);
}

function resetTagUiProgressState() {
    _tagMinimizedToBackground = false;
    _tagProgressMonitorDegraded = false;
    _tagLastProgressPercent = 0;
    _tagLastProgressText = '';
    _tagLastCurrent = 0;
    _tagLastTotal = 0;
    resetProgressTracker(_tagProgressTracker);
}

function minimizeTaggingToBackground() {
    if (!_tagPollingActive) {
        hideModal('tag-modal');
        _hideBgTagProgress();
        return;
    }

    _tagMinimizedToBackground = true;
    hideModal('tag-modal');
    _updateBgTagProgress(
        _tagLastProgressPercent,
        _tagLastProgressText || appT('tagger.progressPreparing', 'Preparing tagger...'),
        'running'
    );
    showToast(appT('tagger.minimizedToBackground', 'Tagging continues in the background. Use the progress bar to stop or check details.'), 'info');
}

const TAG_CANCELLATION_TERMINAL_STATUSES = new Set([
    'idle',
    'done',
    'cancelled',
    'error',
    'queue_cleared',
]);

function parseTagCancellationResponse(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('Tag cancel response must be an object.');
    }

    if (typeof value.status !== 'string' || !value.status.trim()) {
        throw new TypeError('Tag cancel response field "status" must be a non-empty string.');
    }
    if (!Number.isInteger(value.removed_queued) || value.removed_queued < 0) {
        throw new TypeError('Tag cancel response field "removed_queued" must be a non-negative integer.');
    }
    if (typeof value.message !== 'string') {
        throw new TypeError('Tag cancel response field "message" must be a string.');
    }

    return {
        status: value.status.trim(),
        removedQueued: value.removed_queued,
        message: value.message,
    };
}

function isQueuedTagCancellationComplete(result) {
    return result.removedQueued > 0 && TAG_CANCELLATION_TERMINAL_STATUSES.has(result.status);
}

function finishCancelledTagging(message) {
    window.__liveTagProgress = null;
    _tagPollingActive = false;
    _tagStartInFlight = false;
    _tagQueuedWaiting = false;
    _tagQueuedSince = 0;
    clearTagProgressTimer();
    _hideBgTagProgress();
    showToast(message || appT('tagger.progressCancelled', 'Tagging cancelled'), 'info');
    $('#tag-progress-container').style.display = 'none';
    unlockLiveProgressText('#tag-progress-text', 'modal.tagLoadingModel', 'Loading model...');
    setTaggingUiState(false);
    resetTagUiProgressState();
    syncTaggerModelUi();
}

async function stopTaggingFromWindow() {
    hideModal('tag-modal');
    await requestStopTagging();
}

async function requestStopTagging() {
    if (!_tagPollingActive) {
        hideModal('tag-modal');
        _hideBgTagProgress();
        return;
    }

    try {
        const cancelResult = parseTagCancellationResponse(await API.cancelTagging());
        if (isQueuedTagCancellationComplete(cancelResult)) {
            finishCancelledTagging(appT('tagger.progressCancelled', 'Tagging cancelled'));
            return;
        }
        _tagMinimizedToBackground = true;
        _updateBgTagProgress(
            _tagLastProgressPercent,
            I18n.format(appT('tagger.progressCancelling', 'Cancelling... {current}/{total}'), {
                current: String(_tagLastCurrent),
                total: String(_tagLastTotal),
            }),
            'cancelling'
        );
        showToast(appT('tagger.cancellingAfterCurrent', 'Cancelling after current image...'), 'info');
    } catch (err) {
        showToast(formatUserError(err, 'Failed to cancel'), 'error');
    }
}

function setTaggingUiState(isRunning) {
    const startBtn = $('#btn-start-tag');
    const cancelBtn = $('#btn-cancel-tag');
    const stopBtn = $('#btn-stop-tag');
    const modelSelect = $('#tag-model-select');
    const thresholdInput = $('#tag-threshold');
    const characterThresholdInput = $('#tag-character-threshold');
    const retagAll = $('#tag-retag-all');
    const useGpu = $('#tag-use-gpu');
    const customProfile = $('#tag-custom-profile-select');
    const modelPath = $('#tag-model-path');
    const tagsPath = $('#tag-tags-path');
    const exportBtn = $('#btn-export-tags-json');
    const importBtn = $('#btn-import-tags');

    if (startBtn) {
        if (isRunning) {
            startBtn.dataset.i18nLocked = '1';
        } else {
            delete startBtn.dataset.i18nLocked;
        }
        startBtn.setAttribute('data-i18n', isRunning ? 'tag.running' : 'modal.tagStart');
        startBtn.disabled = isRunning;
        startBtn.textContent = isRunning
            ? appT('tag.running', 'Tagging...')
            : appT('modal.tagStart', 'Start Tagging');
    }

    if (cancelBtn) {
        if (isRunning) {
            cancelBtn.dataset.i18nLocked = '1';
        } else {
            delete cancelBtn.dataset.i18nLocked;
        }
        cancelBtn.setAttribute('data-i18n', isRunning ? 'tagger.runInBackground' : 'modal.tagCancel');
        cancelBtn.disabled = false;
        cancelBtn.textContent = isRunning
            ? appT('tagger.runInBackground', 'Run in Background')
            : appT('modal.tagCancel', 'Cancel');
    }
    if (stopBtn) stopBtn.hidden = !isRunning;

    [modelSelect, thresholdInput, characterThresholdInput, retagAll, useGpu, customProfile, modelPath, tagsPath, exportBtn, importBtn].forEach((element) => {
        if (element) {
            element.disabled = isRunning;
        }
    });
    if ($('#tag-modal')?.classList.contains('visible')) window.GalleryToolbar?.refreshScopeNote?.();

    if (!isRunning) {
        syncTaggerModelUi({ applyModelDefaults: false });
    }
}

/** The list of taggers in the language of the page; the chosen one stays chosen. */
function drawTaggerModelOptions() {
    const select = $('#tag-model-select');
    if (!select || !_taggerCatalogDefaultModel) return;
    const chosen = select.value;
    const options = _taggerModelCatalog.map((model) => {
        const name = model.name || model.path || 'unknown-model';
        // Option text stays as is (the picker reads "(Recommended)" from
        // it); the tooltip uses the UI language's best-for line.
        const localizedBestFor = window.getTaggerModelMetaForV321?.(name)?.best_for || model.best_for;
        const bestFor = localizedBestFor ? ` - ${localizedBestFor}` : '';
        const recommended = model.recommended ? ' (Recommended)' : '';
        const disabled = model.disabled ? ' (Unavailable)' : '';
        const disabledAttr = model.disabled ? ' disabled aria-disabled="true"' : '';
        const title = model.disabled && model.disabled_reason
            ? `${name}${bestFor} - ${model.disabled_reason}`
            : `${name}${bestFor}`;
        return `<option value="${escapeHtml(name)}" title="${escapeHtml(title)}"${disabledAttr}>${escapeHtml(name)}${recommended}${disabled}</option>`;
    });
    options.push(`<option value="custom">${escapeHtml(appT('modal.tagCustomModel', 'Custom Local Model...'))}</option>`);
    // v3.2.1: add VLM (Natural Language) backend as a primary tagger choice
    const _vg = window.I18n?.t?.('modal.tagGroupVlm');
    const vlmGroupLabel = (_vg && _vg !== 'modal.tagGroupVlm') ? _vg : 'VLM Captioning (Natural Language)';
    const _vm = window.I18n?.t?.('modal.tagModelVlm');
    const vlmOptionLabel = (_vm && _vm !== 'modal.tagModelVlm') ? _vm : 'VLM (Cloud API or Local Ollama)';
    options.push(
        `<optgroup label="${escapeHtml(vlmGroupLabel)}">` +
        `<option value="vlm">${escapeHtml(vlmOptionLabel)}</option>` +
        '</optgroup>'
    );

    select.innerHTML = options.join('');
    select.value = chosen;
}

async function loadTaggerModels() {
    const select = $('#tag-model-select');
    if (!select) return;

    try {
        const result = await API.getTaggerModels();
        // Captioner-only entries (ToriiGate) never belong in the gallery
        // tagger dropdown — measured unusable as a tagger; caption via
        // Smart Tag's natural-language stage instead.
        const models = (Array.isArray(result.models) ? result.models : [])
            .filter((model) => !model?.captioner_only);
        const defaultModel = normalizeTaggerModelName(result.default, 'wd-swinv2-tagger-v3');
        // The first fill replaces the page's placeholder option, which nobody
        // chose; a later refill keeps what the user has picked since.
        const isFirstFill = !_taggerCatalogDefaultModel;
        const currentValue = isFirstFill ? '' : normalizeTaggerModelName(select.value, defaultModel);
        _taggerCatalogDefaultModel = defaultModel;
        _taggerModelCatalog = models;
        _taggerModelCatalogMap = new Map(
            models
                .filter((model) => model?.name)
                .map((model) => [normalizeTaggerModelName(model.name, defaultModel), model])
        );

        drawTaggerModelOptions();
        const savedDefaults = AppPreferences.getTaggerDefaults();
        const savedModel = getAvailableTaggerOptionValue(savedDefaults?.modelName);
        const currentModel = getAvailableTaggerOptionValue(currentValue);
        const fallbackModel = getAvailableTaggerOptionValue(defaultModel) || select.querySelector('option:not([disabled])')?.value || defaultModel;
        select.value = savedModel || currentModel || fallbackModel;
        _suppressTaggerPreferencePersistence = true;
        try {
            select.dispatchEvent(new Event('change'));
            applyStoredTaggerDefaults({ defaults: savedDefaults });
        } finally {
            _suppressTaggerPreferencePersistence = false;
        }
        syncSettingsPreferenceStatus();
    } catch (error) {
        Logger.warn('Failed to load tagger models list:', error);
        syncTaggerModelUi({ applyModelDefaults: false });
    }
}

async function exportTagLibraryJson() {
    try {
        const data = await API.exportAllTags();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        a.href = url;
        a.download = `sd-image-sorter-tags-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(appT('tag.tagsExported', 'Tags exported'), 'success');
    } catch (error) {
        showToast(formatUserError(error, appT('tag.exportFailed', 'Failed to export tags')), 'error');
    }
}

async function startTagging() {
    const t = (key, fallback) => { const v = window.I18n?.t?.(key); return (v && v !== key) ? v : fallback; };
    // In-flight guard: block a second start request while the first is still
    // awaiting the backend ack (before _tagPollingActive flips true).
    if (_tagStartInFlight || _tagPollingActive) {
        return;
    }
    if (!hasLoadedTaggerSystemInfo() && typeof loadSystemInfo === 'function') {
        await loadSystemInfo();
    }
    const threshold = parseFloat($('#tag-threshold')?.value) || 0.35;
    const characterThreshold = parseFloat($('#tag-character-threshold')?.value) || 0.85;
    const modelSelectRaw = $('#tag-model-select')?.value || '';
    const modelSelect = normalizeTaggerModelName(
        modelSelectRaw,
        'wd-swinv2-tagger-v3'
    );
    const isCustomModel = modelSelectRaw === 'custom';
    const modelMeta = getTaggerModelMeta(modelSelect);
    if (!isCustomModel && modelMeta?.disabled) {
        showToast(modelMeta.disabled_reason || appT('tag.modelUnavailable', 'This tagger model is not available in the current build.'), 'warning');
        return;
    }
    const useGpuCheckbox = $('#tag-use-gpu');
    const gpuLocked = isGpuLockedTaggerModel(modelSelect, { isCustom: isCustomModel });

    const options = {
        threshold,
        characterThreshold,
        allowUnsafeAcceleration: false
    };

    // Handle custom model
    if (isCustomModel) {
        const modelPath = $('#tag-model-path')?.value?.trim() || '';
        const tagsPath = $('#tag-tags-path')?.value?.trim() || '';
        const customProfile = getCustomTaggerProfile();

        if (!modelPath) {
            showToast(appT('tag.modelPathRequired', 'Please enter a model path'), 'error');
            return;
        }

        options.modelPath = modelPath;
        if (tagsPath) {
            options.tagsPath = tagsPath;
        }
        options.customProfile = customProfile;
        options.modelName = customProfile;
    } else {
        options.modelName = modelSelect;
    }

    options.retagAll = $('#tag-retag-all').checked;
    options.useGpu = useGpuCheckbox?.checked ?? true;

    // v3.2.2 T-power-PR1: pre-tag filters from the optional <details>.
    // Blacklist is split on commas + newlines, trimmed, deduped.
    const blacklistRaw = (document.getElementById('tag-pre-blacklist')?.value || '').trim();
    if (blacklistRaw) {
        const seen = new Set();
        const blacklist = [];
        for (const t of splitTypedList(blacklistRaw)) {
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            blacklist.push(t);
        }
        if (blacklist.length) options.preTagBlacklist = blacklist;
    }
    const maxTagsRaw = (document.getElementById('tag-max-tags-per-image')?.value || '').trim();
    if (maxTagsRaw) {
        const n = parseInt(maxTagsRaw, 10);
        if (Number.isFinite(n) && n > 0) options.maxTagsPerImage = n;
    }

    // Advanced runtime chunk size now maps to the backend's true WD14 batch size
    // where the selected model supports dynamic batching.
    const batchSelect = document.getElementById('tagger-batch-size');
    const effectiveModelForBatch = getEffectiveTaggerModelForUi(modelSelect, { isCustom: isCustomModel });
    if (isToriiGateTaggerModel(effectiveModelForBatch, { isCustom: false })) {
        options.batchSize = 1;
    } else if (batchSelect?.dataset.userChosen === '1') {
        const recommendedBatchSize = getRecommendedTaggerChunkSize(effectiveModelForBatch, {
            isCustom: isCustomModel && effectiveModelForBatch === 'custom',
            useGpu: options.useGpu,
        });
        options.batchSize = Math.min(128, parseInt(batchSelect.value, 10) || recommendedBatchSize);
    }

    if (gpuLocked) {
        options.useGpu = false;
        options.allowUnsafeAcceleration = false;
        if (useGpuCheckbox) {
            useGpuCheckbox.checked = false;
        }
        syncTaggerModelUi({ applyModelDefaults: false });
    }

    persistTaggerDefaultsFromDom();

    if (!isCustomModel && typeof window.ensureFeatureModel === 'function') {
        const spec = typeof window.prepareSpecForTagger === 'function'
            ? window.prepareSpecForTagger(options.modelName)
            : { modelId: 'wd14', variant: options.modelName, label: options.modelName };
        const ensured = await window.ensureFeatureModel(spec.modelId, { ...spec, forLibrary: true });
        if (!ensured.ok) return;
    }

    // Aurora Phase 3: the batch action bar's Tag button scopes this run to the
    // Gallery selection (explicit id selections only; token selections keep
    // the whole-library semantics of this modal).
    const scopedTagIds = window.GalleryToolbar?.consumeTagSelectionIds?.();
    if (scopedTagIds && scopedTagIds.length) {
        options.imageIds = scopedTagIds;
    }

    try {
        _tagStartInFlight = true;
        const startResp = await API.startTagging(options);
        // v3.4.1 AI job queue: another AI job is running, so the backend
        // queued this one (200 + status:"queued") instead of failing with
        // 409. The normal poll loop below renders the queued state and
        // hands over to the running state automatically.
        const isQueued = !!(startResp && startResp.status === 'queued' && startResp.pipeline_queued === true);
        if (isQueued) {
            _tagQueuedWaiting = true;
            _tagQueuedSince = Date.now();
            showToast(startResp.duplicate
                ? appT('aiQueue.duplicateToast', 'An identical job is already queued')
                : appT('aiQueue.queuedToast', 'Queued — starts automatically after the current AI job finishes'), 'info');
        } else {
            _tagQueuedWaiting = false;
        }

        window.GalleryToolbar?.tagRunStarted?.(scopedTagIds);

        _tagPollingActive = true;
        _tagStartInFlight = false;
        hidePipelineNextStep(); // it told of an earlier run
        $('#tag-modal .tagger-modal-shell').scrollTop = 0; // what is worked on stands at the top
        resetTagUiProgressState();
        clearTagProgressTimer();

        $('#tag-progress-container').style.display = 'block';
        lockLiveProgressText('#tag-progress-text');
        $('#tag-progress-fill').style.width = '0%';
        _tagLastProgressPercent = 0;
        if (isQueued) {
            _tagLastProgressText = I18n.format(appT('aiQueue.queuedProgress', 'Queued #{position}, waiting for the current AI job to finish'), {
                position: String(startResp.queue_position || 1),
            });
        } else {
            _tagLastProgressText = gpuLocked
                ? t('tag.preparingMaxQuality', 'Preparing Max Quality model on CPU...')
                : (options.useGpu
                    ? t('tag.preparingGpu', 'Preparing model on GPU...')
                    : t('tag.preparingCpu', 'Preparing model on CPU...'));
        }
        $('#tag-progress-text').textContent = _tagLastProgressText;
        setTaggingUiState(true);

        pollTagProgress();
    } catch (error) {
        _tagPollingActive = false;
        _tagStartInFlight = false;
        clearTagProgressTimer();
        showToast(formatUserError(error, appT('tag.startFailed', 'Failed to start tagging')), 'error');
    }
}

// The backend still sends an English `message` for API compatibility; the UI
// builds its own sentence from message_key + message_args + the counters so it
// follows the language. An unknown key falls back to a generic localized line.
// The tagger's refusal to run on the CPU without enough free memory
// (apiError.tagger_cpu_memory_short*, filled with model / need_gb / free_gb).
function taggerCpuMemoryShortText(args, fallback) {
    const data = args && typeof args === 'object' ? args : {};
    if (typeof window.apiErrorText !== 'function') return fallback || '';
    return window.apiErrorText({ code: data.code, params: data, message: fallback });
}

function tagStatusText(progress) {
    const key = progress?.message_key;
    if (!key) return '';
    const args = progress.message_args || {};
    const fill = (i18nKey, fallback, values = {}) => Object.entries(values).reduce(
        (text, [name, value]) => text.replace(`{${name}}`, () => String(value)),
        appT(i18nKey, fallback),
    );
    const current = Number(progress.processed ?? progress.current ?? 0);
    const total = Number(progress.total || 0);
    const device = args.device === 'gpu' ? 'GPU' : 'CPU';
    // Raw cause text is shown as received, after the localised sentence; formatUserError
    // folds anything long or carrying a path into its generic line.
    // The GPU fallback reason is a fixed key from the backend, so it is our own sentence.
    const withReason = (key, fallback, reasonKey) => {
        const reasonI18nKey = `tagger.reason.${reasonKey}`;
        const found = reasonKey ? appT(reasonI18nKey, '') : '';
        const reason = found !== reasonI18nKey ? found : '';
        return reason
            ? fill(`${key}WithReason`, `${fallback} {reason}`, { reason })
            : appT(key, fallback);
    };
    const withCause = (text, cause) => {
        const shown = cause && typeof window.formatUserError === 'function' ? window.formatUserError(cause) : '';
        return shown ? `${text} ${shown}` : text;
    };
    switch (key) {
        case 'preparing': return appT('tagger.progressPreparing', 'Preparing tagger...');
        case 'loading_custom': return appT('tagger.msg.loadingCustom', 'Loading custom model...');
        case 'first_download': return appT(`tagger.msg.firstDownload.${args.model}`, 'First-time model download. This runs once; keep the program open until it completes.');
        case 'loading_backend': return fill('tagger.msg.loadingBackend', 'Loading {model} on {device}...', { model: args.model || '', device });
        case 'loading_model': return fill('tagger.msg.loadingModel', 'Loading model on {device}...', { device });
        case 'runtime_notice': return appT('tagger.msg.runtimeNotice', 'Adjusting the settings to this computer...');
        case 'gpu_load_failed': return withReason('tagger.msg.gpuLoadFailed', 'GPU load failed. Continuing on CPU instead.', args.reason_key);
        case 'collecting': return appT('tagger.msg.collecting', 'Collecting the image list...');
        case 'videos_skipped': return fill('tagger.msg.videosSkipped', 'Skipped {count} videos: videos are not tagged.', { count: args.count ?? '' });
        case 'tagging_started': return fill('tagger.msg.taggingStarted', 'Model loaded. Images to tag: {total}', { total });
        case 'skipped_unreadable': return fill('tagger.msg.skippedUnreadable', 'Skipped an unreadable image: {item}', { item: args.item || '' });
        case 'skipped_changed': return fill('tagger.msg.skippedChanged', 'Skipped a changed or unverifiable image: {item}', { item: args.item || '' });
        case 'memory_refresh': return appT('tagger.msg.memoryRefresh', 'Video memory was nearly full. It was cleared, and the work goes on.');
        case 'memory_critical': return args.free !== undefined
            ? fill('tagger.msg.memoryCriticalDetail', 'Memory pressure is critical ({free} of {total} GB RAM free, {pct}% used). Pausing briefly and reducing the chunk size.', args)
            : appT('tagger.msg.memoryCritical', 'Memory pressure is critical. Pausing briefly and reducing the chunk size.');
        case 'memory_high': return args.free !== undefined
            ? fill('tagger.msg.memoryHighDetail', 'High RAM usage ({pct}% used, {free} of {total} GB free). Chunk size reduced to {chunk}.', args)
            : fill('tagger.msg.memoryHigh', 'High RAM usage detected. Chunk size reduced to {chunk}.', args);
        case 'tagging_batch': return fill('tagger.msg.taggingBatch', 'Tagging images {start}-{end}/{total}: {first} ... {last}', { ...args, total });
        case 'tagging_one': return fill('tagger.msg.taggingOne', 'Tagging image {start}/{total}: {first}', { ...args, total });
        case 'runtime_adjusted': return appT('tagger.msg.runtimeAdjusted', 'The settings were adjusted so that it keeps running.');
        // The generic inference_failed reason only restates this sentence.
        case 'gpu_inference_failed': return withReason('tagger.msg.gpuInferenceFailed', 'GPU inference failed. Continuing on CPU...', args.reason_key === 'inference_failed' ? '' : args.reason_key);
        case 'image_done': return args.item || '';
        case 'batch_error': return fill('tagger.msg.batchError', 'A batch failed. Images processed: {current}/{total}', { current, total });
        case 'cancelling': return fill('tagger.progressCancelling', 'Cancelling... {current}/{total}', { current, total: Math.max(total, current) });
        case 'cancelled_early': return appT('tagger.msg.cancelledEarly', 'Tagging cancelled before any image was processed');
        // Stopped while the model still loads, the run does not know its total yet.
        case 'cancelled':
        case 'cancelled_worker_stopped': return current > 0
            ? fill('tagger.msg.cancelledCount', 'Tagging stopped after {current} of {total}. The others keep the tags they had.', { current, total })
            : appT('tagger.msg.cancelledEarly', 'Tagging stopped before the first image was done. All images keep the tags they had.');
        case 'done': {
            const errors = Number(progress.errors || 0);
            const base = fill('tagger.msg.done', 'Tagging complete. Images processed: {current}, tagged: {tagged}', {
                current, tagged: Number(progress.tagged || 0),
            });
            return errors > 0 ? base + fill('tagger.progressErrorSuffix', ', {errors} failed', { errors }) : base;
        }
        case 'worker_crashed': return appT('tagger.msg.workerCrashed', 'Tagging stopped unexpectedly. The app is still running; only this run is unfinished.');
        case 'cpu_memory_short': return appT('tagger.msg.stoppedBecause', 'Tagging stopped: {reason}', { reason: taggerCpuMemoryShortText(args, progress.message) });
        case 'setup_failed': return appT('tagger.msg.setupFailed', 'Tagging could not start. Check available system resources and the log, then try again.');
        case 'schedule_failed': return withCause(appT('tagger.msg.scheduleFailed', 'Could not schedule the tagging task.'), args.detail);
        case 'monitor_error': return withCause(appT('tagger.msg.monitorError', 'Lost contact with the tagging job. This run was stopped.'), args.detail);
        case 'torii_loading': return fill('tagger.msg.toriiLoading', 'ToriiGate is still loading. Elapsed: {seconds} s. This stage can use a lot of RAM/VRAM before the first image starts.', { seconds: Number(args.seconds || 0) });
        case 'error': {
            const failed = appT('tagger.msg.failed', 'Tagging failed');
            const detail = typeof window.formatUserError === 'function' && args.detail
                ? window.formatUserError(args.detail) : '';
            return detail ? window.I18n.joinLabel(failed, detail) : failed;
        }
        default: return appT('tagger.msg.working', 'Tagging in progress...');
    }
}

async function pollTagProgress(retryCount = 0) {
    if (!_tagPollingActive) return;

    try {
        const progress = await API.getTagProgress({ isAskedOnce: true });
        // A queue-only cancellation can finish while this request is in flight.
        // Do not let that stale response restore queued state or re-arm a timer.
        if (!_tagPollingActive) return;
        _tagProgressMonitorDegraded = false;
        window.__liveTagProgress = progress;
        syncTaggerModelUi();

        // v3.4.1 AI job queue: while our start sits in the pipeline queue the
        // legacy status is still idle/done from a previous run. Render the
        // queued state and keep polling; when the dispatcher starts the job
        // the status flips to running and the normal flow takes over.
        const _queueInfo = progress.pipeline_queue || null;
        const _queuedEntries = (_queueInfo && Array.isArray(_queueInfo.queued)) ? _queueInfo.queued : [];
        if (!['running', 'cancelling'].includes(progress.status)) {
            if (_queuedEntries.length > 0) {
                _tagQueuedWaiting = true;
                const queuedText = I18n.format(appT('aiQueue.queuedProgress', 'Queued #{position}, waiting for the current AI job to finish'), {
                    position: String(_queuedEntries[0].position || 1),
                });
                const queuedFill = $('#tag-progress-fill');
                if (queuedFill) {
                    queuedFill.classList.add('is-indeterminate');
                    queuedFill.style.width = '';
                }
                $('#tag-progress-text').textContent = queuedText;
                _tagLastProgressText = queuedText;
                _updateBgTagProgress(0, queuedText, 'running');
                scheduleTagProgressPoll(1000);
                return;
            }
            if (_tagQueuedWaiting) {
                // Our queued entry left the queue. Either it just started
                // (status flips running on a later poll) or it failed to
                // start — the coordinator records that per kind and clears
                // it again on the next successful start.
                _tagQueuedWaiting = false;
                const startError = _queueInfo && _queueInfo.last_start_error;
                const startErrorAt = startError ? Date.parse(startError.at || '') : NaN;
                if (startError && Number.isFinite(startErrorAt) && startErrorAt >= (_tagQueuedSince - 2000)) {
                    window.__liveTagProgress = null;
                    _tagPollingActive = false;
                    clearTagProgressTimer();
                    _hideBgTagProgress();
                    showToast(I18n.format(appT('aiQueue.startFailed', 'Queued job failed to start: {error}'), {
                        error: String(startError.error || ''),
                    }), 'error');
                    $('#tag-progress-container').style.display = 'none';
                    unlockLiveProgressText('#tag-progress-text', 'modal.tagLoadingModel', 'Loading model...');
                    setTaggingUiState(false);
                    resetTagUiProgressState();
                    syncTaggerModelUi();
                    return;
                }
            }
        } else {
            _tagQueuedWaiting = false;
        }

        // UI-03: Improved progress display with ETA
        const current = (progress.processed ?? progress.current ?? 0);
        const total = progress.total || 0;
        const percent = total > 0 ? (current / total) * 100 : 0;
        _tagLastCurrent = current;
        _tagLastTotal = total;
        const tagged = Number(progress.tagged || 0);
        const errors = Number(progress.errors || 0);

        const fillEl = $('#tag-progress-fill');
        // No real percent yet means we are still importing modules / downloading the
        // VLM / loading the ONNX session. Switch the bar to an indeterminate "still
        // working" animation so users can see activity instead of a stuck 0%.
        const isIndeterminate = progress.status === 'running' && (total === 0 || current === 0);
        if (fillEl) {
            fillEl.classList.toggle('is-indeterminate', isIndeterminate);
            fillEl.style.width = isIndeterminate ? '' : (percent + '%');
        }

        const remaining = total > 0 ? Math.max(0, total - current) : 0;
        const extraParts = [];
        if (total > 0) extraParts.push(I18n.format(appT('progress.left', '{count} left'), { count: remaining }));
        if (tagged > 0) extraParts.push(I18n.format(appT('progress.taggedCount', '{count} tagged'), { count: tagged }));
        if (errors > 0) extraParts.push(I18n.format(appT('progress.failedCount', '{count} failed'), { count: errors }));

        let progressText = buildOperationProgressText({
            completed: current,
            total,
            tracker: _tagProgressTracker,
            primaryLabel: appT('tagger.progressLabel', 'Tagging'),
            extraParts,
            detail: progress.current_item || tagStatusText(progress) || appT('tagger.progressPreparing', 'Preparing tagger...'),
            defaultMessage: appT('tagger.progressPreparing', 'Preparing tagger...'),
        });

        if (progress.status === 'cancelling') {
            progressText = tagStatusText(progress) || I18n.format(appT('tagger.progressCancelling', 'Cancelling... {current}/{total}'), {
                current: current,
                total: Math.max(total, current),
            });
        }

        $('#tag-progress-text').textContent = progressText;
        // The runtime advisory is a long paragraph: keep it one hover away instead of in the line.
        $('#tag-progress-text').title = String(progress.runtime_notice || '');
        _tagLastProgressPercent = percent;
        _tagLastProgressText = progressText;

        // Update background progress bar (always, even if modal is closed)
        _updateBgTagProgress(percent, progressText, progress.status);

        if (progress.status === 'done') {
            window.__liveTagProgress = null;
            _tagPollingActive = false;
            clearTagProgressTimer();
            _hideBgTagProgress();
            _showCompletionFlash();
            // FLOW-06: persistent next-step CTA in place of the success toast.
            const _taggedCount = Number(progress.completed ?? progress.processed ?? 0);
            // Another library is open by now: its pictures are not the tagged ones, and no next step starts from them.
            const { getCurrentLibraryId, ofLibrary } = window.LibraryWorkspace;
            const isElsewhere = Boolean(progress.library_id) && progress.library_id !== getCurrentLibraryId();
            if (errors > 0) {
                showToast(ofLibrary(progress.library_id, tagStatusText(progress) || appT('tagger.msg.doneWarning', 'Tagging finished with some failures.')), 'warning');
            } else if (isElsewhere) {
                showToast(ofLibrary(progress.library_id, tagStatusText(progress) || appT('tagger.msg.donePlain', 'Tagging complete')), 'success', { duration: 8000 });
            } else {
                showPipelineNextStep({
                    icon: 'i-tag',
                    title: _taggedCount > 0
                        ? I18n.format(appT('flow.tagDoneTitle', 'Tagged {count} images. What next?'), { count: String(_taggedCount) })
                        : appT('flow.tagDoneTitleZero', 'Tagging complete. What next?'),
                    actions: [
                        { icon: '#i-folders', label: appT('nav.sorting', 'Organize'), action: 'view:sorting' },
                        { icon: '#i-package', label: appT('nav.dataset', 'Dataset'), action: 'view:dataset' },
                    ],
                });
            }
            hideModal('tag-modal');
            $('#tag-progress-container').style.display = 'none';
            unlockLiveProgressText('#tag-progress-text', 'modal.tagLoadingModel', 'Loading model...');
            setTaggingUiState(false);
            resetTagUiProgressState();
            syncTaggerModelUi();
            loadImages(false, { keepPosition: true });
            loadStats();
            // v3.2.2 T-power-PR2 (H): pop the post-tag stats modal once
            // when the worker emits last_run_stats on the terminal send.
            if (!isElsewhere && progress.last_run_stats && typeof window.TagStatsModal === 'object'
                && typeof window.TagStatsModal.show === 'function') {
                try { window.TagStatsModal.show({ ...progress.last_run_stats, model: progress.model }); } catch (_e) { /* */ }
            }
            // v3.2.2 T-power-PR3 (G): two-layer completion notification
            // (favicon+title blink always; Notification API if user opted in).
            if (typeof window.TagCompleteNotify === 'object'
                && typeof window.TagCompleteNotify.fireOnDone === 'function') {
                try {
                    window.TagCompleteNotify.fireOnDone(
                        ofLibrary(progress.library_id, tagStatusText(progress) || appT('tagger.msg.donePlain', 'Tagging complete')),
                        errors > 0 ? 'warning' : 'success',
                    );
                } catch (_e) { /* */ }
            }
            // v3.2.1: dispatch a hookable event so other modules (gallery
            // sub-views, prompt-lab, etc.) can react to fresh tags without
            // needing to know about the polling internals here.
            try {
                document.dispatchEvent(new CustomEvent('taggingCompleted', {
                    detail: {
                        completed: progress?.completed || 0,
                        errors: errors || 0,
                        message: progress?.message || '',
                    },
                }));
            } catch (_e) {
                /* event dispatch is best-effort */
            }
        } else if (progress.status === 'cancelled') {
            finishCancelledTagging(tagStatusText(progress) || appT('tagger.progressCancelled', 'Tagging cancelled'));
            // The pictures before the stop have their tags.
            window.LibraryWords.changed();
        } else if (progress.status === 'running') {
            scheduleTagProgressPoll(500);
        } else if (progress.status === 'cancelling') {
            scheduleTagProgressPoll(300);
        } else if (progress.status === 'error') {
            window.__liveTagProgress = null;
            _tagPollingActive = false;
            clearTagProgressTimer();
            _hideBgTagProgress();
            showToast(window.LibraryWorkspace.ofLibrary(progress.library_id, tagStatusText(progress) || appT('tagger.msg.failed', 'Tagging failed')), 'error');
            $('#tag-progress-container').style.display = 'none';
            unlockLiveProgressText('#tag-progress-text', 'modal.tagLoadingModel', 'Loading model...');
            setTaggingUiState(false);
            resetTagUiProgressState();
            syncTaggerModelUi();
            // The pictures before the error have their tags.
            window.LibraryWords.changed();
        } else {
            scheduleTagProgressPoll(500);
        }
    } catch (error) {
        if (!_tagPollingActive) return;
        // Progress transport failure does not prove that the backend job ended.
        // Keep the running UI locked and continue observing at a lower cadence.
        if (retryCount < TAG_PROGRESS_RETRY_LIMIT) {
            Logger.warn('Tag progress poll failed, retrying:', error);
            scheduleTagProgressPoll(TAG_PROGRESS_RETRY_DELAY_MS, retryCount + 1);
            return;
        }

        Logger.warn('Tag progress monitoring is temporarily unavailable:', error);
        const monitorText = appT(
            'tagger.progressMonitorUnavailable',
            'Can\'t get tagging progress right now. The task may still be queued or running; the app keeps checking.'
        );
        if (!_tagProgressMonitorDegraded) {
            _tagProgressMonitorDegraded = true;
            showToast(monitorText, 'warning');
        }
        $('#tag-progress-text').textContent = monitorText;
        _tagLastProgressText = monitorText;
        const lastKnownStatus = window.__liveTagProgress?.status;
        const monitorStatus = lastKnownStatus === 'cancelling'
            ? 'cancelling'
            : (_tagQueuedWaiting ? 'queued' : 'running');
        _updateBgTagProgress(_tagLastProgressPercent, monitorText, monitorStatus);
        scheduleTagProgressPoll(TAG_PROGRESS_DEGRADED_POLL_MS, retryCount + 1);
    }
}

// ============== Background Tagging Progress Bar ==============

function _updateBgTagProgress(percent, text, status) {
    const bar = $('#bg-tag-progress');
    if (!bar) return;
    if (!_tagPollingActive || ['idle', 'done', 'cancelled', 'error'].includes(status)) {
        bar.style.display = 'none';
        return;
    }
    const tagModal = $('#tag-modal');
    const modalOpen = tagModal && tagModal.classList.contains('visible');
    const shouldShow = _tagMinimizedToBackground || !modalOpen;
    bar.style.display = shouldShow ? 'flex' : 'none';
    const fill = $('#bg-tag-progress-fill');
    const textEl = $('#bg-tag-progress-text');
    const isIndeterminate = ['running', 'cancelling', 'queued'].includes(status) && (!percent || percent === 0);
    if (fill) {
        fill.classList.toggle('is-indeterminate', isIndeterminate);
        fill.style.width = isIndeterminate ? '' : (percent + '%');
    }
    if (textEl) textEl.textContent = text;
}

function _hideBgTagProgress() {
    const bar = $('#bg-tag-progress');
    if (bar) bar.style.display = 'none';
}

function _showCompletionFlash() {
    const flash = document.createElement('div');
    flash.style.cssText = 'position:fixed;inset:0;background:rgba(var(--success-rgb), 0.08);pointer-events:none;z-index:9999;';
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 700);
}

function _initBgTagProgressButtons() {
    const cancelBtn = $('#bg-tag-cancel');
    const openBtn = $('#bg-tag-open');
    if (cancelBtn) {
        // Use onclick (single handler) instead of addEventListener: this
        // initializer can run more than once, and stacking listeners would
        // fire multiple stop-tagging requests on a single click.
        cancelBtn.onclick = async () => {
            await requestStopTagging();
        };
    }
    if (openBtn) {
        openBtn.onclick = () => {
            _tagMinimizedToBackground = false;
            showModal('tag-modal');
            window.GalleryToolbar?.refreshScopeNote?.();
        };
    }
}

async function resumeTaggingProgress() {
    try {
        const progress = await API.getTagProgress();
        // v3.4.1 AI job queue: an F5 while our start is still queued must
        // re-attach the poller too, otherwise the queued job would start
        // later with no visible progress and no way to cancel it.
        const queuedEntries = progress?.pipeline_queue?.queued || [];
        const isLive = ['running', 'cancelling'].includes(progress?.status);
        if (!isLive && queuedEntries.length === 0) {
            _hideBgTagProgress();
            return;
        }
        if (!isLive && queuedEntries.length > 0) {
            _tagQueuedWaiting = true;
            _tagQueuedSince = Date.now();
        }

        _tagPollingActive = true;
        _tagMinimizedToBackground = !($('#tag-modal')?.classList.contains('visible'));
        clearTagProgressTimer();
        $('#tag-progress-container').style.display = 'block';
        lockLiveProgressText('#tag-progress-text');
        _tagLastProgressPercent = 0;
        _tagLastProgressText = tagStatusText(progress) || appT('tagger.progressResuming', 'Resuming tagging progress...');
        $('#tag-progress-text').textContent = _tagLastProgressText;
        setTaggingUiState(true);
        // Show background progress bar (tag modal may not be open)
        const current = progress.processed || progress.current || 0;
        const total = progress.total || 0;
        const percent = total > 0 ? (current / total) * 100 : 0;
        _tagLastProgressPercent = percent;
        _updateBgTagProgress(percent, _tagLastProgressText, progress.status);
        pollTagProgress();
    } catch (error) {
        Logger.warn('Failed to resume tagging progress:', error);
    }
}

