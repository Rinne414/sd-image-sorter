/**
 * app/stats-aesthetic.js — app.js decomposition, stage 5 (feature flows).
 * Extracted VERBATIM (byte-identical) from frontend/js/app.js, stage-5
 * pre-cut lines 5795-6083 (of 10,152): loadStats + aesthetic scoring status/poll/start.
 * Classic script: shares ONE global lexical environment with app.js and
 * the other app/ parts; index.html loads every app/ file BEFORE app.js
 * (tag order = original line order). No behavior change intended.
 */
// ============== Stats ==============

async function loadStats() {
    const question = window.LibraryWorkspace.ask('library-stats');
    try {
        const stats = await API.getStats();
        if (!question.isNews()) return;

        // Update generator counts in tabs
        let totalCount = 0;
        const genCounts = {};
        stats.generators.forEach(gen => {
            genCounts[gen.generator] = gen.count;
            totalCount += gen.count;

            // Legacy checkbox count update
            const countEl = $(`.checkbox-count[data-generator="${gen.generator}"]`);
            if (countEl) {
                countEl.textContent = gen.count;
            }
        });

        const metadataPending = Number(stats.metadata_pending || stats.metadata_status?.pending || stats.metadata_status_counts?.pending || 0);
        const scanStatus = String(stats.scan_status || '').toLowerCase();
        const scanRunning = scanStatus === 'running' || scanStatus === 'cancelling';
        const scanLibraryReady = stats.scan_library_ready === true;
        const countsResolving = metadataPending > 0 || (scanRunning && !scanLibraryReady);
        const reportedTotal = Number.isFinite(Number(stats.total_images))
            ? Number(stats.total_images)
            : totalCount;

        // Stored before the tabs render: they and the image-count label read
        // the library numbers from here.
        AppState.analytics = {
            checkpoints: stats.checkpoints || [],
            loras: stats.loras || [],
            top_tags: stats.top_tags || [],
            generatorCounts: genCounts,
            totalImages: reportedTotal,
            videoCount: Number(stats.video_count || 0),
            metadataPending,
            metadataStatus: stats.metadata_status || stats.metadata_status_counts || {},
            countsResolving,
            scanStatus,
            scanLibraryReady
        };
        // The pro look's details panel shows these numbers while no picture is shown.
        window.dispatchEvent(new CustomEvent('library-stats-loaded'));

        // The image-count label renders "shown / library total" off this very
        // number, and stats can land after the gallery load — re-render it so
        // the pair never disagrees just because of arrival order.
        if (typeof applyGalleryCountLabel === 'function' && !AppState.isLoading) {
            applyGalleryCountLabel();
        }
        // A tagging run or import changes the counts under the filters too.
        refreshGeneratorTabCounts({ force: true });
        syncMediaToggle(Number(stats.video_count || 0));

        const metadataChip = $('#metadata-status-chip');
        // The chip sits above the grid and comes and goes with metadata
        // reading: keep the picture being read where it is.
        const updateMetadataChip = () => {
            if (countsResolving) {
                metadataChip.textContent = metadataPending > 0
                    ? I18n.format(appT('gallery.metadataResolving', 'Reading image info: {count} pending'), {
                        count: String(metadataPending),
                    })
                    : appT('gallery.scanResolving', 'Scanning library: generator counts are not final yet');
                metadataChip.title = appT('gallery.metadataResolvingTitle', 'Generator counts are still resolving while metadata is being read or scan import is still running.');
                metadataChip.hidden = false;
            } else {
                metadataChip.textContent = '';
                metadataChip.title = '';
                metadataChip.hidden = true;
            }
        };
        if (metadataChip) {
            if (window.Gallery && typeof window.Gallery.keepReaderInPlace === 'function') {
                window.Gallery.keepReaderInPlace(updateMetadataChip);
            } else {
                updateMetadataChip();
            }
        }

        // Populate version badge
        if (stats.app_version) {
            const vBadge = document.getElementById('brand-version');
            if (vBadge) vBadge.textContent = 'v' + stats.app_version;
            AppState.appVersion = stats.app_version;
            AppState.githubUrl = stats.github_url || '';
        }

        // Update model filters summary UI
        updateModelSelectionSummaries();

    } catch (error) {
        Logger.error('Failed to load stats:', error);
    }
}

