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
    const ROWS_SHOWN = 8;
    const byId = (id) => document.getElementById(id);
    const say = (key, fallback, params) => window.I18n.format(window.appT(key, fallback), params);
    const splitNow = () => byId('autosep-split-by').value || null;

    /** The answer for one set of conditions and one kind of split; asked once until the pictures are read again. */
    let asked = { key: '', answer: null };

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
        const named = ({ folder, count }) => say('autosep.splitOne', '{folder} ({n})', { folder, n: count.toLocaleString() });
        const between = window.appT('autosep.splitBetween', ', ');
        const rest = found.length - LINE_SHOWS;
        const shown = found.slice(0, LINE_SHOWS).map(named).join(between);
        line.textContent = say('autosep.splitInto', '{count} folders: {list}', {
            count: found.length,
            list: rest > 0 ? say('autosep.splitMore', '{list} and {n} more', { list: shown, n: rest }) : shown,
        });
        line.title = found.map(named).join(between);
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
        const rest = found.slice(ROWS_SHOWN);
        return [
            ...conditions(),
            ...found.slice(0, ROWS_SHOWN).map((one) => ({ text: one.folder, meta: count(one.count) })),
            ...(rest.length ? [{
                text: say('autosep.splitRest', '{count} more folders', { count: rest.length }),
                meta: count(rest.reduce((sum, one) => sum + one.count, 0)),
            }] : []),
        ];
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
