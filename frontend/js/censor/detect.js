/**
 * Censor Editor - detection flows (split VERBATIM from censor-edit.js; god-file decomposition).
 * Quick auto-censor execution plan, single/all detection runs, SAM3 batch refine, text segmentation.
 * Shared top-level bindings (CensorState, ...) are declared in censor/state.js;
 * classic-script global lexical scoping keeps them single instances across parts.
 * Load order is pinned in index.html - see censor/state.js for the full note.
 */

// One detection run at a time. A cold model load takes seconds; with no sign
// of life the button got clicked again, and every queued run then reported
// "done" at once. While a run is on, every way to start one is busy.
CensorState.detectionBusy = false;
const CENSOR_DETECT_BUTTON_IDS = Object.freeze([
    'btn-auto-detect-current',
    'btn-auto-detect-all-sidebar',
    'btn-run-auto-censor',
    'btn-censor-detect-single',
    'btn-auto-detect-current-modal',
    'btn-auto-detect-all-modal',
    'btn-segment-text-current',
    'btn-sam3-batch-refine',
    'btn-sam3-refine-all-sidebar',
]);

function setCensorDetectionBusy(busy) {
    CensorState.detectionBusy = busy;
    CENSOR_DETECT_BUTTON_IDS.forEach((id) => {
        const button = document.getElementById(id);
        if (!button) return;
        button.disabled = busy;
        button.setAttribute('aria-busy', String(busy));
    });
    // Those that need SAM3 are free again only where it is set up.
    if (!busy) renderCensorCapabilityPanel();
}

// Runs the task unless a detection is already running; a repeat is dropped.
async function runExclusiveCensorDetection(task) {
    if (CensorState.detectionBusy) return;
    setCensorDetectionBusy(true);
    try {
        await task();
    } finally {
        setCensorDetectionBusy(false);
    }
}

function readCensorDetectionWarnings(result) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new TypeError('Censor detection response must be an object');
    }
    if (!Array.isArray(result.warnings)) {
        throw new TypeError('Censor detection response requires a warnings array');
    }

    const warnings = result.warnings.map((warning) => {
        if (typeof warning !== 'string' || !warning.trim()) {
            throw new TypeError('Censor detection warnings must be non-empty strings');
        }
        return warning.trim();
    });
    const skippedOnFaces = Number(result.face_guard?.dropped || 0);
    if (skippedOnFaces > 0) {
        warnings.push(censorT(
            'censor.faceGuardDropped',
            { count: skippedOnFaces },
            'Face guard skipped {count} detections sitting on a face. Check the face if it really shows something to hide.'
        ));
    }
    return Array.from(new Set(warnings));
}

// Detectors that did not run in combined mode. An older payload without the
// field reported no structured failures, which reads as none.
function readCensorDetectorFailures(result) {
    if (result.failed_backends === undefined) return [];
    if (!Array.isArray(result.failed_backends)) {
        throw new TypeError('Censor detection failed_backends must be an array');
    }
    return result.failed_backends.map((failure) => {
        const backend = String(failure?.backend || '').trim();
        const detail = String(failure?.detail || '').trim();
        if (!backend || !detail) {
            throw new TypeError('Each censor detection failure needs a backend and a detail');
        }
        return Object.freeze({ backend, detail });
    });
}

// One line per batch, whatever its size. Detector failures are long
// (bilingual, with the raw exception) and the per-image wording can differ,
// so joining every unique note used to stack a whole toast of near-copies.
// The full list, each note once with its image count, is one click away.
function showCensorBatchWarningSummary(items) {
    const notes = new Map();
    const failedBackends = new Set();
    let detectorErrorImages = 0;
    items.forEach((item) => {
        (item.batchWarnings || []).forEach((note) => notes.set(note, (notes.get(note) || 0) + 1));
        if (!hasCensorDetectorFailures(item)) return;
        detectorErrorImages += 1;
        item.batchDetectorFailures.forEach((failure) => failedBackends.add(failure.backend));
    });
    if (notes.size === 0) return;

    const message = detectorErrorImages > 0
        ? censorT(
            'censor.batchDetectorFailedSummary',
            { count: detectorErrorImages, backends: Array.from(failedBackends).join(', ') },
            '{backends} did not run on {count} images, so those results may be incomplete.'
        )
        : censorT('censor.batchNotesSummary', { count: notes.size }, 'The batch left {count} detection notes.');
    window.App.showToast(message, 'warning', {
        duration: 8000,
        actionLabel: censorT('censor.batchNotesDetails', null, 'Details'),
        onAction: () => showCensorBatchWarningDetails(notes),
    });
}