const GENERATOR_TAB_RESOLVING_TITLE_KEY = 'gallery.metadataResolvingTitle';
const GENERATOR_TAB_RESOLVING_TITLE = 'Generator counts are still resolving while metadata is being read or scan import is still running.';

/**
 * Write the generator tab badges.
 * @param {Object<string, number>} genCounts images per generator
 * @param {number} total the All tab
 * @param {{resolving?: boolean, filtered?: boolean, title?: string}} [state]
 *   filtered: the numbers are what the current filters leave
 */
let _lastGeneratorTabCounts = null;

function renderGeneratorTabCounts(genCounts, total, { resolving = false, filtered = false, title = '' } = {}) {
    // The library is not counted yet: the tabs keep the dots of the page.
    if (total === undefined) return;
    _lastGeneratorTabCounts = { genCounts, total, state: { resolving, filtered, title } };
    // Pictures that match every typed word, listed under the exact results.
    const everyWord = window.GalleryClosest?.everyWordBySource() || {};
    const counts = { ...genCounts };
    let all = total;
    Object.entries(everyWord).forEach(([gen, count]) => {
        counts[gen] = (counts[gen] || 0) + count;
        all += count;
    });
    const libraryCounts = AppState.analytics?.generatorCounts || {};
    const resolvingTitle = appT(GENERATOR_TAB_RESOLVING_TITLE_KEY, GENERATOR_TAB_RESOLVING_TITLE);
    const badgeTitle = (count, libraryCount) => {
        if (resolving) return resolvingTitle;
        if (filtered) {
            return appT('gallery.tabCountFiltered', '{count} match the current filters ({total} in the library)', {
                count,
                total: libraryCount,
            });
        }
        return title;
    };

    const countAll = $('#count-all');
    if (countAll) {
        countAll.textContent = String(all);
        countAll.title = badgeTitle(all, AppState.analytics?.totalImages ?? all);
    }

    ['nai', 'comfyui', 'forge', 'webui', 'unknown'].forEach(gen => {
        const countEl = $(`#count-${gen}`);
        if (countEl) {
            const count = counts[gen] || 0;
            countEl.textContent = resolving && count === 0 ? '…' : String(count);
            countEl.title = badgeTitle(count, libraryCounts[gen] || 0);
        }
    });

    // The "Others" tab bundles every uncommon generator (Fooocus,
    // reForge, Gemini, gpt-image, ...) — its count must reflect the
    // sum so the badge matches the gallery once the user clicks it.
    const othersCount = OTHERS_GENERATOR_BUNDLE.reduce(
        (sum, gen) => sum + (counts[gen] || 0),
        0
    );
    const countOthersEl = $('#count-others');
    const othersTab = $('.gen-tab[data-gen="others"]');
    const activeOtherGenerators = OTHERS_GENERATOR_BUNDLE
        .filter((gen) => (counts[gen] || 0) > 0)
        .map((gen) => `${formatGeneratorLabel(gen)} (${counts[gen]})`);
    const othersHint = activeOtherGenerators.length > 0
        ? appT('generator.othersActiveHint', 'Grouped generators: {generators}', {
            generators: activeOtherGenerators.join(', '),
        })
        : appT('generator.othersHint', 'Groups uncommon generators');
    if (countOthersEl) {
        countOthersEl.textContent = resolving && othersCount === 0 ? '…' : String(othersCount);
        countOthersEl.title = resolving ? resolvingTitle : othersHint;
    }
    if (othersTab) othersTab.title = othersHint;
    // Before the library statistics arrive nothing is known to be empty.
    markEmptyGeneratorTabs(libraryCounts, resolving || !AppState.analytics?.generatorCounts);
}

