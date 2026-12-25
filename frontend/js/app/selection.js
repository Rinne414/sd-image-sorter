/**
 * app/selection.js — app.js decomposition, stage 5 (feature flows).
 * Extracted VERBATIM (byte-identical) from frontend/js/app.js, stage-5
 * pre-cut lines 1017-1367 (of 10,152): selection mode/scope system + gallery preview/prompt-filter.
 * Classic script: shares ONE global lexical environment with app.js and
 * the other app/ parts; index.html loads every app/ file BEFORE app.js
 * (tag order = original line order). No behavior change intended.
 */
function syncSelectionModeButton() {
    const toggleBtn = $('#btn-toggle-select');
    if (!toggleBtn) return;

    const iconEl = toggleBtn.querySelector('span:first-child');
    const labelEl = toggleBtn.querySelector('span:last-child');
    const isSelecting = Boolean(AppState.selectionMode);
    const _d = window.I18n?.t?.('selection.doneSelecting');
    const doneLabel = (_d && _d !== 'selection.doneSelecting') ? _d : 'Done Selecting';
    const _s = window.I18n?.t?.('gallery.selectImages');
    const idleLabel = (_s && _s !== 'gallery.selectImages') ? _s : 'Select Images';

    toggleBtn.classList.toggle('active', isSelecting);
    toggleBtn.classList.toggle('selection-active', isSelecting);
    // Picking images is the next step already; the "what next?" banner would
    // only sit on top of the batch action bar.
    if (isSelecting && typeof hidePipelineNextStep === 'function') hidePipelineNextStep();
    toggleBtn.setAttribute('aria-pressed', String(isSelecting));
    toggleBtn.setAttribute('data-state', isSelecting ? 'selecting' : 'idle');
    toggleBtn.setAttribute(
        'aria-label',
        isSelecting
            ? appT('a11y.exitSelectionMode', 'Exit image selection mode')
            : appT('a11y.enableSelectionMode', 'Enable image selection mode')
    );

    if (iconEl) {
        // "Done selecting" is a check, not a sparkle (an AI-made look); the label tells the two states apart.
        iconEl.innerHTML = "<svg class=\"icon\" aria-hidden=\"true\"><use href=\"#i-check\"/></svg>";
    }

    if (labelEl) {
        // The key moves with the words, or a change of language puts "Select Images" back while selecting.
        labelEl.dataset.i18n = isSelecting ? 'selection.doneSelecting' : 'gallery.selectImages';
        labelEl.textContent = isSelecting ? doneLabel : idleLabel;
    }
}

function emitSelectionStateChanged() {
    const selectedCount = getSelectedGalleryCount();
    const detail = {
        selectionMode: Boolean(AppState.selectionMode),
        selectedCount,
        selectionScope: AppState.selectionScope || 'visible',
    };
    window.dispatchEvent(new CustomEvent('selection-state-changed', { detail }));
    document.dispatchEvent(new CustomEvent('selection-state-changed', { detail }));
}

function getSelectionScopeSummaryText(scope = AppState.selectionScope || 'visible') {
    if (scope === 'loaded') {
        return appT('selection.scopeLoaded', 'Selected from loaded gallery items');
    }
    if (scope === 'filtered') {
        if (isFilteredSelectionTokenRefreshPending()) {
            return appT('selection.scopeFilteredUpdating', 'Updating filtered selection...');
        }
        return AppState.selectionToken
            ? appT('selection.scopeFiltered', 'Selected all current filter matches')
            : appT('selection.scopeFilteredExplicit', 'Selected current filter matches');
    }
    return appT('selection.scopeVisible', 'Selected manually from Gallery');
}

function collapseSelectionMoreActions() {
    // Selection actions are now always visible in sections; kept as a no-op for older callers.
}

function normalizeSelectionImageIds(rawIds) {
    return Array.isArray(rawIds)
        ? rawIds
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0)
        : [];
}

let filteredSelectionRefreshSequence = 0;
let filteredSelectionRefreshState = null;