function showCensorBatchWarningDetails(notes) {
    const overlayId = 'censor-batch-notes';
    document.getElementById(overlayId)?.remove();
    const overlay = window.App.createGuideOverlay({
        id: overlayId,
        title: censorT('censor.batchNotesTitle', null, 'Detection notes from this batch'),
        description: censorT(
            'censor.batchNotesDescription',
            null,
            'Each note once, with how many images it came from. Images whose detector did not run are marked "Detector error" in the queue.'
        ),
        steps: Array.from(notes, ([text, count]) => ({
            title: censorT('censor.batchNotesImageCount', { count }, '{count} images'),
            text,
        })),
        maxWidth: '680px',
        closeLabel: censorT('common.close', null, 'Close'),
    });
    document.body.appendChild(overlay);
}

function getLegacyBackendStatus() {
    return (CensorState.backendModelStatus?.models || []).find(model => model.id === 'legacy') || null;
}

function getQuickAutoCensorFallbackConfig() {
    const legacy = getLegacyBackendStatus();
    const nudenet = (CensorState.backendModelStatus?.models || []).find(model => model.id === 'nudenet') || null;
    const privacyPath = String(
        legacy?.default_model_path
        || legacy?.files?.find(file => file?.recommended_for_censor)?.path
        || ''
    ).trim();

    let fallbackModelType = String(CensorState.backendModelStatus?.recommended_backend || '').trim();
    if (!fallbackModelType) {
        if (nudenet?.available && privacyPath) {
            fallbackModelType = 'both';
        } else if (nudenet?.available) {
            fallbackModelType = 'nudenet';
        } else if (privacyPath) {
            fallbackModelType = 'legacy';
        } else {
            // NudeNet is the first-use download path when nothing is on disk yet.
            fallbackModelType = 'nudenet';
        }
    }

    return {
        legacy,
        nudenet,
        privacyPath,
        fallbackModelType,
        canAutoRestore: Boolean(fallbackModelType || privacyPath),
    };
}

function setPreferredLegacyModelPath(nextPath = '') {
    const normalized = String(nextPath || '').trim();
    const modelPathInput = document.getElementById('censor-model-path');
    const select = document.getElementById('censor-model-file');

    if (modelPathInput) {
        modelPathInput.value = '';
    }

    if (select) {
        const optionExists = Array.from(select.options).some(option => option.value === normalized);
        select.value = optionExists ? normalized : '';
    }

    CensorState.modelPath = normalized;
    localStorage.setItem('censor_model_path', normalized);

    const legacy = getLegacyBackendStatus();
    updateSelectedLegacyModelHelp(legacy);
}

function getSelectedLegacyModelPath() {
    const modelPathInput = document.getElementById('censor-model-path');
    const select = document.getElementById('censor-model-file');
    const manualPath = String(modelPathInput?.value || '').trim();
    if (manualPath) {
        return manualPath;
    }
    return String(select?.value || '').trim();
}

function shouldUseQuickTargetFilters(modelType = document.getElementById('censor-model-type')?.value || 'legacy') {
    const selectedLegacy = getSelectedLegacyModelRecord();
    if (modelType === 'nudenet' || modelType === 'both') {
        return true;
    }
    if (modelType === 'legacy' && selectedLegacy?.profile === 'privacy-censor') {
        return true;
    }
    if (modelType === 'legacy') {
        return getQuickAutoCensorFallbackConfig().canAutoRestore;
    }
    return false;
}

function shouldDisableQuickTargetFilters(modelType = document.getElementById('censor-model-type')?.value || 'legacy') {
    const selectedLegacy = getSelectedLegacyModelRecord();
    if (modelType === 'nudenet' || modelType === 'both') {
        return false;
    }
    if (modelType === 'legacy' && selectedLegacy?.profile === 'privacy-censor') {
        return false;
    }
    return !getQuickAutoCensorFallbackConfig().canAutoRestore;
}

function getSelectedTargetClassesForDetection(modelType) {
    return shouldUseQuickTargetFilters(modelType) ? [...CensorState.targetClasses] : null;
}

// One-time-per-session heads-up: when the run will use NudeNet but its ONNX
// weights are not on disk yet, the first detect blocks for ~2 min while the
// library downloads them. Tell the user so the spinner does not read as frozen.
let _nudenetColdStartWarned = false;
function maybeWarnNudenetColdStart(modelType) {
    if (_nudenetColdStartWarned) return;
    if (modelType !== 'nudenet' && modelType !== 'both') return;
    const nudenet = (CensorState.backendModelStatus?.models || []).find((model) => model.id === 'nudenet');
    // Only warn when we positively know the model is missing. `model_downloaded`
    // is a newer field; if an older backend omits it, stay quiet rather than
    // nag on every run.
    if (!nudenet || nudenet.model_downloaded !== false) return;
    _nudenetColdStartWarned = true;
    window.App.showToast(
        censorT(
            'censor.nudenetFirstUseDownload',
            null,
            'First NudeNet run downloads its model (~12 MB) and shows install progress.'
        ),
        'info'
    );
}

