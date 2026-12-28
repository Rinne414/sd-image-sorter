/**
 * make-set/cover.js - step 2: every kept picture with its mosaic, fix the ones that need it.
 *
 * The areas come from the detector; the preview draws the same mosaic the
 * export writes (tile = 1/100 of the long side, at least 4 px: Pixiv's rule).
 *
 * Classic script: window.MakeSetCover.
 */
(function () {
    'use strict';

    const S = window.MakeSetState;
    const { el, button, picture, t, thumb, full } = window.MakeSetDom;
    const CARD_PIXELS = 900;
    const EDIT_PIXELS = 1800;
    const DRAG_PIXELS = 6;

    let editing = null;
    let shown = null; // the picture whose image is on the screen in the editor
    let undoEdit = () => {};
    let hooks = { render() {}, done() {} };

    const boxesOf = (id) => S.get().boxes[id];
    const hasFailed = (id) => S.get().failed.includes(id);
    const isOk = (id) => S.get().ok.includes(id);

    function words(id) {
        const boxes = boxesOf(id);
        if (!boxes) return t('detecting', 'Checking…');
        if (hasFailed(id) && !boxes.length) return t('detectFailed', 'Could not check: cover it yourself');
        return boxes.length ? t('covered', 'Covered areas: {n}', { n: boxes.length }) : t('nothingFound', 'Nothing found, have a look');
    }

    /** Nothing covered and nobody agreed yet: the one kind of card that must not be skimmed over. */
    const needsLook = (id) => Boolean(boxesOf(id)) && !boxesOf(id).length && !isOk(id);

    const load = (src) => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(t('unreadable', 'This picture could not be read')));
        image.src = src;
    });

    async function paint(canvas, id, limit) {
        const image = await load(full(id));
        const { naturalWidth: width, naturalHeight: height } = image;
        const scale = Math.min(1, limit / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.dataset.scale = scale;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const block = Math.max(4, Math.ceil(Math.max(width, height) / 100));
        (boxesOf(id) || []).forEach(([x1, y1, x2, y2]) => {
            const [w, h] = [x2 - x1, y2 - y1];
            const small = document.createElement('canvas');
            small.width = Math.max(1, Math.round(w / block));
            small.height = Math.max(1, Math.round(h / block));
            small.getContext('2d').drawImage(image, x1, y1, w, h, 0, 0, small.width, small.height);
            context.imageSmoothingEnabled = false;
            context.drawImage(small, x1 * scale, y1 * scale, w * scale, h * scale);
            context.imageSmoothingEnabled = true;
        });
    }

    /** The picture as it is, until it is checked: in the shape it keeps, so nothing jumps. */
    async function paintWaiting(canvas, id) {
        const image = await load(thumb(id));
        if (boxesOf(id)) return;
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
    }

    function editor(id, changed) {
        const canvas = el('canvas', { 'aria-label': t('editorLabel', 'Drag to cover an area, click a covered area to uncover it') });
        const live = el('i', { class: 'ms-drag' });
        const box = el('div', { class: 'ms-editor' }, canvas, live);
        let from = null;
        const redraw = () => paint(canvas, id, EDIT_PIXELS).then(changed, (error) => window.showToast(error.message, 'error'));
        const point = (event) => {
            const rect = canvas.getBoundingClientRect();
            const ratio = canvas.width / rect.width / Number(canvas.dataset.scale);
            const size = [rect.width * ratio, rect.height * ratio];
            return [event.clientX - rect.left, event.clientY - rect.top].map((value, axis) => Math.min(Math.max(0, value * ratio), size[axis]));
        };
        canvas.addEventListener('pointerdown', (event) => {
            if (!boxesOf(id) || !canvas.dataset.scale || event.button !== 0) return;
            from = { point: point(event), x: event.clientX, y: event.clientY };
            canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener('pointermove', (event) => {
            if (!from) return;
            const rect = box.getBoundingClientRect();
            // The page may be zoomed as a whole (UI scale): CSS pixels are not screen pixels.
            const zoom = rect.width / box.offsetWidth || 1;
            Object.assign(live.style, {
                display: 'block',
                left: `${(Math.min(from.x, event.clientX) - rect.left) / zoom}px`,
                top: `${(Math.min(from.y, event.clientY) - rect.top) / zoom}px`,
                width: `${Math.abs(event.clientX - from.x) / zoom}px`,
                height: `${Math.abs(event.clientY - from.y) / zoom}px`,
            });
        });
        canvas.addEventListener('pointercancel', () => { from = null; live.style.display = 'none'; });
        canvas.addEventListener('pointerup', (event) => {
            if (!from) return;
            const [x, y] = point(event);
            const [u, v] = from.point;
            const dragged = Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_PIXELS;
            from = null;
            live.style.display = 'none';
            const area = [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)].map(Math.round);
            if (dragged && area[2] > area[0] && area[3] > area[1]) S.setBoxes(id, [...boxesOf(id), area]);
            else if (!dragged) S.setBoxes(id, boxesOf(id).filter(([x1, y1, x2, y2]) => !(x >= x1 && x <= x2 && y >= y1 && y <= y2)));
            redraw();
        });
        undoEdit = () => { S.undoBoxes(id); redraw(); };
        S.detect(id).then(redraw);
        return box;
    }

    function edit(id) {
        editing = id;
        shown = null;
        hooks.render();
    }

    function move(step) {
        const ids = S.get().order;
        const next = ids[ids.indexOf(editing) + step];
        if (next) edit(next);
    }

    function agreeOne() {
        // Nobody can agree with a picture that is not on the screen yet.
        if (!boxesOf(editing) || shown !== editing) return;
        S.agree([editing]);
        const next = S.get().order.find((id) => !isOk(id));
        if (next) edit(next);
        else { editing = null; hooks.done(); }
    }

    function takeOut(id) {
        const ids = S.get().order;
        const next = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
        S.choose([id], 'drop');
        if (next) edit(next);
        else hooks.empty();
    }

    function one(id) {
        const ids = S.get().order;
        const line = el('strong', {}, words(id));
        const yes = button(t('thisIsFine', 'This one is fine'), agreeOne, { kind: 'primary', key: 'Enter', disabled: true });
        const back = button(window.appT('common.undo', 'Undo'), () => undoEdit(), { key: 'Z', disabled: !S.canUndoBoxes(id) });
        const byId = new Map(S.pictures().map((item) => [item.id, item]));
        return el('div', { class: 'ms-one' },
            editor(id, () => {
                if (editing !== id) return;
                shown = id;
                line.textContent = words(id);
                yes.disabled = !boxesOf(id);
                back.disabled = !S.canUndoBoxes(id);
            }),
            el('div', { class: 'ms-dock' },
                button(t('backToAll', 'Back to all'), () => { editing = null; hooks.render(); }, { key: 'Esc' }),
                el('div', { class: 'ms-dock-words' }, line, el('span', {}, t('editHint', 'Drag to add mosaic, click it to remove'))),
                el('span', { class: 'ms-num' }, `${ids.indexOf(id) + 1} / ${ids.length}`), back,
                button(t('takeOut', 'Leave out of the set'), () => takeOut(id)), yes),
            el('div', { class: 'ms-strip' }, ids.map((other, index) => el('button', {
                type: 'button', class: `${other === id ? 'is-now' : ''}${isOk(other) ? ' is-ok' : ''}`, onclick: () => edit(other),
                'aria-label': t('openPicture', 'Picture {n}', { n: index + 1 }),
            }, picture(byId.get(other))))));
    }

    /** Everything on the page was looked at; a picture that could not be checked is opened first. */
    function agreeAll() {
        const ids = S.get().order;
        const unchecked = ids.find((id) => hasFailed(id) && !boxesOf(id).length && !isOk(id));
        if (unchecked) { edit(unchecked); return; }
        S.agree(ids);
        hooks.done();
    }

    function failureLine(ids) {
        const count = ids.filter((id) => hasFailed(id) && !boxesOf(id)?.length).length;
        if (!count) return null;
        return el('div', { class: 'ms-notice', role: 'status' },
            window.UiIcon.svg('i-alert'),
            el('span', {}, t('detectorDown', 'Pictures that could not be checked: {n}. The censoring model may not be installed.', { n: count })),
            button(t('getDetector', 'Download the model'), async () => {
                if (!(await window.offerAnimePair({ isWanted: true }))) return;
                S.forgetFailed();
                hooks.render();
            }),
            button(t('openModels', 'Open the Model Center'), () => window.EntryCatalog.openSettingsTab('models')),
            button(t('checkAgain', 'Check again'), () => { S.forgetFailed(); hooks.render(); }));
    }

    function view(given) {
        hooks = given;
        const ids = S.get().order;
        if (editing !== null && !ids.includes(editing)) editing = null;
        if (editing !== null) return { next: null, body: one(editing) };
        const ready = () => ids.every(boxesOf);
        const next = button(t('allFine', 'All fine, on to the order'), agreeAll, { kind: 'primary', disabled: !ready(), id: 'make-set-all-fine' });
        const notice = el('div', {});
        const cards = ids.map((id) => {
            const canvas = el('canvas', {});
            const line = el('span', {}, words(id));
            const card = el('article', { class: `ms-check${isOk(id) ? ' is-ok' : ''}${needsLook(id) ? ' needs-look' : ''}`, 'data-image-id': id }, canvas,
                el('div', {}, line, button(t('change', 'Change'), () => edit(id))));
            // A picture without a thumbnail stays empty here; the check says what is wrong with it.
            if (!boxesOf(id)) paintWaiting(canvas, id).catch(() => {});
            S.detect(id).then(() => {
                if (!card.isConnected) return null;
                line.textContent = words(id);
                card.classList.toggle('needs-look', needsLook(id));
                next.disabled = !ready();
                if (ready()) notice.replaceChildren(...[failureLine(ids)].filter(Boolean));
                return paint(canvas, id, CARD_PIXELS);
            }).catch((error) => { line.textContent = error.message; });
            return card;
        });
        return { next, body: el('div', {}, notice, el('div', { class: 'ms-checks' }, cards)) };
    }

    function key(name) {
        if (editing === null) return false;
        const run = { Enter: agreeOne, z: () => undoEdit(), ArrowLeft: () => move(-1), ArrowRight: () => move(1), Escape: () => { editing = null; hooks.render(); } }[name];
        run?.();
        return Boolean(run);
    }

    window.MakeSetCover = Object.freeze({ view, key, edit, close: () => { editing = null; } });
})();