/**
 * Mark the source tabs the whole library has no pictures from (`is-empty`).
 * The chosen tab is never marked, and nothing is marked while counts are
 * still resolving. The pro look hides marked tabs (css/look-pro.css); a tab
 * comes back as soon as its source has pictures.
 */
function markEmptyGeneratorTabs(libraryCounts, resolving) {
    const othersLibrary = OTHERS_GENERATOR_BUNDLE.reduce((sum, gen) => sum + (libraryCounts[gen] || 0), 0);
    document.querySelectorAll('#generator-tabs .gen-tab[data-gen]').forEach((tab) => {
        const gen = tab.dataset.gen;
        if (gen === 'all') return;
        const libraryCount = gen === 'others' ? othersLibrary : (libraryCounts[gen] || 0);
        const isChosen = tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true';
        tab.classList.toggle('is-empty', !resolving && !isChosen && libraryCount === 0);
    });
}

/** The tabs once more: in a new language, or with the pictures now listed under the exact results. */
function renderGeneratorTabCountsAgain() {
    if (_lastGeneratorTabCounts) {
        renderGeneratorTabCounts(_lastGeneratorTabCounts.genCounts, _lastGeneratorTabCounts.total, _lastGeneratorTabCounts.state);
    }
}

document.addEventListener('languageChanged', renderGeneratorTabCountsAgain);

// The tabs count what the current filters leave, so each one shows what
// clicking it would show. The generator filters themselves are left out (the
// tabs choose the generator); with no other filter on, the library counts
// from /api/stats are the same numbers and need no request.
// The All / Pictures / Videos toggle does nothing in a library without
// videos, so it shows only when there are some (or its filter is on, so it
// can be switched off); the search row then makes room for it.
function syncMediaToggle(videoCount) {
    const toggle = $('#media-quick-toggle');
    if (!toggle) return;
    const shown = videoCount > 0 || Boolean(normalizeMediaTypeFilter(AppState.filters?.mediaType));
    toggle.hidden = !shown;
    toggle.closest('.gallery-search-row')?.classList.toggle('has-media-toggle', shown);
}

let _generatorTabCountsKey = null;
let _generatorTabCountsSequence = 0;

/** Pictures changed while the gallery was out of sight: its tabs count again when it is looked at. */
function forgetGeneratorTabCounts() {
    _generatorTabCountsKey = null;
}

function generatorTabFilterRequest(filters) {
    return {
        ...buildSelectionFilterRequest(filters),
        generators: [],
        excludeGenerators: [],
        sortBy: 'newest',
    };
}

async function refreshGeneratorTabCounts({ force = false } = {}) {
    const analytics = AppState.analytics;
    if (!analytics) return;
    const request = generatorTabFilterRequest(AppState.filters);
    const key = JSON.stringify(request);
    if (key === JSON.stringify(generatorTabFilterRequest(createDefaultFilterState()))) {
        _generatorTabCountsKey = null;
        _generatorTabCountsSequence += 1;
        renderGeneratorTabCounts(analytics.generatorCounts, analytics.totalImages, {
            resolving: analytics.countsResolving,
        });
        return;
    }
    if (!force && key === _generatorTabCountsKey) return;
    _generatorTabCountsKey = key;
    const sequence = ++_generatorTabCountsSequence;
    try {
        const result = await API.countImagesByGenerator(request);
        if (sequence !== _generatorTabCountsSequence) return;
        renderGeneratorTabCounts(result?.counts || {}, Number(result?.total || 0), { filtered: true });
    } catch (error) {
        if (sequence !== _generatorTabCountsSequence) return;
        _generatorTabCountsKey = null;
        Logger.warn('Generator tab counts for the current filters failed', error);
        renderGeneratorTabCounts(analytics.generatorCounts, analytics.totalImages, {
            title: appT('gallery.tabCountUnfiltered', 'Whole library: the counts for the current filters could not be read'),
        });
    }
}