async function resolveQuickAutoCensorExecutionPlan(options = {}) {
    const { silent = false } = options;
    const { showToast } = window.App;

    if (!CensorState.backendModelStatus) {
        await loadCensorModelStatus();
    }
    await window.offerAnimePairForDetection();

    const modelTypeSelect = document.getElementById('censor-model-type');
    let modelType = modelTypeSelect?.value || 'legacy';
    let selectedLegacy = getSelectedLegacyModelRecord();
    const { fallbackModelType, privacyPath, canAutoRestore } = getQuickAutoCensorFallbackConfig();

    let switchMessage = '';

    if ((modelType === 'legacy' || modelType === 'both') && selectedLegacy?.profile !== 'privacy-censor') {
        if (!canAutoRestore) {
            return {
                ok: false,
                message: censorT(
                    'censor.quickAutoNeedsPrivacyDetector',
                    null,
                    'Quick Auto Censor needs a privacy detector, and none is set up on this computer yet.'
                ),
            };
        }

        if (modelType === 'legacy' && fallbackModelType) {
            modelType = fallbackModelType;
            if (modelTypeSelect) {
                modelTypeSelect.value = modelType;
            }
        }

        if (privacyPath) {
            setPreferredLegacyModelPath(privacyPath);
        }

        updateDetectionModelInputs();
        selectedLegacy = getSelectedLegacyModelRecord();

        const routeLabel = modelType === 'both'
            ? censorT('censor.bothMode', null, 'YOLO + NudeNet')
            : (modelType === 'nudenet'
                ? 'NudeNet'
                : censorT('censor.privacyPartDetector', null, 'the privacy-part detector'));

        switchMessage = censorT(
            'censor.quickAutoSwitchedRoute',
            { routeLabel },
            'Quick Auto Censor used {routeLabel}: the model you picked only knows everyday objects and would cover the wrong places.'
        );

        if (!silent && switchMessage) {
            showToast(switchMessage, 'warning');
        }
    }

    const targetClasses = getSelectedTargetClassesForDetection(modelType);
    if (Array.isArray(targetClasses) && targetClasses.length === 0) {
        return {
            ok: false,
            message: censorT('censor.quickTargetRequired', null, 'Tick at least one part to censor first.'),
        };
    }

    if ((modelType === 'nudenet' || modelType === 'both') && typeof window.ensureFeatureModel === 'function') {
        const ensured = await window.ensureFeatureModel('censor-nudenet', {
            label: 'NudeNet',
            sizeHint: '~12 MB',
            confirmBytes: 0,
        });
        if (!ensured.ok) {
            // Say what actually happened: a pending restart and a declined
            // download are not install failures.
            let message = censorT(
                'censor.nudenetInstallFailed',
                null,
                'NudeNet could not be installed. Open Model Center, or try Detect again.'
            );
            if (ensured.needsRestart) {
                message = censorT('censor.nudenetNeedsRestart', null,
                    'NudeNet is installed. Restart the app, then detect again.');
            } else if (ensured.cancelled) {
                message = censorT('censor.nudenetNotDownloaded', null,
                    'NudeNet was not downloaded, so detection did not start.');
            }
            return { ok: false, message };
        }
        CensorState.backendModelStatus = null;
        await loadCensorModelStatus();
    }

    return {
        ok: true,
        modelType,
        modelPath: getSelectedLegacyModelPath(),
        targetClasses,
        switchMessage,
        selectedLegacy,
    };
}

// ============== Auto Censor Logic ==============

function runAutoCensorBatch() {
    return runExclusiveCensorDetection(autoCensorBatch);
}