function isFilteredSelectionTokenRefreshPending() {
    const pending = filteredSelectionRefreshState;
    if (!pending) return false;
    return AppState.selectionScope === 'filtered'
        && Boolean(AppState.selectionToken)
        && AppState.selectionFilterKey === pending.filterKey
        && AppState.selectionToken === pending.sourceToken
        && getSelectionFilterCacheKey(AppState.filters) === pending.filterKey;
}

function invalidateFilteredSelectionTokenRefresh() {
    filteredSelectionRefreshSequence += 1;
    filteredSelectionRefreshState = null;
}

function syncFilteredSelectionPresentation() {
    resetSelectionDataCache();
    if (window.Gallery && typeof Gallery.syncSelectionState === 'function') {
        Gallery.syncSelectionState();
    } else {
        updateSelectionUI();
    }
    emitSelectionStateChanged();
}

function captureConfirmedFilteredSelection() {
    return {
        selectedIds: new Set(AppState.selectedIds || []),
        selectionToken: String(AppState.selectionToken || ''),
        selectionTotal: Math.max(0, Number(AppState.selectionTotal || 0) || 0),
    };
}

/**
 * The same results in another order: what is selected stays. A token is made
 * again, so that what it is used for follows the order on the page.
 */
function keepFilteredSelectionInNewOrder(filterKey) {
    if (filteredSelectionRefreshState?.filterKey === AppState.selectionFilterKey) {
        filteredSelectionRefreshState = { ...filteredSelectionRefreshState, filterKey };
    }
    updateSelectionState((selection) => {
        selection.filterKey = filterKey;
    });
    if (AppState.selectionToken) void updateFilteredSelectionExclusions(AppState.selectedIds);
}

async function updateFilteredSelectionExclusions(rawExcludedIds) {
    if (!isFilteredSelectionActiveForCurrentFilters()) {
        throw new Error('Filtered selection is no longer active for the current Gallery filters');
    }

    const excludedIds = new Set(normalizeSelectionImageIds(Array.from(rawExcludedIds || [])));
    const filterPayload = buildSelectionFilterRequest();
    const filterKey = JSON.stringify(filterPayload);
    const previousPending = isFilteredSelectionTokenRefreshPending()
        ? filteredSelectionRefreshState
        : null;
    const confirmed = previousPending
        ? {
            selectedIds: new Set(previousPending.confirmed.selectedIds),
            selectionToken: previousPending.confirmed.selectionToken,
            selectionTotal: previousPending.confirmed.selectionTotal,
        }
        : captureConfirmedFilteredSelection();
    const baseTotal = confirmed.selectionTotal + confirmed.selectedIds.size;
    const requestId = filteredSelectionRefreshSequence + 1;
    filteredSelectionRefreshSequence = requestId;
    filteredSelectionRefreshState = {
        requestId,
        filterKey,
        sourceToken: confirmed.selectionToken,
        confirmed,
    };

    updateSelectionState((selection) => {
        selection.selectedIds = new Set(excludedIds);
        selection.selectionTotal = Math.max(0, baseTotal - excludedIds.size);
    });
    syncFilteredSelectionPresentation();

    try {
        const result = await API.createSelectionToken(
            filterPayload,
            FILTERED_SELECTION_CHUNK_SIZE,
            { excludedImageIds: Array.from(excludedIds) }
        );
        const refreshedToken = typeof result?.selection_token === 'string'
            ? result.selection_token.trim()
            : '';
        const refreshedTotal = Number(result?.total_estimate);
        if (!refreshedToken) {
            throw new TypeError('Selection token refresh response was missing selection_token');
        }
        if (!Number.isFinite(refreshedTotal) || refreshedTotal < 0) {
            throw new TypeError(
                `Selection token refresh returned invalid total_estimate: ${String(result?.total_estimate)}`
            );
        }

        const pending = filteredSelectionRefreshState;
        if (!pending || pending.requestId !== requestId) return false;
        const stateStillMatches = AppState.selectionScope === 'filtered'
            && AppState.selectionFilterKey === filterKey
            && AppState.selectionToken === pending.sourceToken
            && getSelectionFilterCacheKey(AppState.filters) === filterKey;
        if (!stateStillMatches) {
            filteredSelectionRefreshState = null;
            return false;
        }

        updateSelectionState((selection) => {
            selection.selectedIds = new Set(excludedIds);
            selection.selectionToken = refreshedToken;
            selection.selectionTotal = refreshedTotal;
        });
        filteredSelectionRefreshState = null;
        syncFilteredSelectionPresentation();
        return true;
    } catch (error) {
        const pending = filteredSelectionRefreshState;
        if (!pending || pending.requestId !== requestId) return false;
        const stateStillMatches = AppState.selectionScope === 'filtered'
            && AppState.selectionFilterKey === filterKey
            && AppState.selectionToken === pending.sourceToken
            && getSelectionFilterCacheKey(AppState.filters) === filterKey;
        filteredSelectionRefreshState = null;
        if (!stateStillMatches) return false;

        updateSelectionState((selection) => {
            selection.selectedIds = new Set(confirmed.selectedIds);
            selection.selectionToken = confirmed.selectionToken;
            selection.selectionTotal = confirmed.selectionTotal;
        });
        syncFilteredSelectionPresentation();
        showToast(
            formatUserError(
                error,
                appT(
                    'selection.exclusionRefreshFailed',
                    'Could not update the filtered selection. The previous selection was restored.'
                )
            ),
            'error'
        );
        return false;
    }
}