let _aestheticStatus = { available: false, message: '' };
let _aestheticStatusGeneration = 0;
let _aestheticProgressTimer = null;
let _aestheticProgressGeneration = 0;
let _aestheticStartRequestPending = false;
let _aestheticUiState = {
    running: false,
    starting: false,
    completed: 0,
    total: 0,
};

function clearAestheticProgressTimer() {
    _aestheticProgressGeneration += 1;
    if (_aestheticProgressTimer) {
        clearTimeout(_aestheticProgressTimer);
        _aestheticProgressTimer = null;
    }
}

function normalizeAestheticUiState(state) {
    return {
        running: Boolean(state?.running),
        starting: Boolean(state?.starting),
        completed: Number(state?.completed || 0),
        total: Number(state?.total || 0),
    };
}

function renderAestheticUi(state) {
    const startButtons = [
        $('#btn-score-aesthetic'),
        $('#btn-tagger-aesthetic-start'),
    ].filter(Boolean);
    const cancelButtons = [
        $('#btn-cancel-aesthetic'),
        $('#btn-tagger-aesthetic-cancel'),
    ].filter(Boolean);
    const chip = $('#aesthetic-status-chip');
    if (startButtons.length === 0) return;

    const t = (key, fallback, params) => {
        const value = window.I18n.t(key, params);
        return value && value !== key ? value : window.I18n.format(fallback || key, params);
    };
    const busy = state.starting || state.running;

    for (const cancelButton of cancelButtons) {
        cancelButton.style.display = state.running ? '' : 'none';
        cancelButton.disabled = !state.running;
    }

    if (!_aestheticStatus.available && !busy) {
        const installTitle = t('gallery.aestheticInstallOnUse', 'First use downloads aesthetic scoring (about 2 GB) and shows progress.');
        for (const startButton of startButtons) {
            startButton.disabled = false;
            startButton.title = installTitle;
            startButton.setAttribute('aria-label', installTitle);
        }
        for (const cancelButton of cancelButtons) {
            cancelButton.style.display = 'none';
            cancelButton.disabled = true;
        }
        if (chip) {
            chip.style.display = 'inline-flex';
            chip.className = 'tagger-aesthetic-status is-warning';
            chip.textContent = t('gallery.aestheticInstallShort', 'Downloads on first use');
            chip.title = installTitle;
        }
        return;
    }

    const startTitle = busy
        ? t('gallery.aestheticRunning', 'Scoring aesthetics...')
        : t('gallery.scoreAesthetic', 'Score Aesthetic');
    for (const startButton of startButtons) {
        startButton.disabled = busy;
        startButton.title = startTitle;
        startButton.setAttribute('aria-label', startTitle);
    }

    if (busy && chip) {
        chip.style.display = 'inline-flex';
        chip.className = 'tagger-aesthetic-status is-info';
        chip.textContent = t('gallery.aestheticProgress', '{completed}/{total} scored', {
            completed: state.completed,
            total: Math.max(state.total, state.completed),
        });
        chip.title = chip.textContent;
    } else if (chip) {
        chip.style.display = 'inline-flex';
        chip.className = 'tagger-aesthetic-status is-safe';
        chip.textContent = t('gallery.aestheticReady', 'Aesthetic ready');
        chip.title = chip.textContent;
    }
}

function updateAestheticUi(nextState) {
    _aestheticUiState = normalizeAestheticUiState(nextState);
    renderAestheticUi(_aestheticUiState);
}

function refreshAestheticUi() {
    renderAestheticUi(_aestheticUiState);
    renderAestheticSortOption();
}

/** The Gallery's order "Aesthetic Score" says how many pictures have one. */
function renderAestheticSortOption() {
    const option = $('#gallery-sort')?.querySelector('option[value="aesthetic"]');
    const scored = _aestheticStatus.scored_count;
    if (!option || scored === undefined) return; // not asked yet
    option.disabled = !_aestheticStatus.available && scored === 0;
    if (option.disabled) {
        option.textContent = appT('sort.aestheticDisabled', 'Aesthetic Score (unavailable)');
    } else if (scored === 0) {
        option.textContent = appT('sort.aestheticNoScores', 'Aesthetic Score (no scores yet - score from AI Tag)');
    } else {
        option.textContent = appT('sort.aestheticScored', 'Aesthetic Score ({count} scored)', { count: scored.toLocaleString() });
    }
}