async function autoCensorBatch() {
    const { showToast } = window.App;
    if (!hasCensorQueueWork()) {
        showToast(censorT('censor.queueEmpty', null, 'Queue is empty'), 'error');
        return;
    }

    const executionPlan = await resolveQuickAutoCensorExecutionPlan();
    if (!executionPlan?.ok) {
        showToast(executionPlan?.message || censorT('censor.quickAutoStartFailed', null, 'Quick Auto Censor could not start.'), 'warning');
        return;
    }

    // Cold-start heads-up: NudeNet downloads its ONNX weights on the first
    // detect call (a ~2 min blocking fetch inside the library). Without this
    // the batch just sits on the spinner and looks frozen.
    maybeWarnNudenetColdStart(executionPlan.modelType);

    const tracker = window.App.createProgressTracker();

    _resetBatchStatus();
    showLoading(true, censorT('censor.autoCensorPreparing', null, 'Auto Censor · preparing queue...'));

    let count = 0;
    // Pictures past the loaded window are fetched page by page and never join
    // CensorState.queue, so every summary below reads this list instead.
    const processed = [];
    const result = await processCensorBatchItems(async (item, { index, total }) => {
        showLoading(true, window.App.buildProgressText({
            progress: { message: item.originalFilename || item.outputFilename || `Image ${item.id}` },
            completed: index,
            total,
            tracker,
            defaultMessage: censorT('censor.autoCensorRunning', null, 'Running auto-censor...'),
            primaryLabel: censorT('censor.autoCensorPrimary', null, 'Auto Censor')
        }));
        await runDetectionForImage(item, true, executionPlan); // true = silent/no-refresh
        processed.push(item);
        count += 1;
    });

    showLoading(false);
    renderQueue();
    // Reload canvas if active item was updated
    if (CensorState.activeId) loadCanvasImage(CensorState.activeId);

    // Honest summary: runDetectionForImage now marks item.batchStatus in silent
    // mode, so a run where every detection threw no longer shows a green
    // "complete" toast. renderQueue() already red-outlines failed thumbs.
    const { failedCount } = _summarizeBatchFailures(processed);
    const { appliedCount, emptyCount } = _summarizeBatchDetections(processed);
    if (result.stopError) {
        showCensorBatchStopped(result);
    } else if (failedCount > 0) {
        const okCount = Math.max(0, count - failedCount);
        showToast(
            censorT(
                'censor.batchProcessingPartial',
                { ok: okCount, failed: failedCount, total: result.total },
                `Auto-censor finished — ${okCount} done, ${failedCount} failed (of ${result.total}).`
            ),
            failedCount >= count ? 'error' : 'warning'
        );
    } else if (appliedCount === 0 && emptyCount > 0) {
        // Every image ran cleanly but nothing was detected — never claim the
        // batch was "processed". Point the user at the two knobs that fix it.
        showToast(
            censorT(
                'censor.batchProcessingNoneDetected',
                { total: emptyCount },
                `Auto-censor ran on ${emptyCount} images but found no regions. Try lowering the confidence threshold or switching the detection model.`
            ),
            'warning'
        );
    } else if (emptyCount > 0) {
        // Mixed: some images censored, some had nothing to censor.
        showToast(
            censorT(
                'censor.batchProcessingSomeEmpty',
                { applied: appliedCount, empty: emptyCount },
                `Auto-censor applied to ${appliedCount} images; ${emptyCount} had no detectable regions.`
            ),
            'success'
        );
    } else if (appliedCount > 0) {
        showToast(
            executionPlan.switchMessage
                ? censorT('censor.batchProcessingCompleteAutoRestored', null, 'Batch processing complete. The app auto-restored the privacy detector before running.')
                : censorT('censor.batchProcessingComplete', { count, total: result.total }, 'Batch processing complete'),
            'success'
        );
    }
    // Neither applied nor cleanly empty: every image lost a detector, and the
    // summary below names it instead of a success toast.
    showCensorBatchWarningSummary(processed);
}

// Bake a set of detected regions into an item (proxy edit-op path or full
// canvas dataURL path). Extracted from runDetectionForImage so the 审核 review
// conveyor can bake an approved SUBSET. When `data.combined_mask*` is present it
// is used for precise masks (covers ALL regions), so the review approve path
// passes a mask-stripped `data` when the user excluded any region — then each
// kept region is censored by its own box instead. Returns whether it reloaded
// the active canvas (so the caller can skip a redundant reload).
async function applyDetectedRegionsToItem(item, regions, data = {}) {
    const useBoxShape = CensorState.maskShape === 'box';
    let reloadedActiveItem = false;

    const { maskRegions, boxRegions } = splitDetectionGeometry(regions);
    const combinedMaskSource = {
        mask: useBoxShape ? null : (data.combined_mask || null),
        mask_ref: useBoxShape ? null : (data.combined_mask_ref || null),
        mask_bounds: (!useBoxShape && Array.isArray(data.combined_mask_bounds)) ? cloneNumberArray(data.combined_mask_bounds) : null,
        image_width: data.image_width,
        image_height: data.image_height,
    };
    const shouldUseMask = Boolean(combinedMaskSource.mask || combinedMaskSource.mask_ref) && maskRegions.length > 0;
    const shouldUseBoxes = boxRegions.length > 0;

    // Manual edits made before detection stay. Only detection's own earlier
    // result is replaced, so re-running with other settings still works.
    if (shouldUseProxyEditMode(item)) {
        const manualOperations = (item.editOperations || []).filter((operation) => !operation?.autoDetected);
        if (shouldUseMask || shouldUseBoxes) {
            item.editOperations = [...manualOperations, {
                kind: 'geometry_effect',
                style: CensorState.style,
                block_size: censorBlockSizeFor(data.image_width || item.width, data.image_height || item.height),
                blur_radius: Math.max(1, Math.round(censorBlockSizeFor(data.image_width || item.width, data.image_height || item.height) / 2)),
                regions,
                autoDetected: true,
            }];
            item.currentDataUrl = null;
            item.isProcessed = true;
            await renderProxyPreviewDataForItem(item);
            if (item.id === CensorState.activeId) {
                await loadCanvasImage(item.id);
                reloadedActiveItem = true;
            }
        } else {
            const hasManualEdits = manualOperations.length > 0;
            item.editOperations = manualOperations;
            item.currentDataUrl = null;
            item.isProcessed = hasManualEdits;
            item.isModified = hasManualEdits;
            if (item.id === CensorState.activeId) {
                await loadCanvasImage(item.id);
                reloadedActiveItem = true;
            } else if (hasManualEdits) {
                await renderProxyPreviewDataForItem(item);
            } else {
                item.previewDataUrl = null;
            }
        }
    } else {
        // Draw on top of the current edits. When nothing changed since the
        // last detection, start from the state under that result instead.
        const lastAuto = item.autoDetection;
        const baseDataUrl = lastAuto && lastAuto.resultDataUrl === item.currentDataUrl
            ? lastAuto.baseDataUrl
            : (item.currentDataUrl || null);
        const img = await loadImage(baseDataUrl || item.originalUrl);
        const cvs = document.createElement('canvas');
        cvs.width = img.width;
        cvs.height = img.height;
        const ctx = cvs.getContext('2d');
        ctx.drawImage(img, 0, 0);
        // Auto's cell comes from this picture's own size, not from the one on the canvas.
        const blockSize = censorBlockSizeFor(cvs.width, cvs.height);
        const blurRadius = Math.max(1, Math.round(blockSize / 2));

        if (shouldUseMask) {
            const maskOperation = { ...createMaskEffectOperation(combinedMaskSource), block_size: blockSize, blur_radius: blurRadius };
            await applyMaskOperationToCanvas(cvs, img, maskOperation, 1, 1);
        }
        if (shouldUseBoxes) {
            applyBoxRegionsToCanvas(cvs, img, boxRegions, { blockSize, blurRadius });
        }

        if (shouldUseMask || shouldUseBoxes) {
            item.currentDataUrl = cvs.toDataURL('image/png');
            item.isProcessed = true;
            item.autoDetection = { baseDataUrl, resultDataUrl: item.currentDataUrl };
        } else {
            item.currentDataUrl = baseDataUrl;
            item.isProcessed = Boolean(baseDataUrl);
            item.autoDetection = null;
        }
        item.previewDataUrl = null;
    }

    return { reloadedActiveItem, shouldUseMask, shouldUseBoxes };
}

