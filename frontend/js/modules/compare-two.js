/**
 * "Compare these two" for a Gallery selection of exactly two pictures.
 *
 * The viewer compares a picture with the one made just before it; here the
 * user names both. A dialog shows the two side by side as large as the
 * window allows (the earlier one on the left) and, under them, what the later
 * one has that the earlier does not: prompt words, settings, LoRAs, seed.
 * Enlarging one enlarges the same place of the other, so two hands or two
 * faces stand beside each other. Each has a heart and opens in the viewer.
 *
 * GET /api/images/{later}/changes?against={earlier} does the comparing; the
 * rows are drawn by gallery/modal-changes.js, the same as in the viewer.
 */
(function initCompareTwo(global) {
    'use strict';

    const MODAL_ID = 'compare-two-modal';
    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );
    const app = () => global.App || null;
    let modal = null;
    // Asked for from an open picture: that window lies under this one.
    let isOverViewer = false;

    // What a click enlarges to, and the most the wheel gives.
    const CLICK_ZOOM = 3;
    const MOST_ZOOM = 8;
    const WHEEL_STEP = 1.2;
    // A press that moved less than this is a click.
    const STILL_PX = 4;
    // One press of + or -, and of an arrow key (a share of what is seen).
    const KEY_STEP = 1.5;
    const KEY_MOVE = 0.15;
    const WHOLE = Object.freeze({ zoom: 1, x: 0.5, y: 0.5 });
    // The place both pictures show: how much larger than whole, and the point in the middle as shares of the
    // picture, so two pictures of different shapes show the same part too.
    let place = WHOLE;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    function build() {
        modal = el('div', 'modal');
        modal.id = MODAL_ID;
        modal.innerHTML = `
            <div class="modal-backdrop"></div>
            <div class="modal-content compare-two-content" role="dialog" aria-modal="true" aria-labelledby="compare-two-title">
                <button type="button" class="modal-close" id="compare-two-close">${global.UiIcon?.html?.('i-close') || ''}</button>
                <div class="modal-header compare-two-head">
                    <h3 id="compare-two-title"></h3>
                    <p class="compare-two-hint"></p>
                    <p class="compare-two-likeness" hidden></p>
                </div>
                <div class="compare-two-pictures"></div>
                <div class="compare-two-changes modal-changes-body"></div>
            </div>`;
        document.body.appendChild(modal);
        const close = modal.querySelector('#compare-two-close');
        const hide = () => app()?.hideModal?.(MODAL_ID);
        close.addEventListener('click', hide);
        modal.querySelector('.modal-backdrop').addEventListener('click', hide);
        new ResizeObserver(() => show(place)).observe(modal.querySelector('.compare-two-pictures'));
    }

    /** How a picture stands in its frame while it is whole. */
    function fitOf(stage) {
        const { naturalWidth, naturalHeight } = stage.firstElementChild;
        const ratio = naturalWidth && naturalHeight ? naturalWidth / naturalHeight : 1;
        const [across, down] = [stage.clientWidth, stage.clientHeight];
        const width = Math.min(across, down * ratio);
        return { across, down, width, height: width / ratio };
    }

    /** The nearest place at which this picture leaves nothing of its frame empty that it can fill. */
    function inside({ across, down, width, height }, { zoom, x, y }) {
        const keep = (wanted, seen) => (seen >= 1 ? 0.5 : Math.min(1 - seen / 2, Math.max(seen / 2, wanted)));
        return { zoom, x: keep(x, across / (width * zoom)), y: keep(y, down / (height * zoom)) };
    }

    /** Both pictures show this place. */
    function show(next) {
        place = next;
        const pictures = modal.querySelector('.compare-two-pictures');
        pictures.classList.toggle('is-enlarged', place.zoom > 1);
        pictures.querySelectorAll('.compare-two-stage').forEach((stage) => {
            const fit = fitOf(stage);
            if (!fit.across || !fit.down) return;
            const { zoom, x, y } = inside(fit, place);
            const left = fit.across / 2 - zoom * ((fit.across - fit.width) / 2 + x * fit.width);
            const top = fit.down / 2 - zoom * ((fit.down - fit.height) / 2 + y * fit.height);
            stage.firstElementChild.style.transform = `translate(${(left / fit.across) * 100}%, ${(top / fit.down) * 100}%) scale(${zoom})`;
        });
    }

    /** Where the pointer is, counted from the middle of the frame. */
    function pointIn(stage, event) {
        const frame = stage.getBoundingClientRect();
        return [((event.clientX - frame.left) / frame.width - 0.5) * stage.clientWidth, ((event.clientY - frame.top) / frame.height - 0.5) * stage.clientHeight];
    }

    /** Enlarge to `zoom`; what is under the point stays there (beside the picture: its nearest edge). */
    function enlarge(stage, wanted, [across, down] = [0, 0]) {
        const zoom = Math.min(MOST_ZOOM, Math.max(1, wanted));
        const fit = fitOf(stage);
        const now = inside(fit, place);
        const share = (value) => Math.min(1, Math.max(0, value));
        const x = share(now.x + across / (fit.width * now.zoom)) - across / (fit.width * zoom);
        const y = share(now.y + down / (fit.height * now.zoom)) - down / (fit.height * zoom);
        show(zoom === 1 ? WHOLE : inside(fit, { zoom, x, y }));
    }

    /** Move what is seen by so many pixels of the frame. */
    function move(stage, from, [across, down]) {
        const fit = fitOf(stage);
        show(inside(fit, { zoom: from.zoom, x: from.x - across / (fit.width * from.zoom), y: from.y - down / (fit.height * from.zoom) }));
    }

    function onStageKey(stage, event) {
        if (global.KeyGuard?.hasModifier?.(event) && !['+', '-'].includes(event.key)) return;
        const step = (across, down) => () => place.zoom > 1 && move(stage, place, [-across * stage.clientWidth * KEY_MOVE, -down * stage.clientHeight * KEY_MOVE]);
        const does = {
            '+': () => enlarge(stage, place.zoom * KEY_STEP), '=': () => enlarge(stage, place.zoom * KEY_STEP),
            '-': () => enlarge(stage, place.zoom / KEY_STEP), 0: () => show(WHOLE),
            ArrowLeft: step(-1, 0), ArrowRight: step(1, 0), ArrowUp: step(0, -1), ArrowDown: step(0, 1),
        }[event.key];
        if (!does) return;
        event.preventDefault();
        event.stopPropagation();
        does();
    }

    /** The picture in its frame: wheel, click and drag move both. */
    function stageOf(info) {
        const stage = el('button', 'compare-two-stage');
        stage.type = 'button';
        stage.setAttribute('aria-label', tr('compareTwo.zoom', 'Enlarge the same place in both (+, -, arrow keys)'));
        const image = document.createElement('img');
        image.alt = info.filename || '';
        image.draggable = false;
        // Decoded together with the frame: else every step of the wheel shows a black frame first.
        image.decoding = 'sync';
        image.addEventListener('load', () => show(place));
        image.src = app()?.API?.getThumbnailUrl?.(info.id, 512) || `/api/image-thumbnail/${info.id}?size=512`;
        const whole = new Image();
        whole.src = app()?.API?.getImageUrl?.(info.id) || `/api/image-file/${info.id}`;
        // Without the file (a drive that is off) the small one stays.
        whole.decode().then(() => { image.src = whole.src; }, () => {});
        stage.appendChild(image);

        let from = null;
        let hasMoved = false;
        stage.addEventListener('wheel', (event) => {
            event.preventDefault();
            enlarge(stage, place.zoom * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP), pointIn(stage, event));
        }, { passive: false });
        stage.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return;
            from = { at: pointIn(stage, event), place: inside(fitOf(stage), place) };
            hasMoved = false;
            stage.setPointerCapture(event.pointerId);
        });
        stage.addEventListener('pointermove', (event) => {
            if (!from) return;
            const now = pointIn(stage, event);
            const [across, down] = [now[0] - from.at[0], now[1] - from.at[1]];
            if (Math.hypot(across, down) >= STILL_PX) hasMoved = true;
            if (!hasMoved || place.zoom === 1) return;
            move(stage, from.place, [across, down]);
        });
        const letGo = () => { from = null; };
        stage.addEventListener('pointerup', letGo);
        stage.addEventListener('pointercancel', letGo);
        stage.addEventListener('click', (event) => {
            if (hasMoved) {
                hasMoved = false;
                return;
            }
            // Pressed with the keyboard there is no point: the middle.
            if (place.zoom > 1) show(WHOLE);
            else enlarge(stage, CLICK_ZOOM, event.detail ? pointIn(stage, event) : [0, 0]);
        });
        stage.addEventListener('keydown', (event) => onStageKey(stage, event));
        return stage;
    }

    function heartOf(id) {
        const gallery = global.Gallery;
        const button = el('button', 'btn btn-small btn-secondary compare-two-keep');
        button.type = 'button';
        button.innerHTML = `${global.UiIcon?.html?.('i-heart') || ''}<span></span>`;
        const draw = () => {
            const isOn = Boolean(gallery?.isFavorited?.(id));
            button.classList.toggle('is-favorited', isOn);
            button.setAttribute('aria-pressed', String(isOn));
            button.querySelector('span').textContent = isOn ? tr('compareTwo.kept', 'Favorited') : tr('compareTwo.keep', 'Favorite');
        };
        button.addEventListener('click', async () => {
            const saving = gallery?.toggleFavorite?.(id);
            draw();
            await saving;
            draw();
        });
        draw();
        return button;
    }

    function picture(info, label) {
        const box = el('figure', 'compare-two-picture');
        const line = el('figcaption', 'compare-two-line');
        const open = el('button', 'btn btn-small btn-secondary compare-two-open', tr('compareTwo.open', 'Open this picture'));
        open.type = 'button';
        // Over this window: closing the picture comes back to the comparison. An open picture is under it: that one shows it.
        open.addEventListener('click', () => {
            if (isOverViewer) app()?.hideModal?.(MODAL_ID);
            global.Gallery?.openPreview?.(info.id);
        });
        const words = el('div', 'compare-two-words');
        words.append(el('span', 'compare-two-label', label), el('span', 'compare-two-name', info.filename || `#${info.id}`));
        words.title = info.filename || '';
        line.append(words, heartOf(Number(info.id)), open);
        box.append(stageOf(info), line);
        return box;
    }

    /** How alike the two look, from the similarity index; nothing is shown when either is not indexed. */
    async function likeness(first, second) {
        const line = modal.querySelector('.compare-two-likeness');
        line.hidden = true;
        try {
            const response = await fetch(`/api/similarity/compare?id_a=${first}&id_b=${second}`);
            if (!response.ok) return;
            const data = await response.json();
            const percent = Math.round(Number(data.similarity || 0) * 100);
            line.textContent = tr('compareTwo.likeness', 'How alike they look: {percent}%', { percent });
            line.hidden = false;
        } catch (_error) {
            // The recipe difference stands on its own; the likeness is an extra.
        }
    }

    /** Compare the two selected pictures, or the two given (the right-click menu names them); `inOrder`: the earlier one is first. */
    async function run(given, { inOrder = false } = {}) {
        const api = app();
        if (!api) return;
        const picked = Array.isArray(given) ? given : (typeof global.getSelectedGalleryIds === 'function' ? global.getSelectedGalleryIds() : []);
        const ids = picked.map(Number).filter(Boolean);
        if (ids.length !== 2) {
            api.showToast?.(tr('compareTwo.needTwo', 'Select exactly two pictures to compare them.'), 'info');
            return;
        }
        // The earlier picture is "before": by the library's time when the Gallery has it, else by id.
        const loaded = new Map(global.galleryPageList().map((image) => [Number(image.id), image]));
        const when = (id) => Date.parse(String(loaded.get(id)?.library_order_time ?? loaded.get(id)?.created_at ?? '').replace(' ', 'T'));
        const [earlier, later] = inOrder ? ids : [...ids].sort((a, b) => {
            const gap = when(a) - when(b);
            return Number.isFinite(gap) && gap !== 0 ? gap : a - b;
        });
        let data;
        try {
            data = await api.API.get(`/api/images/${later}/changes?against=${earlier}`);
        } catch (error) {
            api.showToast?.(error?.message || String(error), 'error');
            return;
        }
        if (!modal) build();
        isOverViewer = Boolean(document.getElementById('image-modal')?.classList.contains('visible'));
        modal.classList.toggle('is-over-viewer', isOverViewer);
        modal.querySelector('#compare-two-title').textContent = tr('compareTwo.title', 'What differs between these two');
        modal.querySelector('.compare-two-hint').textContent = tr('compareTwo.hint', 'Click a picture or turn the wheel to enlarge; both show the same place.');
        modal.querySelector('#compare-two-close').setAttribute('aria-label', tr('common.close', 'Close'));
        const pictures = modal.querySelector('.compare-two-pictures');
        pictures.replaceChildren(
            picture(data.before, tr('compareTwo.before', 'Earlier')),
            picture(data.after, tr('compareTwo.after', 'Later')),
        );
        show(WHOLE);
        const body = modal.querySelector('.compare-two-changes');
        if (!data.comparable) {
            body.replaceChildren(el('p', 'modal-change-same', tr('compareTwo.noData', 'At least one of these pictures has no generation data, so there is nothing to compare.')));
        } else {
            global.ModalChanges?.draw?.(body, data, { showHead: false, isWide: true });
        }
        api.showModal?.(MODAL_ID);
        likeness(earlier, later);
    }

    function wire() {
        document.getElementById('btn-compare-selected')?.addEventListener('click', () => run());
    }

    global.CompareTwo = Object.freeze({ run });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
})(window);