async function readAestheticStatus() {
    try {
        const status = await API.getAestheticStatus();
        const toScore = Number(status?.to_score_count);
        return {
            available: Boolean(status?.available),
            message: status?.message || '',
            scored_count: Number(status?.scored_count || 0),
            // Scores from before the QuickGELU fix; Score Aesthetic redoes them.
            outdated_count: Number(status?.outdated_count || 0),
            // Already scored, but a newly installed Waifu head has not scored them yet.
            missing_extra_count: Number(status?.missing_extra_count || 0),
            // Unscored library images: what Score Aesthetic will process.
            to_score_count: Number.isFinite(toScore) ? toScore : null,
        };
    } catch (error) {
        return {
            available: false,
            message: formatUserError(error, appT('gallery.aestheticStatusFailed', 'Could not check aesthetic scoring status')),
            scored_count: 0,
            outdated_count: 0,
            missing_extra_count: 0,
            to_score_count: null,
        };
    }
}

function publishAestheticStatus(status) {
    _aestheticStatus = { ...status };
    refreshAestheticUi();
    return { ..._aestheticStatus };
}

async function refreshAestheticStatus() {
    _aestheticStatusGeneration += 1;
    const requestGeneration = _aestheticStatusGeneration;
    const status = await readAestheticStatus();
    if (requestGeneration !== _aestheticStatusGeneration) {
        return { ..._aestheticStatus };
    }
    return publishAestheticStatus(status);
}

async function refreshAestheticTaskState() {
    clearAestheticProgressTimer();
    const progressGeneration = _aestheticProgressGeneration;
    _aestheticStatusGeneration += 1;
    const statusGeneration = _aestheticStatusGeneration;
    const nextStatus = await readAestheticStatus();
    if (
        progressGeneration !== _aestheticProgressGeneration
        || statusGeneration !== _aestheticStatusGeneration
    ) {
        return { status: { ..._aestheticStatus }, progress: null };
    }
    const status = publishAestheticStatus(nextStatus);

    // Progress is read even when the runtime is unavailable: the endpoint does
    // not need the model, and skipping it left a finished job's Stop button up.
    try {
        const rawProgress = await API.getAestheticProgress();
        if (progressGeneration !== _aestheticProgressGeneration) {
            return { status, progress: null };
        }
        const running = Boolean(rawProgress?.running);
        const progress = {
            running,
            starting: !running && _aestheticUiState.starting,
            completed: Number(rawProgress?.completed || 0),
            total: Number(rawProgress?.total || 0),
        };
        updateAestheticUi(progress);
        if (progress.running) {
            _aestheticProgressTimer = setTimeout(pollAestheticProgress, 1200);
        }
        return { status, progress };
    } catch (error) {
        if (progressGeneration !== _aestheticProgressGeneration) {
            return { status, progress: null };
        }
        _aestheticStatus = {
            available: false,
            message: status.available
                ? formatUserError(error, appT('gallery.aestheticProgressFailed', 'Failed to read aesthetic progress'))
                : status.message,
            scored_count: status.scored_count,
        };
        updateAestheticUi({ running: false, starting: false, completed: 0, total: 0 });
        return { status: { ..._aestheticStatus }, progress: null };
    }
}

