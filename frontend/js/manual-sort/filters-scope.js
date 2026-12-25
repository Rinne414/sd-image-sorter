/**
 * manual-sort/filters-scope.js — manual-sort.js decomposition.
 * Extracted VERBATIM (byte-identical) from frontend/js/manual-sort.js,
 * pre-split lines 458-629 + 949-1119 + 3533-3569: filter serialization and
 * persistence, the filter contract + the shared gallery-scope bundle builder
 * (used by every start path AND the minimap preview — the release contract
 * counts its call sites across the family, do not DRY), scope
 * meta/signature/status/summaries, sync-from-gallery / keep-saved, and the
 * filter-summary writer (strips data-i18n so languageChanged cannot reset the
 * localized scope). Classic script: loads after manual-sort/state-constants.js.
 */
function serializeManualSortFilters(filters) {
    const source = filters || {};
    const clone = window.App?.cloneFilterState;
    if (typeof clone === 'function') {
        return clone(source);
    }
    return {
        generators: [...(source.generators || ['comfyui', 'nai', 'webui', 'forge', 'unknown'])],
        ratings: [...(source.ratings || ['general', 'sensitive', 'questionable', 'explicit'])],
        tags: [...(source.tags || [])],
        tagMode: source.tagMode === 'or' || source.tag_mode === 'or' ? 'or' : 'and',
        checkpoints: [...(source.checkpoints || [])],
        loras: [...(source.loras || [])],
        prompts: [...(source.prompts || [])],
        promptMatchMode: normalizeManualSortPromptMatchMode(source.promptMatchMode || source.prompt_match_mode),
        artist: source.artist || null,
        search: source.search || '',
        sortBy: source.sortBy || 'newest',
        limit: source.limit || 0,
        minWidth: source.minWidth ?? null,
        maxWidth: source.maxWidth ?? null,
        minHeight: source.minHeight ?? null,
        maxHeight: source.maxHeight ?? null,
        aspectRatio: source.aspectRatio || '',
        mediaType: ['image', 'video'].includes(source.mediaType) ? source.mediaType : '',
        minAesthetic: source.minAesthetic ?? null,
        maxAesthetic: source.maxAesthetic ?? null,
        excludeTags: [...(source.excludeTags || [])],
        excludeGenerators: [...(source.excludeGenerators || [])],
        excludeRatings: [...(source.excludeRatings || [])],
        excludeCheckpoints: [...(source.excludeCheckpoints || [])],
        excludeLoras: [...(source.excludeLoras || [])],
        // v3.3.x gallery-scope parity (mirror App.cloneFilterState so the
        // no-App fallback can't silently drop scope fields).
        excludePrompts: [...(source.excludePrompts || [])],
        excludeColors: [...(source.excludeColors || [])],
        minUserRating: source.minUserRating ?? null,
        brightnessMin: source.brightnessMin ?? null,
        brightnessMax: source.brightnessMax ?? null,
        colorTemperature: source.colorTemperature || '',
        brightnessDistribution: source.brightnessDistribution || '',
        collectionId: source.collectionId ?? null,
        scope: 'library',
        folder: source.folder ? String(source.folder).trim() : null,
        hasMetadata: typeof source.hasMetadata === 'boolean' ? source.hasMetadata : null,
        colorHues: [...(source.colorHues || [])],
        excludeColorHues: [...(source.excludeColorHues || [])],
        noCaption: source.noCaption === true ? true : null,
        untagged: source.untagged === true ? true : null,
        aestheticUnscored: source.aestheticUnscored === true ? true : null,
        minSaturation: source.minSaturation ?? null,
        maxSaturation: source.maxSaturation ?? null,
        seed: window.ExactJson.whole(source.seed),
        dateFrom: source.dateFrom || null,
        dateTo: source.dateTo || null,
        animeGrades: [...(source.animeGrades || [])],
        minWaifu: source.minWaifu ?? null,
        maxWaifu: source.maxWaifu ?? null,
    };
}