function shouldFallbackToSelectionIds(error) {
    return [404, 405, 501].includes(Number(error?.apiStatus));
}

async function resolveFilteredSelectionIdsViaChunks(filterPayload, options = {}) {
    const tokenPayload = await API.createSelectionToken(filterPayload, FILTERED_SELECTION_CHUNK_SIZE, options);
    const selectionToken = tokenPayload?.selection_token;
    if (!selectionToken) {
        throw new Error('Selection token response was missing a token');
    }

    return {
        imageIds: [],
        selectionToken,
        total: Number(tokenPayload?.total_estimate || 0),
        exactTotal: tokenPayload?.exact_total !== false,
    };
}

async function resolveFilteredSelectionIdsViaLegacyEndpoint(filterPayload) {
    const result = await API.getSelectionIds(filterPayload);
    const imageIds = normalizeSelectionImageIds(result?.image_ids);
    return { imageIds, selectionToken: null, total: Number(result?.total || imageIds.length || 0) };
}

async function resolveFilteredSelectionIds(filterPayload, options = {}) {
    try {
        return await resolveFilteredSelectionIdsViaChunks(filterPayload, options);
    } catch (error) {
        if (!shouldFallbackToSelectionIds(error)) {
            throw error;
        }
        return resolveFilteredSelectionIdsViaLegacyEndpoint(filterPayload);
    }
}

/** Every id behind a selection token, page by page. */
async function idsOfSelectionToken(token) {
    const ids = [];
    let offset = 0;
    for (;;) {
        const chunk = await API.getSelectionChunk(token, { offset });
        ids.push(...normalizeSelectionImageIds(chunk?.image_ids));
        const next = Number(chunk?.next_offset || 0);
        if (!chunk?.has_more || !Number.isFinite(next) || next <= offset) return ids;
        offset = next;
    }
}

/** Every picture the filters find: the loaded ones when those are all. */
async function everyExactResultId(filterPayload) {
    if (!AppState.pagination.hasMore) return AppState.images.map((image) => Number(image.id));
    const { selectionToken, imageIds } = await resolveFilteredSelectionIds(filterPayload);
    return selectionToken ? idsOfSelectionToken(selectionToken) : imageIds;
}

/** The selection is exactly these pictures, called "all current matches". */
function selectNamedResults(ids, filterKey) {
    invalidateFilteredSelectionTokenRefresh();
    updateSelectionState((selection) => {
        selection.selectedIds = new Set(ids);
        selection.scope = ids.length ? 'filtered' : 'visible';
        selection.filterKey = ids.length ? filterKey : null;
        selection.selectionToken = null;
        selection.selectionTotal = ids.length;
    });
    syncFilteredSelectionPresentation();
}

