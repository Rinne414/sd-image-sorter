/**
 * make-set/finish.js - steps 3 and 4: put the set in order, then write it out.
 *
 * Every export makes its own new folder (POST /api/make-set/folder), then
 * writes picture by picture, so progress is real and a failure names its
 * picture; "Try again" writes only the missing ones into the same folder.
 *
 * Classic script: window.MakeSetFinish.
 */
(function () {
    'use strict';

    const S = window.MakeSetState;
    const { el, button, picture, t, thumb } = window.MakeSetDom;
    const FAN = 3;

    let dragged = null;
    let running = false;
    let result = null; // { of, boxes, folder, prefix, written: Map(id -> path), errors: Map(id -> reason), order }

    /** What an export was made from: any later change means the files are not this set any more. */
    const signature = () => {
        const { order, boxes, name, folder } = S.get();
        return JSON.stringify([order, order.map((id) => boxes[id] || []), name.trim(), folder]);
    };

    /** The name as the files get it (make_set_service._clean_name). */
    // eslint-disable-next-line no-control-regex
    const cleanName = (name) => name.replace(/\.\./g, '.').replace(/[\x00<>:"/\\|?*]/g, '_').replace(/^[ .]+|[ .]+$/g, '');

    const pictureMap = () => new Map(S.pictures().map((item) => [item.id, item]));

    function orderView(render) {
        const byId = pictureMap();
        const place = (id, to) => {
            const order = S.get().order.filter((other) => other !== id);
            order.splice(to, 0, id);
            S.change({ order });
            render();
            document.querySelector(`.ms-order [data-image-id="${id}"]`)?.focus();
        };
        return el('div', { class: 'ms-order' }, S.get().order.map((id, index) => {
            const label = index ? String(index + 1) : t('cover', '1 Cover');
            const figure = el('figure', { draggable: true, tabIndex: 0, 'data-image-id': id, 'aria-label': t('orderLabel', 'Picture {n}. Left and right arrows move it.', { n: index + 1 }) },
                picture(byId.get(id)), el('figcaption', {}, label));
            figure.addEventListener('dragstart', (event) => { dragged = id; event.dataTransfer.effectAllowed = 'move'; });
            figure.addEventListener('dragend', () => { dragged = null; });
            figure.addEventListener('dragover', (event) => {
                if (dragged === null) return;
                event.preventDefault();
                figure.classList.add('is-over');
            });
            figure.addEventListener('dragleave', () => figure.classList.remove('is-over'));
            figure.addEventListener('drop', (event) => {
                event.preventDefault();
                if (dragged !== null && dragged !== id) place(dragged, index);
            });
            figure.addEventListener('keydown', (event) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                event.stopPropagation();
                if (index + step >= 0 && index + step < S.get().order.length) place(id, index + step);
            });
            return figure;
        }));
    }

    async function write(ids, report) {
        const api = window.App.API;
        for (const id of ids) {
            report(result.written.size + 1);
            try {
                const answer = await api.post('/api/make-set/picture', {
                    image_id: id, regions: result.boxes[id] || [], folder: result.folder, prefix: result.prefix, number: result.order.indexOf(id) + 1,
                });
                result.written.set(id, answer.path);
                result.errors.delete(id);
            } catch (error) {
                result.errors.set(id, error.message);
            }
        }
    }

    async function run(again, render) {
        if (running) return;
        running = true;
        render(); // the steps and fields rest until the files are written
        const report = (n) => {
            const label = document.getElementById('make-set-export')?.firstChild;
            if (label) label.textContent = t('writing', 'Writing {n} of {total}', { n, total: result.order.length });
        };
        try {
            if (!again) {
                const { folder, name, order, boxes } = S.get();
                const of = signature();
                const made = await window.App.API.post('/api/make-set/folder', { folder, name });
                result = { ...made, of, boxes, order: [...order], written: new Map(), errors: new Map() };
            }
            await write(result.order.filter((id) => !result.written.has(id)), report);
        } catch (error) {
            window.showToast(error.message, 'error');
        } finally {
            running = false;
            render();
        }
    }

    async function openFolder() {
        try {
            await window.App.API.post('/api/output-folders/reveal', { path: [...result.written.values()][0] });
        } catch (error) {
            window.showToast(error.message, 'warning');
        }
    }

    function next(render) {
        const putBack = S.startNext();
        const finished = result;
        result = null;
        render();
        window.showToast(t('nextStarted', 'Ready for the next set. The pictures you went through will not come back.'), 'success', {
            actionLabel: window.appT('common.undo', 'Undo'),
            onAction: () => { if (putBack()) { result = finished; render(); } },
        });
    }

    function doneView(render, again) {
        const written = result.written.size;
        const total = result.order.length;
        const errors = [...result.errors].map(([id, reason]) => el('li', {}, t('failedOne', 'Picture {n}: {reason}', { n: result.order.indexOf(id) + 1, reason })));
        return el('div', { class: 'ms-result', role: 'status' },
            el('strong', { class: errors.length ? 'is-bad' : '' }, window.UiIcon.svg(errors.length ? 'i-alert' : 'i-check'), errors.length
                ? t('someFailed', '{done} of {total} written', { done: written, total })
                : t('allWritten', 'All {total} written', { total })),
            el('span', { class: 'ms-path' }, result.folder),
            errors.length ? el('ul', {}, errors) : null,
            el('div', { class: 'ms-row' },
                errors.length ? button(t('tryAgain', 'Try the rest again'), again, { kind: 'primary' }) : button(t('startNext', 'Start the next set'), () => next(render), { kind: 'primary', id: 'make-set-start-next' }),
                written ? button(t('openFolder', 'Open the folder'), openFolder) : null));
    }

    function folderField(onInput) {
        const input = el('input', {
            type: 'text', class: 'input-field', id: 'make-set-folder', value: S.get().folder, disabled: running, 'data-folder-browser-container': 'make-set-folder-browser',
            oninput: (event) => { S.change({ folder: event.target.value.trim() }); onInput(); },
        });
        // The folder browser fills the field and says so with a change event.
        input.addEventListener('change', () => { S.change({ folder: input.value.trim() }); onInput(); });
        window.App.API.get('/api/output-folders').then((answer) => {
            input.placeholder = answer.folders.publish;
            if (!input.value) input.title = answer.folders.publish;
        }, () => { /* The placeholder only says where an empty field goes. */ });
        return [el('label', { for: 'make-set-folder' }, t('folder', 'Save in')),
            el('div', { class: 'ms-row' }, input, button(t('browse', 'Browse…'), () => window.showFolderBrowser(input), { disabled: running })),
            el('div', { id: 'make-set-folder-browser' })];
    }

    function exportView({ render, check }) {
        const { order, ok, name } = S.get();
        const open = order.filter((id) => !ok.includes(id));
        const names = el('span', { class: 'ms-path' });
        const day = new Date();
        const prefix = () => `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}${cleanName(S.get().name)}`;
        const showNames = () => {
            const number = (n) => `${prefix()}${String(n).padStart(3, '0')}`;
            names.textContent = order.length > 1 ? t('nameRange', '{first} to {last}', { first: number(1), last: number(order.length) }) : number(1);
        };
        const input = el('input', {
            type: 'text', class: 'input-field', id: 'make-set-name', value: name, maxLength: 60, disabled: running, placeholder: t('namePlaceholder', 'Optional, e.g. yuki'),
            oninput: () => { S.change({ name: input.value }); showNames(); showDone(); },
        });
        const go = button(t('write', 'Export {n}', { n: order.length }), () => start(false), { kind: 'primary', id: 'make-set-export', disabled: open.length > 0 || running });
        const start = (again) => run(again, render);
        const done = el('div', {});
        const showDone = () => done.replaceChildren(...(!running && result?.of === signature() ? [doneView(render, () => start(true))] : []));
        showNames();
        showDone();
        return el('div', { class: 'ms-export' },
            el('div', { class: 'ms-fan', 'aria-hidden': 'true' }, order.slice(0, FAN).map((id) => el('img', { src: thumb(id), alt: '' }))),
            el('div', { class: 'ms-form' },
                el('label', { for: 'make-set-name' }, t('name', 'Name of the set')), input,
                el('span', { class: 'ms-form-label' }, t('fileNames', 'File names')), names,
                ...folderField(showDone),
                el('p', {}, t('clean', 'Prompts and settings are removed from the exported files. Your originals stay as they are.')),
                open.length ? el('div', { class: 'ms-notice' }, window.UiIcon.svg('i-alert'), el('span', {}, t('notChecked', 'Not looked at yet: {n}', { n: open.length })),
                    button(t('goLook', 'Have a look'), () => check(open[0]))) : null,
                done,
                el('div', { class: 'ms-row' }, go)));
    }

    // The page itself writes picture by picture: gone, it leaves half a set in the folder. The browser asks first.
    window.addEventListener('beforeunload', (event) => {
        if (!running) return;
        event.preventDefault();
        event.returnValue = '';
    });

    /** The library was switched while files were being written: say how it ended, then let go of it. */
    function forget() {
        if (result) window.showToast(`${t('someFailed', '{done} of {total} written', { done: result.written.size, total: result.order.length })}: ${result.folder}`, result.errors.size ? 'warning' : 'success');
        result = null;
    }

    window.MakeSetFinish = Object.freeze({ orderView, exportView, isRunning: () => running, forget, drop: () => { result = null; } });
})();