// Batch runs call this silently from inside their own exclusive run; a direct
// (single-picture) run takes the lock itself and shows that it is working.
function runDetectionForImage(item, silent = false, executionPlan = null) {
    if (silent) return detectImage(item, true, executionPlan);
    return runExclusiveCensorDetection(async () => {
        const name = item.outputFilename || item.originalFilename || `#${item.id}`;
        showLoading(true, censorT('censor.loadingDetectSingle', { name }, 'Detecting · {name}'));
        try {
            await detectImage(item, false, executionPlan);
        } finally {
            showLoading(false);
        }
    });
}

async function detectImage(item, silent, executionPlan) {
    try {
        let reloadedActiveItem = false;
        const plan = executionPlan || await resolveQuickAutoCensorExecutionPlan({ silent });
        if (!plan?.ok) {
            // Nothing ran, so the image keeps whatever edits it already has.
            item.regions = [];
            // Silent (batch) callers rely on batchStatus for an honest summary —
            // a detector that never started is a failure, not a success.
            if (silent) {
                item.batchStatus = 'failed';
                item.batchError = plan?.message || 'Quick Auto Censor could not start.';
            }
            if (!silent && item.id === CensorState.activeId) {
                loadCanvasImage(item.id);
                window.App.showToast(
                    plan?.message || censorT('censor.quickAutoStartFailed', null, 'Quick Auto Censor could not start.'),
                    'warning'
                );
            }
            return [];
        }

        // Single-image runs resolve their own plan; batch runs warn once up
        // front. The latch inside makes a double call harmless.
        if (!silent) maybeWarnNudenetColdStart(plan.modelType);

        const detectBody = {
            image_id: item.id,
            model_path: plan.modelPath,
            model_type: plan.modelType,
            confidence_threshold: CensorState.confidence,
            target_classes: plan.targetClasses,
            upright: true,
            face_guard: CensorState.faceGuard,
            shape: CensorState.maskShape,
            expand_percent: CensorState.expandPercent,
        };
        if (plan.modelType === 'sam3') {
            const customInput = document.getElementById('sam3-custom-prompt')?.value?.trim();
            if (customInput) {
                detectBody.text_prompts = splitTypedList(customInput);
            }
        }
        const data = await window.App.API.post('/api/censor/detect', detectBody);
        const detectionWarnings = readCensorDetectionWarnings(data);
        const detectorFailures = readCensorDetectorFailures(data);

        const useBoxShape = CensorState.maskShape === 'box';
        const rawRegions = [...(data.detections || [])].sort((a, b) => b.confidence - a.confidence);
        // "Box" shape mode: drop the model's polygon/mask geometry so censoring
        // follows rectangles instead of the precise pixel outline.
        const regions = useBoxShape
            ? rawRegions.map((r) => {
                const { polygon, mask, ...rest } = r;
                return rest;
            })
            : rawRegions;
        item.regions = regions;

        // Precise was requested but the local model can only return boxes
        // (a plain detect-only YOLO file): nudge the user toward a -seg model.
        const anyPolygon = regions.some((r) => Array.isArray(r.polygon) && r.polygon.length >= 3);
        const localModel = getSelectedLegacyModelRecord();
        const isBoxModel = (plan.modelType === 'legacy' || plan.modelType === 'both')
            && !(localModel?.is_anime_pair || localModel?.capabilities?.supports_mask_output);
        if (!silent && !useBoxShape && isBoxModel && regions.length > 0 && !anyPolygon) {
            window.App.showToast(
                censorT('censor.maskShapeBoxOnly', null, 'This YOLO model only returns boxes. For precise shapes, use a -seg model such as Wenaka.'),
                'info'
            );
        }

        // Bake the detected regions into the item. Extracted so the 审核 review
        // conveyor can reuse the exact same baking for an approved region subset.
        // The geometry flags come back so the toast below can describe what ran.
        const bakeResult = await applyDetectedRegionsToItem(item, regions, data);
        reloadedActiveItem = bakeResult.reloadedActiveItem;
        // Detection + bake succeeded (0 regions is a valid result, not a
        // failure). Record it — plus the region count — so a batch summary can
        // report applied vs. found-nothing vs. failed.
        if (silent) {
            item.batchStatus = 'done';
            item.batchRegionCount = regions.length;
            item.batchWarnings = detectionWarnings;
            item.batchDetectorFailures = detectorFailures;
        }

        if (isOnScreen(item) && !reloadedActiveItem) await loadCanvasImage(item.id);
        if (!silent && item.id === CensorState.activeId) {
            if (regions.length === 0) {
                window.App.showToast(
                    censorT('censor.noMatchingRegionsHint', null, 'No matching regions found. Try a lower confidence or another model.'),
                    'info'
                );
            } else {
                const usedMask = bakeResult.shouldUseMask;
                window.App.showToast(
                    usedMask && bakeResult.shouldUseBoxes
                        ? censorT('censor.autoCensorAppliedMixed', { count: regions.length }, 'Applied mixed auto-censor to {count} regions')
                        : (usedMask
                            ? censorT('censor.autoCensorAppliedMask', { count: regions.length }, 'Applied auto-censor mask to {count} matched regions')
                            : censorT('censor.autoCensorAppliedBoxes', { count: regions.length }, 'Applied box-based auto-censor to {count} regions')),
                    'success'
                );
            }
        }

        if (!silent && detectionWarnings.length > 0) {
            window.App.showToast(detectionWarnings.join(' '), 'warning');
        }
        return detectionWarnings;

    } catch (e) {
        Logger.error(e);
        // Batch callers: mark the item failed so runAutoCensorBatch reports an
        // honest ok/failed split instead of an unconditional success toast.
        if (silent) {
            item.batchStatus = 'failed';
            item.batchError = formatUserError(e, censorT('censor.detectFailed', null, 'Detection failed'));
        }
        if (!silent) {
            window.App.showToast(
                formatUserError(e, censorT('censor.detectFailed', null, 'Detection failed')),
                'error'
            );
        }
        return [];
    }
}

