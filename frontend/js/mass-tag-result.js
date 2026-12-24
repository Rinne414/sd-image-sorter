/**
 * mass-tag-result.js - what the batch tag window says about a run: how many
 * images change, the first five with the tags that go and come, and Undo.
 *
 * Classic script: window.MassTagResult.
 */
(function () {
    'use strict';

    const THUMBNAIL_SIZE = 160;
    // A run over more images than this asks once more and is marked.
    const MANY_IMAGES = 1000;

    const t = (en, zh, params = {}) => window.I18n.format(window.I18n.getLang() === 'zh-CN' ? zh : en, params);
    const byId = (id) => document.getElementById(id);
    const count = (value) => Number(value || 0).toLocaleString();

    function make(tag, className, ...children) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.append(...children);
        return node;
    }

    function headline(data, isApplied) {
        const params = { n: count(data.affected_images), all: count(data.total_images_checked) };
        if (isApplied) return t('Applied: {n} images changed.', '改好了 {n} 张图。', params);
        if (!data.affected_images) return t('Nothing would change in these {all} images.', '这 {all} 张图里没有要改的。', params);
        return t('{n} of {all} images would change.', '{all} 张图里会改 {n} 张。', params);
    }

    /** The tags of one image that go and those that come. */
    function difference(sample) {
        const before = sample.before || [];
        const after = sample.after || [];
        return {
            gone: sample.removed || before.filter((tag) => !after.includes(tag)),
            come: sample.added || after.filter((tag) => !before.includes(tag)),
        };
    }

    function sampleRow(sample) {
        const picture = make('img', 'mass-tag-sample-picture');
        picture.src = window.App.API.getThumbnailUrl(sample.image_id, THUMBNAIL_SIZE);
        picture.alt = '';
        const { gone, come } = difference(sample);
        const words = [
            ...gone.map((tag) => make('del', 'mass-tag-sample-word is-gone', tag)),
            ...come.map((tag) => make('ins', 'mass-tag-sample-word is-new', tag)),
        ];
        if (!words.length) {
            words.push(t('{before} tags, {after} afterwards', '现在 {before} 个标签，改完 {after} 个', {
                before: count(sample.before_count), after: count(sample.after_count),
            }));
        }
        return make('li', 'mass-tag-sample', picture, make('span', 'mass-tag-sample-words', ...words));
    }

    function renderSamples(data, isApplied) {
        const box = byId('mass-tag-result-samples');
        const samples = isApplied ? [] : data.sample_changes || [];
        byId('mass-tag-result-samples-body').replaceChildren(...samples.map(sampleRow));
        box.hidden = !samples.length;
        box.open = true;
    }

    /** Applied runs are written down by the server, so one press takes them back. */
    function renderUndo(box, data, onUndo) {
        byId('mass-tag-undo-op')?.remove();
        if (!data?.op_id || !data.undo_available) return;
        const button = make('button', 'btn btn-secondary btn-small', t('Undo this change', '撤销这次修改'));
        button.id = 'mass-tag-undo-op';
        button.type = 'button';
        button.addEventListener('click', async () => {
            button.disabled = true;
            const isUndone = await onUndo(data.op_id);
            if (isUndone) button.textContent = t('Undone', '已撤销');
            else button.disabled = false;
        });
        box.append(button);
    }

    window.MassTagResult = {
        show(data, { isApplied, onUndo }) {
            const box = byId('mass-tag-result');
            byId('mass-tag-result-summary').textContent = headline(data, isApplied);
            renderSamples(data, isApplied);
            renderUndo(box, isApplied ? data : null, onUndo);
            box.hidden = false;
            // The buttons lie over the window's end: the answer moves clear of them.
            box.scrollIntoView({ block: 'center' });
            box.classList.toggle('danger', (data.affected_images || 0) > MANY_IMAGES);
        },
    };
})();
