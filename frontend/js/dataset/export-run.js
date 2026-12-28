/**
 * Dataset Maker — export flow: confirm modal, busy/progress UI, background job start/poll/cancel/resume, result modal, open-folder.
 * Moved VERBATIM from dataset-maker-part3.js L1-17 + L527-1014.
 * Load order is pinned by the ordered async=false loader in dataset/core.js.
 */
/**
 * Dataset Maker - Part 3 (caption rendering via export-preview API,
 * export pre/post-flight modals, naming preset switching).
 */
(function () {
    'use strict';
    if (!window.DatasetMaker) return;
    const DM = window.DatasetMaker;
    const EXPORT_JOB_STORAGE_KEY = 'sd-image-sorter-dataset-export-job';
    const EXPORT_JOB_ACTIVE_STATUSES = new Set(['queued', 'running']);
    const EXPORT_JOB_TERMINAL_STATUSES = new Set(['done', 'error', 'cancelled']);
    const DATASET_EXPORT_RESULT_STATUSES = new Set(['ok', 'partial', 'failed', 'cancelled']);
    const EXPORT_JOB_ID_MAX_LENGTH = 64;
    const READINESS_CONFLICT_CODES = new Set([
        'readiness_report_required',
        'readiness_report_not_found',
        'readiness_report_expired',
        'readiness_report_wrong_kind',
        'readiness_report_cancelled',
        'readiness_report_not_ready',
        'readiness_report_unavailable',
        'readiness_rule_mismatch',
        'readiness_request_mismatch',
        'readiness_fingerprint_mismatch',
        'readiness_input_mismatch',
        'readiness_blocked',
    ]);

    // Per-export choices offered in the confirm dialog. They only differ from
    // the defaults while that dialog is open, so a later check or preview
    // never carries a stale choice.
    const DEFAULT_EXPORT_OPTIONS = Object.freeze({
        skip_blocked_items: false,
        allow_empty_captions: false,
    });
    const CONFIRM_ISSUE_PREVIEW_LIMIT = 5;
    const CONFIRM_RETRY_STATES = new Set(['error', 'cancelled', 'lost']);
    const EXPORTABLE_READINESS_STATES = new Set(['ready', 'warnings']);

    const invalidExportResponse = message => new Error(`Invalid dataset export API response: ${message}`);

    function exportHttpErrorText(status, payload, rawText) {
        const pick = (value) => {
            if (typeof value === 'string' && value.trim()) return value.trim();
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                if (typeof value.message === 'string' && value.message.trim()) return value.message.trim();
                if (typeof value.error === 'string' && value.error.trim()) return value.error.trim();
                if (typeof value.detail === 'string' && value.detail.trim()) return value.detail.trim();
            }
            return '';
        };
        const fromPayload = pick(payload) || pick(payload && payload.detail);
        if (fromPayload) return window.apiErrorText({ ...payload, error: fromPayload, message: '' }, '').slice(0, 400);
        if (typeof rawText === 'string') {
            const trimmed = rawText.trim();
            if (trimmed && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
                return trimmed.slice(0, 400);
            }
        }
        return `HTTP ${status}`;
    }

    const requireRecord = (value, path) => {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            throw invalidExportResponse(`${path} must be an object`);
        }
        return value;
    };

    const requireString = (value, path) => {
        if (typeof value !== 'string') {
            throw invalidExportResponse(`${path} must be a string`);
        }
        return value;
    };

    const requireNullableString = (value, path) => {
        if (value !== null && typeof value !== 'string') {
            throw invalidExportResponse(`${path} must be a string or null`);
        }
        return value;
    };

    const requireNonNegativeSafeInteger = (value, path) => {
        if (!Number.isSafeInteger(value) || value < 0) {
            throw invalidExportResponse(`${path} must be a non-negative safe integer`);
        }
        return value;
    };

    const requireBoolean = (value, path) => {
        if (typeof value !== 'boolean') {
            throw invalidExportResponse(`${path} must be a boolean`);
        }
        return value;
    };

    const requireStringArray = (value, path) => {
        if (!Array.isArray(value)) {
            throw invalidExportResponse(`${path} must be an array`);
        }
        return value.map((item, index) => requireString(item, `${path}[${index}]`));
    };

    const parseExportJobId = (value, path) => {
        const jobId = requireString(value, path);
        if (!jobId.trim() || jobId.length > EXPORT_JOB_ID_MAX_LENGTH) {
            throw invalidExportResponse(`${path} must be non-empty and at most ${EXPORT_JOB_ID_MAX_LENGTH} characters`);
        }
        return jobId;
    };

    const parseExportStartResponse = value => {
        const data = requireRecord(value, 'start response');
        if (data.status !== 'started') {
            throw invalidExportResponse("start response.status must be 'started'");
        }
        return {
            status: 'started',
            job_id: parseExportJobId(data.job_id, 'start response.job_id'),
            total: requireNonNegativeSafeInteger(data.total, 'start response.total'),
            output_folder: requireString(data.output_folder, 'start response.output_folder'),
            message: requireString(data.message, 'start response.message'),
        };
    };

    const parseReadinessConflict = value => {
        const detail = requireRecord(value, 'readiness conflict');
        const code = requireString(detail.code, 'readiness conflict.code');
        if (!READINESS_CONFLICT_CODES.has(code)) {
            throw invalidExportResponse(`readiness conflict.code is not supported: ${code}`);
        }
        if (!Array.isArray(detail.issues)) {
            throw invalidExportResponse('readiness conflict.issues must be an array');
        }
        return {
            code,
            message: requireString(detail.message, 'readiness conflict.message'),
            action: requireString(detail.action, 'readiness conflict.action'),
            reportId: requireNullableString(detail.report_id, 'readiness conflict.report_id'),
            expectedInputFingerprint: requireNullableString(
                detail.expected_input_fingerprint,
                'readiness conflict.expected_input_fingerprint',
            ),
            observedInputFingerprint: requireNullableString(
                detail.observed_input_fingerprint,
                'readiness conflict.observed_input_fingerprint',
            ),
            ruleVersion: requireString(detail.rule_version, 'readiness conflict.rule_version'),
        };
    };

    const readOptionalExportProgress = value => {
        const data = requireRecord(value, 'job result.progress');
        const progress = {};
        const integerFields = ['current', 'total', 'exported', 'skipped', 'errors'];
        const stringFields = ['step', 'message', 'output_folder', 'output_mode'];
        integerFields.forEach(field => {
            if (Object.hasOwn(data, field)) {
                progress[field] = requireNonNegativeSafeInteger(data[field], `job result.progress.${field}`);
            }
        });
        stringFields.forEach(field => {
            if (Object.hasOwn(data, field)) {
                progress[field] = requireString(data[field], `job result.progress.${field}`);
            }
        });
        if (Object.hasOwn(data, 'current_item')) {
            progress.current_item = requireNullableString(data.current_item, 'job result.progress.current_item');
        }
        if (Object.hasOwn(data, 'recent_errors')) {
            progress.recent_errors = requireStringArray(data.recent_errors, 'job result.progress.recent_errors');
        }
        if (Object.hasOwn(data, 'items_truncated')) {
            progress.items_truncated = requireBoolean(data.items_truncated, 'job result.progress.items_truncated');
        }
        return progress;
    };

    const parseExportResultItem = (value, index) => {
        const path = `job result.items[${index}]`;
        const data = requireRecord(value, path);
        return {
            image_id: requireNonNegativeSafeInteger(data.image_id, `${path}.image_id`),
            src_image_path: requireNullableString(data.src_image_path, `${path}.src_image_path`),
            dst_image_path: requireNullableString(data.dst_image_path, `${path}.dst_image_path`),
            dst_caption_path: requireNullableString(data.dst_caption_path, `${path}.dst_caption_path`),
            skipped_reason: requireNullableString(data.skipped_reason, `${path}.skipped_reason`),
            error: requireNullableString(data.error, `${path}.error`),
        };
    };

    const parseExportWarning = (value, index) => {
        const path = `job result.warnings[${index}]`;
        const data = requireRecord(value, path);
        if (data.code !== 'backup_cleanup_failed') {
            throw invalidExportResponse(`${path}.code is not supported`);
        }
        return {
            code: data.code,
            message: requireString(data.message, `${path}.message`),
            backup_path: requireString(data.backup_path, `${path}.backup_path`),
            error_type: requireString(data.error_type, `${path}.error_type`),
            error: requireString(data.error, `${path}.error`),
        };
    };

    const parseExportResult = value => {
        const data = requireRecord(value, 'job result');
        if (!DATASET_EXPORT_RESULT_STATUSES.has(data.status)) {
            throw invalidExportResponse('job result.status is not supported');
        }
        if (!Array.isArray(data.items)) {
            throw invalidExportResponse('job result.items must be an array');
        }
        if (!Array.isArray(data.warnings)) {
            throw invalidExportResponse('job result.warnings must be an array');
        }
        return {
            status: data.status,
            exported: requireNonNegativeSafeInteger(data.exported, 'job result.exported'),
            skipped: requireNonNegativeSafeInteger(data.skipped, 'job result.skipped'),
            error_count: requireNonNegativeSafeInteger(data.error_count, 'job result.error_count'),
            masks_written: requireNonNegativeSafeInteger(data.masks_written, 'job result.masks_written'),
            masks_missing: requireNonNegativeSafeInteger(data.masks_missing, 'job result.masks_missing'),
            trainer_config_path: requireNullableString(data.trainer_config_path, 'job result.trainer_config_path'),
            output_folder: requireString(data.output_folder, 'job result.output_folder'),
            output_mode: requireString(data.output_mode, 'job result.output_mode'),
            items: data.items.map(parseExportResultItem),
            total_items: requireNonNegativeSafeInteger(data.total_items, 'job result.total_items'),
            items_truncated: requireBoolean(data.items_truncated, 'job result.items_truncated'),
            error_messages: requireStringArray(data.error_messages, 'job result.error_messages'),
            warnings: data.warnings.map(parseExportWarning),
        };
    };

    const parseExportJobResponse = (value, expectedJobId) => {
        const data = requireRecord(value, 'job response');
        const id = parseExportJobId(data.id, 'job response.id');
        const jobId = parseExportJobId(data.job_id, 'job response.job_id');
        if (id !== expectedJobId || jobId !== expectedJobId) {
            throw invalidExportResponse('job_id must match the requested job');
        }
        if (data.kind !== 'dataset_export') {
            throw invalidExportResponse("job response.kind must be 'dataset_export'");
        }
        const statuses = new Set([...EXPORT_JOB_ACTIVE_STATUSES, ...EXPORT_JOB_TERMINAL_STATUSES]);
        if (!statuses.has(data.status)) {
            throw invalidExportResponse('job response.status is not supported');
        }
        const rawResult = requireRecord(data.result, 'job response.result');
        let result = {};
        if (EXPORT_JOB_ACTIVE_STATUSES.has(data.status)) {
            if (Object.hasOwn(rawResult, 'progress')) {
                result = { progress: readOptionalExportProgress(rawResult.progress) };
            }
        } else if (Object.keys(rawResult).length > 0) {
            result = parseExportResult(rawResult);
            if (data.status === 'cancelled' && result.status !== 'cancelled') {
                throw invalidExportResponse("cancelled job result.status must be 'cancelled'");
            }
            if (data.status === 'done' && result.status === 'cancelled') {
                throw invalidExportResponse("done job result.status must not be 'cancelled'");
            }
            if (data.status === 'error' && result.status !== 'failed') {
                throw invalidExportResponse("error job result.status must be 'failed'");
            }
        } else if (data.status === 'done' || data.status === 'cancelled') {
            throw invalidExportResponse(`${data.status} job response must include a complete result`);
        }
        return {
            id,
            job_id: jobId,
            kind: 'dataset_export',
            status: data.status,
            total: requireNonNegativeSafeInteger(data.total, 'job response.total'),
            processed: requireNonNegativeSafeInteger(data.processed, 'job response.processed'),
            error_count: requireNonNegativeSafeInteger(data.error_count, 'job response.error_count'),
            error_samples: requireStringArray(data.error_samples, 'job response.error_samples'),
            message: requireString(data.message, 'job response.message'),
            result,
        };
    };

    const exportResultChangesReadinessEvidence = result => (
        result?.status === 'ok'
        || result?.status === 'partial'
        || Number(result?.exported || 0) > 0
        || Number(result?.masks_written || 0) > 0
        || typeof result?.trainer_config_path === 'string'
        || result?.items_truncated === true
        || (Array.isArray(result?.items) && result.items.some(item => (
            typeof item?.dst_image_path === 'string' && item.dst_image_path.trim().length > 0
        )))
    );

    const invalidateReadinessAfterExport = (datasetMaker, progress, result) => {
        if (progress?.stale_job_id || exportResultChangesReadinessEvidence(result)) {
            datasetMaker._markReadinessStale?.();
        }
        // Moved pictures lie in another folder now: the gallery, its folders and their numbers follow.
        if (datasetMaker._exportOf?.isMove && typeof _refreshScanDrivenViews === 'function') _refreshScanDrivenViews(true);
    };

    // Shared HTML-escape helper for every user-influenced string that gets
    // interpolated into innerHTML via _t(). _t() does NOT escape its
    // params, so callers must escape at the source. Previously this same
    // arrow function was duplicated at two call sites (confirm-modal and
    // result-modal); keeping one definition here removes the drift risk.
    const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));

    // ---------- Confirm modal ----------
    DM._exportOptionsForPayload = function () {
        return this._exportOptions || DEFAULT_EXPORT_OPTIONS;
    };

    DM._resetExportOptions = function () {
        this._exportOptions = DEFAULT_EXPORT_OPTIONS;
        const skip = document.getElementById('dataset-confirm-skip-blocked');
        const allowEmpty = document.getElementById('dataset-confirm-allow-empty');
        if (skip) skip.checked = false;
        if (allowEmpty) allowEmpty.checked = false;
    };

    DM._setExportOption = function (key, enabled) {
        if (!Object.hasOwn(DEFAULT_EXPORT_OPTIONS, key)) {
            throw new RangeError(`Unknown dataset export option: ${key}`);
        }
        this._exportOptions = Object.freeze({
            ...this._exportOptionsForPayload(),
            [key]: enabled === true,
        });
        // The choice is part of the checked payload, so check again now. An
        // in-flight check settles as stale and the dialog restarts it.
        this._markReadinessStale?.();
        if (!this._readinessView?.activeJobId) this._startReadinessCheck?.();
        this._renderConfirmCheck();
    };

    function confirmCheckStatusText(dm, view, options) {
        const state = view.state;
        const report = view.report;
        if (state === 'ready' || state === 'warnings') {
            const summary = report?.summary || {};
            const pairs = Number(summary.trainable_pairs || 0);
            const base = state === 'ready'
                ? dm._t('dataset.confirmCheckReady',
                    '{pairs} image and caption pairs passed the check.', { pairs })
                : dm._t('dataset.confirmCheckWarnings',
                    '{pairs} pairs passed the check. Notes are listed below.', { pairs });
            const skipped = Number(summary.skippable_items || 0);
            if (!options.skip_blocked_items || skipped <= 0) return base;
            return `${base} ${dm._t('dataset.confirmSkippedNote',
                '{count} images with problems will be skipped.', { count: skipped })}`;
        }
        if (state === 'blocked') {
            return dm._t('dataset.confirmCheckBlocked', '{count} problems stop this export.',
                { count: Number(report?.summary?.blocker_count || 0) });
        }
        if (CONFIRM_RETRY_STATES.has(state)) {
            return dm._t('dataset.confirmCheckFailed', 'The check did not finish: {message}',
                { message: view.message || state });
        }
        const running = dm._t('dataset.confirmCheckRunning', 'Checking the dataset before export...');
        const total = Number(view.total || 0);
        return total > 0 ? `${running} ${Number(view.processed || 0)}/${total}` : running;
    }

    /** In the words of the page when it has some for this problem, with the picture's name; the check's own text holds a quoted path. */
    function confirmIssueText(dm, issue) {
        const { message } = dm._readinessIssueText(issue);
        const name = String(issue.source_path || '').split(/[\\/]/).pop();
        return message === issue.message || !name ? message : dm._t('dataset.confirmIssueOf', '{name}: {message}', { name, message });
    }

    function renderConfirmIssues(dm, list, report) {
        list.replaceChildren();
        if (!report) return;
        const blockers = report.issues.filter((issue) => issue.severity === 'blocker');
        const shown = (blockers.length > 0 ? blockers : report.issues)
            .slice(0, CONFIRM_ISSUE_PREVIEW_LIMIT);
        for (const issue of shown) {
            const item = document.createElement('li');
            item.className = `severity-${issue.severity}`;
            item.textContent = confirmIssueText(dm, issue);
            item.title = issue.source_path || '';
            list.appendChild(item);
        }
        if (report.total_issues > shown.length) {
            const more = document.createElement('li');
            more.className = 'dataset-confirm-check-more';
            more.textContent = dm._t('dataset.confirmMoreIssues', 'See the full list under Readiness.');
            list.appendChild(more);
        }
    }

    DM._renderConfirmOptions = function (report, state) {
        const skipRow = document.getElementById('dataset-confirm-skip-row');
        const skip = document.getElementById('dataset-confirm-skip-blocked');
        const skipLabel = document.getElementById('dataset-confirm-skip-label');
        const emptyRow = document.getElementById('dataset-confirm-empty-row');
        const allowEmpty = document.getElementById('dataset-confirm-allow-empty');
        const emptyLabel = document.getElementById('dataset-confirm-empty-label');
        const packageNote = document.getElementById('dataset-confirm-package-note');
        if (!skipRow || !skip || !skipLabel || !emptyRow || !allowEmpty || !emptyLabel || !packageNote) {
            throw new Error('Dataset export confirmation options are incomplete');
        }
        const options = this._exportOptionsForPayload();
        const hasPackage = this._hasSelectedTrainerPackage?.() === true;
        const summary = report?.summary;
        skip.checked = options.skip_blocked_items;
        allowEmpty.checked = options.allow_empty_captions;
        if (summary) {
            skipLabel.textContent = this._t('dataset.confirmSkipBlocked',
                'Skip the {count} images with problems and export the rest',
                { count: summary.skippable_items });
            emptyLabel.textContent = this._t('dataset.confirmAllowEmpty',
                'Write an empty caption file for the {count} images with no caption',
                { count: summary.empty_caption_items });
        }
        const skippable = Number(summary?.skippable_items || 0);
        skipRow.hidden = !options.skip_blocked_items && !(skippable > 0 && !hasPackage);
        emptyRow.hidden = !options.allow_empty_captions
            && !(Number(summary?.empty_caption_items || 0) > 0);
        packageNote.hidden = !(hasPackage && skippable > 0 && state === 'blocked');
    };

    DM._renderConfirmCheck = function () {
        const modal = document.getElementById('dataset-confirm-modal');
        if (!modal || modal.hidden) return;
        const status = document.getElementById('dataset-confirm-check-status');
        const issues = document.getElementById('dataset-confirm-check-issues');
        const retry = document.getElementById('btn-dataset-confirm-recheck');
        const go = document.getElementById('btn-dataset-confirm-go');
        if (!status || !issues || !retry || !go) {
            throw new Error('Dataset export confirmation check controls are incomplete');
        }
        // A settings change re-renders this dialog through _setReadinessView.
        if (this._refreshReadinessStaleness?.()) return;
        const view = this._readinessView || { state: 'idle' };
        // Nothing checked for these exact settings yet: Export runs the check.
        if ((view.state === 'idle' || view.state === 'stale') && !view.activeJobId) {
            Promise.resolve().then(() => this._startReadinessCheck?.());
        }
        go.disabled = this._isClearingEarlier || !(EXPORTABLE_READINESS_STATES.has(view.state)
            && view.report
            && this._readinessAcceptedSignature);
        retry.hidden = !CONFIRM_RETRY_STATES.has(view.state);
        status.dataset.state = view.state;
        status.textContent = confirmCheckStatusText(this, view, this._exportOptionsForPayload());
        renderConfirmIssues(this, issues, view.report);
        this._renderConfirmOptions(view.report, view.state);
        this._writeConfirmFolderNote();
    };

    // Opening the confirmation takes focus to Cancel, the safe answer, and
    // closing hands it back, so a keyboard user answers the dialog instead of
    // the Export button behind it.
    let confirmReturnFocus = null;

    DM._cancelConfirmModal = function () {
        this._hideConfirmModal();
        this._resetExportOptions();
    };

    DM._showConfirmModal = function () {
        this._resetExportOptions();
        this._refreshReadinessStaleness?.();
        if (!this._isReadyToExport()) {
            this._validateOutputFolder();
            const wrap = document.querySelector('.dataset-required-label');
            if (this._outputMode() !== 'beside_image' && wrap && !(document.getElementById('dataset-output-folder')?.value || '').trim()) {
                wrap.classList.add('invalid');
            }
            const reason = this._exportDisabledReason();
            this._toast(reason || this._t('dataset.exportDisabledHint',
                'Add at least one image and pick an output folder to enable.'), 'warning');
            return;
        }

        const modal = document.getElementById('dataset-confirm-modal');
        const list = document.getElementById('dataset-confirm-summary');
        if (!modal || !list) return;

        const imageOp = document.getElementById('dataset-image-op')?.value || 'copy';
        const preset = this._currentPreset();
        const outputMode = this._outputMode();
        // The folder the export writes into: with the kohya folder structure
        // on, that is the "<repeats>_<name>" subfolder of the chosen folder.
        const folder = this._effectiveOutputFolder();
        const kohyaSubfolder = this._exportSubfolder();

        // Declared here (before any _t() interpolation) because _t() does NOT
        // HTML-escape its params and the result is written via innerHTML below.
        // User-influenced values (trigger, pattern, folder, naming) must be
        // escaped at the source, not only when the outer label is later escaped.
        // (escapeHtml is the shared helper defined at the top of this IIFE.)

        const actionLabel = outputMode === 'beside_image'
            ? this._t('dataset.confirmActionBeside', 'left in place; only .txt sidecars are written')
            : ((imageOp === 'move')
                ? this._t('dataset.confirmActionMove', 'moved (removed from original location)')
                : this._t('dataset.confirmActionCopy', 'copied (originals stay in place)'));

        let namingLabel = '';
        if (preset === 'keep') {
            namingLabel = this._t('dataset.namingKeepLabel', 'kept as the original filenames');
        } else if (preset === 'renumber') {
            // Mirror _effectivePattern: no trigger exports plain 001.png.
            const trigger = this._canonicalDatasetTrigger(
                document.getElementById('dataset-trigger')?.value || '',
            );
            namingLabel = trigger
                ? this._t('dataset.namingRenumberLabel',
                    'renumbered: {trigger}_001.png, {trigger}_002.png, ...',
                    { trigger: escapeHtml(trigger) })
                : this._t('dataset.namingRenumberPlainLabel', 'renumbered: 001.png, 002.png, ...');
        } else {
            const pattern = document.getElementById('dataset-naming-pattern')?.value || '';
            namingLabel = this._t('dataset.namingCustomLabel',
                'custom pattern: {pattern}', { pattern: escapeHtml(pattern) });
        }

        const logicalCount = this._getLogicalDatasetCount?.() || this.imageIds.length;
        const editedCount = this.captionEdits.size;

        const items = [
            this._t('dataset.confirmSummaryImages',
                '<strong>{count}</strong> images will be {action}',
                { count: logicalCount, action: escapeHtml(actionLabel) }),
            this._t('dataset.confirmSummaryCaptions',
                '<strong>{count}</strong> .txt caption files will be written',
                { count: logicalCount }),
        ];
        if (outputMode === 'beside_image') {
            items.push(this._t('dataset.confirmSummaryBeside',
                'Caption files will be written beside each original image with the same stem.'));
        } else {
            items.splice(1, 0,
                this._t('dataset.confirmSummaryFolder',
                    'Output folder: <code>{folder}</code>',
                    { folder: escapeHtml(folder) }),
                this._t('dataset.confirmSummaryNaming',
                    'Naming: <strong>{naming}</strong>',
                    { naming: escapeHtml(namingLabel) }),
            );
            if (kohyaSubfolder) {
                items.splice(3, 0, this._t('dataset.confirmSummaryKohya',
                    'kohya folder structure: kohya reads repeats = {repeats} from the folder name "{subfolder}".',
                    {
                        repeats: escapeHtml(kohyaSubfolder.split('_')[0]),
                        subfolder: escapeHtml(kohyaSubfolder),
                    }));
            }
        }
        if (editedCount > 0) {
            items.push(this._t('dataset.confirmSummaryEdited',
                '<strong>{count}</strong> have your manually-edited captions',
                { count: editedCount }));
        }
        const withoutPath = Number(this._sidecarCapabilityStats?.().unknown || 0);
        if (withoutPath > 0) {
            items.push(this._t('dataset.confirmSummaryNoPath',
                '<strong>{count}</strong> images have no known file path. They are left out.',
                { count: withoutPath }));
        }
        // innerHTML sink: `items` is trusted markup. Every entry interpolates
        // only numeric counts or escapeHtml()-wrapped strings (action label,
        // folder, naming). Any new item that embeds user-influenced text MUST
        // escapeHtml it before pushing — _t() does not escape its params.
        list.innerHTML = items.map(s => `<li>${s}</li>`).join('');
        void this._addConfirmMaskNote(list);
        const opening = modal.hidden;
        if (opening) {
            const active = document.activeElement;
            confirmReturnFocus = active && active !== document.body && !modal.contains(active) ? active : null;
        }
        modal.hidden = false;
        this._renderConfirmCheck();
        if (opening) document.getElementById('btn-dataset-confirm-cancel')?.focus();
        void this._renderConfirmFolderNote(outputMode, folder);
    };

    /** Masks somebody drew stay behind unless the export is told how to write them: said before it starts. */
    DM._addConfirmMaskNote = async function (list) {
        if (document.getElementById('dataset-mask-export')?.value !== 'none') return;
        const first = list.firstElementChild;
        let count = 0;
        try {
            count = await window.MaskEditor.countSaved(this.imageIds.map(Number));
        } catch (error) {
            window.Logger?.warn?.('the saved masks could not be counted', { message: error.message });
        }
        // Drawn anew meanwhile: that one asks for itself.
        if (!count || list.firstElementChild !== first) return;
        const item = document.createElement('li');
        item.textContent = this._t('dataset.confirmSummaryMasks',
            '{count} pictures have a training mask. It is not exported: "Training masks" is set to "Don\'t export".', { count });
        list.appendChild(item);
    };

    const CONFIRM_FOLDER_POLICY_TEXT = Object.freeze({
        unique: ['dataset.confirmFolderPolicyUnique',
            'Same-name files are kept and the new ones get a number (name_2), so the folder will hold both sets. Pick an empty folder to keep them apart.'],
        overwrite: ['dataset.confirmFolderPolicyOverwrite',
            'Same-name files will be replaced by this export.'],
        skip: ['dataset.confirmFolderPolicySkip',
            'Pictures whose names already exist there are skipped.'],
    });

    // A second export into a folder that already holds files mixes two sets
    // under the default "add a number" setting. Say so before the export;
    // the user still decides (never blocks).
    // Chinese sentences end in a full-width stop and take no space after it.
    DM._joinSentences = (parts) => parts.reduce((text, part) => (
        !text || /[。！？]$/.test(text) ? `${text}${part}` : `${text} ${part}`
    ), '');

    /** The first few file names, with dots when there are more. */
    DM._someNames = (names = [], total = 0) => {
        const listed = (names || []).join(window.I18n?.getLang?.() === 'zh-CN' ? '、' : ', ');
        return Number(total) > (names || []).length ? `${listed}…` : listed;
    };

    DM._renderConfirmFolderNote = async function (outputMode, folder) {
        const note = document.getElementById('dataset-confirm-folder-note');
        if (!note) return;
        this._confirmFolderStatus = null;
        note.hidden = true;
        note.textContent = '';
        this._offerToClearEarlierExport?.(null, folder, outputMode);
        const requestSeq = Number(this._confirmFolderNoteSeq || 0) + 1;
        this._confirmFolderNoteSeq = requestSeq;
        if (outputMode === 'beside_image' || !folder) return;
        let status;
        try {
            const response = await fetch('/api/dataset/output-folder-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ output_folder: folder }),
            });
            if (!response.ok) {
                window.Logger?.warn?.('dataset_output_folder_status_failed', {
                    status_code: response.status,
                    body: (await response.text()).slice(0, 300),
                });
                return;
            }
            status = await response.json();
        } catch (error) {
            window.Logger?.warn?.('dataset_output_folder_status_failed', {
                message: error instanceof Error ? error.message : String(error),
            });
            return;
        }
        if (requestSeq !== this._confirmFolderNoteSeq) return;
        this._confirmFolderStatus = status;
        this._offerToClearEarlierExport?.(status, folder, outputMode);
        this._writeConfirmFolderNote();
    };

    // The check knows more than the folder: after an export with "move" the
    // pictures there can be this very set, and then there are no two sets.
    DM._writeConfirmFolderNote = function () {
        const note = document.getElementById('dataset-confirm-folder-note');
        const status = this._confirmFolderStatus;
        if (!note || !status) return;
        const own = Number(this._readinessView?.report?.summary?.already_there_items || 0);
        const isOnlyThisSet = own > 0 && own >= Number(status.image_count || 0);
        const files = isOnlyThisSet ? 0 : Number(status.file_count || 0);
        // kohya trains every <repeats>_<name> folder in its train dir, so an
        // earlier export with other repeats or another trigger trains twice.
        const siblings = Array.isArray(status.other_kohya_folders) ? status.other_kohya_folders : [];
        const { replaced_files: replaced = 0, replaced_names: names = [] } = this._readinessView?.report?.summary || {};
        note.hidden = !(files > 0) && siblings.length === 0 && !replaced;
        if (note.hidden) return;
        const parts = [];
        if (files > 0) {
            const policy = document.getElementById('dataset-overwrite')?.value || 'unique';
            const [policyKey, policyFallback] = CONFIRM_FOLDER_POLICY_TEXT[policy] || CONFIRM_FOLDER_POLICY_TEXT.unique;
            parts.push(this._t('dataset.confirmFolderHasFiles',
                'This folder already has {files} files, {images} of them pictures.',
                { files, images: Number(status.image_count || 0) }));
            if (status.has_export_manifest === true) {
                parts.push(this._t('dataset.confirmFolderHasExport', 'It already holds an earlier dataset export.'));
            }
            parts.push(this._t(policyKey, policyFallback));
            const changed = this._someNames(status.earlier_export_changed_names, status.earlier_export_changed);
            const canGo = document.getElementById('btn-dataset-confirm-clear-earlier')?.hidden === false;
            if (changed && canGo && !replaced) {
                parts.push(this._t('dataset.confirmFolderChanged',
                    'Changed since that export: {names}. If you move the export to the Recycle Bin, they go as well.', { names: changed }));
            }
        }
        if (replaced) {
            parts.push(this._t('dataset.confirmReplaces',
                'Written over, and possibly changed by you: {names}. The old files go to the Recycle Bin.',
                { names: this._someNames(names, replaced) }));
        }
        if (siblings.length > 0) {
            parts.push(this._t('dataset.confirmKohyaSiblings',
                'The output folder also holds {folders}: kohya trains every such folder, so these pictures could be trained twice. Remove the old folder if it is not wanted.',
                { folders: siblings.join(', ') }));
        }
        note.textContent = this._joinSentences(parts);
    };

    DM._hideConfirmModal = function () {
        const modal = document.getElementById('dataset-confirm-modal');
        if (!modal || modal.hidden) return;
        modal.hidden = true;
        if (confirmReturnFocus?.isConnected) confirmReturnFocus.focus();
        confirmReturnFocus = null;
    };

    // ---------- Run export ----------
    // NOTE (FE-1 2b): _buildExportPayload lives in
    // dataset-maker-local-import.js — the single implementation that
    // handles both gallery ids and local-source items. A part3 copy used
    // to exist here but was wholesale redefined by local-import at load
    // time (dead code), so it was removed. The wire-format key set is
    // pinned by tests/e2e/specs/dataset-payload-contract.spec.ts.

    DM._reportExportStorageError = function (operation, error) {
        const details = {
            operation,
            message: error instanceof Error ? error.message : String(error),
        };
        console.error('dataset_export_session_storage_failed', details);
        this._toast(
            this._t('dataset.exportJobStorageFailed',
                'Export progress could not be saved for refresh recovery: {message}',
                { message: details.message }),
            'error',
            6000,
        );
    };

    DM._storeExportJobId = function (jobId) {
        try {
            sessionStorage.setItem(
                EXPORT_JOB_STORAGE_KEY,
                parseExportJobId(jobId, 'stored job_id'),
            );
        } catch (error) {
            this._reportExportStorageError('write', error);
        }
    };

    DM._readStoredExportJobId = function () {
        try {
            const jobId = sessionStorage.getItem(EXPORT_JOB_STORAGE_KEY);
            return jobId === null ? null : parseExportJobId(jobId, 'stored job_id');
        } catch (error) {
            this._reportExportStorageError('read', error);
            return null;
        }
    };

    DM._clearStoredExportJobId = function () {
        try {
            sessionStorage.removeItem(EXPORT_JOB_STORAGE_KEY);
        } catch (error) {
            this._reportExportStorageError('clear', error);
        }
    };

    // What is exported, as it was when it began: another set may be open while it goes on, and when it ends.
    // Beside the number of the job, for a page that is read again.
    const EXPORT_OF_STORAGE_KEY = `${EXPORT_JOB_STORAGE_KEY}-of`;

    DM._noteExportOf = function (payload) {
        this._exportOf = { name: String(this._activeProject?.name || ''), isMove: payload.image_op === 'move' };
        try {
            sessionStorage.setItem(EXPORT_OF_STORAGE_KEY, JSON.stringify(this._exportOf));
        } catch (error) {
            this._reportExportStorageError('write', error);
        }
    };

    DM._readExportOf = function () {
        try {
            this._exportOf = JSON.parse(sessionStorage.getItem(EXPORT_OF_STORAGE_KEY));
        } catch (error) {
            this._reportExportStorageError('read', error);
        }
    };

    DM._normalizeExportProgress = function (job = {}) {
        const hasResult = job.result && typeof job.result === 'object' && Object.keys(job.result).length > 0;
        const rawResult = hasResult ? job.result : {};
        const activeProgress = rawResult.progress && typeof rawResult.progress === 'object'
            ? rawResult.progress
            : {};
        const terminalResult = hasResult && !rawResult.progress ? rawResult : null;
        return {
            ...job,
            current: Number(job.processed ?? activeProgress.current ?? 0),
            total: Number(job.total ?? activeProgress.total ?? 0),
            exported: Number(activeProgress.exported ?? terminalResult?.exported ?? 0),
            skipped: Number(activeProgress.skipped ?? terminalResult?.skipped ?? 0),
            errors: Number(job.error_count ?? activeProgress.errors ?? terminalResult?.error_count ?? 0),
            recent_errors: Array.isArray(job.error_samples) && job.error_samples.length > 0
                ? job.error_samples
                : (activeProgress.recent_errors || terminalResult?.error_messages || []),
            output_folder: activeProgress.output_folder || terminalResult?.output_folder || '',
            result: terminalResult,
        };
    };

    DM._setExportBusy = function (busy, options = {}) {
        const btn = document.getElementById('btn-dataset-export');
        const progressEl = document.getElementById('dataset-export-progress');
        const cancelBtn = document.getElementById('btn-dataset-export-cancel');
        if (btn) {
            btn.disabled = !!busy;
            btn.dataset.busy = busy ? '1' : '';
        }
        if (progressEl) progressEl.hidden = !busy && !options.keepProgressVisible;
        if (cancelBtn) {
            cancelBtn.hidden = !busy;
            cancelBtn.disabled = !!options.cancelling;
            const cancelKey = options.cancelling ? 'dataset.exportCancelling' : 'common.cancel';
            cancelBtn.dataset.i18n = cancelKey;
            cancelBtn.textContent = this._t(cancelKey, options.cancelling ? 'Cancelling...' : 'Cancel');
        }
        if (!busy) this._updateExportEnabled();
    };

    DM._renderExportProgress = function (progress = {}) {
        const progressEl = document.getElementById('dataset-export-progress');
        const fill = document.getElementById('dataset-export-progress-fill');
        const text = document.getElementById('dataset-export-progress-text');
        const cancelBtn = document.getElementById('btn-dataset-export-cancel');
        if (progressEl) progressEl.hidden = false;

        const view = this._normalizeExportProgress(progress);
        const current = view.current;
        const total = view.total;
        const errors = view.errors;
        const skipped = view.skipped;
        const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((current / total) * 100))) : 0;

        if (fill) {
            fill.classList.toggle('indeterminate', total <= 0);
            if (total > 0) fill.style.width = `${percent}%`;
            else fill.style.width = '';
        }

        if (text) {
            const name = this._exportOf?.name || this._t('dataset.projectUnsavedDraft', 'Unsaved draft');
            text.textContent = [
                total > 0
                    ? this._t('dataset.exportProgress', 'Exporting {current} of {total}', { current, total })
                    : this._t('dataset.exportProgressBegins', 'Exporting...'),
                errors > 0 && this._t('dataset.exportProgressFailed', '{count} failed', { count: errors }),
                skipped > 0 && this._t('dataset.exportProgressSkipped', '{count} skipped', { count: skipped }),
                `“${name}”`,
            ].filter(Boolean).join(' · ');
            text.title = text.textContent;
        }

        if (cancelBtn) {
            const cancelling = this._exportCancelRequested === true;
            cancelBtn.hidden = !['starting', 'queued', 'running'].includes(view.status) && !cancelling;
            cancelBtn.disabled = cancelling;
            const cancelKey = cancelling ? 'dataset.exportCancelling' : 'common.cancel';
            cancelBtn.dataset.i18n = cancelKey;
            cancelBtn.textContent = this._t(cancelKey, cancelling ? 'Cancelling...' : 'Cancel');
        }
    };

    DM._pollExportJob = async function (jobId) {
        let fetchFailures = 0;   // consecutive network / HTTP errors
        let lostJobCount = 0;    // consecutive idle / 404 "no such job" reads
        // Hard safety bounds so a stuck backend job can't spin this loop
        // forever. The previous implementation was ``while (true)`` with
        // no overall timeout and no backoff, which meant a job stuck in
        // ``status: 'running'`` polled at 350ms for the page lifetime.
        const startedAt = Date.now();
        const MAX_POLL_DURATION_MS = 6 * 60 * 60 * 1000; // 6h wall clock
        const MAX_POLL_ITERATIONS = 100_000;             // generous hard cap
        let iterations = 0;
        let delayMs = 350;                               // current backoff
        const MAX_DELAY_MS = 5000;                       // cap after idle
        const IDLE_BACKOFF_THRESHOLD_MS = 60 * 1000;     // back off after 60s idle

        while (true) {
            iterations += 1;
            if (iterations > MAX_POLL_ITERATIONS ||
                (Date.now() - startedAt) > MAX_POLL_DURATION_MS) {
                return {
                    status: 'failed',
                    stale_job_id: false,
                    outcome_unknown: true,
                    error_samples: [this._t('dataset.exportJobTimeout',
                        'Stopped waiting because the export didn\'t finish in time. Check the output folder and export again if files are missing.')],
                };
            }
            let progress;
            try {
                const r = await fetch(`/api/bulk-jobs/${encodeURIComponent(jobId)}`);
                if (r.status === 404) {
                    // No such job — e.g. the backend restarted mid-export.
                    // Allow a short grace window before declaring it lost.
                    lostJobCount += 1;
                    if (lostJobCount >= 3) {
                        return {
                            status: 'failed',
                            stale_job_id: true,
                            outcome_unknown: true,
                            error_samples: [this._t('dataset.exportJobLost',
                                'The export job is gone; the app may have restarted. Check the output folder and export again if files are missing.')],
                        };
                    }
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                    continue;
                }
                if (!r.ok) {
                    const body = await r.text();
                    throw new Error(body.slice(0, 300) || `Progress failed: ${r.status}`);
                }
                progress = parseExportJobResponse(await r.json(), jobId);
                fetchFailures = 0;
            } catch (e) {
                // Transient fetch errors must not produce a fake "export
                // failed" modal — the backend job usually keeps running.
                // Retry, then give up after 3 consecutive failures.
                fetchFailures += 1;
                if (fetchFailures >= 3) throw e;
                await new Promise(resolve => setTimeout(resolve, delayMs));
                continue;
            }
            this._renderExportProgress(progress);

            if (EXPORT_JOB_TERMINAL_STATUSES.has(progress.status)) {
                return progress;
            }
            lostJobCount = 0;
            // Exponential backoff: a long-running export doesn't need 350ms
            // polling; after 60s of running we stretch toward 5s, which is
            // still snappy enough to feel live on a multi-thousand-image job.
            const elapsed = Date.now() - startedAt;
            if (elapsed > IDLE_BACKOFF_THRESHOLD_MS && progress.status === 'running') {
                delayMs = Math.min(MAX_DELAY_MS, Math.round(delayMs * 1.5));
            } else {
                delayMs = 350;
            }
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    };

    DM._startExportJob = async function (payload) {
        // Shown only if the job never starts; a started job reports its own
        // output_folder (the kohya subfolder when that layout is on).
        const folder = payload.output_mode === 'beside_image'
            ? ''
            : (this._effectiveOutputFolder?.() || payload.output_folder || '');
        this._noteExportOf(payload);
        this._setExportBusy(true);
        this._renderExportProgress({
            status: 'starting',
            current: 0,
            total: this._getLogicalDatasetCount?.() || (payload.image_ids?.length || 0) + (payload.image_paths?.length || 0),
            exported: 0,
            skipped: 0,
            errors: 0,
        });

        try {
            const r = await fetch('/api/dataset/export/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (!r.ok) {
                let rawText = '';
                let payload = null;
                try {
                    rawText = await r.text();
                    payload = rawText ? JSON.parse(rawText) : null;
                } catch (_) {
                    payload = null;
                }
                if (r.status === 409) {
                    const hasStructuredCode = payload
                        && typeof payload === 'object'
                        && !Array.isArray(payload)
                        && Object.hasOwn(payload, 'code');
                    if (hasStructuredCode) {
                        this._readinessAcceptedSignature = null;
                        try {
                            const conflict = parseReadinessConflict(payload);
                            const view = this._readinessView || {};
                            this._setReadinessView?.({
                                ...view,
                                state: 'stale',
                                message: `${conflict.message} ${conflict.action}`.trim(),
                                activeJobId: null,
                                report: null,
                            });
                            this._toast(this._t('dataset.exportRecheckNeeded',
                                'Files or settings changed after the check. Press Export to check again.'),
                            'warning');
                        } catch (error) {
                            const view = this._readinessView || {};
                            this._setReadinessView?.({
                                ...view,
                                state: 'error',
                                message: error.message,
                                activeJobId: null,
                                report: null,
                            });
                        }
                        this._updateExportEnabled?.();
                        return;
                    }
                    this._showResultModal('failed', {
                        errorMessages: [exportHttpErrorText(r.status, payload, rawText)],
                        output_folder: folder,
                    });
                    return;
                }
                this._showResultModal('failed', {
                    errorMessages: [exportHttpErrorText(r.status, payload, rawText)],
                    output_folder: folder,
                });
                return;
            }
            const started = parseExportStartResponse(await r.json());
            this._activeExportJobId = started.job_id;
            this._storeExportJobId(this._activeExportJobId);
            this._renderExportProgress({
                status: 'running',
                current: 0,
                total: started.total || 0,
                exported: 0,
                skipped: 0,
                errors: 0,
            });
            const progress = await this._pollExportJob(this._activeExportJobId);
            const view = this._normalizeExportProgress(progress);
            if (EXPORT_JOB_TERMINAL_STATUSES.has(progress.status) || progress.stale_job_id) {
                this._clearStoredExportJobId();
            }
            const result = view.result || {
                status: progress.status === 'cancelled' ? 'cancelled' : 'failed',
                exported: view.exported,
                skipped: view.skipped,
                error_count: view.errors,
                output_folder: view.output_folder || folder,
                error_messages: view.recent_errors,
            };
            // The page stopped waiting: how far the export got is not known.
            if (progress.outcome_unknown) result.outcome_unknown = true;
            invalidateReadinessAfterExport(this, progress, result);
            this._showResultModal(result.status || (progress.status === 'cancelled' ? 'cancelled' : 'ok'), result);
        } catch (e) {
            // Once the job had started, losing track of it says nothing about the files.
            this._showResultModal('failed', {
                errorMessages: [e.message],
                output_folder: folder,
                outcome_unknown: Boolean(this._activeExportJobId),
            });
        } finally {
            this._activeExportJobId = null;
            this._exportCancelRequested = false;
            this._setExportBusy(false);
            const progressEl = document.getElementById('dataset-export-progress');
            if (progressEl) progressEl.hidden = true;
        }
    };

    DM._cancelExportJob = async function () {
        const jobId = this._activeExportJobId || null;
        if (!jobId) {
            this._toast(this._t('dataset.exportJobLost',
                'The export job is gone; the app may have restarted. Check the output folder and export again if files are missing.'), 'error', 5000);
            return;
        }
        this._exportCancelRequested = true;
        this._setExportBusy(true, { cancelling: true, keepProgressVisible: true });
        try {
            const response = await fetch(`/api/bulk-jobs/${encodeURIComponent(jobId)}/cancel`, {
                method: 'POST',
            });
            if (!response.ok) {
                throw new Error(window.apiErrorText(await response.json().catch(() => ({})), String(response.status)));
            }
            this._renderExportProgress(parseExportJobResponse(await response.json(), jobId));
        } catch (e) {
            this._toast(this._t('dataset.exportStopFailed', 'The export could not be stopped: {reason}', { reason: e.message }), 'error', 4000);
            this._exportCancelRequested = false;
            this._setExportBusy(true, { keepProgressVisible: true });
        }
    };

    DM._resumeExportProgress = async function () {
        if (this._exportResumeChecked) return;
        this._exportResumeChecked = true;
        const jobId = this._readStoredExportJobId();
        if (!jobId) return;
        this._activeExportJobId = jobId;
        this._readExportOf();
        this._setExportBusy(true, { keepProgressVisible: true });
        try {
            const finalProgress = await this._pollExportJob(jobId);
            const view = this._normalizeExportProgress(finalProgress);
            if (EXPORT_JOB_TERMINAL_STATUSES.has(finalProgress.status) || finalProgress.stale_job_id) {
                this._clearStoredExportJobId();
            }
            const result = view.result || {
                status: finalProgress.status === 'cancelled' ? 'cancelled' : 'failed',
                exported: view.exported,
                skipped: view.skipped,
                error_count: view.errors,
                output_folder: view.output_folder,
                error_messages: view.recent_errors,
            };
            if (finalProgress.outcome_unknown) result.outcome_unknown = true;
            invalidateReadinessAfterExport(this, finalProgress, result);
            this._showResultModal(result.status || 'failed', result);
        } catch (e) {
            this._toast(this._t('dataset.exportResumeFailed', 'How far the last export got could not be read: {reason}', { reason: e.message }), 'warning', 5000);
        } finally {
            this._activeExportJobId = null;
            this._exportCancelRequested = false;
            this._setExportBusy(false);
            const progressEl = document.getElementById('dataset-export-progress');
            if (progressEl) progressEl.hidden = true;
        }
    };

    DM._runExport = async function () {
        if (!this._isReadyToExport()) {
            this._cancelConfirmModal();
            this._toast(this._exportDisabledReason(), 'warning');
            return;
        }
        if (!this._hasAcceptedReadiness?.()) {
            // Not checked for these exact settings yet: the dialog runs the
            // check and enables its confirm button when it passes.
            const modal = document.getElementById('dataset-confirm-modal');
            if (modal && !modal.hidden) this._renderConfirmCheck();
            else this._showConfirmModal();
            return;
        }
        this._hideConfirmModal();
        const report = this._readinessView?.report;
        if (!report || typeof report.report_id !== 'string' || typeof report.input_fingerprint !== 'string') {
            this._readinessAcceptedSignature = null;
            this._setReadinessView?.({
                ...(this._readinessView || {}),
                state: 'error',
                message: 'The accepted Readiness report is missing its export proof.',
                activeJobId: null,
                report: null,
            });
            this._updateExportEnabled?.();
            return;
        }
        const payload = {
            ...this._buildExportPayload(),
            readiness_report_id: report.report_id,
            readiness_input_fingerprint: report.input_fingerprint,
        };
        this._resetExportOptions();
        await this._startExportJob(payload);
    };

    // ---------- Result modal ----------
    let resultReturnFocus = null;
    DM._showResultModal = function (status, data) {
        const modal = document.getElementById('dataset-result-modal');
        const statusEl = document.getElementById('dataset-result-status');
        const titleEl = document.getElementById('dataset-result-title');
        const detailEl = document.getElementById('dataset-result-detail');
        const errorsBox = document.getElementById('dataset-result-errors');
        const errorsList = document.getElementById('dataset-result-error-list');
        const openFolderBtn = document.getElementById('btn-dataset-open-folder');
        if (!modal) return;

        const resolved = ['ok', 'partial', 'failed', 'cancelled'].includes(status) ? status : 'failed';
        const folder = data.output_folder || '';
        const exported = Number(data.exported || 0);
        const errors = Number(data.error_count || (data.errorMessages?.length || 0));
        const skipped = Number(data.skipped || 0);
        const errorMessages = data.error_messages || data.errorMessages || [];
        const warnings = Array.isArray(data.warnings) ? data.warnings : [];
        const detailMessages = [
            ...warnings.map(warning => (
                `Warning: ${warning.message} Backup: ${warning.backup_path}`
            )),
            ...errorMessages,
        ];

        if (statusEl) {
            statusEl.className = `dataset-result-status ${resolved}`;
            const mark = resolved === 'ok' && warnings.length > 0
                ? 'i-alert'
                : ({ ok: 'i-check', partial: 'i-alert', cancelled: 'i-stop' }[resolved] || 'i-close');
            if (window.UiIcon) window.UiIcon.fill(statusEl, mark);
        }
        if (titleEl) {
            const map = { ok: 'dataset.resultOk', partial: 'dataset.resultPartial', failed: 'dataset.resultFailed', cancelled: 'dataset.resultCancelled' };
            const def = { ok: 'Done!', partial: 'Partial success', failed: 'Export failed', cancelled: 'Export cancelled' };
            titleEl.textContent = resolved === 'ok' && warnings.length > 0
                ? this._t('dataset.resultOkWarnings', 'Done with warnings')
                : this._t(map[resolved], def[resolved]);
        }
        if (detailEl) {
            // escapeHtml is the shared helper defined at the top of this IIFE.
            let html = '';
            if (resolved === 'ok') {
                html = this._t('dataset.resultDetailOk',
                    '<strong>{count}</strong> image+caption pairs exported to <code>{folder}</code>',
                    { count: exported, folder: escapeHtml(folder) });
                if (skipped > 0) {
                    html += ` ${this._t('dataset.resultDetailSkipped',
                        '<strong>{count}</strong> images were skipped.', { count: skipped })}`;
                }
            } else if (resolved === 'partial') {
                html = this._t('dataset.resultDetailPartial',
                    '<strong>{exported}</strong> exported, <strong>{errors}</strong> failed, <strong>{skipped}</strong> skipped. Files are in <code>{folder}</code>',
                    { exported, errors, skipped, folder: escapeHtml(folder) });
            } else if (resolved === 'cancelled') {
                html = this._t('dataset.resultDetailCancelled',
                    'Export stopped. <strong>{exported}</strong> image+caption pairs were written before cancellation. Files are in <code>{folder}</code>',
                    { exported, folder: escapeHtml(folder) });
            } else if (exported > 0) {
                html = this._t('dataset.resultDetailFailedAfter',
                    'The export stopped on an error after <strong>{exported}</strong> image+caption pairs were written. Files are in <code>{folder}</code>. Check the error details below.',
                    { exported, folder: escapeHtml(folder) });
            } else if (data.outcome_unknown) {
                html = this._t('dataset.resultDetailUnknown',
                    'It is not known how far the export got. Check <code>{folder}</code> before exporting again; the error details are below.',
                    { folder: escapeHtml(folder || this._t('dataset.outputFolderFallback', 'the output folder')) });
            } else {
                html = this._t('dataset.resultDetailFailed',
                    'No files were written. Check the error details below.');
            }
            // innerHTML sink: `html` is trusted markup. The only user-influenced
            // value (folder) is escapeHtml()-wrapped in every branch above and
            // counts are numeric. _t() does not escape params, so any future
            // param carrying user text must be escapeHtml()'d before this point.
            detailEl.innerHTML = html;
        }
        if (errorsBox && errorsList) {
            if (detailMessages.length === 0) {
                errorsBox.hidden = true;
                errorsList.innerHTML = '';
            } else {
                errorsBox.hidden = false;
                errorsList.innerHTML = detailMessages.map(m => `<li>${String(m).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</li>`).join('');
            }
        }
        if (openFolderBtn) {
            openFolderBtn.dataset.folder = folder;
            openFolderBtn.disabled = !folder;
        }
        // Closing hands focus back to what had it, so a keyboard user is not
        // dropped on <body> after the dialog goes away.
        if (modal.hidden) {
            const active = document.activeElement;
            resultReturnFocus = active && active !== document.body && !modal.contains(active) ? active : null;
        }
        modal.hidden = false;
        document.getElementById('btn-dataset-result-close')?.focus();

        // Reload captions if export succeeded — DB tags may have updated via sidecars
        // (no-op for now; placeholder for future automatic refresh).
    };

    DM._hideResultModal = function () {
        const modal = document.getElementById('dataset-result-modal');
        if (!modal || modal.hidden) return;
        modal.hidden = true;
        if (resultReturnFocus?.isConnected) resultReturnFocus.focus();
        resultReturnFocus = null;
    };

    // Escape answers a Dataset dialog like its own Close or Cancel button.
    // Capture phase + stopPropagation keeps the same keypress from also
    // reaching other Escape handlers behind the dialog (the More menu, Gallery
    // selection clearing).
    function closeOnEscape(modalId, close) {
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            const modal = document.getElementById(modalId);
            if (!modal || modal.hidden) return;
            // A dialog opened above this one owns the key; it closes first.
            const openDialogs = document.querySelectorAll('.modal.visible, .dataset-modal:not([hidden])');
            if ([...openDialogs].some(dialog => dialog !== modal)) return;
            event.preventDefault();
            event.stopPropagation();
            close();
        }, true);
    }
    closeOnEscape('dataset-result-modal', () => DM._hideResultModal());
    closeOnEscape('dataset-confirm-modal', () => DM._cancelConfirmModal());

    DM._openOutputFolder = async function () {
        const btn = document.getElementById('btn-dataset-open-folder');
        const folder = btn?.dataset?.folder || '';
        if (!folder) return;
        try {
            await fetch('/api/open-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: folder }),
            });
        } catch {
            this._toast(`Folder: ${folder}`, 'info', 6000);
        }
    };
})();