/** Puts a mask on a picture of the queue that is not on the canvas. */
async function coverQueuedItem(item, maskSource) {
    const operation = createMaskEffectOperation(maskSource);
    const sizeFor = (width, height) => {
        const blockSize = censorBlockSizeFor(width, height);
        return { ...operation, block_size: blockSize, blur_radius: Math.max(1, Math.round(blockSize / 2)) };
    };
    if (shouldUseProxyEditMode(item)) {
        item.editOperations = [...(item.editOperations || []), sizeFor(item.width, item.height)];
        item.currentDataUrl = null;
        await renderProxyPreviewDataForItem(item);
    } else {
        const img = await loadImage(item.currentDataUrl || item.originalUrl);
        const cvs = document.createElement('canvas');
        cvs.width = img.width;
        cvs.height = img.height;
        cvs.getContext('2d').drawImage(img, 0, 0);
        await applyMaskOperationToCanvas(cvs, img, sizeFor(img.width, img.height), 1, 1);
        item.currentDataUrl = cvs.toDataURL('image/png');
    }
    item.isProcessed = true;
    // The one on the screen shows it at once: the next stroke there starts from it.
    if (isOnScreen(item)) await loadCanvasImage(item.id);
}

/** Open, or being opened. */
const isOnScreen = (item) => item.id === (CensorState.pendingActiveId ?? CensorState.activeId);

const isOnCanvas = (item) => item.id === CensorState.activeId && CensorState.pendingActiveId === null;

/** What was found for typed words goes on the picture it was asked for, also when another one is open by now. */
async function coverFoundPlaces(item, found) {
    if (isOnCanvas(item)) {
        await applyRasterMaskToActiveCanvas(found);
        return;
    }
    await coverQueuedItem(item, found);
    renderQueue();
}

