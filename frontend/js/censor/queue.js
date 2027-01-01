/**
 * Censor Editor - queue composition (split VERBATIM from censor-edit.js; god-file decomposition).
 * Queue CRUD/order/selection helpers, P3-11 localStorage persistence, token-backed queue windows, batch iteration (processCensorBatchItems).
 * Shared top-level bindings (CensorState, ...) are declared in censor/state.js;
 * classic-script global lexical scoping keeps them single instances across parts.
 * Load order is pinned in index.html - see censor/state.js for the full note.
 */
function normalizeCensorImageIds(rawIds) {
    return Array.from(new Set((Array.isArray(rawIds) ? rawIds : [rawIds])
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0)));
}

function normalizeTokenQueueSourcePayload(source) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return null;
    }

    const selectionToken = String(source.selectionToken || source.selection_token || '').trim();
    if (!selectionToken) return null;

    return {
        selectionToken,
        total: Math.max(0, Number(source.total ?? source.selectionTotal ?? source.selection_total ?? 0) || 0),
        exactTotal: source.exactTotal !== false && source.exact_total !== false,
        filterKey: typeof source.filterKey === 'string' ? source.filterKey : null,
        visibleImageIds: normalizeCensorImageIds(source.visibleImageIds || source.visible_image_ids || []),
        nextOffset: 0,
        hasMore: true,
        loadedCount: 0,
        loadedIds: new Set(),
        loading: false,
    };
}

function hasTokenQueueSource() {
    return Boolean(CensorState.tokenQueueSource?.selectionToken);
}

function getTokenQueueTotal() {
    const source = CensorState.tokenQueueSource;
    if (!source?.selectionToken) return 0;
    return Math.max(0, Number(source.total || source.loadedCount || 0) || 0);
}

function getCensorQueueWorkCount() {
    return Math.max(CensorState.queue.length, getTokenQueueTotal());
}

function hasCensorQueueWork() {
    return getCensorQueueWorkCount() > 0;
}

