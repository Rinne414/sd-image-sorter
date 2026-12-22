/**
 * make-set/view.js - "Make a set": new pictures to a finished set in four steps on one page.
 *
 * Pick (pictures of one prompt side by side), cover, order, export. This file
 * is the frame: the step bar, the keys, loading and leaving. Each step is its
 * own file next to this one.
 *
 * Classic script: window.MakeSet.
 */
(function () {
    'use strict';

    const S = window.MakeSetState;
    const { el, button, t } = window.MakeSetDom;
    const VIEW = 'makeset';
    const STEPS = [['pick', 'stepPick', 'Pick'], ['censor', 'stepCensor', 'Censor'], ['order', 'stepOrder', 'Order'], ['export', 'stepExport', 'Export']];
    const DAY_CHOICES = [1, 3, 7, 30, 90];

    let loaded = false;
    let switched = false; // the library changed while an export was running

    const root = () => document.getElementById('make-set-root');
    const isOpen = () => document.getElementById('view-makeset')?.classList.contains('active') && !document.body.classList.contains('entry-active');

    function go(step) {
        S.change({ step });
        window.MakeSetCover.close();
        render();
        root().scrollIntoView({ block: 'start' });
    }

    function stepNav() {
        const { step, order } = S.get();
        return el('div', { class: 'ms-steps', role: 'group', 'aria-label': t('steps', 'Steps') }, STEPS.map(([id, key, fallback], index) => el('button', {
            type: 'button', class: `btn btn-ghost ms-step${step === id ? ' is-on' : ''}`, 'data-step': id, onclick: () => go(id),
            disabled: window.MakeSetFinish.isRunning() || (id !== 'pick' && !order.length), 'aria-current': step === id ? 'step' : 'false',
        }, el('b', {}, String(index + 1)), t(key, fallback))));
    }

    const bar = (...tools) => el('header', { class: 'ms-bar' }, stepNav(), ...tools);

    function daysSelect() {
        const { days } = S.get();
        const select = el('select', { class: 'input-field', id: 'make-set-days', 'aria-label': t('daysLabel', 'How far back') },
            DAY_CHOICES.map((n) => el('option', { value: String(n), selected: n === days }, n === 1 ? t('lastDay', 'Last 24 hours') : t('lastDays', 'Last {n} days', { n }))));
        select.addEventListener('change', () => { S.change({ days: Number(select.value) }); open(); });
        return select;
    }

    function pickBar() {
        const kept = S.get().order.length;
        const left = window.MakeSetPick.left();
        return bar(
            daysSelect(),
            el('span', { class: 'ms-num' }, left ? t('batchesLeft', '{n} batches left', { n: left }) : t('allSeen', 'All looked at')),
            button(window.appT('common.undo', 'Undo'), window.MakeSetPick.undo, { key: 'Z', disabled: !S.canUndo() }),
            button(kept ? t('toCensor', 'Next: censor {n}', { n: kept }) : t('toCensorNone', 'Next: censor'), () => go('censor'), { kind: 'primary', disabled: !kept, id: 'make-set-to-censor' }));
    }

    function empty() {
        const hidden = S.get().seen.length;
        return el('div', { class: 'ms-empty' },
            el('p', {}, t('empty', 'No new pictures in this time.')),
            el('div', { class: 'ms-row' },
                button(t('watchFolders', 'Choose folders to watch'), () => window.LibraryRootsUI.open(), { kind: 'primary' }),
                hidden ? button(t('bringBack', 'Show the ones from earlier sets again'), () => { S.change({ seen: [] }); open(); }) : null));
    }

    function pickView() {
        if (!S.pictures().length) return [bar(daysSelect()), empty()];
        const body = window.MakeSetPick.view(() => root().querySelector('.ms-bar').replaceWith(pickBar()));
        return [pickBar(), el('p', { class: 'ms-lead' }, t('pickLead', 'Click the ones to keep, or press 1 to 9. The rest are only left out of this set; no file is deleted.')), body];
    }

    function stepView() {
        const { step } = S.get();
        if (step === 'censor') {
            const { next, body } = window.MakeSetCover.view({ render, done: () => go('order'), empty: () => go('pick') });
            return [bar(next), body];
        }
        if (step === 'order') {
            return [bar(button(t('toExport', 'Next: export'), () => go('export'), { kind: 'primary', id: 'make-set-to-export' })),
                el('p', { class: 'ms-lead' }, t('orderLead', 'Drag to change the order. The first one is the cover.')), window.MakeSetFinish.orderView(render)];
        }
        if (step === 'export') return [bar(), window.MakeSetFinish.exportView({ render, check: (id) => { go('censor'); window.MakeSetCover.edit(id); } })];
        return pickView();
    }

    function render() {
        if (switched && !window.MakeSetFinish.isRunning()) {
            switched = false;
            window.MakeSetFinish.forget();
            open();
            return;
        }
        if (!loaded || !root()) return;
        const top = document.scrollingElement.scrollTop;
        root().replaceChildren(...stepView());
        document.scrollingElement.scrollTop = top;
        root().querySelector('.ms-strip .is-now')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    /** Read the new pictures and the unfinished set, then show the step it was left on. */
    async function open() {
        if (window.MakeSetFinish.isRunning()) return;
        if (!loaded) root().replaceChildren(el('p', { class: 'ms-empty', role: 'status' }, t('loading', 'Reading the new pictures…')));
        try {
            if (!await S.load()) return;
            loaded = true;
            render();
            if (S.get().step === 'pick') window.MakeSetPick.scrollToCurrent();
        } catch (error) {
            loaded = false;
            root().replaceChildren(el('div', { class: 'ms-empty', role: 'alert' },
                el('p', {}, t('loadFailed', 'The new pictures could not be read: {reason}', { reason: error.message })),
                button(t('retry', 'Try again'), open, { kind: 'primary' })));
        }
    }

    function onKey(event) {
        if (!isOpen() || !loaded || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target.closest('input, select, textarea, dialog, .modal, .folder-browser')) return;
        if (document.querySelector('dialog[open], .modal.visible')) return;
        // Enter and Space on a focused button press that button, except on a picture or the batch's own button.
        if (event.key === 'Enter' && event.target.closest('button') && !event.target.closest('.ms-tile')) return;
        const name = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        // Holding Enter must not agree with pictures nobody had time to see.
        if (event.repeat && name === 'Enter') { event.preventDefault(); return; }
        const { step } = S.get();
        const step1 = step === 'pick' && S.pictures().length > 0;
        const used = step1 ? window.MakeSetPick.key(name) : step === 'censor' && window.MakeSetCover.key(name);
        if (used) { event.preventDefault(); event.stopPropagation(); }
    }

    document.addEventListener('keydown', onKey, true);
    document.addEventListener('languageChanged', render);
    window.addEventListener('library-workspace-changed', () => {
        loaded = false;
        if (window.MakeSetFinish.isRunning()) { switched = true; return; }
        window.MakeSetFinish.drop();
        if (document.getElementById('view-makeset')?.classList.contains('active')) open();
    });

    window.MakeSet = Object.freeze({ init: open, VIEW });
})();
