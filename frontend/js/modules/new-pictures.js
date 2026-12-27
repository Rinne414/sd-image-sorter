/**
 * New pictures: only what was made since the last cull.
 *
 * The most frequent job after a generation session is "go through the new
 * ones". This remembers, per library, the time of the newest picture the user
 * has dealt with; "New pictures" then opens the Gallery on exactly the
 * pictures made after it and offers the two ways to deal with them: Keep /
 * Reject (Manual Sort over this set) or "Mark all as seen".
 *
 * The marker is kept by the program (one per library), so the browser and the
 * desktop program agree. It moves only when the user finishes that cull or
 * marks the set as seen, never just by looking. The first time there is no marker, so the
 * last seven days count as new.
 *
 * GET /api/new-pictures gives the ids and the next marker
 * (routers/images_parts/new_pictures.py). The marker is the server's own
 * time string, passed back unchanged.
 */
(function initNewPictures(global) {
    'use strict';

    const STORAGE_KEY = 'sd-new-pictures-marker-v1';
    const FIRST_TIME_DAYS = 7;
    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );
    const app = () => global.App || null;
    const libraryId = () => global.LibraryWorkspace?.getCurrentLibraryId?.() || 'main';

    /** What open() showed and not yet dealt with: { library, time, previous }. */
    let pending = null;

    /**
     * The marker is the program's now (PATCH /api/new-pictures/marker), so the
     * browser and the desktop program agree. A marker an earlier version kept in
     * this browser is handed over once, then forgotten here.
     */
    async function handOverBrowserMarker(library) {
        let kept = null;
        try {
            kept = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')?.[library] || null;
        } catch (_error) {
            kept = null;
        }
        if (!kept) return;
        await setMarker(kept, library);
        try {
            const all = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            delete all[library];
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
        } catch (_error) { /* the hand-over is done; the old copy is only tidied away */ }
    }

    /** The marker of the library the pictures were of, also when another one is open by now. */
    async function setMarker(time, library) {
        const answer = await (global.__sdNativeFetch || global.fetch)('/api/new-pictures/marker', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-SD-Library-Id': library },
            body: JSON.stringify({ marker: time || null }),
        });
        if (answer.ok) return;
        const body = await answer.json().catch(() => ({}));
        throw new Error(global.apiErrorText(body, `HTTP ${answer.status}`));
    }

    /** "2026-11-09 14:30": exact, and the same in both languages. */
    const minute = (time) => String(time || '').slice(0, 16);

    /** Ask the server what is new for the open library. */
    async function look() {
        const library = libraryId();
        let data = await app().API.get(`/api/new-pictures?default_days=${FIRST_TIME_DAYS}`);
        if (!data.remembered) {
            await handOverBrowserMarker(library);
            data = await app().API.get(`/api/new-pictures?default_days=${FIRST_TIME_DAYS}`);
        }
        return { ...data, library, remembered: data.remembered ? data.after : null };
    }

    function sinceText(found) {
        return found.remembered
            ? tr('newPictures.sinceCull', 'since {when}', { when: minute(found.after) })
            : tr('newPictures.sinceDays', 'from the last week', { days: FIRST_TIME_DAYS });
    }

    /** The Home tile's live line. */
    async function refreshTile() {
        const line = document.getElementById('entry-mission-new-count');
        if (!line || !app()?.API) return;
        const question = global.LibraryWorkspace.ask('new-pictures-tile');
        try {
            const found = await look();
            if (!question.isLast()) return;
            line.textContent = found.count
                ? tr('newPictures.tileCount', '{n} to go through, {since}', { n: found.count, since: sinceText(found) })
                : tr('newPictures.tileNone', 'Nothing new {since}', { since: sinceText(found) });
        } catch (_error) {
            // The tile still works without its number; the action reports a failure itself.
            if (question.isLast()) line.textContent = '';
        }
    }

    async function markSeen({ quiet = false } = {}) {
        if (!pending || !pending.time) return false;
        const done = pending;
        pending = null;
        try {
            await setMarker(done.time, done.library);
        } catch (error) {
            pending = done;
            app()?.showToast?.(error?.message || String(error), 'error');
            return false;
        }
        refreshTile();
        if (!quiet) {
            app()?.showToast?.(
                tr('newPictures.marked', 'Marked as seen. Next time only pictures made after {when} count as new.', { when: minute(done.time) }),
                'success',
                {
                    actionLabel: tr('common.undo', 'Undo'),
                    onAction: async () => {
                        await setMarker(done.previous, done.library);
                        pending = done;
                        refreshTile();
                    },
                },
            );
        }
        return true;
    }

    /** True when the library has a folder that is not watched (or the list could not be read: say nothing extra). */
    async function hasUnwatchedFolder() {
        try {
            const listed = await app().API.get('/api/library-roots');
            const roots = Array.isArray(listed?.roots) ? listed.roots : [];
            return roots.some((root) => Number(root.enabled) !== 0 && Number(root.watch) !== 1);
        } catch (_error) {
            return false;
        }
    }

    /** Manual Sort, Keep / Reject, over the set the Gallery is showing. */
    function cull() {
        const api = app();
        if (!api) return;
        api.switchView?.('sorting');
        global._switchSortingSub?.('manual');
        global.setManualSortSelectedMode?.('cull');
        global.syncManualSortFiltersFromGallery?.({ toastKey: null });
    }

    /** Open the Gallery on the new pictures. Resolves false when there are none. */
    async function open() {
        const api = app();
        if (!api) return false;
        const question = global.LibraryWorkspace.ask('new-pictures');
        const page = () => `${api.AppState.currentView} ${document.documentElement.dataset.shellPage || ''}`;
        const asked = page();
        // Whoever went to another page or library meanwhile is not fetched back.
        const isWanted = () => question.isLast() && page() === asked;
        let found;
        try {
            found = await look();
        } catch (error) {
            api.showToast?.(error?.message || String(error), 'error');
            return false;
        }
        if (!isWanted()) return false;
        if (!found.count) {
            // Pictures made since may simply not have been read in yet: a folder
            // that is not watched is only looked at from time to time.
            const unwatched = await hasUnwatchedFolder();
            api.showToast?.(
                unwatched
                    ? tr('newPictures.noneUnwatched', 'Nothing new {since}. Your folders are only checked now and then: switch on "Watch for new pictures" to see them as they are made.', { since: sinceText(found) })
                    : tr('newPictures.none', 'Nothing new {since}.', { since: sinceText(found) }),
                'info',
                global.LibraryRootsUI?.open ? {
                    duration: unwatched ? 12000 : undefined,
                    actionLabel: unwatched
                        ? tr('newPictures.openFolders', 'Open the folder list')
                        : tr('newPictures.checkFolders', 'Check the folders'),
                    onAction: () => global.LibraryRootsUI.open(),
                } : {},
            );
            return false;
        }
        const shown = await global.GalleryPin?.open?.(found.ids, { source: 'new' });
        if (!shown) return false;
        pending = { library: found.library, time: found.newest_time, previous: found.remembered };
        api.showPipelineNextStep?.({
            icon: 'i-images',
            title: tr('newPictures.title', '{n} new pictures {since}. What next?', { n: found.count, since: sinceText(found) }),
            actions: [
                { icon: '#i-keyboard', label: tr('newPictures.cull', 'Keep / Reject them'), action: cull },
                { icon: '#i-check', label: tr('newPictures.markSeen', 'Mark all as seen'), action: () => markSeen() },
            ],
        });
        return true;
    }

    /** Manual Sort calls this when a Keep / Reject session ends: the set it came from is dealt with. */
    function noteCullFinished() {
        // The cull's own finish line and toast already speak; a third message only
        // competed with them. The Home tile shows the new count.
        if (pending) markSeen({ quiet: true });
    }

    function wire() {
        document.addEventListener('languageChanged', refreshTile);
        global.addEventListener('load', refreshTile, { once: true });
    }

    global.NewPictures = Object.freeze({ open, markSeen, noteCullFinished, refreshTile });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
})(window);
