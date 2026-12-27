/**
 * modules/drawn-preview.js - a small picture the server draws while somebody changes the settings of it.
 *
 * It asks a moment after the last change, shows only the newest answer, and
 * writes the reason in the picture's place when there is none.
 *
 * Classic script: window.DrawnPreview. on(id) works on `#id` (hidden while there
 * is nothing to show) with `#id-image` and `#id-note` in it; it gives the function
 * that draws, and with it `refuse(reason)`.
 */
(function () {
    'use strict';

    const WAIT_MS = 250;
    const byId = (id) => document.getElementById(id);

    function on(id) {
        let timer = 0;
        let turn = 0;
        let shown = '';

        function put(src) {
            const image = byId(`${id}-image`);
            if (image.src.startsWith('blob:')) URL.revokeObjectURL(image.src);
            image.hidden = !src;
            if (src) image.src = src;
            else image.removeAttribute('src');
        }

        function say(text, isProblem = false) {
            const note = byId(`${id}-note`);
            note.textContent = text;
            note.classList.toggle('is-problem', isProblem);
        }

        async function show(load) {
            const mine = ++turn;
            try {
                const { src, note } = await load();
                if (mine !== turn) {
                    if (src.startsWith('blob:')) URL.revokeObjectURL(src);
                    return;
                }
                put(src);
                say(note);
            } catch (error) {
                if (mine !== turn) return;
                shown = '';
                put('');
                say(error.message, true);
            }
        }

        /** key: what the picture depends on, '' for no preview; load: () => Promise<{ src, note }>, throws the reason why there is none. */
        function draw(key, load) {
            byId(id).hidden = !key;
            if (key === shown) return;
            shown = key;
            clearTimeout(timer);
            turn += 1;
            if (key) {
                timer = setTimeout(show, WAIT_MS, load);
                return;
            }
            put('');
            say('');
        }

        /** The settings as they are cannot be drawn: the last picture stays, with the reason. */
        draw.refuse = (reason) => {
            clearTimeout(timer);
            turn += 1;
            shown = '';
            byId(id).hidden = false;
            say(reason, true);
        };
        return draw;
    }

    window.DrawnPreview = { on };
})();