async function pollAestheticProgress() {
    clearAestheticProgressTimer();
    const requestGeneration = _aestheticProgressGeneration;
    try {
        const progress = await API.getAestheticProgress();
        if (requestGeneration !== _aestheticProgressGeneration) return;
        const running = Boolean(progress?.running);
        const completed = Number(progress?.completed || 0);
        const total = Number(progress?.total || 0);

        updateAestheticUi({ running, starting: false, completed, total });

        if (running) {
            _aestheticProgressTimer = setTimeout(pollAestheticProgress, 1200);
            return;
        }

        // The backend writes progress.error when the whole batch crashed
        // (model load / CUDA failure). Surface that instead of the success
        // toast the run would otherwise fake.
        const batchError = String(progress?.error || '').trim();
        if (batchError) {
            showToast(
                I18n.format(appT('gallery.aestheticFailed', 'Aesthetic scoring failed: {error}'), { error: batchError }),
                'error'
            );
            if (completed > 0) {
                // Partial scores may have landed before the crash.
                await loadImages(false, { keepPosition: true });
                await loadStats();
            }
            return;
        }

        if (total > 0) {
            const errors = Number(progress?.errors || 0);
            showToast(
                window.LibraryWorkspace.ofLibrary(_aestheticRunLibrary, errors > 0
                    ? I18n.format(appT('gallery.aestheticCompletedWarn', 'Aesthetic scoring finished with {errors} errors.'), { errors: errors })
                    : appT('gallery.aestheticCompleted', 'Aesthetic scoring completed.')),
                errors > 0 ? 'warning' : 'success'
            );
            await loadImages(false, { keepPosition: true });
            await loadStats();
        }
    } catch (error) {
        if (requestGeneration !== _aestheticProgressGeneration) return;
        updateAestheticUi({ running: false, starting: false, completed: 0, total: 0 });
        showToast(formatUserError(error, appT('gallery.aestheticProgressFailed', 'Failed to read aesthetic progress')), 'error');
    }
}

/** How the scoring model is named and asked for, wherever it is missing. */
function aestheticSetupSpec() {
    return {
        label: appT('gallery.aestheticModelName', 'Aesthetic scoring'),
        sizeHint: '~2 GB',
        confirmBytes: 2 * 1024 * 1024 * 1024,
    };
}

// The library of the run that was started here; unknown after a reload.
let _aestheticRunLibrary = null;

async function startAestheticScoring(force = false) {
    if (_aestheticStartRequestPending) return;
    if (typeof window.ensureFeatureModel === 'function') {
        const asked = window.LibraryWorkspace.getCurrentLibraryId();
        const ensured = await window.ensureFeatureModel('aesthetic', { ...aestheticSetupSpec(), forLibrary: true });
        if (!ensured.ok) return;
        await refreshAestheticStatus();
        if (!window.LibraryWorkspace.isStillIn(asked)) return;
    }
    if (!_aestheticStatus.available) {
        updateAestheticUi({ running: false, starting: false, completed: 0, total: 0 });
        showToast(_aestheticStatus.message || appT('gallery.aestheticUnavailable', 'Aesthetic scoring is unavailable'), 'warning');
        return;
    }

    _aestheticStartRequestPending = true;
    _aestheticRunLibrary = window.LibraryWorkspace.getCurrentLibraryId();
    updateAestheticUi({ running: false, starting: true, completed: 0, total: 0 });
    let result;
    try {
        result = await API.startAestheticScoring(force);
    } catch (error) {
        updateAestheticUi({ running: false, starting: false, completed: 0, total: 0 });
        showToast(formatUserError(error, appT('gallery.aestheticStartFailed', 'Failed to start aesthetic scoring')), 'error');
        return;
    } finally {
        _aestheticStartRequestPending = false;
    }

    const status = String(result?.status || 'started');
    const total = Number(result?.total || 0);
    if (status === 'started' && total === 0) {
        updateAestheticUi({ running: false, starting: false, completed: 0, total: 0 });
        showToast(appT('gallery.aestheticNothingToScore', 'All current images already have aesthetic scores.'), 'info');
        return;
    }
    if (status === 'started' || status === 'already_running') {
        updateAestheticUi({ running: true, starting: false, completed: 0, total });
        if (status === 'started') {
            showToast(appT('gallery.aestheticStarted', 'Aesthetic scoring started in the background.'), 'info');
        }
        await pollAestheticProgress();
    }
}