function loadManualSortFilters() {
    try {
        const raw = localStorage.getItem(MANUAL_SORT_FILTER_STATE_KEY);
        if (raw) {
            ManualSortState.hasSavedFilterState = true;
            ManualSortState.filters = serializeManualSortFilters(JSON.parse(raw));
            return;
        }
    } catch (_) {
        // Ignore invalid saved state and fall back to a safe clone.
    }
    ManualSortState.hasSavedFilterState = false;
    ManualSortState.filters = serializeManualSortFilters(window.App?.AppState?.filters || null);
}

function saveManualSortFilters() {
    ManualSortState.hasSavedFilterState = true;
    localStorage.setItem(MANUAL_SORT_FILTER_STATE_KEY, JSON.stringify(serializeManualSortFilters(ManualSortState.filters || {})));
}

function createDefaultManualSortScopeMeta() {
    return {
        lastSyncedAt: null,
        acknowledgedGallerySignature: null,
    };
}

function buildManualSortFilterContract(filters) {
    const source = serializeManualSortFilters(filters);
    const normalizeCheckpoint = window.App?.normalizeCheckpointFilterValue;
    const checkpoints = Array.isArray(source.checkpoints) ? source.checkpoints : [];
    return {
        ...source,
        checkpoints: checkpoints
            .map((value) => typeof normalizeCheckpoint === 'function' ? normalizeCheckpoint(value) : String(value || '').trim())
            .filter(Boolean),
        artist: source.artist ? String(source.artist).trim() : null,
        search: source.search || '',
    };
}

// v3.3.x gallery-scope parity: bundle the scope fields (collection/folder/
// star-rating/exclude-prompts/colors/brightness) that the legacy positional
// startSortSession args never carried, so the WASD/bracket/cull session set
// equals what the gallery showed. Shared by all three start paths.
function buildManualSortScopeFilters(contract) {
    return {
        excludePrompts: contract.excludePrompts?.length > 0 ? contract.excludePrompts : null,
        excludeColors: contract.excludeColors?.length > 0 ? contract.excludeColors : null,
        minUserRating: contract.minUserRating || null,
        brightnessMin: contract.brightnessMin ?? null,
        brightnessMax: contract.brightnessMax ?? null,
        colorTemperature: contract.colorTemperature || null,
        brightnessDistribution: contract.brightnessDistribution || null,
        collectionId: contract.collectionId || null,
        scope: contract.scope || 'library',
        folder: contract.folder || null,
        hasMetadata: typeof contract.hasMetadata === 'boolean' ? contract.hasMetadata : null,
        // Hue, Aurora Phase 3 and file-date filters (dropped here before).
        colorHues: contract.colorHues?.length > 0 ? contract.colorHues : null,
        excludeColorHues: contract.excludeColorHues?.length > 0 ? contract.excludeColorHues : null,
        noCaption: contract.noCaption === true ? true : null,
        untagged: contract.untagged === true ? true : null,
        mediaType: contract.mediaType || null,
        aestheticUnscored: contract.aestheticUnscored === true ? true : null,
        minSaturation: contract.minSaturation ?? null,
        maxSaturation: contract.maxSaturation ?? null,
        seed: contract.seed ?? null,
        dateFrom: contract.dateFrom || null,
        dateTo: contract.dateTo || null,
        animeGrades: contract.animeGrades?.length > 0 ? contract.animeGrades : null,
        minWaifu: contract.minWaifu ?? null,
        maxWaifu: contract.maxWaifu ?? null,
    };
}

// Positional API.startSortSession / API.countSortScope arguments for a filter
// contract. The slot start and the setup-page count both use it, so the count
// the user reads is the queue the session builds.
function buildManualSortStartArgs(f, options = {}) {
    const {
        folders = {},
        operationMode = 'copy',
        replaceExisting = false,
        collectionSlots = null,
        mode = 'slot',
        excludeSorted = false,
    } = options;
    return [
        f.generators?.length > 0 ? f.generators : null,
        f.tags?.length > 0 ? f.tags : null,
        f.ratings?.length > 0 ? f.ratings : null,
        folders,
        f.checkpoints?.length > 0 ? f.checkpoints : null,
        f.loras?.length > 0 ? f.loras : null,
        f.prompts?.length > 0 ? f.prompts : null,
        {
            minWidth: f.minWidth,
            maxWidth: f.maxWidth,
            minHeight: f.minHeight,
            maxHeight: f.maxHeight,
            aspectRatio: f.aspectRatio,
        },
        f.search?.trim() || null,
        { min: f.minAesthetic, max: f.maxAesthetic },
        operationMode,
        f.artist,
        replaceExisting,
        f.promptMatchMode,
        f.tagMode,
        {
            tags: f.excludeTags?.length > 0 ? f.excludeTags : null,
            generators: f.excludeGenerators?.length > 0 ? f.excludeGenerators : null,
            ratings: f.excludeRatings?.length > 0 ? f.excludeRatings : null,
            checkpoints: f.excludeCheckpoints?.length > 0 ? f.excludeCheckpoints : null,
            loras: f.excludeLoras?.length > 0 ? f.excludeLoras : null,
        },
        collectionSlots,
        mode,
        buildManualSortScopeFilters(f),
        { excludeSorted: excludeSorted === true },
    ];
}

