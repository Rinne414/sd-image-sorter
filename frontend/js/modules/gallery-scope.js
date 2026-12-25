/**
 * What the Gallery shows, for a page that takes its pictures from there.
 *
 * The filters alone say it for most searches. For one in everyday words they
 * find little or nothing: the pictures that match every word come from
 * gallery-closest.js. Such a search is handed over as a set of its pictures,
 * under the words it was made with; the other filters go along unchanged.
 *
 * Classic script: window.GalleryScope. Used when a page takes the filters over,
 * after app/selection.js and modules/gallery-closest.js are there.
 */
(function () {
    'use strict';

    const NAMES_KEY = 'sd-gallery-scope-names';
    /** Sets whose words are remembered: a page keeps the one it took last. */
    const NAMES_KEPT = 20;

    function names() {
        try {
            const kept = JSON.parse(localStorage.getItem(NAMES_KEY) || '[]');
            return Array.isArray(kept) ? kept : [];
        } catch (_error) {
            return [];
        }
    }

    function remember(id, words, count) {
        try {
            localStorage.setItem(NAMES_KEY, JSON.stringify([{ id, words, count }, ...names()].slice(0, NAMES_KEPT)));
        } catch (_error) {
            // Storage blocked or full: the set is called "a set of pictures".
        }
    }

    /** "63 for “girl with an umbrella”", '' for a set that was not made here. */
    function nameOf(id) {
        const found = names().find((each) => Number(each.id) === Number(id));
        return found ? window.I18n.t('galleryPin.titleWords', { n: Number(found.count).toLocaleString(), words: found.words }) : '';
    }

    /** The set made last: a tool asks again for every preview. */
    let last = { key: '', made: null };

    async function setOf(ids, words) {
        const key = JSON.stringify(ids);
        if (last.key === key) return last.made;
        const made = await window.App.API.post('/api/collections/pinned', { image_ids: ids, purpose: 'token' });
        if (!made?.count) return null;
        const set = { id: Number(made.collection_id), count: Number(made.count) };
        remember(set.id, words, set.count);
        last = { key, made: set };
        return set;
    }

    /**
     * The Gallery's filters with the search as a set of its pictures; null when
     * the filters alone say which pictures it shows, or when it shows others by now.
     * @returns {Promise<{ filters: object, count: number }|null>}
     */
    async function withClosest() {
        const matches = await everyWordMatches();
        if (!matches || matches.isOver) return null;
        const { AppState, cloneFilterState } = window.App;
        const filters = cloneFilterState(AppState.filters);
        const set = await setOf(matches.ids, window.GalleryToolbar.boxState().text || filters.search);
        return set && { filters: { ...filters, search: '', collectionId: set.id }, count: set.count };
    }

    /** The Gallery's filters, ready for another page. */
    async function filters() {
        return (await withClosest())?.filters || window.App.cloneFilterState(window.App.AppState.filters);
    }

    /**
     * A page took the filters over at once; the set follows when it is made.
     * `now()` gives the page's filters as text, `use(filters)` puts others there.
     * Nothing happens when the page has other filters by then.
     * @returns {Promise<{ gallery: string, saved: string }|null>} what was taken, and as what
     */
    async function follow({ now, use }) {
        const gallery = now();
        try {
            const better = await withClosest();
            if (!better || now() !== gallery) return null;
            use(better.filters);
            return { gallery, saved: now() };
        } catch (error) {
            window.App.showToast?.(window.formatUserError(error, window.I18n.t('galleryPin.failed')), 'error');
            return null;
        }
    }

    /** Whether a page still has what it took: `taken` is the answer of `follow`. */
    const isTaken = (taken, gallery, saved) => Boolean(taken) && taken.gallery === gallery && taken.saved === saved;

    window.GalleryScope = Object.freeze({ withClosest, filters, follow, isTaken, nameOf });
})();
