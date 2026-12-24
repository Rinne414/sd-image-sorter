/**
 * gallery/metadata-editor.js — change the info inside a picture file from the large view, with an exact undo.
 * Classic script: joins the ONE unsealed window.Gallery object declared in
 * gallery/base.js, which loads FIRST (the shared consts + module helpers
 * live there); index.html lists the family in original line order.
 */
Object.assign(window.Gallery, {
    // ============== Metadata Editing from Gallery ==============
    // The edit goes into the file itself, so the format is that of the file.
    _EDITABLE_FORMATS: { png: 'png', webp: 'webp', jpg: 'jpg', jpeg: 'jpg' },

    _editableFormat(path) {
        const extension = String(path || '').split('.').pop().toLowerCase();
        return this._EDITABLE_FORMATS[extension] || null;
    },

    openMetadataEditor() {
        const image = this._lastModalImage;
        if (!image || !image.id) return;

        const { $, showToast } = getGalleryAppContext();
        const modal = $('#metadata-editor-modal');
        if (!modal) return;
        if (!this._editableFormat(image.path)) {
            showToast?.(this._t('modal.editOtherFormat', null, 'Only PNG, WebP and JPG files can hold this info'), 'info');
            return;
        }

        // Populate form fields with current data
        const parsedData = this._lastParsedData || {};
        $('#meta-edit-prompt').value = image.prompt || '';
        $('#meta-edit-negative').value = image.negative_prompt || '';
        $('#meta-edit-seed').value = parsedData.seed || '';
        $('#meta-edit-sampler').value = parsedData.sampler || '';
        $('#meta-edit-steps').value = parsedData.steps || '';
        $('#meta-edit-cfg').value = parsedData.cfg_scale || '';
        $('#meta-edit-checkpoint').value = parsedData.model || image.checkpoint || '';
        $('#meta-edit-loras').value = Array.isArray(image.loras) ? image.loras.join(', ') : '';

        modal.dataset.imageId = image.id;
        modal.dataset.imagePath = image.path || '';
        showModal('metadata-editor-modal');
    },

    async saveMetadataEdit() {
        const { $, showToast } = getGalleryAppContext();
        const API = getRequiredGalleryAPI();
        const modal = $('#metadata-editor-modal');
        if (!modal) return;

        const imageId = Number(modal.dataset.imageId);
        const sourcePath = modal.dataset.imagePath;
        if (!imageId || !sourcePath) {
            showToast?.(this._t('modal.editNoPath', null, 'Cannot save: image path not found'), 'error');
            return;
        }

        const typed = (id) => $(id).value.trim();
        const metadata = {
            prompt: typed('#meta-edit-prompt'),
            negative: typed('#meta-edit-negative'),
            seed: typed('#meta-edit-seed'),
            sampler: typed('#meta-edit-sampler'),
            steps: typed('#meta-edit-steps'),
            cfg_scale: typed('#meta-edit-cfg'),
            model: typed('#meta-edit-checkpoint'),
            loras: typed('#meta-edit-loras')
        };

        let saved;
        try {
            saved = await API.saveEditedMetadata(sourcePath, sourcePath, this._editableFormat(sourcePath), metadata, true);
        } catch (error) {
            showToast?.(formatUserError(error, this._t('modal.editFailed', null, 'Failed to save metadata')), 'error');
            return;
        }

        hideModal('metadata-editor-modal');
        showToast?.(
            this._t('modal.metadataUpdated', null, 'Metadata updated'),
            'success',
            saved.undo_token ? {
                duration: 10000,
                actionLabel: this._t('modal.undo', null, 'Undo'),
                onAction: () => this.undoMetadataEdit(imageId, saved.undo_token)
            } : {}
        );
        const notes = API.editedInfoNotes(saved);
        if (notes.length) showToast?.(notes.join(' '), 'warning', { duration: 12000 });
        await this._showEditedPicture(imageId);
    },

    async undoMetadataEdit(imageId, undoToken) {
        const { showToast } = getGalleryAppContext();
        try {
            await getRequiredGalleryAPI().undoEditedMetadata(undoToken);
        } catch (error) {
            showToast?.(formatUserError(error, this._t('modal.undoFailed', null, 'Failed to restore metadata')), 'error');
            return;
        }
        showToast?.(this._t('modal.metadataRestored', null, 'Metadata restored'), 'info');
        await this._showEditedPicture(imageId);
    },

    /** The file has changed: the card and the open picture show what it says now. */
    async _showEditedPicture(imageId) {
        const { showToast } = getGalleryAppContext();
        try {
            const { image, tags } = await getRequiredGalleryAPI().getImage(imageId);
            this._updateGalleryCardInPlace(imageId, image);
            if (this._lastModalImage?.id === imageId) this._hydratePreview(image, tags);
        } catch (error) {
            showToast?.(formatUserError(error, this._t('modal.failedReparse', null, 'Could not read the image info again')), 'error');
        }
    },

    _updateGalleryCardInPlace(imageId, updatedImage) {
        const card = document.querySelector(`#view-gallery .gallery-item[data-id="${imageId}"]`);
        if (!card) return;

        // Update prompt text if visible
        const promptEl = card.querySelector('.gallery-item-prompt');
        if (promptEl) {
            promptEl.textContent = updatedImage.prompt || '';
            promptEl.title = updatedImage.prompt || '';
        }

        // Update checkpoint badge if visible
        const checkpointEl = card.querySelector('.gallery-item-checkpoint');
        if (checkpointEl && updatedImage.checkpoint) {
            checkpointEl.textContent = updatedImage.checkpoint;
            checkpointEl.title = updatedImage.checkpoint;
        }
    }
});
