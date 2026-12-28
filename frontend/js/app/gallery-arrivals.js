/**
 * app/gallery-arrivals.js — new pictures that come into the library on their own.
 *
 * A watched folder, the browser extension and quick collect add pictures while
 * somebody looks through the gallery. Loading the list again for each of them
 * moved everything under the reader's eyes, and further down it threw them to
 * another place. So the list stands still while it is read (scrolled down, or
 * with pictures selected), and a button above it says how many new pictures
 * wait. They come in with that button, or by themselves back at the top.
 *
 * Classic script: shares the global lexical environment of the app/ files.
 */
(function () {
    'use strict';

    /** Closer to the top than this, the reader sees the newest pictures. */
    const TOP_PX = 80;

    let isWaiting = false;
    let waiting = null;
    let lastCount = 0;
    let isLooking = false;

    function scrollTop() {
        const box = window.Gallery?._getScrollContainer?.();
        if (!box || window.Gallery._isViewportScrollContainer(box)) return window.scrollY;
        return box.scrollTop;
    }

    const isBelowTheTop = () => scrollTop() > TOP_PX || Boolean(window.GalleryComfort?.isComingBack?.());

    const isScrolled = () => AppState.currentView === 'gallery' && AppState.images.length > 0 && isBelowTheTop();

    /** The same pictures, left further down: GalleryComfort goes back there, so every page that was loaded is needed. */
    const comesBackToItsPlace = () => AppState.images.length > 0
        && getGalleryResultsKey() === _shownGalleryResultsKey
        && Boolean(window.GalleryComfort?.hasKeptPlace?.());

    /** A new list would move what the person looks at or is about to click. Random order has no top: every load is another one. */
    function isRead() {
        if (AppState.currentView !== 'gallery' || AppState.images.length === 0) return false;
        return isBelowTheTop() || AppState.filters.sortBy === 'random' || getSelectedGalleryCount() > 0;
    }

    const isNewestFirst = () => AppState.filters.sortBy === 'newest';

    function draw() {
        const row = $('#gallery-arrivals');
        const button = $('#btn-gallery-arrivals');
        if (!row || !button) return;
        const isShown = isWaiting && waiting !== 0;
        row.hidden = !isShown;
        if (!isShown) return;
        const name = isNewestFirst() ? 'arrivalsShow' : 'arrivalsAdd';
        button.querySelector('span').textContent = waiting === null
            ? appT(`gallery.${name}Some`, 'Show the new images')
            : appT(`gallery.${name}`, 'Show {count} new images', { count: waiting });
        button.title = appT('gallery.arrivalsWhy', 'The list stays as it is while you look through it. New images also appear when you scroll back to the top.');
    }

    /** Only pictures this list would show count; without an answer the button stands without a number. */
    async function count() {
        const mine = ++lastCount;
        const before = Number(AppState.pagination.total);
        let now = NaN;
        try {
            now = Number((await API.countImages(AppState.filters))?.count);
        } catch (error) {
            Logger.warn('The new pictures could not be counted', error);
        }
        if (mine !== lastCount || !isWaiting) return;
        waiting = before >= 0 && Number.isFinite(now) ? Math.max(0, now - before) : null;
        draw();
    }

    /** True: the list is being read, so the new pictures wait. */
    function hold() {
        if (!isRead()) return false;
        if (!isWaiting) waiting = 0;
        isWaiting = true;
        // Away from the gallery and back, they are simply there.
        AppState.galleryNeedsRefresh = true;
        void count();
        return true;
    }

    function letGo() {
        if (!isWaiting) return;
        isWaiting = false;
        waiting = null;
        lastCount += 1;
        draw();
    }

    function show() {
        const goesToTop = isNewestFirst() || AppState.filters.sortBy === 'random';
        letGo();
        if (!goesToTop) {
            loadImages(false, { keepPosition: true, suppressAutoLoadMore: true });
            return;
        }
        resetViewScrollPosition();
        loadImages(false, { silent: true, preserveExisting: true, coalesce: true, suppressAutoLoadMore: true });
    }

    function lookAgain() {
        if (!isWaiting || isLooking) return;
        isLooking = true;
        requestAnimationFrame(() => {
            isLooking = false;
            if (isWaiting && AppState.currentView === 'gallery' && !isRead()) show();
        });
    }

    document.addEventListener('scroll', lookAgain, { capture: true, passive: true });
    window.addEventListener('selection-state-changed', lookAgain);
    window.addEventListener('gallery-images-loaded', (event) => {
        if (!isWaiting || event.detail?.appendMode) return;
        AppState.galleryNeedsRefresh = false;
        letGo();
    });
    window.addEventListener('library-workspace-changed', letGo);
    document.addEventListener('languageChanged', draw);
    document.addEventListener('DOMContentLoaded', () => $('#btn-gallery-arrivals')?.addEventListener('click', show));

    window.GalleryArrivals = { hold, isScrolled, comesBackToItsPlace };
})();
