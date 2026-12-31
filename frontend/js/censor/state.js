/**
 * Censor Editor - shared state (split VERBATIM from censor-edit.js; god-file decomposition).
 *
 * The censor editor is a family of classic (non-module) scripts under
 * frontend/js/censor/, loaded in a pinned order by index.html. Top-level
 * const/let declarations in classic scripts live in the ONE shared global
 * lexical environment, so the mutable singletons declared here (CensorState,
 * boundHandlers, censorModelStatusPromise, censorEventsInitialized) are the
 * same single instances in every other censor/*.js part - exactly as they were
 * when all parts shared one file. This file must load FIRST in the family.
 */
/**
 * SD Image Sorter - Censor Edit Module (Overhauled)
 * Queue-based workflow with professional editing tools.
 */

const CENSOR_UNDO_DEFAULT_DEPTH = 20;
const CENSOR_UNDO_MIN_DEPTH = 5;
const CENSOR_UNDO_MAX_DEPTH = 200;
const CENSOR_LOW_MEMORY_PIXEL_THRESHOLD_DEFAULT = 20_000_000;
const CENSOR_SHOW_CHANGES_PIXEL_THRESHOLD_DEFAULT = 12_000_000;
const CENSOR_LOW_MEMORY_UNDO_CAP = 4;
const CENSOR_PROXY_MAX_PIXELS_DEFAULT = 6_000_000;
const CENSOR_PROXY_MAX_EDGE_DEFAULT = 4096;
const CENSOR_ORIGINAL_STATE_TOKEN = '__CENSOR_ORIGINAL__';
const CENSOR_TOKEN_QUEUE_WINDOW_SIZE = 200;

function getCensorUndoDepth() {
    const raw = parseInt(localStorage.getItem('censor_undo_depth'), 10);
    if (!Number.isFinite(raw)) return CENSOR_UNDO_DEFAULT_DEPTH;
    return Math.max(CENSOR_UNDO_MIN_DEPTH, Math.min(CENSOR_UNDO_MAX_DEPTH, raw));
}

const CENSOR_BRUSH_SIZES = { least: 5, most: 200, first: 30 };

function clampCensorBrushSize(size) {
    const { least, most, first } = CENSOR_BRUSH_SIZES;
    return Number.isFinite(size) ? Math.max(least, Math.min(most, size)) : first;
}

