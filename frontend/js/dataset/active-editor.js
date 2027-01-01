/**
 * Dataset Maker — active-image editor: _setActive dispatch + gallery branch, full-res bar, remove/revert, empty editor, zoom, caption diff, workbench keyboard.
 * Moved VERBATIM from dataset-maker-part2.js L1-27, L115-317,
 * L1194-1216, L1438-1457, L1538-1598. (The _activeChangedHooks registry
 * initializer that lived at part2 L114 now lives in dataset/core.js —
 * lead-approved deviation.)
 * Load order is pinned by the ordered async=false loader in dataset/core.js.
 */
/**
 * Dataset Maker - Part 2 (active image, caption rendering, export flow,
 * modals). Loaded by dataset-maker.js as a sibling so each file stays
 * within easy reading length.
 *
 * Adds methods to ``window.DatasetMaker``.
 */
(function () {
    'use strict';
    if (!window.DatasetMaker) return;
    const DM = window.DatasetMaker;

    // ---------- Active image + caption editor ----------
    DM._zoomLevel = 1;
    DM._queueViewMode = (() => {
        try { return localStorage.getItem('sd-image-sorter-dataset-queue-mode') || 'grid'; }
        catch { return 'grid'; }
    })();

    DM._thumbSrc = function (id, size = 128) {
        const numericId = Number(id);
        const meta = this.meta.get(numericId) || {};
        if (this.isLocalId && this.isLocalId(numericId)) {
            return meta.thumb_b64 ? `data:image/jpeg;base64,${meta.thumb_b64}` : '';
        }
        return `/api/image-thumbnail/${numericId}?size=${size}`;
    };

    DM._setActive = function (imageId) {
        const id = Number(imageId);
        // Typing is taken over after a pause: what was typed just now would be written over by the
        // next picture's typing, and would be missing when this one is opened again.
        if (Number(this.activeId) !== id) this._flushPendingDatasetEdits?.();
        if (this.isLocalId?.(id) && typeof this._setActiveLocal === 'function') {
            // Local-source items (negative ids) render via the branch in
            // dataset-maker-local-import.js. NOTE: the local branch never
            // refreshed the split view or updated the caption diff —
            // gallery-only hooks below guard on isLocalId themselves to
            // preserve that.
            this._setActiveLocal(id);
        } else {
            this._setActiveGallery(id);
        }
        for (const hook of this._activeChangedHooks) hook.call(this, id);
    };

    DM._setActiveGallery = function (id) {
        if (!this.imageIds.includes(id)) return;
        this.activeId = id;
        const meta = this.meta.get(id) || {};
        const filename = meta.filename || `#${id}`;

        const img = document.getElementById('dataset-editor-image');
        const empty = document.getElementById('dataset-editor-empty');
        const ta = document.getElementById('dataset-editor-textarea');
        const actions = document.getElementById('dataset-editor-actions');
        const filenameEl = document.getElementById('dataset-editor-filename');
        const zoomBar = document.getElementById('dataset-zoom-toolbar');

        if (img) {
            img.src = this._fullResMode ? this._fullSizeSrc(id) : this._thumbSrc(id, 1024);
            img.alt = filename;
            img.hidden = false;
            let usedFallback = false;
            img.onerror = () => {
                if (!usedFallback) {
                    usedFallback = true;
                    img.src = this._thumbSrc(id, 1024);
                    return;
                }
                img.removeAttribute('src');
                img.hidden = true;
                if (empty) empty.hidden = false;
            };
        }
        if (empty) empty.hidden = true;
        if (filenameEl) filenameEl.textContent = filename;
        if (zoomBar) zoomBar.hidden = false;

        // Reset zoom on image change
        this._zoomLevel = 1;
        this._applyZoom();

        const caption = this.captionEdits.has(id)
            ? this.captionEdits.get(id)
            : (this.captions.get(id) || '');
        if (ta) {
            ta.value = caption;
            ta.hidden = false;
        }
        if (actions) actions.hidden = false;

        this._highlightActiveQueueItem();
        this._scrollActiveQueueItemIntoView?.();
        this._renderTagPills?.();
        this._ensureFullResButtons();
    };

    DM._fullResMode = false;

    DM._ensureFullResButtons = function () {
        const wrap = document.getElementById('dataset-editor-image-wrap');
        if (!wrap || wrap.querySelector('.dataset-fullres-bar')) return;
        const bar = document.createElement('div');
        bar.className = 'dataset-fullres-bar';
        const button = (icon, key, words, titleKey, title, press) => {
            const node = document.createElement('button');
            node.type = 'button';
            node.className = 'btn btn-ghost btn-small dataset-fullres-btn';
            node.dataset.i18nTitle = titleKey;
            node.title = this._t(titleKey, title);
            const label = document.createElement('span');
            label.dataset.i18n = key;
            label.textContent = this._t(key, words);
            node.append(window.UiIcon.svg(icon), label);
            node.addEventListener('click', press);
            return node;
        };
        const btnOne = button('i-maximize', 'dataset.fullSize', 'Full size',
            'dataset.fullResCurrent', 'Show this picture in its full size', () => this._loadFullResCurrent());
        const btnAll = button('i-images', 'dataset.fullSizeAlways', 'Always full size',
            'dataset.fullResAll', 'Show every picture in its full size (slower)', () => this._toggleFullResAll());
        btnAll.setAttribute('aria-pressed', String(this._fullResMode));
        bar.append(btnOne, btnAll);
        wrap.appendChild(bar);
    };

    /** A picture outside the library has no original here, only a large preview. */
    DM._fullSizeSrc = function (id) {
        return this.isLocalId?.(Number(id)) ? this._thumbSrc(id, 2048) : `/api/image-file/${id}`;
    };

    DM._loadFullResCurrent = function () {
        const img = document.getElementById('dataset-editor-image');
        if (!img || this.activeId == null) return;
        img.src = this._fullSizeSrc(this.activeId);
    };

    DM._toggleFullResAll = function () {
        this._fullResMode = !this._fullResMode;
        document.querySelector('.dataset-fullres-btn[aria-pressed]')?.setAttribute('aria-pressed', String(this._fullResMode));
        const img = document.getElementById('dataset-editor-image');
        if (img && this.activeId != null) {
            img.src = this._fullResMode ? this._fullSizeSrc(this.activeId) : this._thumbSrc(this.activeId, 1024);
        }
        this._toast(
            this._fullResMode
                ? this._t('dataset.fullResOnToast', 'Full resolution mode ON')
                : this._t('dataset.fullResOffToast', 'Full resolution mode OFF (thumbnails)'),
            'info', 2000
        );
    };

    // Walk the queue order but only land on images the queue filter shows,
    // so next/previous never opens a hidden image (and still works when an
    // edit just filtered the active image out).
    DM._stepActive = function (delta) {
        if (this.activeId == null || this.imageIds.length === 0) return;
        const idx = this.imageIds.indexOf(Number(this.activeId));
        if (idx < 0) return;
        const shown = new Set(this._queueIdsForCurrentFilter());
        const total = this.imageIds.length;
        for (let step = 1; step <= total; step += 1) {
            const next = this.imageIds[(((idx + delta * step) % total) + total) % total];
            if (shown.has(next)) {
                this._setActive(next);
                return;
            }
        }
    };

    DM._removeActive = async function () {
        if (this.activeId == null) return;
        const id = Number(this.activeId);
        const msg = this._t('dataset.confirmRemove', 'Remove this image from the dataset?');
        if (!(await window.App.confirmAsync({ message: msg, okKey: 'common.remove' }))) return;
        this._removeImageById(id);
        this._saveSession();
    };

    DM._reviewUndoStack = [];

    DM._dropImageForReview = function (imageId) {
        const id = Number(imageId);
        const idx = this.imageIds.indexOf(id);
        if (idx < 0) return;
        const snapshot = {
            id,
            index: idx,
            caption: this.captions.get(id),
            captionEdit: this.captionEdits.get(id),
            nlCaption: this.nlCaptions?.get?.(id),
            nlEdit: this.nlEdits?.get?.(id),
            captionType: this.captionType?.get?.(id),
            localPath: this.localItemPaths?.get?.(id),
            localDsId: this.localItemDsIds?.get?.(id),
        };
        this._removeImageById(id);
        this._reviewUndoStack.push(snapshot);
        this._saveSession();
        this._toast?.(
            this._t('dataset.droppedForReview', 'Dropped from dataset (Z to undo)'),
            'info',
            1800
        );
    };

    DM._undoReviewDrop = function () {
        const snapshot = this._reviewUndoStack.pop();
        if (!snapshot) {
            this._toast?.(
                this._t('dataset.nothingToUndoDrop', 'Nothing to undo'),
                'info',
                1400
            );
            return;
        }
        const insertAt = Math.min(snapshot.index, this.imageIds.length);
        this.imageIds.splice(insertAt, 0, snapshot.id);
        if (snapshot.caption != null) this.captions.set(snapshot.id, snapshot.caption);
        if (snapshot.captionEdit != null) this.captionEdits.set(snapshot.id, snapshot.captionEdit);
        if (snapshot.nlCaption != null) this.nlCaptions?.set?.(snapshot.id, snapshot.nlCaption);
        if (snapshot.nlEdit != null) this.nlEdits?.set?.(snapshot.id, snapshot.nlEdit);
        if (snapshot.captionType != null) this.captionType?.set?.(snapshot.id, snapshot.captionType);
        if (snapshot.localPath != null) this.localItemPaths?.set?.(snapshot.id, snapshot.localPath);
        if (snapshot.localDsId != null) this.localItemDsIds?.set?.(snapshot.id, snapshot.localDsId);
        this._renderQueue();
        this._updateCount();
        this._updateExportEnabled();
        this._setActive(snapshot.id);
        this._saveSession();
        // The drop announced that the image left; announce its return so the
        // export header, review console and caches count it again.
        window.dispatchEvent(new CustomEvent('dataset:changed', { detail: { added: snapshot.id } }));
        this._toast?.(
            this._t('dataset.undidReviewDrop', 'Restored last dropped image'),
            'info',
            1800
        );
    };

    DM._removeImageById = function (imageId) {
        const id = Number(imageId);
        if (!this.imageIds.includes(id)) return;
        this._supersedeCaptionFetch?.();
        const idx = this.imageIds.indexOf(id);
        const shownIdx = this._queueIdsForCurrentFilter().indexOf(id);
        this.imageIds.splice(idx, 1);
        this.captions.delete(id);
        if (typeof this._deleteCaptionEditForDatasetRemoval === 'function') {
            this._deleteCaptionEditForDatasetRemoval(id);
        } else {
            this.captionEdits.delete(id);
        }
        this._undoStacks?.delete?.(id);
        this._queueSelection.delete(id);
        // NL/type maps too — local ids are deterministic (sha1 of path), so a
        // leaked entry resurfaces on re-import (2026-07 pin-sweep finding #2).
        this.nlCaptions?.delete?.(id);
        this.nlEdits?.delete?.(id);
        this.captionType?.delete?.(id);
        if (this.localItemPaths && this.isLocalId && this.isLocalId(id)) {
            this.localItemPaths.delete(id);
            this.localItemDsIds?.delete?.(id);
        }
        const wasActive = Number(this.activeId) === id;
        if (wasActive) this.activeId = null;
        this._renderQueue();
        this._renderImportGallery();
        this._updateCount();
        this._updateExportEnabled();
        this._updateMultiSelectUI();
        if (this.imageIds.length === 0) {
            this._renderEmptyEditor();
        } else if (wasActive) {
            // Move on within what the queue shows; a filter that now shows
            // nothing falls back to the full order.
            const shown = this._queueIdsForCurrentFilter();
            this._setActive(shownIdx >= 0 && shown.length > 0
                ? shown[Math.min(shownIdx, shown.length - 1)]
                : this.imageIds[Math.min(idx, this.imageIds.length - 1)]);
        }
        this._syncSourceCapabilityStatus?.();
        this._syncOutputModeUi?.();
        this._saveSession?.();
        // Notify derived caches (confidence pills, vocab cache) that an
        // image left the dataset so they don't serve stale entries for
        // an id that may be re-added later with different tags.
        window.dispatchEvent(new CustomEvent('dataset:changed', { detail: { removed: id } }));
    };

    // ---------- One step back for the two texts of a picture ----------
    const CAPTION_STEPS = 20;
    const WRITTEN = { tags: 'captionEdits', sentence: 'nlEdits' };

    /** A step holds the tags as text, or { tags, sentence } as they were written; null = nothing was written there. */
    DM._keepCaptionStep = function (id, texts) {
        this._undoStacks.set(id, [...(this._undoStacks.get(id) || []), texts].slice(-CAPTION_STEPS));
    };

    /** Before a version is saved over them: steps back to "nothing written" name the text that stood there. */
    DM._nameUnwrittenSteps = function (id) {
        const shown = { tags: this._booruTextFor(id), sentence: this._nlTextFor(id) };
        const named = (step) => (typeof step === 'string' ? step : Object.fromEntries(
            Object.entries(step).map(([name, text]) => [name, text ?? shown[name]])));
        if (this._undoStacks.has(id)) this._undoStacks.set(id, this._undoStacks.get(id).map(named));
    };

    /** The fields, the list and the marks follow what this picture's texts are now. */
    DM._showCaptionTexts = function (id) {
        if (Number(this.activeId) === id) {
            const field = document.getElementById('dataset-editor-textarea');
            if (field) field.value = this._booruTextFor(id);
            this._refreshActiveCaptionBoxes?.();
            this._renderTagPills?.();
            this._updateCaptionDiff?.(id);
            this._renderAnnotationLedger?.();
        }
        this._refreshQueueItem(id);
        this._saveSession?.();
        window.dispatchEvent(new CustomEvent('dataset:changed'));
    };

    /** The last change of this picture's texts goes back; isTagsOnly: the last one of its tags. False when there is none. */
    DM._undoCaptionStep = function (id, { isTagsOnly = false } = {}) {
        this._flushPendingDatasetEdits();
        const steps = [...(this._undoStacks.get(id) || [])];
        const at = steps.map((step) => !isTagsOnly || typeof step === 'string' || step.tags !== undefined).lastIndexOf(true);
        if (at < 0) return false;
        const [step] = steps.splice(at, 1);
        this._undoStacks.set(id, steps);
        const texts = typeof step === 'string' ? { tags: step } : step;
        for (const [name, map] of Object.entries(WRITTEN)) {
            if (texts[name] === undefined) continue;
            if (texts[name] === null) this[map].delete(id);
            else this[map].set(id, texts[name]);
        }
        this._showCaptionTexts(id);
        return true;
    };

    /** Back to what the program wrote, in the texts this picture exports, also behind a saved version; Undo brings it back. */
    DM._revertActiveCaption = function () {
        if (this.activeId == null) return;
        this._flushPendingDatasetEdits();
        const id = Number(this.activeId);
        const type = this._captionTypeFor(id);
        const exported = { tags: type !== 'nl', sentence: type !== 'booru' };
        const program = { tags: this.captions.get(id) || '', sentence: this.nlCaptions.get(id) || '' };
        const shown = () => ({ tags: this._booruTextFor(id), sentence: this._nlTextFor(id) });
        const now = shown();
        const isOther = (name, map) => program[name] !== now[name] && (program[name].trim() !== '' || this[map].has(id));
        const written = Object.entries(WRITTEN).filter(([name, map]) => exported[name] && isOther(name, map));
        if (!written.length) {
            this._toast(this._t('dataset.nothingToRevertCaption', 'You changed nothing in this caption.'), 'info', 2500);
            return;
        }
        this._keepCaptionStep(id, Object.fromEntries(written.map(([name, map]) => [name, this[map].get(id) ?? null])));
        for (const [name, map] of written) {
            this[map].delete(id);
            if (program[name].trim() && shown()[name] !== program[name]) this[map].set(id, program[name]);
        }
        this._showCaptionTexts(id);
    };

    DM._renderEmptyEditor = function () {
        const img = document.getElementById('dataset-editor-image');
        const empty = document.getElementById('dataset-editor-empty');
        const ta = document.getElementById('dataset-editor-textarea');
        const actions = document.getElementById('dataset-editor-actions');
        const filenameEl = document.getElementById('dataset-editor-filename');
        if (img) img.hidden = true;
        if (empty) empty.hidden = false;
        const emptyText = empty?.querySelector?.('.dataset-editor-empty-text');
        if (emptyText) {
            emptyText.textContent = this._t('dataset.editorEmpty',
                'Pick an image from the queue on the left to edit its caption.');
        }
        if (ta) ta.hidden = true;
        if (actions) actions.hidden = true;
        if (filenameEl) filenameEl.textContent = '';
        // The tags of the last picture, what was changed in them and their count belong to nobody now.
        const diff = document.getElementById('dataset-caption-diff');
        if (diff) diff.hidden = true;
        this._renderTagPills?.();
        window.SeparationConsole?._updateTokenCounter?.();
    };

    // ---------- Zoom controls ----------
    DM._applyZoom = function () {
        const img = document.getElementById('dataset-editor-image');
        const label = document.getElementById('dataset-zoom-label');
        if (img) img.style.transform = `scale(${this._zoomLevel})`;
        if (label) label.textContent = Math.round(this._zoomLevel * 100) + '%';
    };

    DM._zoomIn = function () {
        this._zoomLevel = Math.min(this._zoomLevel + 0.25, 5);
        this._applyZoom();
    };

    DM._zoomOut = function () {
        this._zoomLevel = Math.max(this._zoomLevel - 0.25, 0.25);
        this._applyZoom();
    };

    DM._zoomReset = function () {
        this._zoomLevel = 1;
        this._applyZoom();
    };

    // ---------- Zoom event bindings ----------
    (function initZoomBindings() {
        document.getElementById('btn-dataset-zoom-in')
            ?.addEventListener('click', () => DM._zoomIn());
        document.getElementById('btn-dataset-zoom-out')
            ?.addEventListener('click', () => DM._zoomOut());
        document.getElementById('btn-dataset-zoom-reset')
            ?.addEventListener('click', () => DM._zoomReset());

        const wrap = document.getElementById('dataset-editor-image-wrap');
        if (wrap) {
            wrap.addEventListener('wheel', (e) => {
                if (!e.ctrlKey) return;
                e.preventDefault();
                if (e.deltaY < 0) DM._zoomIn();
                else DM._zoomOut();
            }, { passive: false });
        }
    })();

    // ---------- Caption diff indicator ----------
    /** What the texts are now, beside what the program wrote. */
    DM._updateCaptionDiff = function (id) {
        const el = document.getElementById('dataset-caption-diff');
        if (!el) return;
        const type = this._captionTypeFor(id);
        const split = (text) => new Set(String(text || '').split(',').map((tag) => tag.trim()).filter(Boolean));
        const original = split(this.captions.get(id));
        const edited = type !== 'nl' && this.captions.has(id) ? split(this._booruTextFor(id)) : original;
        const added = [...edited].filter((tag) => !original.has(tag)).length;
        const removed = [...original].filter((tag) => !edited.has(tag)).length;
        const isOtherSentence = type !== 'booru'
            && String(this._nlTextFor(id) || '').trim() !== String(this.nlCaptions.get(id) || '').trim();
        if (!added && !removed && !isOtherSentence) {
            el.hidden = true;
            return;
        }
        // Built as nodes with translated words (it read "+4 tags" in the Chinese UI).
        const part = (className, key, fallback, count) => {
            const span = document.createElement('span');
            span.className = className;
            span.textContent = this._t(key, fallback, { count });
            return span;
        };
        const parts = [];
        if (added > 0) parts.push(part('dataset-diff-added', 'dataset.diffAdded', '+{count} tags', added));
        if (removed > 0) parts.push(part('dataset-diff-removed', 'dataset.diffRemoved', '-{count} tags', removed));
        if (isOtherSentence) parts.push(part('dataset-diff-sentence', 'dataset.diffSentence', 'sentence changed'));
        el.replaceChildren(...parts.flatMap((node, index) => (index ? [document.createTextNode(', '), node] : [node])));
        el.hidden = false;
    };

    // Update the caption diff on image change (former _setActive wrapper).
    DM._activeChangedHooks.push(function () {
        if (this.activeId != null) this._updateCaptionDiff(Number(this.activeId));
    });

    // ---------- Keyboard shortcuts for workbench ----------
    document.addEventListener('keydown', function (e) {
        const view = document.getElementById('view-dataset');
        // Views switch with the .active class (never [hidden]); without this,
        // Delete in the Gallery or Censor Edit removed the dataset's image.
        if (!view || !view.classList.contains('active')) return;
        // A dialog on top owns the keyboard.
        if (document.querySelector('.modal.visible, .dataset-modal:not([hidden])')) return;
        const maker = view.querySelector('.dataset-maker');
        if (!maker || maker.dataset.activeTab !== 'workbench') return;
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        // Ctrl+A / Ctrl+D / Alt+Left are the browser's, not step / drop / back.
        if (KeyGuard.hasModifier(e)) return;

        switch (e.key) {
            case 'a':
            case 'A':
            case 'ArrowLeft':
                e.preventDefault();
                DM._stepActive(-1);
                break;
            case 'd':
            case 'D':
            case 'ArrowRight':
                e.preventDefault();
                DM._stepActive(1);
                break;
            case 'Delete':
                e.preventDefault();
                DM._removeActive();
                break;
            case 'x':
            case 'X':
                e.preventDefault();
                if (DM.activeId != null) DM._dropImageForReview(DM.activeId);
                break;
            case 'z':
            case 'Z':
                e.preventDefault();
                DM._undoReviewDrop();
                break;
        }
    });
})();