/**
 * All results of a search by words: the exact ones and, under them, the pictures
 * that match every word too. null when there are none of the latter; then the
 * filters alone say what "all" is. `isOver`: another search began meanwhile, its
 * results are not the ones asked for.
 */
async function everyWordMatches() {
    await window.GalleryClosest?.answered();
    const closest = window.GalleryClosest?.everyWordIds() || [];
    if (!closest.length) return null;
    const filterPayload = buildSelectionFilterRequest();
    const filterKey = JSON.stringify(filterPayload);
    const exact = await everyExactResultId(filterPayload);
    const isOver = getSelectionFilterCacheKey(AppState.filters) !== filterKey;
    return { ids: [...new Set([...exact, ...closest])], exact, filterKey, isOver };
}

/** Selects them; false when the filters alone say what "all" is. */
async function selectEveryWordMatches({ inverted = false } = {}) {
    const matches = await everyWordMatches();
    if (!matches) return false;
    const { ids: all, exact, filterKey, isOver } = matches;
    if (isOver) return true;

    const named = new Set([...AppState.selectedIds].map(Number));
    // Held as a token, the selection names the exact results that were left out.
    const picked = AppState.selectionToken ? new Set(exact.filter((id) => !named.has(id))) : named;
    selectNamedResults(inverted ? all.filter((id) => !picked.has(id)) : all, filterKey);
    return true;
}

/**
 * After a fresh load: the pictures the results no longer hold leave the
 * selection, so nobody acts on what is not there. Another order, or a picture
 * further down than the pages loaded so far, takes nothing out.
 */
async function unselectWhatLeftTheResults() {
    if (!AppState.selectedIds.size || AppState.selectionToken) return;
    const resultsKey = getGalleryResultsKey();
    const isOver = () => getGalleryResultsKey() !== resultsKey || Boolean(AppState.selectionToken);
    await window.GalleryClosest?.answered();
    if (isOver()) return;
    const here = new Set([
        ...AppState.images.map((image) => Number(image.id)),
        ...(window.GalleryClosest?.knownIds() || []),
    ]);
    const unseen = [...AppState.selectedIds].map(Number).filter((id) => !here.has(id));
    if (!unseen.length) return;
    const kept = new Set(AppState.pagination.hasMore ? await API.stillFound(AppState.filters, unseen) : []);
    const gone = new Set(unseen.filter((id) => !kept.has(id)));
    if (!gone.size || isOver()) return;
    updateSelectionState((selection) => {
        const left = [...selection.selectedIds].filter((id) => !gone.has(Number(id)));
        selection.selectedIds = new Set(left);
        selection.scope = left.length ? selection.scope : 'visible';
        selection.filterKey = left.length ? selection.filterKey : null;
        selection.selectionTotal = selection.scope === 'filtered' ? left.length : 0;
    });
    syncFilteredSelectionPresentation();
}

async function selectAllFilteredResults() {
    const selectFilteredBtn = $('#btn-select-all');
    if (selectFilteredBtn) {
        selectFilteredBtn.disabled = true;
    }

    try {
        if (await selectEveryWordMatches()) {
            updateSelectionUI();
            return;
        }
        const filterPayload = buildSelectionFilterRequest();
        const filterKey = JSON.stringify(filterPayload);
        const result = await resolveFilteredSelectionIds(filterPayload);

        if (getSelectionFilterCacheKey(AppState.filters) !== filterKey) {
            updateSelectionUI();
            return;
        }

        invalidateFilteredSelectionTokenRefresh();

        updateSelectionState((selection) => {
            selection.selectedIds = result.selectionToken ? new Set() : new Set(result.imageIds);
            selection.scope = 'filtered';
            selection.filterKey = filterKey;
            selection.selectionToken = result.selectionToken || null;
            selection.selectionTotal = Number(result.total || result.imageIds?.length || 0);
        });

        if (window.Gallery && typeof Gallery.syncSelectionState === 'function') {
            Gallery.syncSelectionState();
        }
        updateSelectionUI();
        emitSelectionStateChanged();
    } catch (error) {
        showToast(
            formatUserError(error, appT('selection.selectFilteredFailed', 'Failed to select all current filter matches')),
            'error'
        );
        updateSelectionUI();
    }
}

