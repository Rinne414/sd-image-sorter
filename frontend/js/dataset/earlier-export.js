/**
 * dataset/earlier-export.js - the way out of two sets in one folder: the earlier export goes to the Recycle Bin.
 *
 * The question before an export says that the folder holds an earlier one.
 * This puts the answer beside it. Only files that exports wrote themselves go
 * (services/dataset_export/earlier_export.py), also those changed since, which the
 * question names: a text left alone would keep its name from the picture it belongs to.
 * Then the pictures are checked again.
 * Until they are gone nothing can be exported there (_isClearingEarlier).
 */
(function () {
    'use strict';

    const DM = window.DatasetMaker;
    const button = () => document.getElementById('btn-dataset-confirm-clear-earlier');
    const plain = (path) => `${String(path).replace(/[\\/]+/g, '/').replace(/\/$/, '')}/`.toLowerCase();

    let shown = null; // { folder, files, changed, outputMode } of the button

    /** Pictures of this very set lie in the folder: clearing it would take them away. */
    function holdsOwnPictures(folder) {
        const start = plain(folder);
        return Array.from(DM.localItemPaths?.values() || []).some((path) => plain(path).startsWith(start));
    }

    DM._offerToClearEarlierExport = function (status, folder, outputMode) {
        const node = button();
        if (!node) return;
        const files = Number(status?.earlier_export_files || 0) + Number(status?.earlier_export_changed || 0);
        const changed = this._someNames(status?.earlier_export_changed_names, status?.earlier_export_changed);
        shown = files > 0 && !holdsOwnPictures(folder) ? { folder, files, changed, outputMode } : null;
        node.hidden = !shown;
        node.disabled = Boolean(this._isClearingEarlier);
        if (shown) {
            node.textContent = this._t('dataset.confirmClearEarlier',
                'Move the earlier export to the Recycle Bin (files: {files})', { files });
        }
    };

    async function clearEarlier() {
        const { folder, changed, outputMode } = shown;
        const node = button();
        node.disabled = true;
        node.textContent = DM._t('dataset.confirmClearingEarlier', 'Moving to the Recycle Bin...');
        DM._isClearingEarlier = true;
        DM._renderConfirmCheck();
        try {
            const response = await fetch('/api/dataset/earlier-export/trash', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ output_folder: folder, include_changed: Boolean(changed) }),
            });
            const body = await response.json().catch(() => null);
            if (!response.ok) throw new Error(window.apiErrorText(body, `HTTP ${response.status}`));
            const said = body.stopped_at
                ? DM._t('dataset.confirmClearStopped',
                    'Moved to the Recycle Bin: {moved} of {total}. "{name}" cannot be moved. Is it open in another program?',
                    { moved: body.moved, total: body.total, name: body.stopped_at })
                : DM._t('dataset.confirmClearedEarlier',
                    'The earlier export is in the Recycle Bin. Files: {moved}.', { moved: body.moved });
            const also = [
                changed && !body.stopped_at && DM._t('dataset.confirmClearedChanged', 'Also there: {names}, changed since.', { names: changed }),
                body.kept && DM._t('dataset.confirmClearKept', 'Left alone because you changed them since: {kept}.', { kept: body.kept }),
            ].filter(Boolean);
            DM._toast(DM._joinSentences([said, ...also]), body.stopped_at ? 'warning' : 'success');
        } catch (error) {
            DM._toast(DM._t('dataset.confirmClearFailed',
                'The earlier export stays where it is: {reason}', { reason: error.message }), 'error');
        } finally {
            DM._isClearingEarlier = false;
        }
        if (document.activeElement === node || document.activeElement === document.body) {
            document.getElementById('btn-dataset-confirm-cancel')?.focus();
        }
        await DM._renderConfirmFolderNote(outputMode, folder);
        // The names were planned around the files that lay there.
        DM._markReadinessStale?.();
        if (!DM._readinessView?.activeJobId) void DM._startReadinessCheck?.();
        DM._renderConfirmCheck();
    }

    button()?.addEventListener('click', () => { if (shown) void clearEarlier(); });
})();
