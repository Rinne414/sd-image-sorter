/**
 * gallery/thumb-retry.js - a picture that did not come is asked for again before anybody is told that it is gone.
 *
 * In the gallery: a file that is just being moved is for a moment neither at
 * its old place nor known at its new one: the tile stayed broken until the
 * whole move was over. It stays plain while it waits, never the browser's
 * broken picture, and says so when none came.
 *
 * Everywhere else: "no answer" (the network of the computer changed, it ran out
 * of connections) is not "no picture". The page's own words for a picture that
 * is gone wait until the program has said so.
 *
 * Classic script with no dependencies but the page's words; it installs itself.
 */
(function () {
    'use strict';

    const AGAIN_AFTER_MS = [2000, 8000, 30000];
    const UNANSWERED_AGAIN_AFTER_MS = [300, 1500, 5000];
    const THUMBNAIL = '/api/image-thumbnail/';

    /** A plain tile, with words once nothing more is tried. */
    function plain(words = '') {
        const text = words
            ? `<text fill="#8b8b93" font-family="sans-serif" font-size="14" x="100" y="104" text-anchor="middle">${window.escapeHtml(words)}</text>`
            : '';
        return `data:image/svg+xml,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect fill="#232326" width="200" height="200"/>${text}</svg>`
        )}`;
    }

    const wanted = new WeakMap(); // tile picture -> { src, tries }
    const settled = new WeakMap(); // any other picture -> the address that was asked about; its next error is the truth

    /** Whether the program has this picture; it is asked until it answers, or for the last time. */
    async function isThere(src) {
        for (const pause of [0, ...UNANSWERED_AGAIN_AFTER_MS]) {
            await new Promise((resolve) => { window.setTimeout(resolve, pause); });
            try {
                return (await fetch(src)).ok;
            } catch (_noAnswer) { /* asked again after the next pause */ }
        }
        return false;
    }

    async function lookAgain(img, src) {
        const isHere = await isThere(src);
        // It shows another picture by now.
        if (img.getAttribute('src') !== src) return;
        settled.set(img, src);
        if (isHere) img.src = src;
        else img.dispatchEvent(new Event('error'));
    }

    function onError(event) {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const src = img.getAttribute('src') || '';
        if (img.closest('#gallery-grid')) tileAgain(img, src);
        else if (src.startsWith('/api/') && settled.get(img) !== src) {
            event.stopImmediatePropagation();
            void lookAgain(img, src);
        }
    }

    function tileAgain(img, src) {
        if (!src.includes(THUMBNAIL)) return;
        const before = wanted.get(img);
        const tries = before?.src === src ? before.tries : 0;
        wanted.set(img, { src, tries: tries + 1 });
        const wait = AGAIN_AFTER_MS[tries];
        const isOver = wait === undefined;
        const shown = plain(isOver ? window.I18n.t('gallery.thumbMissing') : '');
        img.src = shown;
        if (isOver) return;
        window.setTimeout(() => {
            // The tile may belong to another picture by now, or be gone.
            if (img.isConnected && img.getAttribute('src') === shown) img.src = src;
        }, wait);
    }

    // The error of a picture does not bubble.
    document.addEventListener('error', onError, true);
})();