async function invertAllFilteredResults() {
    if (isFilteredSelectionTokenRefreshPending()) {
        showToast(
            appT('selection.scopeFilteredUpdating', 'Updating filtered selection...'),
            'info'
        );
        return;
    }
    const invertFilteredBtn = $('#btn-invert-selection-filtered');
    if (invertFilteredBtn) {
        invertFilteredBtn.disabled = true;
    }

    try {
        if (await selectEveryWordMatches({ inverted: true })) {
            updateSelectionUI();
            return;
        }
        const filterPayload = buildSelectionFilterRequest();
        const filterKey = JSON.stringify(filterPayload);
        const excludedImageIds = AppState.selectionScope === 'filtered' && AppState.selectionToken
            ? Array.from(AppState.selectedIds || [])
            : getSelectedGalleryIds();
        const result = await resolveFilteredSelectionIds(filterPayload, { excludedImageIds });

        if (getSelectionFilterCacheKey(AppState.filters) !== filterKey) {
            updateSelectionUI();
            return;
        }

        const currentSelected = new Set(AppState.selectedIds || []);
        const hasActiveFilteredToken = AppState.selectionScope === 'filtered'
            && Boolean(AppState.selectionToken)
            && isFilteredSelectionActiveForCurrentFilters();

        invalidateFilteredSelectionTokenRefresh();

        updateSelectionState((selection) => {
            if (hasActiveFilteredToken) {
                if (currentSelected.size === 0) {
                    selection.selectedIds = new Set();
                    selection.scope = 'visible';
                    selection.filterKey = null;
                    selection.selectionToken = null;
                    selection.selectionTotal = 0;
                    return;
                }

                selection.selectedIds = new Set(currentSelected);
                selection.scope = 'filtered';
                selection.filterKey = filterKey;
                selection.selectionToken = null;
                selection.selectionTotal = currentSelected.size;
                return;
            }

            if (result.selectionToken) {
                selection.selectedIds = currentSelected;
                selection.scope = 'filtered';
                selection.filterKey = filterKey;
                selection.selectionToken = result.selectionToken;
                selection.selectionTotal = Number(result.total || 0);
                return;
            }

            const nextSelected = new Set(
                result.imageIds.filter((imageId) => !currentSelected.has(imageId))
            );
            selection.selectedIds = nextSelected;
            selection.scope = 'filtered';
            selection.filterKey = filterKey;
            selection.selectionToken = null;
            selection.selectionTotal = nextSelected.size;
        });

        if (window.Gallery && typeof Gallery.syncSelectionState === 'function') {
            Gallery.syncSelectionState();
        }
        resetSelectionDataCache();
        updateSelectionUI();
        emitSelectionStateChanged();
    } catch (error) {
        showToast(
            formatUserError(error, appT('selection.invertFilteredFailed', 'Failed to invert current filter matches')),
            'error'
        );
        updateSelectionUI();
    }
}

function setSelectionMode(enabled, options = {}) {
    const { clearSelectionWhenDisabled = true } = options;
    const nextMode = Boolean(enabled);
    updateSelectionState((selection) => {
        selection.selectionMode = nextMode;
        if (!nextMode && clearSelectionWhenDisabled) {
            selection.selectedIds = new Set();
            selection.scope = 'visible';
            selection.filterKey = null;
            selection.selectionToken = null;
            selection.selectionTotal = 0;
        }
    });

    if (!nextMode) {
        invalidateFilteredSelectionTokenRefresh();
        collapseSelectionMoreActions();
    }

    if (!nextMode && clearSelectionWhenDisabled && window.Gallery) {
        window.Gallery.lastSelectedIndex = null;
    }

    updateSelectionUI();
    emitSelectionStateChanged();

    if (window.Gallery && typeof Gallery.syncSelectionState === 'function') {
        Gallery.syncSelectionState();
    }
}