function loadManualSortScopeMeta() {
    try {
        const raw = localStorage.getItem(MANUAL_SORT_SCOPE_META_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        ManualSortState.scopeMeta = {
            ...createDefaultManualSortScopeMeta(),
            ...(parsed && typeof parsed === 'object' ? parsed : {}),
        };
    } catch (_) {
        ManualSortState.scopeMeta = createDefaultManualSortScopeMeta();
    }
}

function saveManualSortScopeMeta() {
    if (!ManualSortState.scopeMeta) {
        ManualSortState.scopeMeta = createDefaultManualSortScopeMeta();
    }
    localStorage.setItem(MANUAL_SORT_SCOPE_META_KEY, JSON.stringify(ManualSortState.scopeMeta));
}

function setManualSortFilters(nextFilters) {
    ManualSortState.filters = serializeManualSortFilters(nextFilters || {});
    saveManualSortFilters();
}

function getManualSortFilters() {
    if (!ManualSortState.filters) {
        loadManualSortFilters();
    }
    return ManualSortState.filters;
}

function getCurrentGalleryManualSortFilters() {
    const clone = window.App?.cloneFilterState;
    if (typeof clone === 'function') {
        return serializeManualSortFilters(clone(window.App?.AppState?.filters || null));
    }
    return serializeManualSortFilters({});
}

function formatManualSortScopeTime(isoString) {
    if (!isoString) return '';
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return '';
    const locale = window.I18n?.getLang?.() === 'zh-CN' ? 'zh-CN' : 'en-US';
    return parsed.toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function markManualSortScopeCustomized() {
    ManualSortState.scopeMeta = createDefaultManualSortScopeMeta();
    saveManualSortScopeMeta();
}

function markManualSortScopeSyncedFromGallery() {
    ManualSortState.scopeMeta = {
        lastSyncedAt: new Date().toISOString(),
        acknowledgedGallerySignature: null,
    };
    saveManualSortScopeMeta();
}
function getManualSortScopeSignature(filters) {
    const appSignature = window.App?.getAdvancedFilterContractSignature;
    if (typeof appSignature === 'function') {
        return appSignature(buildManualSortFilterContract(filters));
    }
    const contract = buildManualSortFilterContract(filters);
    return JSON.stringify({
        generators: contract.generators || [],
        tags: contract.tags || [],
        tagMode: contract.tagMode || 'and',
        ratings: contract.ratings || [],
        checkpoints: contract.checkpoints || [],
        loras: contract.loras || [],
        prompts: contract.prompts || [],
        promptMatchMode: contract.promptMatchMode || 'exact',
        artist: contract.artist || null,
        search: contract.search || '',
        minWidth: contract.minWidth || null,
        maxWidth: contract.maxWidth || null,
        minHeight: contract.minHeight || null,
        maxHeight: contract.maxHeight || null,
        aspectRatio: contract.aspectRatio || null,
        minAesthetic: contract.minAesthetic ?? null,
        maxAesthetic: contract.maxAesthetic ?? null,
        excludeTags: contract.excludeTags || [],
        excludeGenerators: contract.excludeGenerators || [],
        excludeRatings: contract.excludeRatings || [],
        excludeCheckpoints: contract.excludeCheckpoints || [],
        excludeLoras: contract.excludeLoras || [],
        // v3.3.x scope fields — keep the fallback signature honest about
        // collection/folder/rating/exclude differences vs the gallery.
        excludePrompts: contract.excludePrompts || [],
        excludeColors: contract.excludeColors || [],
        minUserRating: contract.minUserRating ?? null,
        brightnessMin: contract.brightnessMin ?? null,
        brightnessMax: contract.brightnessMax ?? null,
        colorTemperature: contract.colorTemperature || '',
        brightnessDistribution: contract.brightnessDistribution || '',
        collectionId: contract.collectionId ?? null,
        scope: contract.scope || 'library',
        folder: contract.folder || null,
        hasMetadata: contract.hasMetadata ?? null,
        colorHues: contract.colorHues || [],
        excludeColorHues: contract.excludeColorHues || [],
        noCaption: contract.noCaption ?? null,
        untagged: contract.untagged ?? null,
        mediaType: contract.mediaType || null,
        aestheticUnscored: contract.aestheticUnscored ?? null,
        minSaturation: contract.minSaturation ?? null,
        maxSaturation: contract.maxSaturation ?? null,
        seed: contract.seed ?? null,
        dateFrom: contract.dateFrom || null,
        dateTo: contract.dateTo || null,
        animeGrades: contract.animeGrades || [],
        minWaifu: contract.minWaifu ?? null,
        maxWaifu: contract.maxWaifu ?? null,
    });
}

function getManualSortScopeStatus() {
    if (!ManualSortState.scopeMeta) {
        loadManualSortScopeMeta();
    }

    const savedFilters = getManualSortFilters();
    const galleryFilters = getCurrentGalleryManualSortFilters();
    const savedSignature = getManualSortScopeSignature(savedFilters || {});
    const gallerySignature = getManualSortScopeSignature(galleryFilters || {});
    const lastSyncedAt = ManualSortState.scopeMeta?.lastSyncedAt || null;
    const lastSyncedLabel = formatManualSortScopeTime(lastSyncedAt);
    const matchesGallery = savedSignature === gallerySignature
        || window.GalleryScope.isTaken(ManualSortState.scopeMeta?.taken, gallerySignature, savedSignature);
    const isAcknowledged = Boolean(
        gallerySignature &&
        ManualSortState.scopeMeta?.acknowledgedGallerySignature === gallerySignature
    );

    return {
        gallerySignature,
        lastSyncedAt,
        lastSyncedLabel,
        matchesGallery,
        isAcknowledged,
    };
}

function updateManualSortScopeStatus() {
    const card = document.getElementById('manual-sort-scope-status');
    const badge = document.getElementById('manual-sort-scope-badge');
    const meta = document.getElementById('manual-sort-scope-meta');
    const detail = document.getElementById('manual-sort-scope-detail');
    const useBtn = document.getElementById('btn-manual-sort-use-gallery-scope');
    const resyncBtn = document.getElementById('btn-manual-sort-resync-scope');
    const keepBtn = document.getElementById('btn-manual-sort-keep-scope');
    if (!card || !badge || !meta || !detail || !useBtn || !resyncBtn || !keepBtn) return;

    const tool = getManualSortToolLabel();
    const status = getManualSortScopeStatus();

    badge.textContent = formatManualSortI18n('scope.usingSaved', '{tool} will use these saved filters', { tool });
    meta.textContent = status.lastSyncedLabel
        ? formatManualSortI18n('scope.syncedAt', 'Copied from Gallery: {time}', {
            time: status.lastSyncedLabel,
        })
        : formatManualSortI18n('scope.standalone', 'These filters will not change automatically when Gallery filters change later.');

    if (status.matchesGallery && status.lastSyncedLabel) {
        detail.textContent = formatManualSortI18n('scope.aligned', 'Gallery and {tool} are currently aligned.', { tool });
    } else if (status.matchesGallery) {
        detail.textContent = formatManualSortI18n(
            'scope.alignedUnsynced',
            '{tool} currently matches the Gallery filters. Later Gallery changes will not be copied automatically.',
            { tool }
        );
    } else if (status.isAcknowledged) {
        detail.textContent = formatManualSortI18n(
            'scope.kept',
            'Keeping the saved {tool} filters shown here. Gallery filters were not copied.',
            { tool }
        );
    } else {
        detail.textContent = formatManualSortI18n(
            'scope.mismatch',
            'Gallery filters changed. {tool} will still use the saved filters shown here.',
            { tool }
        );
    }

    card.classList.toggle('is-synced', status.matchesGallery);
    card.classList.toggle('is-warning', !status.matchesGallery && !status.isAcknowledged);

    useBtn.hidden = Boolean(status.lastSyncedAt);
    resyncBtn.hidden = !Boolean(status.lastSyncedAt);
    keepBtn.hidden = status.matchesGallery || status.isAcknowledged;
}

function syncManualSortFiltersFromGallery(options = {}) {
    const { toastKey = 'scope.copiedToast' } = options;
    ManualSortState.inheritedCurrentGalleryFilters = true;
    setManualSortFilters(getCurrentGalleryManualSortFilters());
    markManualSortScopeSyncedFromGallery();
    updateManualSortFilterSummary();
    void followManualSortClosest();

    if (toastKey) {
        window.App?.showToast?.(
            formatManualSortI18n(toastKey, 'Copied current Gallery filters into {tool}.', {
                tool: getManualSortToolLabel(),
            }),
            'success'
        );
    }
}

/** A search in everyday words: the pictures the Gallery found for it, not only the exact ones. */
async function followManualSortClosest() {
    const taken = await window.GalleryScope.follow({
        now: () => getManualSortScopeSignature(getManualSortFilters()),
        use: setManualSortFilters,
    });
    if (!taken) return;
    ManualSortState.scopeMeta = { ...ManualSortState.scopeMeta, taken };
    saveManualSortScopeMeta();
    updateManualSortFilterSummary();
}

function keepManualSortSavedScope() {
    const status = getManualSortScopeStatus();
    if (!status.gallerySignature) return;
    ManualSortState.scopeMeta = {
        ...(ManualSortState.scopeMeta || createDefaultManualSortScopeMeta()),
        acknowledgedGallerySignature: status.gallerySignature,
    };
    saveManualSortScopeMeta();
    updateManualSortScopeStatus();
    window.App?.showToast?.(
        formatManualSortI18n('scope.keptToast', 'Kept the saved {tool} scope.', {
            tool: getManualSortToolLabel(),
        }),
        'info'
    );
}

// ============== Filter Summary ==============

function updateManualSortFilterSummary() {
    const { $ } = window.App;
    const filters = getManualSortFilters();
    if (!filters) return;

    // Use shared filter summary formatter
    const summary = window.formatFilterSummary(filters);

    // Strip each span's data-i18n default when writing the real (already
    // localized) scope value, so a later I18n.applyToDOM on languageChanged
    // cannot reset it to "All"/"None" and misreport the sort scope. Matches the
    // gallery sidebar / auto-separate summary writers.
    const setSummary = (id, value) => {
        const el = $(id);
        if (!el) return;
        el.removeAttribute('data-i18n');
        el.textContent = value;
    };

    // What has no row below (a collection, a set the Gallery shows such as
    // "56 new pictures", a day, stars) says so first: every row would
    // otherwise read "All / None" as if the whole library were in scope.
    const setRow = $('#manual-sort-summary-set-row');
    if (setRow) {
        const others = window.FilterOthers.line(filters);
        setRow.hidden = !others;
        $('#manual-sort-summary-set').textContent = others;
        $('#manual-sort-summary-set').title = others;
    }
    setSummary('#manual-sort-summary-generators', summary.generators);
    setSummary('#manual-sort-summary-tags', summary.tags);
    setSummary('#manual-sort-summary-ratings', summary.ratings);
    setSummary('#manual-sort-summary-checkpoints', summary.checkpoints);
    setSummary('#manual-sort-summary-loras', summary.loras);
    setSummary('#manual-sort-summary-prompts', summary.prompts);
    setSummary('#manual-sort-summary-search', summary.search);
    setSummary('#manual-sort-summary-dimensions', summary.dimensions);

    updateManualSortScopeStatus();
    // Keep the scoped image count in step with the filters (no-op when the
    // setup is off-screen — the fetch guards on visibility).
    refreshManualSortScopeCount();
}

