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

    // The names of the fields as the server knows them, and where they stand on the page.
    _EDITED_FIELDS: {
        prompt: '#meta-edit-prompt',
        negative_prompt: '#meta-edit-negative',
        seed: '#meta-edit-seed',
        sampler: '#meta-edit-sampler',
        steps: '#meta-edit-steps',
        cfg_scale: '#meta-edit-cfg',
        model: '#meta-edit-checkpoint',
        loras: '#meta-edit-loras',
    },

    /** What the info of the picture says about each field of the form. */
    _editedFieldsOf(image, params) {
        const model = params.model || image.checkpoint;
        return {
            prompt: image.prompt,
            negative_prompt: image.negative_prompt,
            seed: params.seed ?? params.noise_seed,
            sampler: params.sampler ?? params.sampler_name,
            steps: params.steps,
            cfg_scale: params.cfg_scale ?? params.cfg ?? params.scale,
            model: Array.isArray(model) ? model[0] : model,
            loras: Array.isArray(image.loras) ? image.loras.join(', ') : '',
        };
    },

    _typedFields() {
        return Object.fromEntries(Object.entries(this._EDITED_FIELDS)
            .map(([name, selector]) => [name, document.querySelector(selector).value.trim()]));
    },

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

        const params = this._lastParsedData?.generation_params || {};
        Object.entries(this._editedFieldsOf(image, params)).forEach(([name, value]) => {
            $(this._EDITED_FIELDS[name]).value = value ?? '';
        });

        modal.dataset.imageId = image.id;
        modal.dataset.imagePath = image.path || '';
        // The form has no field for the size, so it goes along as it is.
        modal.dataset.size = params.size || (image.width && image.height ? `${image.width}x${image.height}` : '');
        this._fieldsWhenOpened = this._typedFields();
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

        const typed = this._typedFields();
        const same = Object.keys(typed).filter((name) => typed[name] === this._fieldsWhenOpened[name]);
        if (same.length === Object.keys(typed).length) {
            hideModal('metadata-editor-modal');
            return;
        }

        const opened = this._fieldsWhenOpened;
        let saved;
        try {
            saved = await API.saveEditedMetadata(sourcePath, sourcePath, this._editableFormat(sourcePath),
                { ...typed, size: modal.dataset.size }, true, [...same, 'size']);
        } catch (error) {
            showToast?.(formatUserError(error, this._t('modal.editFailed', null, 'Failed to save metadata')), 'error');
            return;
        }

        // Closed meanwhile and opened for another picture: that one stays open.
        if (this._fieldsWhenOpened === opened) hideModal('metadata-editor-modal');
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
