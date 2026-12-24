/**
 * The viewer's "Changed since the last try" section.
 *
 * While iterating, the question is what was changed between two tries. The
 * section lists only the differences from the last earlier picture made with
 * a similar prompt, and shows both side by side with one press: prompt words
 * added and removed, settings that differ, LoRAs added, removed or
 * re-weighted. The seed is told in one quiet line, since it differs on almost
 * every try. Nothing to compare with: the section is not shown at all.
 *
 * GET /api/images/{id}/changes does the comparing (services/generation_diff.py).
 */
(function initModalChanges(global) {
    'use strict';

    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );
    const KEY_LABELS = {
        model: ['changes.key.model', 'Model'],
        steps: ['changes.key.steps', 'Steps'],
        sampler: ['changes.key.sampler', 'Sampler'],
        scheduler: ['changes.key.scheduler', 'Scheduler'],
        cfg: ['changes.key.cfg', 'CFG'],
        denoise: ['changes.key.denoise', 'Denoise'],
        clip_skip: ['changes.key.clipSkip', 'Clip skip'],
        size: ['changes.key.size', 'Size'],
    };
    // So many signs of added and removed words are shown at once; the rest comes with a press.
    const ROOM = { side: 220, wide: 520 };
    const WORD_FRAME = 4;
    let turn = 0;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const shown = (value) => (value === null || value === undefined || value === '' ? tr('changes.none', 'none') : String(value));
    /** A model by its name, as in the settings above it. */
    const modelName = (value) => (typeof value === 'string' ? value.replace(/\.(?:safetensors|sft|gguf|ckpt|pth?|bin)$/iu, '') : value);

    /** How many words fit into the room; one at least. */
    function fitting(words, room) {
        let used = 0;
        const beyond = words.findIndex((word) => (used += word.length + WORD_FRAME) > room);
        return beyond === -1 ? words.length : Math.max(1, beyond);
    }

    /** The words of both kinds that are shown at once: half the room each, and what one leaves goes to the other. */
    function firstOf({ added, removed }, room) {
        const lengthOf = (words) => words.reduce((all, word) => all + word.length + WORD_FRAME, 0);
        const half = room / 2;
        const spare = (words) => Math.max(0, half - lengthOf(words));
        return { added: fitting(added, half + spare(removed)), removed: fitting(removed, half + spare(added)) };
    }

    function wordRow(label, change, room) {
        if (!change.added.length && !change.removed.length) return null;
        const row = el('div', 'modal-change-row');
        row.appendChild(el('span', 'modal-change-label', label));
        const words = el('span', 'modal-change-words');
        const shownOf = firstOf(change, room);
        const put = (list, sign, look) => list.map((word) => el('span', `modal-change-word ${look}`, `${sign} ${word}`));
        words.append(...put(change.added.slice(0, shownOf.added), '+', 'is-added'), ...put(change.removed.slice(0, shownOf.removed), '-', 'is-removed'));
        const rest = change.added.length + change.removed.length - shownOf.added - shownOf.removed;
        if (rest > 0) {
            const more = el('button', 'modal-change-more', tr('changes.more', '{count} more', { count: rest }));
            more.type = 'button';
            more.addEventListener('click', () => {
                words.replaceChildren(...put(change.added, '+', 'is-added'), ...put(change.removed, '-', 'is-removed'));
                words.tabIndex = -1;
                words.focus({ preventScroll: true });
            });
            words.append(more);
        }
        row.appendChild(words);
        return row;
    }

    function valueRow(label, before, after) {
        const row = el('div', 'modal-change-row');
        row.appendChild(el('span', 'modal-change-label', label));
        const value = el('span', 'modal-change-value');
        value.append(el('span', 'modal-change-before', shown(before)), el('span', 'modal-change-arrow', tr('changes.to', 'to')), el('span', 'modal-change-after', shown(after)));
        row.appendChild(value);
        return row;
    }

    function loraRows(loras, room) {
        const rows = [];
        const weight = (entry) => (entry.weight === null || entry.weight === undefined ? entry.name : `${entry.name} (${entry.weight})`);
        if (loras.added.length || loras.removed.length) {
            rows.push(wordRow('LoRA', { added: loras.added.map(weight), removed: loras.removed.map(weight) }, room));
        }
        loras.reweighted.forEach((entry) => rows.push(valueRow(`LoRA ${entry.name}`, entry.before, entry.after)));
        return rows;
    }

    /** Draw the differences into `body`; `showHead: false` leaves out the "Compared with" line, `isWide`: a window, not a column. */
    function draw(body, data, options = {}) {
        body.textContent = '';
        if (options.showHead === false) {
            drawRows(body, data, options.isWide ? ROOM.wide : ROOM.side);
            return;
        }
        const head = el('p', 'modal-change-head');
        head.append(el('span', '', tr('changes.comparedWith', 'Compared with')));
        const link = el('button', 'modal-change-link', data.before.filename || `#${data.before.id}`);
        link.type = 'button';
        link.title = `${tr('changes.openBefore', 'Open that picture')}: ${link.textContent}`;
        link.addEventListener('click', () => global.Gallery?.openPreview?.(data.before.id));
        const both = el('button', 'btn btn-small btn-secondary modal-change-both', tr('changes.sideBySide', 'Side by side'));
        both.type = 'button';
        both.addEventListener('click', () => global.CompareTwo?.run?.([data.before.id, data.after.id], { inOrder: true }));
        head.append(link, both);
        body.appendChild(head);
        drawRows(body, data, ROOM.side);
    }

    function drawRows(body, data, room) {
        if (data.same) {
            body.appendChild(el('p', 'modal-change-same', data.seed.same
                ? tr('changes.identical', 'Same prompt, settings and seed.')
                : tr('changes.sameButSeed', 'Same prompt and settings; only the seed differs.')));
            return;
        }
        const rows = [
            wordRow(tr('modal.prompt', 'Prompt'), data.prompt, room),
            wordRow(tr('modal.negativePrompt', 'Negative Prompt'), data.negative_prompt, room),
            ...data.settings.map((item) => {
                const say = item.key === 'model' ? modelName : (value) => value;
                return valueRow(tr(...(KEY_LABELS[item.key] || ['', item.key])), say(item.before), say(item.after));
            }),
            ...loraRows(data.loras, room),
        ].filter(Boolean);
        rows.forEach((row) => body.appendChild(row));
        body.appendChild(el('p', 'modal-change-seed', data.seed.same
            ? tr('changes.seedSame', 'The seed is the same.')
            : tr('changes.seedDiffers', 'The seed differs too.')));
    }

    function clear() {
        turn += 1;
        const section = document.getElementById('modal-changes-section');
        if (section) section.hidden = true;
    }

    /** Fill the section for the picture now in the viewer. */
    async function show(image) {
        const section = document.getElementById('modal-changes-section');
        const body = document.getElementById('modal-changes-body');
        if (!section || !body || !image?.id) return;
        const mine = ++turn;
        section.hidden = true;
        // A picture with no prompt has nothing to compare.
        if (!String(image.prompt || '').trim()) return;
        let data = null;
        try {
            data = await global.App.API.get(`/api/images/${image.id}/changes`);
        } catch (_error) {
            return; // the section simply stays away; the rest of the viewer is unaffected
        }
        // The user moved to another picture while this one was being compared.
        if (mine !== turn || !data?.before || !data.comparable) return;
        draw(body, data);
        section.hidden = false;
        // The viewer hides a section whose body was empty when it drew; this one has just been filled.
        section.style.display = '';
        global.Gallery?._applyModalSectionStates?.();
    }

    global.ModalChanges = Object.freeze({ show, clear, draw });
})(window);