/** The words SAM3 found or did not find: a word it was asked for in English shows both. */
function nameSearchedWords(searched, isFound) {
    const isZh = window.I18n.getLang() === 'zh-CN';
    return (searched || [])
        .filter((word) => word.is_found === isFound)
        .map(({ typed, asked }) => (typed === asked ? typed : isZh ? `${typed}（${asked}）` : `${typed} (${asked})`))
        .join(isZh ? '、' : ', ');
}

async function segmentCurrentImageByText() {
    if (!CensorState.activeId) {
        window.App.showToast(censorT('censor.noImageSelected', null, 'No image selected'), 'error');
        return;
    }

    const textPrompt = String(document.getElementById('censor-text-prompt')?.value || '').trim();
    if (!textPrompt) {
        window.App.showToast(
            censorT('censor.textPromptRequired', null, 'Enter a text prompt first'),
            'warning'
        );
        return;
    }

    const item = CensorState.queue.find((entry) => entry.id === CensorState.activeId);
    await runExclusiveCensorDetection(() => coverTypedWords(item, textPrompt));
}

async function coverTypedWords(item, textPrompt) {
    const name = item.outputFilename || item.originalFilename || `#${item.id}`;
    showLoading(true, censorT('censor.loadingSegmentText', { prompt: textPrompt, name }, 'Looking for {prompt} · {name}'));
    try {
        const result = await window.App.API.post('/api/censor/segment-text', {
            image_id: item.id,
            text_prompt: textPrompt,
            upright: true,
        });
        if (!CensorState.queue.includes(item)) return;

        const missing = nameSearchedWords(result?.searched, false);
        // Another picture may be open by now: then the message says which one it is about.
        const say = (text, type) => window.App.showToast(isOnCanvas(item) ? text : window.I18n.joinLabel(item.outputFilename, text), type);
        if (!result?.mask && !result?.mask_ref) {
            say(window.I18n.t('censor.sam3NoMatch', { prompt: missing || textPrompt }), 'info');
            return;
        }

        await coverFoundPlaces(item, result);
        const covered = window.I18n.t('censor.sam3Applied', { prompt: nameSearchedWords(result.searched, true) || textPrompt });
        say(
            missing ? `${covered} ${window.I18n.t('censor.sam3NoMatch', { prompt: missing })}` : covered,
            missing ? 'warning' : 'success'
        );
    } catch (error) {
        window.App.showToast(
            formatUserError(error, censorT('censor.sam3SegmentFailed', null, 'SAM3 text segmentation failed')),
            'error'
        );
    } finally {
        showLoading(false);
    }
}

function runDetectionForAll() {
    return runExclusiveCensorDetection(detectAllImages);
}

async function detectAllImages() {
    const { showToast } = window.App;
    if (!hasCensorQueueWork()) {
        showToast(censorT('censor.queueEmpty', null, 'Queue is empty'), 'error');
        return;
    }

    const executionPlan = await resolveQuickAutoCensorExecutionPlan();
    if (!executionPlan?.ok) {
        showToast(executionPlan?.message || censorT('censor.quickAutoStartFailed', null, 'Quick Auto Censor could not start.'), 'warning');
        return;
    }

    _resetBatchStatus();
    const tracker = window.App.createProgressTracker();
    showLoading(true, censorT('censor.loadingDetectPreparing', null, 'Detect All · preparing queue...'));
    let count = 0;
    let failedCount = 0;
    const processed = [];

    const result = await processCensorBatchItems(async (item, { index, total }) => {
        processed.push(item);
        try {
            showLoading(true, window.App.buildProgressText({
                progress: { message: item.originalFilename || item.outputFilename || `Image ${item.id}` },
                completed: index,
                total,
                tracker,
                defaultMessage: censorT('censor.loadingDetectDefault', null, 'Running detection...'),
                primaryLabel: censorT('censor.loadingDetectPrimary', null, 'Detect All')
            }));
            await runDetectionForImage(item, true, executionPlan);
            if (item.batchStatus === 'failed') {
                failedCount += 1;
                return;
            }
            item.batchStatus = 'detected';
            count++;
        } catch (e) {
            Logger.error('Detection error for', item.id, e);
            item.batchStatus = 'failed';
            item.batchError = window.I18n.joinLabel(censorT('censor.detectFailed', null, 'Detection failed'), e?.message || e || '').trim();
            failedCount += 1;
        }
    });

    showLoading(false);
    renderQueue();
    if (CensorState.activeId) loadCanvasImage(CensorState.activeId);
    failedCount = Math.max(failedCount, _summarizeBatchFailures(processed).failedCount);
    const total = result.total;
    if (result.stopError) {
        showCensorBatchStopped(result);
    } else if (failedCount > 0) {
        showToast(
            censorT('censor.detectPartial', {
                count,
                total,
                failedCount,
            }, 'Detection: {count}/{total} processed · {failedCount} failed (red-outlined thumbnails)'),
            'warning'
        );
    } else {
        showToast(
            executionPlan.switchMessage
                ? censorT('censor.detectCompleteAutoRestored', { count, total }, 'Detection complete: {count}/{total} processed. The privacy detector was switched back on before starting.')
                : censorT('censor.detectComplete', { count, total }, 'Detection complete: {count}/{total} images processed'),
            'success'
        );
    }

    showCensorBatchWarningSummary(processed);
}