const CensorState = {
    // Queue of { id, originalFilename, outputFilename, originalUrl, currentDataUrl, regions, isProcessed, isModified }
    queue: [],
    pendingQueueIds: new Set(),
    tokenQueueSource: null,
    // The last whole-queue batch rename, kept while token-backed images are
    // still unloaded so they get the same numbering when they load or save.
    renamePlan: null,
    activeId: null, // ID of currently edited image
    pendingActiveId: null, // Latest requested image while a newer canvas load is still pending
    selectedItems: new Set(), // IDs of selected items for multi-select
    lastSelectedIndex: -1, // Last clicked index for shift-select range

    // Tools
    currentTool: 'brush', // brush, pen, eraser, clone
    toolBeforeRightDrag: null, // set while a right-drag erases; restored on release
    brushSize: clampCensorBrushSize(parseInt(localStorage.getItem('censor_brush_size'), 10)),
    isDrawing: false,
    lastPoint: null,

    // Pen tool properties
    penColor: '#ff0000',
    penOpacity: 1.0,

    // Canvas
    scale: 1,
    pan: { x: 0, y: 0 },
    originalImage: null,  // HTMLImageElement
    originalImageData: null, // Legacy field kept for compatibility; large-image mode avoids populating it
    originalLogicalWidth: 0,
    originalLogicalHeight: 0,
    activeImagePixels: 0,
    lowMemoryMode: false,
    proxyEditMode: false,
    proxyScale: 1,

    // Clone tool state
    cloneSource: null,
    cloneOffset: null,
    cloneSourceSet: false, // Whether source has been set with Alt+click

    // Show changes state
    showingChanges: false,
    preChangesData: null, // Stores canvas state before showing changes

    // Undo/Redo
    undoStack: [],
    redoStack: [],
    baseCanvasState: null,
    baseItemState: null,
    filterActionUndoStack: [],
    filterActionRedoStack: [],
    lastHistorySource: null,
    operationRedoStack: [],
    activeStrokeOperation: null,

    // Config
    modelPath: localStorage.getItem('censor_model_path') || '',
    showAdvancedLegacyModels: localStorage.getItem('censor_show_advanced_models') === '1',
    availableLegacyModels: [],
    backendModelStatus: null,
    modelStatusLoading: false,
    modelStatusError: '',
    outputFolder: localStorage.getItem('censor_output_folder') || '',
    confidence: 0.5,
    style: 'mosaic',
    blockSize: 16,
    // Auto (default): the mosaic cell is 1/100 of each picture's long side.
    blockSizeAuto: localStorage.getItem('censor_block_size_auto') !== '0',
    // Skip detections that are really a face (needs the anime face model).
    faceGuard: localStorage.getItem('censor_face_guard') !== '0',
    targetClasses: ['breasts', 'pussy', 'dick', 'anus', 'buttocks'], // What is ticked at first; the server knows each detector's own names for them
    // Default to STRIP: this is a censor-for-publishing tool, so exporting the
    // full generation prompt/metadata by default was a privacy leak. Matches the
    // 'strip' fallback every save function already uses. Users can still pick
    // keep/minimal per export. ('keep', 'minimal', or 'strip')
    metadataOption: localStorage.getItem('censor_metadata_option') || 'strip',
    outputFormat: localStorage.getItem('censor_output_format') || 'png', // 'original', 'png', 'jpg', or 'webp'
    sam3Confidence: 0.5, // SAM3 confidence threshold
    // 'precise': model outline (YOLO-seg / SAM3) else box; 'box': rectangles;
    // 'ellipse' / 'fit': plain boxes become an ellipse / a GrabCut trace (backend).
    maskShape: ['box', 'ellipse', 'fit'].includes(localStorage.getItem('censor_mask_shape'))
        ? localStorage.getItem('censor_mask_shape')
        : 'precise',
    // Grow every detected region by this share of its own size.
    expandPercent: Math.min(50, Math.max(0, Number(localStorage.getItem('censor_expand_percent')) || 0)),

    // Queue Manager
    queueManagerSearch: '',
    queueManagerShowSelectedOnly: false,
};

if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    window.__CENSOR_STATE__ = CensorState;
}

// Track bound handlers for cleanup to prevent memory leaks
let boundHandlers = {
    mousemove: null,
    mouseup: null,
    keydown: null,
    focusModality: null,
    panMousemove: null,
    panMouseup: null,
    spaceKeydown: null,
    spaceKeyup: null,
    resize: null
};

let censorModelStatusPromise = null;

