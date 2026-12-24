/**
 * Dataset Maker — output-mode gating (folder vs beside_image) + naming preset/preview + export readiness.
 * Moved VERBATIM from dataset-maker-part3.js L18-132 + L449-526.
 * Load order is pinned by the ordered async=false loader in dataset/core.js.
 */
(function () {
    'use strict';
    if (!window.DatasetMaker) return;
    const DM = window.DatasetMaker;

    // ---------- Caption rendering ----------
    DM._outputMode = function () {
        return document.querySelector('input[name="dataset-output-mode"]:checked')?.value || 'folder';
    };

    // ---------- kohya folder layout ----------
    // kohya-ss reads one "<repeats>_<name>" folder per concept and takes the
    // repeat count from the folder name. The page composes the name and the
    // backend only validates it (services/dataset_export/folder_layout.py), so
    // the path shown here is the path the export writes.
    const KOHYA_LAYOUT_STORAGE_KEY = 'sd-image-sorter-dataset-kohya-layout';
    const KOHYA_CONCEPT_MAX_LENGTH = 80;
    const KOHYA_CONCEPT_FALLBACK = 'dataset';
    const KOHYA_CONCEPT_DROPPED = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
    const KOHYA_CONCEPT_SPACES = /[\s\u0085]+/g;

    function safeKohyaConcept(raw) {
        const cleaned = String(raw || '').normalize('NFC')
            .replace(KOHYA_CONCEPT_DROPPED, '')
            .trim()
            .replace(KOHYA_CONCEPT_SPACES, '_');
        // Code points, not UTF-16 units: never cut a surrogate pair.
        const clipped = Array.from(cleaned).slice(0, KOHYA_CONCEPT_MAX_LENGTH).join('');
        return clipped.replace(/^\.+/, '').replace(/\.+$/, '');
    }

    DM._kohyaLayoutEnabled = function () {
        return this._outputMode() === 'folder'
            && document.getElementById('dataset-kohya-layout')?.checked === true;
    };

    // Trigger word first, then the project name; empty means the backend's
    // "dataset" fallback.
    DM._kohyaConcept = function () {
        const trigger = this._canonicalDatasetTrigger?.(
            document.getElementById('dataset-trigger')?.value || '',
        ) || '';
        for (const raw of [trigger, this._activeProject?.name || '']) {
            const concept = safeKohyaConcept(raw);
            if (concept) return concept;
        }
        return '';
    };

    DM._exportSubfolder = function () {
        if (!this._kohyaLayoutEnabled()) return '';
        const repeats = Number.parseInt(document.getElementById('dataset-est-repeats')?.value || '', 10);
        const shown = Number.isSafeInteger(repeats) && repeats > 0 ? repeats : 10;
        return `${shown}_${this._kohyaConcept() || KOHYA_CONCEPT_FALLBACK}`;
    };

    DM._joinOutputPath = function (folder, child) {
        const base = String(folder || '').trim();
        if (!base || !child) return base;
        const separator = base.includes('\\') && !base.includes('/') ? '\\' : '/';
        return `${base.replace(/[\\/]+$/, '')}${separator}${child}`;
    };

    // The folder the export writes into (the kohya subfolder when it is on).
    DM._effectiveOutputFolder = function () {
        const folder = document.getElementById('dataset-output-folder')?.value?.trim() || '';
        return this._joinOutputPath(folder, this._exportSubfolder());
    };

    DM._exportLayoutPayloadFields = function () {
        const kohya = this._kohyaLayoutEnabled();
        return {
            folder_layout: kohya ? 'kohya' : 'flat',
            kohya_concept: kohya ? this._kohyaConcept() : '',
        };
    };

    function bindKohyaLayout(dm) {
        const box = document.getElementById('dataset-kohya-layout');
        if (!box || box.dataset.bound === '1') return;
        box.dataset.bound = '1';
        try {
            if (localStorage.getItem(KOHYA_LAYOUT_STORAGE_KEY) === '0') box.checked = false;
        } catch { /* storage unavailable: keep the default */ }
        const refresh = () => {
            dm._markReadinessStale?.();
            dm._refreshPairChip?.();
            dm._refreshExportPreview?.();
        };
        box.addEventListener('change', () => {
            try {
                localStorage.setItem(KOHYA_LAYOUT_STORAGE_KEY, box.checked ? '1' : '0');
            } catch { /* storage unavailable: the choice lasts this session */ }
            refresh();
        });
        document.getElementById('dataset-est-repeats')?.addEventListener('input', refresh);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => bindKohyaLayout(DM), { once: true });
    } else {
        bindKohyaLayout(DM);
    }

    // ``unknown`` counts only local items with no file path: the export payload
    // cannot include them. Library items always resolve their path on the
    // backend, so a missing capability hint does not make them unknown.
    DM._sidecarCapabilityStats = function () {
        const ids = Array.from(this.imageIds || []);
        let besideReady = 0;
        let cacheOnly = 0;
        let unknown = 0;
        for (const id of ids) {
            const meta = this.meta?.get?.(Number(id)) || {};
            const token = String(meta.folder_scan_token || '').trim();
            if (token) {
                if (this.localManifestTokens?.has?.(token)) continue;
                besideReady += 1;
                continue;
            }
            if (this.isLocalId?.(id) && !this.localItemPaths?.get?.(Number(id))) {
                unknown += 1;
                continue;
            }
            const capability = String(meta.sidecar_capability || '').trim();
            if (capability === 'cache_only') cacheOnly += 1;
            else besideReady += 1;
        }
        if (this.localManifestTokens) {
            for (const [token, source] of this.localManifestTokens.entries()) {
                const total = Number(source?.total || 0) || 0;
                const excluded = source?.excludedPaths?.size || 0;
                const count = Math.max(0, total - excluded);
                if (count <= 0) continue;
                besideReady += count;
            }
        }
        return { total: besideReady + cacheOnly + unknown, besideReady, cacheOnly, unknown };
    };

    DM._baseExportDisabledReason = function () {
        if ((this.imageIds || []).length === 0) {
            return this._t('dataset.exportNeedImages', 'Add at least one image to enable export.');
        }
        const trainerReason = this._trainerContractDisabledReason?.() || '';
        if (trainerReason) return trainerReason;
        const outputMode = this._outputMode();
        if (outputMode === 'beside_image') {
            const stats = this._sidecarCapabilityStats();
            if (stats.total <= 0) {
                return this._t('dataset.exportNeedBesideSource',
                    'Use Gallery or folder path scan images before writing .txt beside originals.');
            }
            // Items with no known path are left out (the confirm dialog and
            // the output-mode note say how many); they never block the rest.
            return '';
        }
        if (!(document.getElementById('dataset-output-folder')?.value || '').trim()) {
            return this._t('dataset.exportNeedFolder', 'Pick an output folder to enable folder export.');
        }
        return '';
    };

    DM._exportDisabledReason = function () {
        const baseReason = this._baseExportDisabledReason();
        if (baseReason) return baseReason;
        const subjectCropReason = this._subjectCropDisabledReason?.();
        if (subjectCropReason) return subjectCropReason;
        const bucketResizeReason = this._bucketResizeDisabledReason?.();
        if (bucketResizeReason) return bucketResizeReason;
        const watermarkRemovalReason = this._watermarkRemovalDisabledReason?.();
        if (watermarkRemovalReason) return watermarkRemovalReason;
        return '';
    };

    DM._syncSourceCapabilityStatus = function () {
        const status = document.getElementById('dataset-sidecar-source-status');
        if (!status) return;
        const stats = this._sidecarCapabilityStats();
        if (stats.total <= 0) {
            status.textContent = this._t('dataset.sidecarSourceStatusEmpty',
                'On export a same-name .txt can go beside each picture, however it came in.');
            return;
        }
        // Only the kinds that are really there: "0 unknown" told nobody anything.
        status.textContent = [
            ['dataset.sidecarSourceStatus', '{count} pictures can get a .txt beside the original.', stats.besideReady],
            ['dataset.sidecarSourceStatusCopies', 'Only as a copy inside the program: {count}. The .txt goes beside that copy.', stats.cacheOnly],
            ['dataset.sidecarSourceStatusUnknown', 'No known place on disk: {count}. No .txt can go beside those.', stats.unknown],
        ].filter(([, , count]) => count > 0)
            .map(([key, text, count]) => this._t(key, text, { count }))
            .join(this._t('dataset.sentenceGap', ' '));
    };

    DM._syncOutputModeUi = function () {
        this._syncTrainerOutputControls?.();
        const outputMode = this._outputMode();
        const stats = this._sidecarCapabilityStats();
        const warning = document.getElementById('dataset-beside-image-warning');
        const besideRadio = document.querySelector('input[name="dataset-output-mode"][value="beside_image"]');
        const folderRadio = document.querySelector('input[name="dataset-output-mode"][value="folder"]');
        // Items with no known path never disable this mode: they are left
        // out and the note below says how many. cache_only items write beside
        // their imported app-data copy (the import notice promises this).
        const trainerPackageSelected = this._hasSelectedTrainerPackage?.() === true;
        if (besideRadio) {
            besideRadio.disabled = trainerPackageSelected;
        }
        const effectiveMode = this._outputMode();
        document.querySelectorAll('[data-export-folder-only]').forEach((el) => {
            el.hidden = effectiveMode === 'beside_image';
        });
        if (warning) {
            if (effectiveMode === 'beside_image' && stats.unknown > 0) {
                warning.hidden = false;
                warning.textContent = this._t('dataset.outputModeBesideUnknown',
                    '{count} images have no known file path, so they are left out. The rest get a .txt beside the original.',
                    { count: stats.unknown });
            } else if (effectiveMode === 'beside_image') {
                warning.hidden = false;
                warning.textContent = this._t('dataset.outputModeBesideActive',
                    'This will write same-name .txt files next to the original images and will not copy or move image files.');
            } else {
                warning.hidden = true;
                warning.textContent = '';
            }
        }
        this._refreshPairChip?.();
        this._syncSourceCapabilityStatus?.();
    };

    // ---------- Naming preset ----------
    DM._currentPreset = function () {
        const checked = document.querySelector('input[name="dataset-naming-preset"]:checked');
        return checked ? checked.value : 'keep';
    };

    DM._effectivePattern = function () {
        const preset = this._currentPreset();
        if (preset === 'keep') return '{filename}';
        // v3.5.0 audit MED-5: with no trigger word, '{trigger}_{index}'
        // exported files named '_001.png'. Drop the orphaned underscore.
        const hasTrigger = !!this._canonicalDatasetTrigger(
            document.getElementById('dataset-trigger')?.value || '',
        );
        const renumberPattern = hasTrigger ? '{trigger}_{index:03d}' : '{index:03d}';
        if (preset === 'renumber') return renumberPattern;
        // custom
        return document.getElementById('dataset-naming-pattern')?.value || renumberPattern;
    };

    DM._onPresetChange = function () {
        const preset = this._currentPreset();
        const customRow = document.getElementById('dataset-custom-row');
        if (customRow) customRow.hidden = (preset !== 'custom');
        this._updateNamingPreview();
        this._markReadinessStale?.();
    };

    DM._updateNamingPreview = function () {
        const previewEl = document.getElementById('dataset-naming-preview');
        if (!previewEl) return;
        const preset = this._currentPreset();
        if (preset !== 'renumber') {
            previewEl.textContent = '';
            return;
        }
        // Mirror _effectivePattern exactly: no trigger word -> plain '001',
        // so the preview never promises a name the export won't produce.
        const trigger = this._canonicalDatasetTrigger(
            document.getElementById('dataset-trigger')?.value || '',
        );
        const sampleStem = trigger ? `${trigger}_001` : '001';
        const firstId = (this.imageIds || [])[0];
        const filename = this.meta?.get?.(firstId)?.filename || '';
        const match = String(filename).match(/\.([^.]+)$/);
        const ext = match ? match[1].toLowerCase() : 'png';
        previewEl.textContent = `${sampleStem}.${ext}  +  ${sampleStem}.txt`;
    };

    // ---------- Export readiness ----------
    DM._validateOutputFolder = function () {
        const wrap = document.querySelector('.dataset-required-label');
        if (this._outputMode() === 'beside_image') {
            if (wrap) {
                wrap.classList.toggle('valid', true);
                wrap.classList.toggle('invalid', false);
            }
            return true;
        }
        const value = (document.getElementById('dataset-output-folder')?.value || '').trim();
        if (!wrap) return !!value;
        wrap.classList.toggle('valid', !!value);
        wrap.classList.toggle('invalid', false);  // only mark invalid after blur/submit attempt
        return !!value;
    };

    DM._isReadyToExport = function () {
        return !this._exportDisabledReason();
    };

    DM._updateExportEnabled = function () {
        const btn = document.getElementById('btn-dataset-export');
        const hint = document.getElementById('dataset-export-disabled-hint');
        const ready = this._isReadyToExport();
        if (btn) btn.disabled = !ready;
        if (hint) {
            hint.hidden = ready;
            if (!ready) {
                hint.removeAttribute('data-i18n');
                hint.textContent = this._exportDisabledReason();
            }
        }
        this._syncOutputModeUi?.();
        this._refreshExportPreview?.();
    };
})();
