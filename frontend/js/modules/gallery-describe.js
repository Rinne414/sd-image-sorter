/**
 * "Search by meaning instead": when the Gallery's word search finds nothing.
 *
 * The search box looks for words in the prompt, tags, file name and model.
 * A description such as "girl reading under a tree" often has no such words
 * in any prompt, and until now the way out was another page (Find Similar >
 * describe). The empty Gallery now offers it in place: the same words go to
 * the picture-meaning search, and the closest pictures open in the Gallery as
 * one set, where they can be selected and acted on like any other.
 *
 * POST /api/similarity/search-text does the ranking. With the model that looks
 * at the pictures it also says how many of them it has not seen yet
 * (`waiting`) and goes on with those by itself; without it, it needs the
 * similarity index and its text model, and says so when either is missing.
 */
(function initGalleryDescribe(global) {
    'use strict';

    /**
     * How many of the closest pictures to bring back: the same first page that
     * "Search by meaning" shows on Find Similar, so the two agree. They come
     * closest first (sort_by=set_order).
     */
    const CLOSEST = 100;
    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );
    const app = () => global.App || null;

    /** The free words of the Gallery's search, without key:value parts. */
    function wordsInSearch() {
        const raw = String(app()?.AppState?.filters?.search || '').trim();
        if (!raw) return '';
        const parsed = global.GalleryToolbar?.parseQuery?.(raw);
        const free = Array.isArray(parsed?.freeText) ? parsed.freeText.join(' ').trim() : raw;
        return free;
    }

    /** Find the pictures closest in meaning to `words` and open them in the Gallery. */
    async function run(words) {
        const api = app();
        const query = String(words || '').trim();
        if (!api || !query) return false;
        // The answer can take long (a model to download first): whoever has searched for something else by then does not want it.
        const asked = wordsInSearch();
        const isStillWanted = () => wordsInSearch() === asked;
        let result;
        try {
            result = await api.API.post('/api/similarity/search-text', {
                query, limit: CLOSEST, offset: 0, threshold: 0, scope: 'library',
            });
        } catch (error) {
            api.showToast?.(error?.message || String(error), 'error');
            return false;
        }
        // The English-only text model cannot read Chinese (or other non-Latin) words:
        // its answer would not be about the description. Offer the multilingual
        // model, as Find Similar does, and search again once it is there.
        if (result?.needs_multilingual) {
            const megabytes = Number(result.multilingual_download_mb || 0);
            const outcome = await global.ensureFeatureModel?.('clip-multilingual', {
                label: tr('similar.languageModelName', 'Multilingual text search'),
                sizeHint: `${megabytes} MB`,
                // The link says "search by meaning", not "download": say the size and ask first.
                confirmBytes: megabytes * 1024 * 1024,
            });
            if (!isStillWanted()) return false;
            if (outcome?.ok) return run(query);
            api.showToast?.(tr('describe.needsMultilingual', 'The installed text model reads English only, so it cannot search for "{words}". Describe it in English, or get the multilingual model on the Similar page.', { words: query }), 'info');
            return false;
        }
        if (!isStillWanted()) return false;
        const ids = (Array.isArray(result?.results) ? result.results : []).map((row) => Number(row.id)).filter(Boolean);
        // Only the model that looks at the pictures says how many it still has to see.
        const isLooking = result?.waiting !== undefined;
        if (!ids.length && isLooking) {
            api.showToast?.(tr('describe.noneYet', 'The program has only just begun to look at the pictures. Search again in a moment.'), 'info');
            return false;
        }
        if (!ids.length) {
            api.showToast?.(
                tr('describe.none', 'The similarity index has no picture to compare with "{words}". Build it on the Similar page first.', { words: query }),
                'info',
                {
                    duration: 12000,
                    actionLabel: tr('describe.openSimilar', 'Open the Similar page'),
                    onAction: () => api.switchView?.('similar'),
                },
            );
            return false;
        }
        const shown = await global.GalleryPin.open(ids, { source: 'described', sortBy: 'set_order', words: query });
        if (shown) {
            const missing = isLooking ? Number(result.waiting) || 0 : await notIndexed(api);
            if (missing > 0 && isLooking) {
                api.showToast?.(tr('describe.shownWaiting', 'The {n} pictures closest in meaning to "{words}". {missing} pictures have not been looked at yet; the program goes on with them by itself.', { n: ids.length, words: query, missing }), 'info');
            } else if (missing > 0) {
                // The search only looked at pictures in the similarity index: say how many it did not see.
                api.showToast?.(
                    tr('describe.shownPartly', 'The {n} pictures closest in meaning to "{words}". Not looked at: {missing} pictures that are not in the similarity index yet.', { n: ids.length, words: query, missing }),
                    'info',
                    {
                        duration: 12000,
                        actionLabel: tr('describe.indexNow', 'Index them now'),
                        onAction: () => indexTheRest(api),
                    },
                );
            } else {
                api.showToast?.(tr('describe.shown', 'The {n} pictures closest in meaning to "{words}". The closest come first.', { n: ids.length, words: query }), 'info');
            }
        }
        return shown;
    }

    /** How many readable pictures of this library the similarity index does not hold (0 when that cannot be read). */
    async function notIndexed(api) {
        try {
            const stats = await api.API.get('/api/similarity/stats');
            return Math.max(0, Number(stats?.pending_count) || 0);
        } catch (_error) {
            return 0;
        }
    }

    /** Start indexing every picture that has no entry yet; it runs in the background. */
    async function indexTheRest(api) {
        try {
            const started = await api.API.post('/api/similarity/embed', {});
            api.showToast?.(
                started?.status === 'already_running'
                    ? tr('describe.indexRunning', 'The index is already being built. Search again when it is done.')
                    : tr('describe.indexStarted', 'Indexing started in the background. Search again when it is done; the Similar page shows how far it is.'),
                'info',
                {
                    duration: 10000,
                    actionLabel: tr('describe.openSimilar', 'Open the Similar page'),
                    onAction: () => api.switchView?.('similar'),
                },
            );
        } catch (error) {
            api.showToast?.(error?.message || String(error), 'error');
        }
    }

    /** Runs the search from a button, which says so while it takes: `label` is the part of it that holds the words. */
    async function runFrom(button, label, words) {
        const said = label.textContent;
        const busy = tr('describe.busy', 'Searching by meaning…');
        button.disabled = true;
        label.textContent = busy;
        try {
            await run(words);
        } finally {
            button.disabled = false;
            // Unless something else was written there meanwhile (another language, another search).
            if (label.textContent === busy) label.textContent = said;
        }
    }

    /** Called when the "no matches" card is drawn: offer the button when there are words to describe with. */
    function syncEmptyState() {
        const button = document.getElementById('empty-state-describe-btn');
        if (!button) return;
        const words = wordsInSearch();
        const offer = Boolean(words) && app()?.AppState?.filters?.collectionId == null;
        button.hidden = !offer;
        if (offer) {
            button.querySelector('span').textContent = tr('describe.button', 'Search by meaning instead: "{words}"', { words });
            button.dataset.words = words;
        }
    }

    function wire() {
        const button = document.getElementById('empty-state-describe-btn');
        if (!button) return;
        button.addEventListener('click', () => runFrom(button, button.querySelector('span'), button.dataset.words || wordsInSearch()));
        document.addEventListener('languageChanged', syncEmptyState);
    }

    global.GalleryDescribe = Object.freeze({ run, runFrom, syncEmptyState });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
})(window);
