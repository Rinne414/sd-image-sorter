/**
 * autosep/split-preview.js - "Split into subfolders" of "By rule" says which folders come of it and how many pictures go into each.
 *
 * The server counts with the filters and the names of the run itself
 * (POST /api/batch-move/folders). The same rows, under the conditions, stand in
 * the question before a run. Classic script: window.AutoSepSplit. Loads after
 * autosep/move-progress.js.
 */
(function () {
    'use strict';

    const LINE_SHOWS = 4;
    const byId = (id) => document.getElementById(id);
    const say = (key, fallback, params) => window.I18n.format(window.appT(key, fallback), params);
    const splitNow = () => byId('autosep-split-by').value || null;

    /** The answer for one set of conditions and one kind of split; asked once until the pictures are read again. */
    let asked = { key: '', answer: null };

    /** The line names every folder, not only the fullest ones. */
    let isUnfolded = false;

    /** [{ folder, count }], the fullest first; null without a split or without an answer. */
    function folders() {
        const splitBy = splitNow();
        if (!splitBy || !AutoSepState.matchCount) return Promise.resolve(null);
        const filters = getAutoSepFilters();
        const key = `${splitBy} ${AutoSepState.matchCount} ${getAutoSepFilterSignature(filters)}`;
        if (asked.key !== key) {
            const answer = window.App.API.countMoveFolders(...buildAutoSepMoveArguments(filters, '', getAutoSepOperationMode(), splitBy))
                .then((counted) => counted.folders)
                .catch((error) => {
                    Logger.warn('The subfolders could not be counted:', error);
                    if (asked.key === key) asked = { key: '', answer: null };
                    return null;
                });
            asked = { key, answer };
        }
        return asked.answer;
    }

    /** The line under the choice: what the split makes of the pictures that match now. */
    async function draw() {
        const line = byId('autosep-split-result');
        const help = byId('autosep-split-by-help');
        const mine = folders();
        const found = await mine;
        // Another question went out meanwhile: its answer writes the line.
        if (found && asked.answer !== mine) return;
        const isTold = Boolean(found?.length) && Boolean(splitNow());
        line.hidden = !isTold;
        help.hidden = isTold;
        if (!isTold) return;
        const rest = found.length - LINE_SHOWS;
        const isLong = isUnfolded && rest > 0;
        const list = isLong ? '' : found.slice(0, LINE_SHOWS).map(named).join(window.appT('autosep.splitBetween', ', '));
        line.replaceChildren(say('autosep.splitInto', '{count} folders: {list}', { count: found.length, list }));
        if (isLong) line.append(...found.map(rowOf));
        if (rest > 0) line.append(' ', foldButton(rest));
    }

    const named = ({ folder, count }) => say('autosep.splitOne', '{folder} ({n})', { folder, n: count.toLocaleString() });

    /** One folder on a line of its own: a long list is looked through, not read. */
    function rowOf({ folder, count }) {
        const row = document.createElement('span');
        row.className = 'autosep-split-row';
        const [name, number] = [folder, count.toLocaleString()].map((text) => {
            const part = document.createElement('span');
            part.textContent = text;
            return part;
        });
        row.append(name, number);
        return row;
    }

    function foldButton(rest) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-link';
        button.textContent = isUnfolded
            ? window.appT('autosep.splitFewer', 'Show fewer')
            : say('autosep.splitMore', 'and {n} more', { n: rest });
        button.setAttribute('aria-expanded', String(isUnfolded));
        button.addEventListener('click', async () => {
            isUnfolded = !isUnfolded;
            await draw();
            byId('autosep-split-result').querySelector('button')?.focus();
        });
        return button;
    }

    /** What the page says about the conditions that are on, in one row: "Tags: solo · Rating: General". */
    function conditions() {
        const rows = [...document.querySelectorAll('#autosep-filter-summary .autosep-filter-chip-active')];
        const text = rows.map((row) => window.I18n.joinLabel(
            row.querySelector('strong').textContent.trim().replace(/[:\uFF1A]$/, ''), row.querySelector('strong + span').textContent.trim(),
        )).join(' \u00b7 ');
        return text ? [{ text }] : [];
    }

    /** The rows of the question before a run: which pictures these are, then where they go. */
    async function questionRows() {
        const found = await folders() || [];
        const count = (n) => say('autosep.splitPictures', '{count} pictures', { count: n });
        return [...conditions(), ...found.map((one) => ({ text: one.folder, meta: count(one.count) }))];
    }

    byId('autosep-split-by').addEventListener('change', draw);
    document.addEventListener('languageChanged', draw);

    /** The pictures were read again: so are their folders. */
    function refresh() {
        asked = { key: '', answer: null };
        return draw();
    }

    window.AutoSepSplit = Object.freeze({ refresh, questionRows });
})();