function switchToCensorView() {
    const censorTab = document.querySelector('.nav-tab[data-view="censor"]');
    if (censorTab) {
        censorTab.click();
    } else if (typeof window.App?.switchView === 'function') {
        window.App.switchView('censor');
    }

    const censorView = document.getElementById('view-censor');
    if (censorView) {
        censorView.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function buildCensorQueueItemFromImage(image) {
    const id = Number(image?.id);
    if (!Number.isFinite(id) || id <= 0 || !image?.filename) {
        return null;
    }

    const api = window.App?.API;
    return {
        id,
        originalFilename: image.filename,
        outputFilename: image.filename,
        originalUrl: typeof api?.getImageUrl === 'function' ? api.getImageUrl(id) : `/api/image-file/${id}`,
        currentDataUrl: null,
        previewDataUrl: null,
        width: Number(image.width || 0),
        height: Number(image.height || 0),
        editOperations: [],
        regions: [],
        isProcessed: false,
        isModified: false,
    };
}

function appendCensorQueueImages(images = [], { tokenSource = null } = {}) {
    const queueIds = new Set(CensorState.queue.map((item) => item.id));
    const nextItems = [];
    const takenNames = censorQueueOutputNames();

    (Array.isArray(images) ? images : []).forEach((image) => {
        const item = buildCensorQueueItemFromImage(image);
        if (!item || queueIds.has(item.id) || CensorState.pendingQueueIds.has(item.id)) {
            if (item && tokenSource?.loadedIds) tokenSource.loadedIds.add(item.id);
            return;
        }

        queueIds.add(item.id);
        applyRenamePlan(item, CensorState.queue.length + nextItems.length, takenNames);
        nextItems.push(item);
        if (tokenSource?.loadedIds) tokenSource.loadedIds.add(item.id);
    });

    if (nextItems.length > 0) {
        CensorState.queue.push(...nextItems);
    }

    if (tokenSource?.loadedIds) {
        tokenSource.loadedCount = tokenSource.loadedIds.size;
    }

    return nextItems;
}

// ---------------------------------------------------------------------------
// Queue persistence (QA P3-11): the queue COMPOSITION (ids, order, output
// names) lives in localStorage and comes back on init. Censoring that is not
// saved yet comes back through censor/kept-work.js, with its pixels: an item
// must never LOOK censored without them (never-fallback-to-uncensored
// invariant). Pictures that were saved are finished and do not come back.
// ---------------------------------------------------------------------------

const CENSOR_QUEUE_STORE_KEY = 'censor-queue-v1';
// Only used when the browser refuses the whole queue (storage full).
const CENSOR_QUEUE_STORE_FALLBACK_LIMIT = 5000;
let censorQueueStoreWarned = false;

/** 'saved' = finished, 'covered' = censored and not saved yet, undefined = neither. */
function storedCensorState(item) {
    if (isCensorSaveCurrent(item)) return 'saved';
    return itemHasCensorContent(item) ? 'covered' : undefined;
}

/** The queues whose unsaved censoring is kept (censor/kept-work.js). */
function censorWorkQueues() {
    return [{ library: '', queue: CensorState.queue }];
}

// While covers are on their way back their pictures look uncovered: the list keeps saying they are not.
let censorQueueComingBack = null;

/** Its time says when the queue last changed: opening it is no change, new censoring is. */
function persistCensorQueue({ hasNewWork = false } = {}) {
    if (censorQueueComingBack) return;
    const items = CensorState.queue
        .filter((item) => Number.isFinite(Number(item?.id)) && Number(item.id) > 0 && item.originalFilename)
        .map((item) => ({
            id: Number(item.id),
            originalFilename: String(item.originalFilename),
            outputFilename: String(item.outputFilename || item.originalFilename),
            width: Number(item.width || 0),
            height: Number(item.height || 0),
            state: storedCensorState(item),
        }));
    const storedText = (list) => JSON.stringify({ version: 1, at: new Date().toISOString(), items: list });
    try {
        if (!items.length) {
            localStorage.removeItem(CENSOR_QUEUE_STORE_KEY);
            return;
        }
        const isUnchanged = localStorage.getItem(CENSOR_QUEUE_STORE_KEY)?.endsWith(`"items":${JSON.stringify(items)}}`);
        if (isUnchanged && !hasNewWork) return;
        localStorage.setItem(CENSOR_QUEUE_STORE_KEY, storedText(items));
    } catch (_) {
        // Storage full or blocked: keep what fits and say so once, instead of
        // silently losing the order and names on the next reload.
        try {
            const kept = items.slice(0, CENSOR_QUEUE_STORE_FALLBACK_LIMIT);
            localStorage.setItem(CENSOR_QUEUE_STORE_KEY, storedText(kept));
        } catch (_retry) {
            // Nothing fits; the workspace itself keeps working.
        }
        if (!censorQueueStoreWarned) {
            censorQueueStoreWarned = true;
            window.App?.showToast?.(censorT('censor.queueStoreTruncated', { count: items.length },
                'The browser could not store all {count} queued images. After a reload only part of the queue comes back.'),
            'warning');
        }
    }
}

/** The queue of the last time with its unsaved censoring. */
async function restoreCensorQueue() {
    // One attempt per page load: a queue the user emptied later in the session
    // must not resurrect on the next view switch.
    if (CensorState._queueRestoreDone) return;
    CensorState._queueRestoreDone = true;
    if (CensorState.queue.length > 0 || hasTokenQueueSource()) return;

    const mine = {};
    censorQueueComingBack = mine;
    const { ids, covered, savedCount } = restoreCensorQueueFromStorage();
    const [{ library }] = censorWorkQueues();
    const back = CensorWork.restore(library);
    if (CensorState.queue.length > 0) renderQueue();
    const { cameBack, isElsewhere } = await back;
    if (censorQueueComingBack === mine) censorQueueComingBack = null;
    if (cameBack.size > 0) renderQueue();
    else persistCensorQueue();
    tellCensorQueueRestored({
        count: new Set([...ids, ...cameBack]).size,
        covered: cameBack.size,
        lostCount: covered.filter((id) => !cameBack.has(id)).length,
        savedCount,
        isElsewhere,
    });
    // As after adding pictures: the first one opens, unless somebody chose one meanwhile.
    const isNoneOpen = CensorState.activeId === null && CensorState.pendingActiveId === null;
    if (isNoneOpen && CensorState.queue.length > 0 && isCensorViewActive()) loadCanvasImage(CensorState.queue[0].id);
}

function tellCensorQueueRestored({ count, covered, lostCount, savedCount, isElsewhere }) {
    if (!count) return;
    const parts = [covered > 0
        ? censorT('censor.queueRestoredCovered', { count, covered }, 'Your last censor queue is back: {count} images. Censored and not saved yet: {covered}.')
        : censorT('censor.queueRestored', { count }, 'Your last censor queue is back: {count} images.')];
    if (savedCount > 0) parts.push(censorT('censor.queueRestoredSaved', { count: savedCount }, 'Already saved and left out: {count}.'));
    if (lostCount > 0 && isElsewhere) {
        parts.push(censorT('censor.queueRestoredElsewhere', null,
            'The censoring that is not saved yet is open in another window. Here the images are shown without it.'));
    } else if (lostCount > 0) {
        parts.push(censorT('censor.queueRestoredLost', { count: lostCount },
            'Censoring that could not be brought back: {count}. These images are shown uncensored: censor them again before you save.'));
    }
    // Chinese sentences stand side by side without a space.
    const between = window.I18n?.getLang?.() === 'zh-CN' ? '' : ' ';
    window.App?.showToast?.(parts.join(between), lostCount > 0 ? 'warning' : 'info', lostCount > 0 ? { persistent: true } : undefined);
}

/** Puts the stored pictures into the empty queue. Answers which were censored and how many were finished. */
function restoreCensorQueueFromStorage() {
    let payload = null;
    try {
        payload = JSON.parse(localStorage.getItem(CENSOR_QUEUE_STORE_KEY) || 'null');
    } catch (_) {
        payload = null;
    }
    const stored = Array.isArray(payload?.items) ? payload.items : [];
    const saved = stored.filter((item) => item.state !== 'saved');
    const covered = saved.filter((item) => item.state === 'covered').map((item) => Number(item.id));

    const restored = appendCensorQueueImages(saved.map((item) => ({
        id: item.id,
        filename: item.originalFilename,
        width: item.width,
        height: item.height,
    })));
    const savedById = new Map(saved.map((item) => [Number(item.id), item]));
    restored.forEach((item) => {
        const kept = savedById.get(Number(item.id));
        if (kept?.outputFilename) item.outputFilename = String(kept.outputFilename);
    });
    return { ids: restored.map((item) => item.id), covered, savedCount: stored.length - saved.length };
}

async function fetchTokenQueueDataPage(offset = 0, limit = CENSOR_TOKEN_QUEUE_WINDOW_SIZE) {
    const source = CensorState.tokenQueueSource;
    const loader = window.App?.loadSelectionDataByToken;
    if (!source?.selectionToken || typeof loader !== 'function') {
        throw new Error('Token-backed Censor queue is not available');
    }

    return loader(source.selectionToken, {
        offset: Math.max(0, Number(offset) || 0),
        limit: Math.max(1, Math.min(Number(limit) || CENSOR_TOKEN_QUEUE_WINDOW_SIZE, CENSOR_TOKEN_QUEUE_WINDOW_SIZE)),
    });
}

function updateTokenQueueSourceFromPage(source, page, fallbackOffset = 0) {
    if (!source || !page) return;

    const images = Array.isArray(page.images) ? page.images : [];
    const pageTotal = Number(page.total || 0);
    if (Number.isFinite(pageTotal) && pageTotal > 0) {
        source.total = Math.max(source.total || 0, pageTotal);
    } else {
        source.total = Math.max(source.total || 0, Number(fallbackOffset || 0) + images.length);
    }

    source.exactTotal = page.exact_total !== false;

    const nextOffset = Number(page.next_offset);
    source.nextOffset = page.has_more && Number.isFinite(nextOffset) && nextOffset >= 0
        ? nextOffset
        : null;
    source.hasMore = Boolean(page.has_more && source.nextOffset !== null);
}

/** The pictures that were sent here are what one came to see, also when others still wait in the queue. */
function openSentPicture(ids, { keepsOpen = false } = {}) {
    const sent = ids.find((id) => CensorState.queue.some((item) => item.id === id));
    const id = CensorState.activeId && keepsOpen ? CensorState.activeId : sent ?? CensorState.queue[0]?.id;
    if (id === undefined || id === CensorState.activeId) return;
    setTimeout(() => loadCanvasImage(id), 100);
}

async function loadTokenQueueWindow({ offset = 0, limit = CENSOR_TOKEN_QUEUE_WINDOW_SIZE, activateFirst = false } = {}) {
    const source = CensorState.tokenQueueSource;
    if (!source?.selectionToken || source.loading) {
        return { images: [], items: [] };
    }

    source.loading = true;
    renderTokenQueueLoadMoreControl(document.getElementById('censor-queue-list'));

    try {
        const page = await fetchTokenQueueDataPage(offset, limit);
        updateTokenQueueSourceFromPage(source, page, offset);
        const items = appendCensorQueueImages(page.images || [], { tokenSource: source });
        renderQueue();

        if (activateFirst) openSentPicture((page.images || []).map((image) => image.id));

        return {
            ...page,
            images: Array.isArray(page.images) ? page.images : [],
            items,
        };
    } finally {
        source.loading = false;
        renderTokenQueueLoadMoreControl(document.getElementById('censor-queue-list'));
    }
}

async function loadNextTokenQueueWindow() {
    const source = CensorState.tokenQueueSource;
    if (!source?.selectionToken || source.loading || !source.hasMore || source.nextOffset === null) {
        return { images: [], items: [] };
    }

    return loadTokenQueueWindow({
        offset: source.nextOffset,
        limit: CENSOR_TOKEN_QUEUE_WINDOW_SIZE,
    });
}

async function addTokenBackedQueue(sourcePayload) {
    const source = normalizeTokenQueueSourcePayload(sourcePayload);
    if (!source) return false;

    switchToCensorView();
    CensorState.tokenQueueSource = source;
    CensorState.renamePlan = null;

    try {
        let loadedItems = [];
        const visibleIds = source.visibleImageIds.slice(0, CENSOR_TOKEN_QUEUE_WINDOW_SIZE);
        const selectionLoader = window.App?.loadSelectionData;
        if (visibleIds.length > 0 && typeof selectionLoader === 'function') {
            try {
                const payload = await selectionLoader(visibleIds);
                loadedItems = appendCensorQueueImages(payload?.images || [], { tokenSource: source });
                renderQueue();
                openSentPicture(visibleIds);
            } catch (error) {
                Logger.warn('Failed to load visible Censor queue window, falling back to token page', error);
            }
        }

        if (loadedItems.length === 0) {
            const page = await loadTokenQueueWindow({
                offset: 0,
                limit: CENSOR_TOKEN_QUEUE_WINDOW_SIZE,
                activateFirst: true,
            });
            loadedItems = page.items || [];
        } else {
            renderTokenQueueLoadMoreControl(document.getElementById('censor-queue-list'));
        }

        if (!loadedItems.length && source.total === 0) {
            window.App?.showToast?.(
                censorT('censor.queueEmpty', null, 'Queue is empty'),
                'info'
            );
        }
        return true;
    } catch (error) {
        CensorState.tokenQueueSource = null;
        renderQueue();
        window.App?.showToast?.(
            formatUserError(error, censorT('censor.queueAddFailed', { count: source.total || 1 }, 'Failed to queue {count} images for Censor.')),
            'error'
        );
        return false;
    }
}

function renderTokenQueueLoadMoreControl(list) {
    if (!list) return;

    const existing = list.querySelector('.queue-token-window-control');
    const source = CensorState.tokenQueueSource;
    if (!source?.selectionToken) {
        existing?.remove();
        return;
    }

    let control = existing;
    if (!control) {
        control = document.createElement('div');
        control.className = 'queue-token-window-control';
        control.innerHTML = `
            <div class="queue-token-window-summary"></div>
            <button class="btn btn-secondary btn-small" type="button"></button>
        `;
        control.querySelector('button')?.addEventListener('click', () => {
            loadNextTokenQueueWindow();
        });
    }

    const loaded = Math.max(0, Number(source.loadedCount || 0) || 0);
    const total = source.total || loaded;
    const summary = control.querySelector('.queue-token-window-summary');
    const button = control.querySelector('button');
    if (summary) {
        summary.textContent = total > loaded
            ? censorT('censor.queueLoadedOf', { loaded: loaded.toLocaleString(), total: total.toLocaleString() }, 'Loaded {loaded} of {total} filtered images')
            : censorT('censor.queueLoaded', { loaded: loaded.toLocaleString() }, 'Loaded {loaded} filtered images');
    }
    if (button) {
        button.textContent = source.loading
            ? censorT('common.loading', null, 'Loading...')
            : censorT('common.loadMore', null, 'Load more');
        button.disabled = Boolean(source.loading || !source.hasMore);
        button.style.display = source.hasMore ? '' : 'none';
    }

    list.appendChild(control);
}

// ============== Queue Logic ==============

const CENSOR_BATCH_OUTCOME_LABELS = Object.freeze({
    saved: Object.freeze({ key: 'censor.batchOutcomeSaved', fallback: 'Saved' }),
    skipped: Object.freeze({ key: 'censor.batchOutcomeSkipped', fallback: 'Skipped' }),
    failed: Object.freeze({ key: 'censor.batchOutcomeFailed', fallback: 'Failed' }),
    refined: Object.freeze({ key: 'censor.batchOutcomeRefined', fallback: 'Refined' }),
    censored: Object.freeze({ key: 'censor.batchOutcomeCensored', fallback: 'Censored' }),
    'no-match': Object.freeze({ key: 'censor.batchOutcomeNoMatch', fallback: 'No match' }),
    'detector-error': Object.freeze({ key: 'censor.batchOutcomeDetectorError', fallback: 'Detector error' }),
});

function hasCensorDetectorFailures(item) {
    return Array.isArray(item?.batchDetectorFailures) && item.batchDetectorFailures.length > 0;
}

// What a save wrote: the edit list and the edited pixels. Painting after a
// save changes it, and the queue stops calling the picture "saved".
function censorItemSaveSignature(item) {
    const pixels = String(item?.currentDataUrl || '');
    const operations = Array.isArray(item?.editOperations) ? item.editOperations.length : 0;
    return `${operations}:${pixels.length}:${pixels.slice(-48)}`;
}

function noteCensorItemSaved(item) {
    item.batchStatus = 'saved';
    item.savedSignature = censorItemSaveSignature(item);
    // Of a large picture only the edits are kept: one taken back and another made leaves as many as before.
    item.savedOperations = [...(item.editOperations || [])];
}

/** The saved file shows this picture as it is now. */
function isCensorSaveCurrent(item) {
    if (item?.batchStatus !== 'saved') return false;
    if (item.savedSignature !== undefined && item.savedSignature !== censorItemSaveSignature(item)) return false;
    return (item.savedOperations || []).every((operation, index) => operation === item.editOperations?.[index]);
}

function getCensorBatchOutcome(item) {
    const status = typeof item?.batchStatus === 'string' ? item.batchStatus : '';
    if (status === 'saved' && !isCensorSaveCurrent(item)) return null;
    if (status === 'saved' || status === 'skipped' || status === 'failed' || status === 'refined') {
        return status;
    }
    if (status === 'done' || status === 'detected') {
        // A detector that did not run leaves the result incomplete whatever
        // the other one found, so it is never reported as a plain outcome.
        if (hasCensorDetectorFailures(item)) return 'detector-error';
        return Number(item.batchRegionCount) > 0 ? 'censored' : 'no-match';
    }
    return null;
}

function describeCensorDetectorFailures(item) {
    return item.batchDetectorFailures
        .map((failure) => `${failure.backend}: ${failure.detail}`)
        .join('\n');
}

function getCensorBatchOutcomePresentation(item) {
    const code = getCensorBatchOutcome(item);
    if (!code) return null;

    const definition = CENSOR_BATCH_OUTCOME_LABELS[code];
    const label = censorT(definition.key, null, definition.fallback);
    const filename = String(item?.outputFilename || item?.originalFilename || item?.id || '').trim();
    if (code === 'detector-error') {
        const failureReason = describeCensorDetectorFailures(item);
        return Object.freeze({
            code,
            label,
            isFailure: true,
            failureReason,
            failureAriaLabel: censorT(
                'censor.batchOutcomeDetectorErrorAria',
                { filename },
                'Show which detector did not run for {filename}'
            ),
            failureTooltip: censorT(
                'censor.batchOutcomeDetectorErrorTooltip',
                { count: Number(item.batchRegionCount) || 0, reason: failureReason },
                'Found {count} regions, but a detector did not run, so some may be missed:\n{reason}'
            ),
        });
    }
    if (code !== 'failed') {
        return Object.freeze({
            code,
            label,
            isFailure: false,
            failureReason: '',
            failureAriaLabel: '',
            failureTooltip: '',
        });
    }

    const failureReason = String(item?.batchError || '').trim();
    return Object.freeze({
        code,
        label,
        isFailure: true,
        failureReason,
        failureAriaLabel: censorT(
            'censor.batchOutcomeFailureAria',
            { filename },
            'Show failure reason for {filename}'
        ),
        failureTooltip: censorT(
            'censor.batchOutcomeFailureTooltip',
            { reason: failureReason },
            'Failure reason: {reason}'
        ),
    });
}

function showCensorBatchFailureReason(item) {
    const presentation = getCensorBatchOutcomePresentation(item);
    if (!presentation?.isFailure) {
        throw new TypeError('A censor batch failure reason can only be shown for a failed or detector-error item.');
    }
    if (!presentation.failureReason) {
        throw new Error(`Censor queue item ${item?.id || 'unknown'} has ${presentation.code} status without a reason.`);
    }
    if (typeof window.App?.showToast !== 'function') {
        throw new Error('Cannot show the censor batch failure reason because App.showToast is unavailable.');
    }

    window.App.showToast(
        presentation.failureReason,
        presentation.code === 'failed' ? 'error' : 'warning',
        { duration: 8000 }
    );
}

function _resetBatchStatus(items = CensorState.queue) {
    items.forEach((item) => {
        delete item.batchStatus;
        delete item.batchError;
        delete item.batchRegionCount;
        delete item.batchWarnings;
        delete item.batchDetectorFailures;
    });
}

function _summarizeBatchFailures(items = CensorState.queue) {
    const failed = items.filter((it) => it.batchStatus === 'failed');
    return {
        failedCount: failed.length,
        firstFailedName: failed[0]?.outputFilename || failed[0]?.originalFilename || '',
    };
}

// How many items ran a detection that actually matched ≥1 region. A detector
// that ran cleanly but found nothing (e.g. NudeNet on anime at a high
// threshold) is NOT a failure, but it also is not a "processed" success —
// runAutoCensorBatch reports it separately so the toast never claims work it
// did not do. An empty result from a run that lost a detector is not "found
// nothing" either: lowering the threshold would not help it.
function _summarizeBatchDetections(items = CensorState.queue) {
    let appliedCount = 0;
    let emptyCount = 0;
    items.forEach((item) => {
        if (item.batchStatus === 'done') {
            if (Number(item.batchRegionCount) > 0) appliedCount += 1;
            else if (!hasCensorDetectorFailures(item)) emptyCount += 1;
        }
    });
    return { appliedCount, emptyCount };
}

/** Every picture of the queue one after the other; with `only`, just these of its items. */
async function processCensorBatchItems(handler, { pageSize = CENSOR_TOKEN_QUEUE_WINDOW_SIZE, only = null } = {}) {
    if (!await CensorWork.settled()) {
        // Pictures without their covers would go out as uncensored ones.
        const stopError = new Error(censorT('censor.workMissing', null, 'censoring that is not saved yet could not be brought back'));
        return { completed: 0, total: only ? only.length : getCensorQueueWorkCount(), stopError };
    }
    const seenIds = new Set();
    // Late (token) images are named against every name in this save.
    const takenNames = censorQueueOutputNames();
    let completed = 0;
    let total = only ? only.length : getCensorQueueWorkCount();

    for (const item of only || CensorState.queue) {
        if (!item?.id || seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        await handler(item, {
            index: completed,
            total: Math.max(total, completed + 1),
            transient: false,
        });
        completed += 1;
    }

    const source = only ? null : CensorState.tokenQueueSource;
    let stopError = null;
    if (source?.selectionToken) {
        let offset = 0;
        let hasMore = true;

        while (hasMore) {
            let page;
            try {
                page = await fetchTokenQueueDataPage(offset, pageSize);
            } catch (error) {
                // The rest of the selection could not be read: stop here, and
                // the caller says how far it got.
                Logger.error(error);
                stopError = error;
                break;
            }
            updateTokenQueueSourceFromPage(source, page, offset);
            total = Math.max(total, getTokenQueueTotal());

            const images = Array.isArray(page.images) ? page.images : [];
            for (const image of images) {
                const id = Number(image?.id);
                if (!Number.isFinite(id) || id <= 0 || seenIds.has(id)) continue;

                const existingItem = CensorState.queue.find((entry) => entry.id === id);
                const item = existingItem || buildCensorQueueItemFromImage(image);
                if (!item) continue;
                if (!existingItem) applyRenamePlan(item, completed, takenNames);

                seenIds.add(id);
                await handler(item, {
                    index: completed,
                    total: Math.max(total, completed + 1),
                    transient: !existingItem,
                });
                completed += 1;
            }

            const nextOffset = Number(page.next_offset);
            hasMore = Boolean(page.has_more && Number.isFinite(nextOffset) && nextOffset >= 0);
            if (!hasMore) break;
            offset = nextOffset;
        }
    }

    return {
        completed,
        total: Math.max(total, completed),
        stopError,
    };
}

/** A batch that stopped because the rest of the selection could not be read. */
function showCensorBatchStopped(batch, toastOptions = {}) {
    const reason = formatUserError(batch.stopError);
    window.App.showToast(
        censorT('censor.batchStopped', { done: batch.completed, total: batch.total, reason },
            'Stopped after {done} of {total} images: the rest of the selection could not be loaded ({reason}).'),
        'error',
        toastOptions
    );
}

// A name given here (Batch Rename) travels to the publish set; an untouched
// original name does not, so the set keeps its own 01/02/03 numbering.
function censorQueueRenamedName(item) {
    const stem = (name) => String(name || '').replace(/\.[^/.]+$/, '');
    return stem(item.outputFilename) && stem(item.outputFilename) !== stem(item.originalFilename)
        ? String(item.outputFilename)
        : '';
}

// Render one censored result into the hand-over folder through the same save
// path as Save. Only an item with a rendered result can go: Save would export
// anything else from its source file, which is the uncensored original.
async function stageCensorItemForPublish(item, folder) {
    const hasOperations = Array.isArray(item.editOperations) && item.editOperations.length > 0;
    const hasResult = shouldUseProxyEditMode(item) ? hasOperations : (hasOperations || Boolean(item.currentDataUrl));
    if (!hasResult) throw new Error('No censored result to hand over');
    const baseName = `${item.id}_${String(item.outputFilename || item.originalFilename).replace(/\.[^/.]+$/, '')}`;
    // "keep": the workbench's own metadata choice decides what goes out.
    return saveCensorQueueItem(item, 'original', 'keep', 'error', { folder, baseName });
}

// Hand the queue, in its current order and including images still on the
// selection cursor, to the publish-set workbench — with the censored results
// themselves, so the workbench never guesses the censored copy by file name.
async function sendCensorQueueToPublishSet() {
    if (!hasCensorQueueWork()) {
        window.App.showToast(censorT('censor.noImagesToSave', null, 'No images in queue to save'), 'info');
        return;
    }
    if (typeof window.PublishSet?.open !== 'function') return;
    const entries = [];
    let stagingFolder = '';
    let failedCount = 0;
    showLoading(true, censorT('censor.publishPreparing', null, 'Preparing the censored images for Publish Set...'));
    let batch;
    try {
        batch = await processCensorBatchItems(async (item) => {
            const entry = { id: Number(item.id), outputName: censorQueueRenamedName(item) };
            if (itemHasCensorContent(item)) {
                try {
                    if (!stagingFolder) {
                        stagingFolder = (await window.App.API.post('/api/publish/staging-folder', {})).folder;
                    }
                    const staged = await stageCensorItemForPublish(item, stagingFolder);
                    entry.censoredPath = staged.output_path;
                    entry.censoredName = staged.filename;
                } catch (error) {
                    Logger.error(error);
                    failedCount += 1;
                    entry.censorFailed = true;
                }
            }
            entries.push(entry);
        });
    } finally {
        showLoading(false);
    }
    // Part of the selection could not be read: a set of only the pictures
    // read so far is not what was asked for.
    if (batch.stopError) {
        showCensorBatchStopped(batch);
        return;
    }
    if (failedCount > 0) {
        window.App.showToast(censorT('censor.publishPrepareFailed', { count: failedCount },
            '{count} censored images could not be prepared; Publish Set marks them as not censored.'), 'warning');
    }
    window.PublishSet.open(entries);
}

function moveQueueSelectionToPosition(targetPosition) {
    const selectedIds = getOrderedSelectedQueueIds();
    if (!selectedIds.length) {
        window.App.showToast(
            censorT('censor.queueMoveSelectionRequired', null, 'Select at least one queue item first'),
            'warning'
        );
        return;
    }

    const selectedSet = new Set(selectedIds);
    const selectedItems = CensorState.queue.filter((item) => selectedSet.has(item.id));
    const remainingItems = CensorState.queue.filter((item) => !selectedSet.has(item.id));
    const normalizedPosition = Math.min(
        Math.max((Number.isFinite(targetPosition) ? targetPosition : 1) - 1, 0),
        remainingItems.length
    );

    const nextQueue = [
        ...remainingItems.slice(0, normalizedPosition),
        ...selectedItems,
        ...remainingItems.slice(normalizedPosition),
    ];

    const changed = nextQueue.some((item, index) => item.id !== CensorState.queue[index]?.id);
    if (!changed) return;

    CensorState.queue = nextQueue;
    CensorState.lastSelectedIndex = CensorState.queue.findIndex((item) => item.id === selectedIds[0]);
    renderQueue();
    scrollQueueItemIntoView(selectedIds[0]);
}

function reorderQueueByDraggedTarget(draggedId, targetId) {
    if (!draggedId || !targetId || draggedId === targetId) return false;

    const moveAsGroup = CensorState.selectedItems.size > 1 && CensorState.selectedItems.has(draggedId);
    const movingIds = moveAsGroup ? getOrderedSelectedQueueIds() : [draggedId];
    const movingSet = new Set(movingIds);
    const originalDraggedIndex = CensorState.queue.findIndex((item) => item.id === draggedId);
    const originalTargetIndex = CensorState.queue.findIndex((item) => item.id === targetId);
    const movingItems = CensorState.queue.filter((item) => movingSet.has(item.id));
    const remainingItems = CensorState.queue.filter((item) => !movingSet.has(item.id));
    let insertIndex = remainingItems.findIndex((item) => item.id === targetId);
    if (insertIndex < 0) insertIndex = remainingItems.length;

    const movingForward = originalDraggedIndex >= 0 && originalTargetIndex >= 0 && originalDraggedIndex < originalTargetIndex;
    if (movingForward) {
        insertIndex += 1;
    }

    const nextQueue = [
        ...remainingItems.slice(0, insertIndex),
        ...movingItems,
        ...remainingItems.slice(insertIndex),
    ];

    const changed = nextQueue.some((item, index) => item.id !== CensorState.queue[index]?.id);
    if (!changed) return false;

    CensorState.queue = nextQueue;
    CensorState.lastSelectedIndex = CensorState.queue.findIndex((item) => item.id === movingIds[0]);
    renderQueue();
    scrollQueueItemIntoView(movingIds[0]);
    return true;
}

function getOrderedSelectedQueueIds() {
    return CensorState.queue
        .filter(item => CensorState.selectedItems.has(item.id))
        .map(item => item.id);
}

function scrollQueueItemIntoView(itemId) {
    const thumb = document.querySelector(`.queue-thumb-v2[data-id="${itemId}"]`);
    thumb?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
}

function moveQueueSelection(direction) {
    const disabledButton = document.getElementById(`btn-queue-move-${direction}`);
    if (disabledButton?.disabled) {
        return;
    }

    const selectedIds = getOrderedSelectedQueueIds();
    if (!selectedIds.length) {
        window.App.showToast(
            censorT('censor.queueMoveSelectionRequired', null, 'Select at least one queue item first'),
            'warning'
        );
        return;
    }

    const selectedSet = new Set(selectedIds);
    let changed = false;

    switch (direction) {
        case 'top': {
            const selectedItems = CensorState.queue.filter(item => selectedSet.has(item.id));
            const remainingItems = CensorState.queue.filter(item => !selectedSet.has(item.id));
            changed = CensorState.queue.length > 1 && selectedItems.length > 0;
            CensorState.queue = [...selectedItems, ...remainingItems];
            break;
        }
        case 'bottom': {
            const selectedItems = CensorState.queue.filter(item => selectedSet.has(item.id));
            const remainingItems = CensorState.queue.filter(item => !selectedSet.has(item.id));
            changed = CensorState.queue.length > 1 && selectedItems.length > 0;
            CensorState.queue = [...remainingItems, ...selectedItems];
            break;
        }
        case 'up': {
            for (let i = 1; i < CensorState.queue.length; i++) {
                if (selectedSet.has(CensorState.queue[i].id) && !selectedSet.has(CensorState.queue[i - 1].id)) {
                    [CensorState.queue[i - 1], CensorState.queue[i]] = [CensorState.queue[i], CensorState.queue[i - 1]];
                    changed = true;
                }
            }
            break;
        }
        case 'down': {
            for (let i = CensorState.queue.length - 2; i >= 0; i--) {
                if (selectedSet.has(CensorState.queue[i].id) && !selectedSet.has(CensorState.queue[i + 1].id)) {
                    [CensorState.queue[i], CensorState.queue[i + 1]] = [CensorState.queue[i + 1], CensorState.queue[i]];
                    changed = true;
                }
            }
            break;
        }
        default:
            return;
    }

    if (!changed) {
        return;
    }

    CensorState.lastSelectedIndex = CensorState.queue.findIndex(item => item.id === selectedIds[0]);
    renderQueue();
    scrollQueueItemIntoView(selectedIds[0]);
}