function getCensorTestFlag(name, fallback) {
    const value = window?.__SD_SORTER_TEST_FLAGS__?.[name];
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getCensorLowMemoryPixelThreshold() {
    return getCensorTestFlag('censorLowMemoryPixelThreshold', CENSOR_LOW_MEMORY_PIXEL_THRESHOLD_DEFAULT);
}

function getCensorShowChangesPixelThreshold() {
    return getCensorTestFlag('censorShowChangesPixelThreshold', CENSOR_SHOW_CHANGES_PIXEL_THRESHOLD_DEFAULT);
}

function getCensorProxyMaxPixels() {
    return getCensorTestFlag('censorProxyMaxPixels', CENSOR_PROXY_MAX_PIXELS_DEFAULT);
}

function getCensorProxyMaxEdge() {
    return getCensorTestFlag('censorProxyMaxEdge', CENSOR_PROXY_MAX_EDGE_DEFAULT);
}

function isOriginalCanvasState(state) {
    return state === CENSOR_ORIGINAL_STATE_TOKEN;
}

// The steps of pictures that are not open now, the last one left at the end. Each step is a whole picture as text:
// the oldest go first when they take too much.
const CENSOR_KEPT_STEPS_BYTES = 200 * 1024 * 1024;
let censorKeptSteps = [];
// The picture the steps in CensorState were made on; `activeId` follows a frame later.
let censorStepsItem = null;

/** The picture before is left: its steps wait for it, with the state they began from. */
function keepCensorSteps() {
    const { undoStack, redoStack, baseCanvasState, baseItemState } = CensorState;
    const others = censorKeptSteps.filter((one) => one.item !== censorStepsItem && CensorState.queue.includes(one.item));
    censorKeptSteps = others;
    if (!censorStepsItem || undoStack.length + redoStack.length < 2) return;
    const size = [...undoStack, ...redoStack].reduce((sum, step) => sum + step.length, 0);
    censorKeptSteps = [...others, { item: censorStepsItem, undoStack, redoStack, baseCanvasState, baseItemState, size }];
    let total = censorKeptSteps.reduce((sum, one) => sum + one.size, 0);
    while (total > CENSOR_KEPT_STEPS_BYTES) total -= censorKeptSteps.shift().size;
}

/** A picture is opened with `state` on the canvas: its own steps when nothing else changed it since, or a new beginning. */
function beginCensorSteps(item, state, baseItemState) {
    const isOpened = censorStepsItem !== item;
    if (isOpened) keepCensorSteps();
    const kept = isOpened && censorKeptSteps.find((one) => one.item === item);
    const isSame = kept && kept.undoStack[kept.undoStack.length - 1] === state;
    const { undoStack, redoStack, baseCanvasState } = isSame ? kept : { undoStack: [state], redoStack: [], baseCanvasState: state };
    Object.assign(CensorState, { undoStack, redoStack, baseCanvasState, baseItemState: isSame ? kept.baseItemState : baseItemState });
    censorStepsItem = item;
}

function getEffectiveCensorUndoDepth() {
    const configured = getCensorUndoDepth();
    return CensorState.lowMemoryMode ? Math.min(configured, CENSOR_LOW_MEMORY_UNDO_CAP) : configured;
}

function restoreOriginalImageToCanvas(canvas = null) {
    const targetCanvas = canvas || document.getElementById(CensorState.activeCanvasId || 'censor-canvas');
    if (!targetCanvas || !CensorState.originalImage) return false;
    const ctx = targetCanvas.getContext('2d');
    ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    ctx.drawImage(CensorState.originalImage, 0, 0, targetCanvas.width, targetCanvas.height);
    return true;
}

function maybeNotifyLowMemoryMode(item, pixelCount) {
    if (!item || !CensorState.lowMemoryMode || item.__lowMemoryModeNotified) return;
    item.__lowMemoryModeNotified = true;
    const megaPixels = (pixelCount / 1_000_000).toFixed(1);
    window.App?.showToast?.(
        censorT('censor.lowMemoryModeEnabled', {
            megaPixels,
        }, 'Large image ({megaPixels} MP): switched to low-memory editing. Editing stays smooth, but undo history is shorter and Show Changes is off.'),
        'info'
    );
}

function getFocusedCensorImageId() {
    return CensorState.pendingActiveId ?? CensorState.activeId;
}

function getActiveCensorItem() {
    return CensorState.queue.find((item) => item.id === CensorState.activeId) || null;
}

const CENSOR_AUTO_BLOCK_DIVISOR = 100;
const CENSOR_AUTO_BLOCK_MIN = 4;

/**
 * Mosaic cell, in the picture's own pixels, for a picture of this size.
 * Auto: 1/100 of the long side and at least 4 px (the size Japanese platforms
 * commonly ask for), so a 4000 px picture is as coarse as a 1024 px one.
 * Otherwise the size the user picked. Same rule as the backend's auto_block_size.
 */
function censorBlockSizeFor(width, height) {
    const chosen = Number(CensorState.blockSize || 16);
    if (!CensorState.blockSizeAuto) return chosen;
    const longSide = Math.max(Number(width) || 0, Number(height) || 0);
    if (longSide <= 0) return chosen;
    return Math.max(CENSOR_AUTO_BLOCK_MIN, Math.floor(longSide / CENSOR_AUTO_BLOCK_DIVISOR));
}

function censorActiveBlockSize() {
    // The picture on the canvas, at its logical size (in proxy mode the loaded
    // image is a downscaled copy). activeId can still name the previous item
    // while a switch is loading, so the canvas's own size comes first.
    const item = getActiveCensorItem();
    const width = Number(CensorState.originalLogicalWidth || item?.width || 0);
    const height = Number(CensorState.originalLogicalHeight || item?.height || 0);
    return censorBlockSizeFor(width, height);
}

function cloneOperationPoints(points = []) {
    return points.map((point) => ({
        x: Number(point?.x || 0),
        y: Number(point?.y || 0),
    }));
}

function cloneNumberArray(values = []) {
    return Array.isArray(values) ? values.map((value) => Number(value || 0)) : values;
}

function cloneEditOperations(operations = []) {
    return operations.map((operation) => {
        if (!operation || typeof operation !== 'object') return operation;
        return {
            ...operation,
            points: cloneOperationPoints(operation.points),
            clone_offset: operation.clone_offset ? { ...operation.clone_offset } : operation.clone_offset,
            values: operation.values ? { ...operation.values } : operation.values,
            mask_bounds: cloneNumberArray(operation.mask_bounds),
            regions: Array.isArray(operation.regions)
                ? operation.regions.map((region) => ({
                    ...region,
                    box: Array.isArray(region?.box) ? [...region.box] : region?.box,
                    polygon: Array.isArray(region?.polygon)
                        ? region.polygon.map((point) => Array.isArray(point) ? [...point] : point)
                        : region?.polygon,
                }))
                : operation.regions,
        };
    });
}

function censorT(key, params = null, fallback = '') {
    const translated = window.I18n?.t?.(key, params || undefined);
    if (translated && translated !== key) return translated;
    return window.I18n.format(fallback || key, params);
}

function isEditableTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    const tagName = String(target.tagName || '').toUpperCase();
    if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
    if (target.getAttribute('contenteditable') === 'true') return true;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function isCensorViewActive() {
    const censorView = document.getElementById('view-censor');
    return Boolean(censorView && censorView.classList.contains('active'));
}

function cleanupGlobalListeners() {
    if (boundHandlers.mousemove) {
        window.removeEventListener('mousemove', boundHandlers.mousemove);
        boundHandlers.mousemove = null;
    }
    if (boundHandlers.mouseup) {
        window.removeEventListener('mouseup', boundHandlers.mouseup);
        boundHandlers.mouseup = null;
    }
    if (boundHandlers.keydown) {
        document.removeEventListener('keydown', boundHandlers.keydown);
        boundHandlers.keydown = null;
    }
    if (boundHandlers.focusModality) {
        document.removeEventListener('pointerdown', boundHandlers.focusModality, true);
        document.removeEventListener('keydown', boundHandlers.focusModality, true);
        boundHandlers.focusModality = null;
    }
    if (boundHandlers.panMousemove) {
        window.removeEventListener('mousemove', boundHandlers.panMousemove);
        boundHandlers.panMousemove = null;
    }
    if (boundHandlers.panMouseup) {
        window.removeEventListener('mouseup', boundHandlers.panMouseup);
        boundHandlers.panMouseup = null;
    }
    if (boundHandlers.spaceKeydown) {
        document.removeEventListener('keydown', boundHandlers.spaceKeydown);
        boundHandlers.spaceKeydown = null;
    }
    if (boundHandlers.spaceKeyup) {
        document.removeEventListener('keyup', boundHandlers.spaceKeyup);
        boundHandlers.spaceKeyup = null;
    }
}

// ============== Init ==============

// An item carries real censoring worth saving (and worth an unsaved-work
// warning) when it has been rendered (isProcessed / currentDataUrl) OR holds
// proxy-mode edit operations — large-image strokes that persist via
// /save-operations rather than baked pixels, so isProcessed stays false while
// the edits are real. This is the single source of truth for "did the user
// actually censor this?"; the save dialog's unedited count, saveAllProcessed and
// the beforeunload guard all read it, so a real proxy stroke is never counted
// as unedited.
function itemHasCensorContent(item) {
    return Boolean(item && (
        item.isProcessed || item.currentDataUrl ||
        (Array.isArray(item.editOperations) && item.editOperations.length > 0)
    ));
}

// Guard flag to prevent duplicate event binding
let censorEventsInitialized = false;