// Opens the big picture viewer over the page the user is on. It used to switch
// to the Gallery first, so closing the viewer left the user there instead of
// on Find Similar, Organize, Prompt Helper or the search they came from.
function openGalleryPreview(imageId) {
    if (window.Gallery && typeof window.Gallery.openPreview === 'function') {
        window.Gallery.openPreview(imageId);
    }
}

function applyPromptFilter(prompt) {
    const value = String(prompt ?? '').trim();
    if (!value) return false;

    updateAppFilters((filters) => {
        filters.prompts = [value];
    });

    if (typeof renderModalActivePrompts === 'function') {
        renderModalActivePrompts();
    }
    updateFilterSummary();
    if (typeof window.updateAutoSepSummary === 'function') window.updateAutoSepSummary();
    if (typeof window.invalidateAutoSepPreview === 'function') window.invalidateAutoSepPreview();
    if (typeof window.updateManualSortFilterSummary === 'function') window.updateManualSortFilterSummary();
    syncGenTabsWithFilters();
    switchView('gallery');
    loadImages();
    return true;
}

function resetViewScrollPosition() {
    const mainContent = document.getElementById('main-content');
    document.documentElement.style.overflowAnchor = 'none';
    document.body.style.overflowAnchor = 'none';
    if (mainContent) {
        mainContent.style.overflowAnchor = 'none';
        mainContent.scrollTop = 0;
    }
    document.body.scrollTop = 0;
    // 'instant': html declares scroll-behavior: smooth, so 'auto' (and a scrollTop
    // write on documentElement) would glide.
    // A glide reads as the user scrolling (hasViewScrollMoved) and cancels the
    // ladder below, stranding an interrupted slide partway down the new view.
    try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch (_error) {
        window.scrollTo(0, 0);
    }
}

let viewScrollResetToken = 0;

/** Show a page from this part on: takes the place of the return to its top that a page switch still has running. */
function landViewOn(element) {
    if (!element) return;
    viewScrollResetToken += 1;
    element.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function hasViewScrollMoved() {
    const mainContent = document.getElementById('main-content');
    return Math.max(
        window.pageYOffset || 0,
        document.documentElement.scrollTop || 0,
        document.body.scrollTop || 0,
        mainContent?.scrollTop || 0,
    ) > 4;
}

function scheduleViewScrollReset() {
    // Gallery Comfort may be deliberately restoring a saved browse position on
    // this very view switch. This reset fires at 0/rAF/50/160/320/700ms, so it
    // used to stomp the restore six times over and "continue where you left
    // off" could never work. Honour an in-progress restore and skip.
    // Only a restore on the gallery itself outranks the reset; any other view
    // starts at the top.
    const restoring = () => Boolean(
        AppState.currentView === 'gallery'
        && window.GalleryComfort && typeof window.GalleryComfort.isRestoring === 'function'
        && window.GalleryComfort.isRestoring(),
    );
    const token = ++viewScrollResetToken;
    let resetApplied = false;
    let settled = false;
    if (restoring()) return;
    const resetUnlessRestoring = () => {
        if (token !== viewScrollResetToken || restoring()) return;
        const moved = hasViewScrollMoved();
        // A smooth scroll already running when the view switched still lands a
        // frame after our instant reset, so early movement is that leftover, not
        // the user: keep resetting until a step finds the page holding at the
        // top. Only movement after that is someone else scrolling.
        if (resetApplied && !moved) settled = true;
        if (settled && moved) {
            viewScrollResetToken += 1;
            return;
        }
        resetViewScrollPosition();
        resetApplied = true;
    };
    resetUnlessRestoring();
    requestAnimationFrame(() => {
        resetUnlessRestoring();
        requestAnimationFrame(resetUnlessRestoring);
    });
    setTimeout(resetUnlessRestoring, 50);
    setTimeout(resetUnlessRestoring, 160);
    setTimeout(resetUnlessRestoring, 320);
    setTimeout(resetUnlessRestoring, 700);
}

