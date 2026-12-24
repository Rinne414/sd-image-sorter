/**
 * gallery/selection.js — gallery.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/gallery.js pre-cut
 * lines 1866-2064 (of 4,708): selection system (toggle/range/all/invert/clear/sync).
 * Classic script: joins the ONE unsealed window.Gallery object declared in
 * gallery/base.js, which loads FIRST (the shared consts + module helpers
 * live there); index.html lists the family in original line order.
 */
Object.assign(window.Gallery, {
    _emitSelectionChanged(AppState) {
        const { getSelectedGalleryCount } = getGalleryAppContext();
        const detail = {
            selectionMode: Boolean(AppState.selectionMode),
            selectedCount: typeof getSelectedGalleryCount === 'function'
                ? getSelectedGalleryCount()
                : AppState.selectedIds.size,
            selectionScope: AppState.selectionScope || 'visible',
        };
        window.dispatchEvent(new CustomEvent('selection-state-changed', { detail }));
        document.dispatchEvent(new CustomEvent('selection-state-changed', { detail }));
    },

    _finalizeSelectionChange(AppState, updateSelectionUI) {
        this.syncSelectionState();
        if (updateSelectionUI) updateSelectionUI();
        this._emitSelectionChanged(AppState);
    },

    getVisibleGalleryIds() {
        // A stack tile stands for every picture of its run.
        return Array.from(document.querySelectorAll('#gallery-grid .gallery-item[data-id]'))
            .flatMap((item) => (item.dataset.runIds ? item.dataset.runIds.split(',') : [item.dataset.id]))
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id));
    },

    /** From one place of the page's list to another, the closest pictures under the results included. */
    selectRange(startIndex, endIndex, { additive = false } = {}) {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex)) return;

        const pictures = galleryPageList();
        let lower = Math.max(0, Math.min(startIndex, endIndex));
        let upper = Math.min(pictures.length - 1, Math.max(startIndex, endIndex));
        if (this._widenRangeToStacks) [lower, upper] = this._widenRangeToStacks(lower, upper);
        const ids = pictures.slice(lower, upper + 1).map((image) => Number(image.id));
        this.lastSelectedIndex = endIndex;
        if (additive && this._changeFilteredSelection(ids, true)) return;
        updatePickedPictures((picked) => ids.forEach((id) => picked.add(id)), { scope: 'loaded', startOver: !additive });
        this._finalizeSelectionChange(AppState, updateSelectionUI);
    },

    handleSelectionInteraction(event, imageId, index) {
        // The closest pictures carry no index of their own: their place in the page's list counts.
        const place = Number.isInteger(index)
            ? index
            : galleryPageList().findIndex((image) => Number(image.id) === Number(imageId));
        const normalizedIndex = place >= 0 ? place : null;
        const additive = Boolean(event?.ctrlKey || event?.metaKey);

        if (event?.shiftKey && this.lastSelectedIndex !== null && normalizedIndex !== null) {
            this.selectRange(this.lastSelectedIndex, normalizedIndex, { additive });
            return;
        }

        this.toggleSelection(imageId);
        if (normalizedIndex !== null) {
            this.lastSelectedIndex = normalizedIndex;
        }
    },

    selectAllVisible() {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        const visibleIds = this.getVisibleGalleryIds();
        updatePickedPictures((picked) => visibleIds.forEach((id) => picked.add(id)));
        this._finalizeSelectionChange(AppState, updateSelectionUI);
    },

    invertVisibleSelection() {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        const visibleIds = this.getVisibleGalleryIds();
        updatePickedPictures((picked) => visibleIds.forEach((id) => {
            if (!picked.delete(id)) picked.add(id);
        }));
        this._finalizeSelectionChange(AppState, updateSelectionUI);
    },

    clearSelection() {
        const { AppState, updateSelectionState, updateSelectionUI } = getGalleryAppContext();
        updateSelectionState((selection) => {
            selection.selectedIds = new Set();
            selection.scope = 'visible';
            selection.filterKey = null;
            selection.selectionToken = null;
            selection.selectionTotal = 0;
        });
        this.lastSelectedIndex = null;
        this._finalizeSelectionChange(AppState, updateSelectionUI);
    },

    toggleSelection(imageId) {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        const normalizedImageId = Number.isFinite(Number(imageId)) ? Number(imageId) : imageId;
        const isNowSelected = !isGalleryImageSelected(AppState, normalizedImageId);
        if (this._changeFilteredSelection([normalizedImageId], isNowSelected)) return;

        updatePickedPictures((picked) => {
            if (isNowSelected) picked.add(normalizedImageId);
            else picked.delete(normalizedImageId);
        });

        // Update DOM element if it exists in the current view. A stack tile
        // (Group runs) carries its first picture's id: it stays marked only
        // while every picture of its run is selected.
        const item = document.querySelector(`.gallery-item[data-id="${normalizedImageId}"]`);
        const runIds = item?.dataset.runIds ? item.dataset.runIds.split(',') : null;
        const tileSelected = runIds ? this._isTileSelected(AppState, normalizedImageId, runIds) : isNowSelected;
        if (item) {
            item.classList.toggle('selected', tileSelected);
            item.setAttribute('aria-selected', tileSelected ? 'true' : 'false');
        }

        // Update virtual list's rendered item directly if available
        if (this.useVirtualScroll && this.virtualList) {
            this.virtualList.toggleItemClass(normalizedImageId, 'selected', tileSelected);
        }

        // Also update legacy VirtualGallery if it's active
        if (window.VirtualGallery && window.VirtualGallery.initialized) {
            window.VirtualGallery.updateItemSelection(normalizedImageId, isNowSelected);
        }

        this._emitSelectionChanged(AppState);
        if (updateSelectionUI) updateSelectionUI();
    },

    /**
     * "Everything in this filter", held as a token, is all results but the ones
     * left out: picking or dropping pictures changes those. False when the
     * selection is not held that way.
     */
    _changeFilteredSelection(imageIds, shouldSelect) {
        const { AppState } = getGalleryAppContext();
        if (!AppState.selectionToken || !window.App?.isFilteredSelectionActiveForCurrentFilters?.()) return false;
        const leftOut = new Set([...AppState.selectedIds].map(Number));
        imageIds.forEach((id) => (shouldSelect ? leftOut.delete(id) : leftOut.add(id)));
        if (shouldSelect && imageIds.some((id) => window.GalleryClosest?.find(id))) {
            this._nameFilteredSelection(leftOut, imageIds);
        } else {
            this._leaveOutOfFilteredSelection(leftOut);
        }
        return true;
    },

    _leaveOutOfFilteredSelection(leftOut) {
        const { showToast } = getGalleryAppContext();
        const sayFailed = (reason) => showToast?.(`${this._t(
            'selection.exclusionRefreshFailed',
            null,
            'Could not update the filtered selection. The previous selection was restored.'
        )} ${reason}`, 'error');
        const updateExclusions = window.App?.updateFilteredSelectionExclusions;
        if (typeof updateExclusions !== 'function') {
            sayFailed('Selection refresh is unavailable.');
            return;
        }
        Promise.resolve(updateExclusions(leftOut))
            .catch((error) => sayFailed(error instanceof Error ? error.message : String(error)));
    },

    /**
     * One of the closest pictures joins "everything in this filter". They show
     * only under a fully loaded result, so the selection can name its pictures.
     */
    _nameFilteredSelection(leftOut, imageIds) {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        const results = AppState.images.map((image) => Number(image.id)).filter((id) => !leftOut.has(id));
        updatePickedPictures(
            (picked) => [...results, ...imageIds].forEach((id) => picked.add(id)),
            { scope: 'filtered', startOver: true }
        );
        this._finalizeSelectionChange(AppState, updateSelectionUI);
    },

    /** A tile is selected when its picture is; a stack when every picture of its run is. */
    _isTileSelected(AppState, imageId, runIds) {
        return runIds && runIds.length
            ? runIds.every((id) => isGalleryImageSelected(AppState, id))
            : isGalleryImageSelected(AppState, imageId);
    },

    syncSelectionState() {
        const { AppState, updateSelectionUI } = getGalleryAppContext();
        document.querySelectorAll('.gallery-item').forEach((item) => {
            const runIds = item.dataset.runIds ? item.dataset.runIds.split(',') : null;
            const isSelected = this._isTileSelected(AppState, item.dataset.id, runIds);
            item.classList.toggle('selected', isSelected);
            item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        });

        if (updateSelectionUI) updateSelectionUI();
    },

    _setContextImageSelection(imageId, shouldSelect) {
        const app = window.App || {};
        if (typeof app.setSelectionMode === 'function' && !app.AppState?.selectionMode) {
            app.setSelectionMode(true, { clearSelectionWhenDisabled: false });
        }

        if (isGalleryImageSelected(app.AppState, Number(imageId)) !== shouldSelect) this.toggleSelection(imageId);
        app.resetSelectionDataCache?.();
    },

});
