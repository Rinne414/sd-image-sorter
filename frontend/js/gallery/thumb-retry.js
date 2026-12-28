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
 * While the program is stopped nothing is called missing in either place: the
 * page says that it stopped, and the pictures are asked for when it is back.
 *
 * Classic script: needs the page's words and modules/server-watch.js; it installs itself.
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
    const looked = new WeakMap(); // any other picture -> { src, times } it was looked for, until it is shown
    const LOOKS = 2; // the second time as well it may be lost on its way; then its error is the truth

    const programIsBack = () => new Promise((resolve) => { document.addEventListener('server-watch:back', resolve, { once: true }); });

    /** Whether the program has this picture; it is asked until it answers, or for the last time. */
    async function isThere(img, src) {
        for (const pause of [0, ...UNANSWERED_AGAIN_AFTER_MS]) {
            await new Promise((resolve) => { window.setTimeout(resolve, pause); });
            if (!isStill(img, src)) return false;
            try {
                return (await fetch(src)).ok;
            } catch (_noAnswer) { /* asked again after the next pause */ }
            if (await window.ServerWatch.isAnswering()) continue;
            await programIsBack();
            return isThere(img, src);
        }
        return false;
    }

    /** It may show another picture by now. */
    const isStill = (img, src) => img.getAttribute('src') === src;

    async function lookAgain(img, src) {
        const isHere = await isThere(img, src);
        if (!isStill(img, src)) return;
        if (isHere) {
            img.addEventListener('load', () => looked.delete(img), { once: true });
            img.src = src;
        } else {
            looked.set(img, { src, times: LOOKS });
            img.dispatchEvent(new Event('error'));
        }
    }

    function isToBeLookedFor(img, src) {
        const before = looked.get(img);
        const times = before?.src === src ? before.times : 0;
        if (times === LOOKS) return false;
        looked.set(img, { src, times: times + 1 });
        return true;
    }

    function onError(event) {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const src = img.getAttribute('src') || '';
        if (img.closest('#gallery-grid')) tileAgain(img, src);
        else if (src.startsWith('/api/') && isToBeLookedFor(img, src)) {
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
        const shown = plain();
        img.src = shown;
        // The tile may belong to another picture by now, or be gone.
        const showAgain = () => { if (img.isConnected && isStill(img, shown) && wanted.get(img).src === src) img.src = src; };
        if (wait === undefined) void giveUp(img, src, shown, showAgain);
        else window.setTimeout(showAgain, wait);
    }

    /** Nothing more is tried; the words only when the program is there to be asked. */
    async function giveUp(img, src, shown, showAgain) {
        if (await window.ServerWatch.isAnswering()) {
            if (isStill(img, shown)) img.src = plain(window.I18n.t('gallery.thumbMissing'));
            return;
        }
        await programIsBack();
        if (wanted.get(img).src === src) wanted.set(img, { src, tries: 0 });
        showAgain();
    }

    // The error of a picture does not bubble.
    document.addEventListener('error', onError, true);
})();
