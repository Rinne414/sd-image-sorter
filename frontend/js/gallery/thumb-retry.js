/**
 * gallery/thumb-retry.js - a tile whose thumbnail did not come asks again, and never shows the browser's broken picture.
 *
 * A file that is just being moved is for a moment neither at its old place nor
 * known at its new one: the tile stayed broken until the whole move was over.
 * It stays plain while it waits, and says so when none came: the file may be gone, or the program does not answer.
 *
 * Classic script with no dependencies but the page's words; it installs itself.
 */
(function () {
    'use strict';

    const AGAIN_AFTER_MS = [2000, 8000, 30000];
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

    function onError({ target: img }) {
        if (!(img instanceof HTMLImageElement) || !img.closest('#gallery-grid')) return;
        const src = img.getAttribute('src') || '';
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
