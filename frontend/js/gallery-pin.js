/**
 * Gallery pin: "show only these pictures" (a box drawn on the Style Map, what
 * the assistant picked, new pictures, the closest to a description). The ids
 * are stored server side as a hidden collection (POST /api/collections/pinned),
 * and the Gallery opens it with its ordinary collection filter, so counts,
 * paging, select-all and every bulk action see exactly those pictures.
 *
 * A set is shown whole: the search and the filters that were on are put aside.
 * A set that answers a search (described, words) is left by the next search.
 * A banner above the grid says what it is ("N from the Style Map"), and its x
 * brings back what the Gallery showed before: search, filters, order and select
 * mode, or the set this one was made from. A set the server no longer has
 * (pruned or deleted) is announced as such instead of quietly showing the whole
 * Gallery.
 *
 * The set is saved with the filters of its library (saveFilterState), so it is
 * there again after a reload and after a look at another library.
 */
(function initGalleryPin(global) {
    'use strict';

    /** Where the version before kept the open set. */
    const OLD_STORAGE_KEY = 'sd-image-sorter-gallery-pin';
    /** The banner's words, by where the set came from. */
    const TITLES = {
        stylemap: ['galleryPin.title', '{n} from the Style Map'],
        similar: ['galleryPin.titleSimilar', '{n} from Find Similar'],
        assistant: ['galleryPin.titleAssistant', '{n} picked by the assistant'],
        varied: ['galleryPin.titleVaried', '{n} picked for variety'],
        rejected: ['galleryPin.titleRejected', '{n} you rejected'],
        wander: ['galleryPin.titleWander', '{n} seen while wandering'],
        new: ['galleryPin.titleNew', '{n} new pictures'],
        described: ['galleryPin.titleDescribedAs', '{n} closest to “{words}”'],
        words: ['galleryPin.titleWords', '{n} for “{words}”'],
    };
    /** Made from what the Gallery shows: inside a set, closing one of these goes back to that set. */
    const MADE_IN_GALLERY = ['varied', 'described', 'words'];
    /** What a search found: the next search starts where that one did, not inside its answer. */
    const ANSWERS = ['described', 'words'];
    /** Longer searches are cut in the banner. */
    const WORDS_SHOWN = 60;

    const app = () => global.App;
    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );

    /**
     * The open set, null when there is none: the `id` of its collection, how many
     * pictures it has (`count`), its `source` (a key of TITLES), the `words` that
     * were searched for, `ranked` when it has an order of its own, `gone` when the
     * server does not have it any more, and `previous`: what the Gallery showed
     * before (whatIsShown).
     */
    let set = null;

    const knownSource = (source) => (TITLES[source] ? source : 'stylemap');
    const shownCollection = () => Number(app().AppState.filters.collectionId);

    function titleOfSet() {
        if (set.gone) return tr('galleryPin.gone', 'This set of pictures is no longer available');
        const words = set.words.length > WORDS_SHOWN ? `${set.words.slice(0, WORDS_SHOWN)}…` : set.words;
        const n = set.count.toLocaleString();
        // A set saved by an earlier version does not know its words.
        if (set.source === 'described' && !words) return tr('galleryPin.titleDescribed', '{n} closest to your description', { n });
        return tr(...TITLES[set.source], { n, words });
    }

    /** The banner, and "Closest first" among the orders while a ranked set is open. */
    function render() {
        const banner = document.getElementById('gallery-pin-banner');
        banner.hidden = !set;
        banner.classList.toggle('is-gone', Boolean(set?.gone));
        document.getElementById('gallery-pin-banner-title').textContent = set ? titleOfSet() : '';
        document.querySelector('#gallery-sort option[value="set_order"]').hidden = !set?.ranked;
    }

    /** Everything that makes up what the Gallery shows now, the open set included. */
    function whatIsShown() {
        const { filters, selectionMode } = app().AppState;
        return {
            filters: app().cloneFilterState(filters),
            box: global.GalleryToolbar.boxState(),
            selecting: selectionMode,
            pin: state(),
        };
    }

    /** Show `filters` and nothing else, on the page wherever they are repeated. `keepText`: somebody is writing in the search box. */
    function show({ filters, box = null, pin = null, keepText = false }) {
        const api = app();
        set = pin;
        api.setFilters(filters);
        global.GalleryToolbar.restoreBox(box, { keepText });
        api.updateFilterSummary();
        api.syncGenTabsWithFilters();
        api.updateSortReverseButton();
        global.renderActiveTagFilters();
        if (global.FolderTreeUI.isScoped() || filters.folder) global.FolderTreeUI.refresh();
        if (global.CollectionsUI.isBrowsing() || filters.collectionId) global.CollectionsUI.notifyChanged();
        render();
    }

    /**
     * Where closing a new set leads. One box after the other drawn on the Style
     * Map: each takes the place of the last, so that one x is enough.
     */
    function whatWasBefore(source) {
        const open = state();
        const takesItsPlace = open?.source === source && !MADE_IN_GALLERY.includes(source);
        return takesItsPlace ? open.previous : whatIsShown();
    }

    /** The order the person chose: that of a ranked set is its own, so the view before it knows. */
    function chosenOrder({ filters, pin }) {
        if (filters.sortBy !== 'set_order') return filters.sortBy;
        return pin ? chosenOrder(pin.previous) : 'newest';
    }

    /**
     * Store `ids` as a pinned set and open the Gallery on it, everything selected.
     * `sortBy: 'set_order'` keeps the order of the ids (the closest first);
     * `words` are the ones that were searched for (those in the box, when not given).
     * Resolves false when nothing could be opened, and says why.
     */
    async function open(ids, { source: from, sortBy, words = global.GalleryToolbar.boxState().text } = {}) {
        const api = app();
        const source = knownSource(from);
        if (!ids?.length) return false;
        let made;
        try {
            made = await api.API.post('/api/collections/pinned', { image_ids: ids });
        } catch (error) {
            api.showToast(global.formatUserError(error, tr('galleryPin.failed', 'These pictures could not be opened in the Gallery')), 'error');
            return false;
        }
        if (!made?.count) {
            api.showToast(tr('galleryPin.empty', 'None of these pictures are in the Gallery any more'), 'info');
            return false;
        }
        const previous = whatWasBefore(source);
        const id = Number(made.collection_id);
        show({
            filters: { ...api.createDefaultFilterState(), sortBy: sortBy || chosenOrder(previous), collectionId: id },
            pin: {
                id,
                count: Number(made.count),
                source,
                words,
                ranked: sortBy === 'set_order',
                gone: false,
                previous,
            },
        });
        api.markGalleryNeedsRefresh();
        api.switchView('gallery');
        api.selectAllFilteredResults();
        return true;
    }

    /**
     * A selection token for `ids`: they are stored as a pinned set and the
     * token names it (the same tokens "select all matching" makes), so a tool
     * that accepts a token reads the ids server side in chunks instead of
     * receiving tens of thousands of ids in one call. The set is a "token"
     * set (kept 30 days, not pruned by Gallery views: the tool pages through
     * it lazily). null when nothing could be stored.
     */
    async function tokenFor(ids) {
        const api = app();
        if (!ids?.length) return null;
        const made = await api.API.post('/api/collections/pinned', { image_ids: ids, purpose: 'token' });
        if (!made?.count) return null;
        const created = await api.API.createSelectionToken({ collectionId: made.collection_id, sortBy: 'newest' });
        if (!created?.selection_token) return null;
        return { selectionToken: created.selection_token, total: made.count, exactTotal: true, filterKey: null, visibleImageIds: [] };
    }

    /** What the Gallery showed before the set stands in the filters again; its pictures are not read yet. */
    function leave(keepText = false) {
        const api = app();
        const { previous } = set;
        show({ ...previous, keepText });
        api.clearSelectedIds({ scope: 'visible' });
        if (!previous.selecting && api.AppState.selectionMode) api.setSelectionMode(false);
        api.updateSelectionUI();
        api.emitSelectionStateChanged();
        return previous;
    }

    /** The x: what the Gallery showed before the set comes back. */
    function close() {
        if (!set) return;
        const { words } = leave();
        if (words) global.GalleryToolbar.search(words);
        else app().loadImages();
    }

    /** The next search is being entered. */
    function leaveAnswer() {
        while (ANSWERS.includes(state()?.source)) leave(true);
    }

    /** Another collection was opened, or all filters were cleared: the set is not what the Gallery shows. */
    function dropIfReplaced() {
        if (!set || shownCollection() === set.id) return;
        const { ranked, previous } = set;
        set = null;
        if (ranked && app().AppState.filters.sortBy === 'set_order') {
            app().updateFilters((filters) => { filters.sortBy = chosenOrder(previous); });
            app().updateSortReverseButton();
            global.saveFilterState();
        }
        render();
    }

    /** Whether the server still has the open set, and how many pictures are in it. */
    async function verify() {
        const asked = set;
        if (!asked) return;
        let found;
        try {
            found = await app().API.get(`/api/collections/pinned/${asked.id}`);
        } catch (_error) {
            return; // no answer: the banner stays as it is
        }
        if (set !== asked) return;
        set = found?.exists ? { ...asked, count: Number(found.count) || 0 } : { ...asked, gone: true };
        global.saveFilterState();
        render();
    }

    /** The open set as it is saved with the filters. */
    function state() {
        return set && shownCollection() === set.id ? set : null;
    }

    /** The set that was saved with the filters that are on now. */
    function restore(saved) {
        set = saved && Number(saved.id) === shownCollection() ? { ...saved, source: knownSource(saved.source) } : null;
        render();
    }

    /** The set as the version before kept it: apart from the filters, and of what was shown before only the words. */
    function keptByOldVersion() {
        const kept = JSON.parse(localStorage.getItem(OLD_STORAGE_KEY) || 'null');
        localStorage.removeItem(OLD_STORAGE_KEY);
        if (!kept) return null;
        const { collectionId = null, typed = '', selecting = false } = kept.previous || {};
        return {
            id: Number(kept.id),
            count: Number(kept.count) || 0,
            source: kept.source,
            words: typed,
            ranked: app().AppState.filters.sortBy === 'set_order',
            gone: false,
            previous: { filters: { ...app().createDefaultFilterState(), collectionId }, words: typed, selecting },
        };
    }

    /** The banner's title while the Gallery shows the set `id`, '' otherwise. */
    function titleOf(id) {
        return set?.id === Number(id) ? titleOfSet() : '';
    }

    // Before anything saves the filters again, which would save them without their set.
    restore(global.loadSavedFilterState()?.pin || keptByOldVersion());
    document.getElementById('gallery-pin-banner-clear').addEventListener('click', close);
    global.addEventListener('gallery-filters-changed', dropIfReplaced);
    // A set that is on screen but loads nothing may have been removed meanwhile.
    global.addEventListener('gallery-images-loaded', ({ detail }) => {
        if (set && !set.gone && !detail?.appendMode && Number(app().AppState.pagination.total) === 0) verify();
    });
    document.addEventListener('languageChanged', render);
    global.addEventListener('load', verify, { once: true });

    global.GalleryPin = Object.freeze({ open, tokenFor, titleOf, state, restore, leaveAnswer });
}(window));
