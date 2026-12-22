/**
 * make-set/pick.js - step 1: pictures of one prompt side by side, keep the best.
 *
 * Creators roll the same prompt many times, so a batch is one prompt's
 * pictures. A number key or a click keeps; Enter leaves the rest of the batch
 * out and goes on. The large view flips between the pictures of a batch in the
 * same place on the screen, which is how two near-identical ones are told apart.
 *
 * Classic script: window.MakeSetPick.
 */
(function () {
    'use strict';

    const S = window.MakeSetState;
    const { el, button, picture, t, full } = window.MakeSetDom;
    const NUMBER_KEYS = 9;
    const SOURCES = { nai: 'NovelAI', novelai: 'NovelAI', comfyui: 'ComfyUI', webui: 'WebUI', forge: 'Forge' };

    let batches = [];
    let sections = [];
    let current = -1;
    let onChange = () => {};

    const isKept = (id) => S.get().choice[id] === 'keep';
    const isDone = (batch) => batch.items.every((item) => S.get().choice[item.id]);
    const left = () => batches.filter((batch) => !isDone(batch)).length;

    function title(batch) {
        const made = String(batch.items[0].library_order_time || batch.items[0].created_at || '').slice(0, 16);
        const sources = [...new Set(batch.items.map((item) => SOURCES[item.generator] || t('otherSource', 'Other')))].join(' + ');
        const count = batch.items.length;
        return el('h3', {}, made, el('span', {}, batch.singles
            ? t('batchSingles', '{source} · {n} different prompts', { source: sources, n: count })
            : t('batchSame', '{source} · {n} from one prompt', { source: sources, n: count })));
    }

    function toggle(id) {
        S.choose([id], isKept(id) ? null : 'keep');
        refresh([id]);
    }

    function finish() {
        const batch = batches[current];
        if (!batch) return;
        S.choose(batch.items.filter((item) => !isKept(item.id)).map((item) => item.id), 'drop');
        refresh(batch.items.map((item) => item.id));
        sections[current]?.scrollIntoView({ block: 'start' });
    }

    function pickAgain(batch) {
        const ids = batch.items.map((item) => item.id);
        S.choose(ids, null);
        refresh(ids);
    }

    function action(batch, index) {
        if (index === current) {
            const kept = batch.items.filter((item) => isKept(item.id)).length;
            return button(kept ? t('keepNext', 'Keep {n}, next batch', { n: kept }) : t('noneNext', 'None of these, next batch'),
                finish, { kind: kept ? 'primary' : undefined, key: 'Enter', id: 'make-set-next-batch' });
        }
        return isDone(batch) ? button(t('pickAgain', 'Pick again'), () => pickAgain(batch)) : null;
    }

    function tile(batch, item, index) {
        const kept = isKept(item.id);
        const label = kept ? t('unkeepOne', 'Leave out picture {n}', { n: index + 1 }) : t('keepOne', 'Keep picture {n}', { n: index + 1 });
        return el('div', { class: `ms-cell${kept ? ' is-kept' : ''}${S.get().choice[item.id] === 'drop' ? ' is-dropped' : ''}` },
            el('button', { type: 'button', class: 'ms-tile', 'data-image-id': item.id, 'aria-pressed': String(kept), 'aria-label': label, onclick: () => toggle(item.id) }, picture(item)),
            kept ? el('span', { class: 'ms-mark' }, window.UiIcon.svg('i-check'), t('kept', 'Keep')) : null,
            el('button', { type: 'button', class: 'btn btn-secondary btn-small ms-look', onclick: () => look(batch, index) }, t('large', 'Large')));
    }

    function section(batch, index) {
        const now = index === current;
        return el('section', { class: `ms-batch${now ? ' is-now' : ''}${isDone(batch) && !now ? ' is-done' : ''}` },
            el('div', { class: 'ms-batch-head' }, title(batch), action(batch, index)),
            el('div', { class: 'ms-tiles' }, batch.items.map((item, place) => tile(batch, item, place))));
    }

    /** Redraw only the batches these pictures are in, and the one that is now first in line. */
    function refresh(ids) {
        const changed = new Set(ids);
        const before = current;
        current = batches.findIndex((batch) => !isDone(batch));
        batches.forEach((batch, index) => {
            const moved = before !== current && (index === before || index === current);
            if (!moved && !batch.items.some((item) => changed.has(item.id))) return;
            const active = document.activeElement?.dataset?.imageId;
            const hadFocus = sections[index].contains(document.activeElement);
            const next = section(batch, index);
            sections[index].replaceWith(next);
            sections[index] = next;
            if (hadFocus && active) next.querySelector(`[data-image-id="${active}"]`)?.focus({ preventScroll: true });
        });
        onChange();
    }

    function look(batch, start) {
        let at = start;
        const image = el('img', { alt: '' });
        const place = el('span', { class: 'ms-num' });
        const keep = button('', () => { toggle(batch.items[at].id); show(at); }, { kind: 'primary' });
        const show = (index) => {
            at = (index + batch.items.length) % batch.items.length;
            const { id } = batch.items[at];
            image.src = full(id);
            place.textContent = `${at + 1} / ${batch.items.length}`;
            keep.replaceChildren(isKept(id) ? t('unkeep', 'Leave out') : t('keepThis', 'Keep this one'), el('kbd', {}, t('space', 'Space')));
            const next = batch.items[(at + 1) % batch.items.length].id;
            new Image().src = full(next);
        };
        const several = batch.items.length > 1;
        const dialog = el('dialog', { class: 'ms-look-dialog', 'aria-label': t('large', 'Large') }, image, el('div', { class: 'ms-look-bar' },
            several ? el('button', { type: 'button', class: 'btn btn-secondary', 'aria-label': t('previous', 'Previous'), onclick: () => show(at - 1) }, window.UiIcon.svg('i-arrow-left')) : null,
            place,
            several ? el('button', { type: 'button', class: 'btn btn-secondary', 'aria-label': t('next', 'Next'), onclick: () => show(at + 1) }, window.UiIcon.svg('i-arrow-right')) : null,
            keep,
            button(t('close', 'Close'), () => dialog.close(), { key: 'Esc' })));
        dialog.addEventListener('keydown', (event) => {
            event.stopPropagation();
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            const run = { ArrowLeft: () => show(at - 1), ArrowRight: () => show(at + 1), ' ': () => keep.click(), Escape: () => dialog.close() }[event.key];
            if (!run) return;
            event.preventDefault();
            run();
        });
        dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
        dialog.addEventListener('close', () => {
            dialog.remove();
            // On the picture, not on "Large" again: Enter then goes on to the next batch.
            document.querySelector(`.ms-tile[data-image-id="${batch.items[at].id}"]`)?.focus({ preventScroll: true });
        });
        document.body.append(dialog);
        show(at);
        dialog.showModal();
        keep.focus();
    }

    function view(changed) {
        onChange = changed;
        batches = S.batches();
        current = batches.findIndex((batch) => !isDone(batch));
        sections = batches.map(section);
        return el('div', { class: 'ms-batches' }, sections);
    }

    function undo() {
        const ids = S.undo();
        if (!ids) return;
        refresh(ids);
        sections[current]?.scrollIntoView({ block: 'start' });
    }

    function key(name) {
        if (name === 'Enter') { finish(); return true; }
        if (name === 'z') { undo(); return true; }
        const number = Number(name);
        const item = number >= 1 && number <= NUMBER_KEYS ? batches[current]?.items[number - 1] : null;
        if (!item) return false;
        toggle(item.id);
        return true;
    }

    const scrollToCurrent = () => { if (current > 0) sections[current].scrollIntoView({ block: 'start' }); };

    window.MakeSetPick = Object.freeze({ view, key, undo, left, scrollToCurrent });
})();