function runSam3BatchRefine() {
    return runExclusiveCensorDetection(refineAllPlaces);
}

async function refineAllPlaces() {
    const { showToast } = window.App;
    if (CensorState.queue.length === 0) {
        showToast(censorT('censor.queueEmpty', null, 'Queue is empty'), 'error');
        return;
    }

    await CensorWork.settled();
    // Build batch items from queue items that have detection regions with boxes
    const batchItems = [];
    for (const item of CensorState.queue) {
        if (!Array.isArray(item.regions) || item.regions.length === 0) continue;
        for (const region of item.regions) {
            if (Array.isArray(region.box) && region.box.length === 4) {
                batchItems.push({
                    image_id: item.id,
                    box: region.box,
                    text_prompt: null,
                    upright: true,
                });
            }
        }
    }

    if (batchItems.length === 0) {
        showToast(
            censorT('censor.noDetectionBoxesFound', null, 'No detection boxes yet. Run detection first, then refine with SAM3.'),
            'warning'
        );
        return;
    }

    // Only reset status for items included in this batch so items untouched by SAM3 keep
    // any prior save/detect status visual.
    const includedIds = new Set(batchItems.map((entry) => entry.image_id));
    CensorState.queue.forEach((item) => {
        if (includedIds.has(item.id)) {
            delete item.batchStatus;
            delete item.batchError;
        }
    });

    showLoading(true, censorT('censor.loadingSam3Batch', {
        current: 0,
        total: batchItems.length,
    }, 'SAM3 Batch Refine · {current}/{total}'));

    try {
        const result = await window.App.API.post('/api/censor/batch-refine-mask', {
            items: batchItems,
            sam3_confidence: CensorState.sam3Confidence,
        });

        showLoading(false);

        const refinedIds = new Set();
        const failedErrorById = new Map();
        for (const refined of result.results || []) {
            if (refined.status === 'ok' && (refined.mask || refined.mask_ref)) {
                refinedIds.add(refined.image_id);
            } else {
                failedErrorById.set(
                    refined.image_id,
                    refined.error || censorT('censor.maskRefineNoResult', null, 'Mask refine returned no result')
                );
            }
        }

        for (const failure of result.errors || []) {
            const reason = String(failure.error || '');
            failedErrorById.set(failure.image_id, window.pickUiLanguageHalf?.(reason) ?? reason);
        }

        if (result.completed > 0) {
            // Apply refined masks back to queue items
            for (const refined of result.results) {
                if (refined.status !== 'ok' || (!refined.mask && !refined.mask_ref)) continue;
                const item = CensorState.queue.find(i => i.id === refined.image_id);
                if (!item) continue;

                // Apply mask to this item's canvas
                try {
                    await coverQueuedItem(item, refined);
                    item.batchStatus = 'refined';
                } catch (maskErr) {
                    Logger.error('Failed to apply SAM3 mask for item', refined.image_id, maskErr);
                    refinedIds.delete(refined.image_id);
                    failedErrorById.set(
                        refined.image_id,
                        window.I18n.joinLabel(censorT('censor.maskApplyFailed', null, 'Mask apply failed'), maskErr?.message || '').trim()
                    );
                }
            }
        }

        CensorState.queue.forEach((item) => {
            if (!includedIds.has(item.id)) return;
            if (failedErrorById.has(item.id)) {
                item.batchStatus = 'failed';
                item.batchError = window.I18n.joinLabel(censorT('censor.sam3RefineFailed', null, 'SAM3 refine failed'), failedErrorById.get(item.id));
            }
        });

        renderQueue();
        if (CensorState.activeId) loadCanvasImage(CensorState.activeId);

        const refinedCount = result.refined ?? result.completed;
        const fallbackCount = result.fallback ?? 0;
        showToast(
            censorT('censor.sam3BatchComplete', {
                refined: refinedCount,
                fallback: fallbackCount,
                failed: result.failed,
                total: result.total,
            }, 'SAM3 Batch Refine: {refined} refined, {fallback} kept as box, {failed} failed (of {total} boxes)'),
            (result.failed > 0 || fallbackCount > 0) ? 'warning' : 'success'
        );
    } catch (e) {
        showLoading(false);
        Logger.error('SAM3 Batch Refine error:', e);
        CensorState.queue.forEach((item) => {
            if (!includedIds.has(item.id)) return;
            item.batchStatus = 'failed';
            item.batchError = window.I18n.joinLabel(censorT('censor.sam3BatchAborted', null, 'SAM3 batch aborted'), e?.message || e || '').trim();
        });
        renderQueue();
        showToast(
            formatUserError(e, censorT('censor.sam3BatchRefineFailed', null, 'SAM3 Batch Refine failed')),
            'error'
        );
    }
}


