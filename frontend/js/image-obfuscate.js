/**
 * SD Image Sorter - Image Obfuscation Workspace
 *
 * Clipboard-first workflow:
 * - drag, browse, or paste images into queue
 * - encode/decode into previewable PNG results
 * - copy single result to clipboard when browser allows
 * - keep download as fallback, not the only path
 */

(function () {
    'use strict';

    const NAMES_AT_ONCE = 200;

    const ImageObfuscator = {
        _queue: [],
        _processing: false,
        _languageBound: false,
        _eventsBound: false,
        _pasteShortcutBound: false,

        init() {
            const dropZone = document.getElementById('obfuscate-drop-zone');
            const fileInput = document.getElementById('obfuscate-file-input');
            if (!dropZone || !fileInput) return;

            if (this._eventsBound) {
                this._syncCompatModeUI();
                this._renderQueue();
                return;
            }
            this._eventsBound = true;
            // The chat disguise mode lives in image-disguise.js and shares this queue.
            window.ImageDisguise?.init?.(this);
            this._bindDropZone(dropZone, fileInput);
            this._bindPasteShortcut();
            document.getElementById('obfuscate-compat-mode')?.addEventListener('change', () => {
                this._syncCompatModeUI();
                this._revealAdvancedSettingsForCaveat();
            });

            document.getElementById('obfuscate-password')?.addEventListener('input', () => this._sayPassword());
            document.getElementById('obfuscate-btn-encode')?.addEventListener('click', () => this._processAll('encode'));
            document.getElementById('obfuscate-btn-decode')?.addEventListener('click', () => this._processAll('decode'));
            document.getElementById('obfuscate-btn-clear')?.addEventListener('click', () => this._clearQueue());

            // Settings toggle
            document.getElementById('obfuscate-settings-toggle')?.addEventListener('click', () => {
                const panel = document.getElementById('obfuscate-advanced-settings');
                if (panel) panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
            });

            // Preview modal
            document.getElementById('obfuscate-preview-close')?.addEventListener('click', () => this._closePreview());
            document.getElementById('obfuscate-preview-modal')?.querySelector('.modal-backdrop')?.addEventListener('click', () => this._closePreview());
            document.getElementById('obfuscate-preview-copy')?.addEventListener('click', () => this._copyPreviewItem());
            document.getElementById('obfuscate-preview-download')?.addEventListener('click', () => this._downloadPreviewItem());

            // Batch download
            document.getElementById('obfuscate-btn-download-all')?.addEventListener('click', () => this._downloadAllAsZip());

            if (!this._languageBound) {
                document.addEventListener('languageChanged', () => {
                    this._syncCompatModeUI();
                    this._renderQueue();
                });
                this._languageBound = true;
            }

            this._syncCompatModeUI();
            this._renderQueue();
        },

        _t(key, fallback, params) {
    const value = window.I18n.t(key, params);
    return value && value !== key ? value : window.I18n.format(fallback, params);
},

        _getBaseName(item) {
            if (!item) return 'image';
            const edited = String(item.editedName || '').trim();
            if (edited) return edited;
            return String(item.name || 'image').replace(/\.[^.]+$/, '') || 'image';
        },

        _getResultName(item, extension) {
            return `${this._getBaseName(item)}${extension}`;
        },

        _bindDropZone(dropZone, fileInput) {
            const onDragOver = (event) => {
                event.preventDefault();
                dropZone.classList.add('drag-over');
            };
            const onDragLeave = (event) => {
                event.preventDefault();
                dropZone.classList.remove('drag-over');
            };
            const onDrop = (event) => {
                event.preventDefault();
                dropZone.classList.remove('drag-over');
                // A picture dragged out of QQ or another chat app is its file location.
                const dropped = window.LocalPicture.take(event.dataTransfer, (files) => this._addFiles(files), { many: true });
                if (!dropped.taken) window.LocalPicture.tellMissing(dropped.reason);
            };

            dropZone.addEventListener('dragover', onDragOver);
            dropZone.addEventListener('dragleave', onDragLeave);
            dropZone.addEventListener('drop', onDrop);
            dropZone.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (event) => {
                const files = Array.from(event.target.files || []);
                if (files.length) this._addFiles(files);
                event.target.value = '';
            });
        },

        _bindPasteShortcut() {
            if (this._pasteShortcutBound) return;
            this._pasteShortcutBound = true;
            document.addEventListener('paste', async (event) => {
                const readerPanel = document.getElementById('reader-tool-panel-obfuscation');
                const readerView = document.getElementById('view-reader');
                if (!readerPanel || !readerView) return;
                const panelActive = readerPanel.classList.contains('active');
                const readerActive = readerView.classList.contains('active');
                if (!panelActive || !readerActive) return;

                // Pasting text into a field stays a text paste; a picture still joins the queue.
                const target = event.target;
                if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
                    const imageFiles = window.LocalPicture.inspect(event.clipboardData).files;
                    if (!imageFiles.length) return;
                    event.preventDefault();
                    this._addFiles(imageFiles);
                    return;
                }

                // A picture copied in QQ or another chat app is its file location:
                // the original file wins over the pasted bitmap.
                event.preventDefault();
                const pasted = window.LocalPicture.take(event.clipboardData, (files) => this._addFiles(files), {
                    many: true,
                    preferLocation: true,
                });
                if (!pasted.taken) window.LocalPicture.tellMissing(pasted.reason, { clipboard: true });
            });
        },

        /** Big Tomato's password is four digits; what else is typed there does less than it seems, or nothing. */
        _sayPassword() {
            const says = document.getElementById('obfuscate-password-says');
            if (!says) return;
            const typed = document.getElementById('obfuscate-password')?.value || '';
            const isUsed = this._getCompatMode() === 'big_tomato' && Boolean(typed);
            const key = window.ObfuscateEngine.parsePassword(typed);
            const isNone = key.step === 1 && !key.extraWidth && !key.extraHeight;
            says.hidden = !isUsed || (!isNone && /^\d{4}$/.test(typed));
            says.classList.toggle('is-none', isNone);
            says.textContent = isNone
                ? this._t('tools.passwordIsNone', 'This works like no password: anyone can restore the picture. The password is 4 digits, such as 0512.')
                : this._t('tools.passwordOnlyDigits', 'Only digits among the first 4 characters count. For the Big Tomato site use exactly 4 digits, such as 0512.');
        },

        _statusLabel(status) {
            const labels = {
                pending: this._t('tools.statusPending', 'Pending'),
                processing: this._t('tools.statusProcessing', 'Processing'),
                done: this._t('tools.statusDone', 'Done'),
                error: this._t('tools.statusError', 'Error'),
                needs_cover: this._t('disguise.statusNeedsCoverShort', 'Needs a cover'),
                packed: this._t('disguise.statusPacked', 'In the packed disguise'),
            };
            return labels[status] || status;
        },

        /** What the row says: what was done with the picture, and that the result is only here until it is downloaded. */
        _statusText(item) {
            const disguise = window.ImageDisguise?.statusText?.(item) || '';
            const way = item.compatMode ? [this._compatModeLabel(item.compatMode)] : [];
            const unsure = item.wasNotScrambled
                ? this._t('tools.statusNotScrambled', 'This picture was not scrambled here: restoring it only mixed it up')
                : this._t('tools.statusStillScrambled', 'Still looks scrambled: check the password and the mode');
            const restored = item.isStillScrambled ? unsure : this._t('tools.statusDecoded', 'Restored');
            const done = { encode: this._t('tools.statusEncoded', 'Protected'), decode: restored }[item.mode];
            const parts = disguise ? [disguise]
                : item.status === 'done' && done ? [done, ...way]
                    : [this._statusLabel(item.status), ...(item.mode ? [this._actionLabel(item.mode)] : []), ...way];
            // A disguise is written into its folder when it is made; everything else is only on this page.
            if (item.resultUrl && item.disguise) parts.push(window.ImageDisguise.savedText(item));
            else if (item.resultUrl && item.savedUrl !== item.resultUrl) parts.push(this._t('tools.notDownloaded', 'not downloaded yet'));
            return parts.join(' · ');
        },

        /** Downloaded: the row stops saying that it is not; only its line is written again. */
        _noteDownloaded(items) {
            items.forEach((item) => {
                item.savedUrl = item.resultUrl;
                const line = document.querySelector(`#obfuscate-queue .obfuscate-item[data-index="${this._queue.indexOf(item)}"] .obfuscate-item-status`);
                if (line) line.textContent = this._statusText(item);
            });
        },

        _actionLabel(action) {
            const labels = {
                encode: this._t('tools.encode', 'Protect'),
                decode: this._t('tools.decode', 'Restore'),
            };
            return labels[action] || action;
        },

        _compatModeLabel(compatMode) {
            const labels = {
                big_tomato: this._t('tools.compatBigTomatoShort', 'Big Tomato'),
                small_tomato: this._t('tools.compatSmallTomatoShort', 'Small Tomato'),
            };
            return labels[compatMode] || compatMode;
        },

        _getCompatMode() {
            return document.getElementById('obfuscate-compat-mode')?.value || 'big_tomato';
        },

        _syncCompatModeUI() {
            const compatMode = this._getCompatMode();
            const isSmallTomato = compatMode === 'small_tomato';
            const passwordInput = document.getElementById('obfuscate-password');
            const legacyRow = document.getElementById('obfuscate-legacy-row');
            const metadataRow = document.getElementById('obfuscate-metadata-row');
            const legacyInput = document.getElementById('obfuscate-use-legacy-pnginfo');
            const metadataInput = document.getElementById('obfuscate-preserve-metadata');
            const compatHelp = document.getElementById('obfuscate-compat-help');

            if (compatHelp) {
                // The markup carries data-i18n="tools.compatBigTomatoHelp": a change
                // of language would put the Standard-mode description over the
                // Simple-mode help. Locked, so the line describes the selected mode.
                compatHelp.dataset.i18nLocked = '1';
                compatHelp.textContent = isSmallTomato
                    ? this._t(
                        // The old fallback claimed no PNG Info was kept, which stopped
                        // being true once the mode gate came off; the locale pack owns
                        // the shipped wording, this is only the no-i18n fallback.
                        'tools.compatSmallTomatoHelp',
                        'Best when you just want a quick share-safe version. No password.'
                    )
                    : this._t(
                        'tools.compatBigTomatoHelp',
                        'Best when you want password support and to keep image info.'
                    );
            }

            if (passwordInput) {
                passwordInput.disabled = isSmallTomato;
                passwordInput.style.display = isSmallTomato ? 'none' : '';
                passwordInput.placeholder = isSmallTomato
                    ? this._t('tools.passwordNotUsed', 'Not used in Small Tomato mode')
                    : this._t('tools.password', 'Password (optional)');
                // Parity finding (2026-07-07): the reference site breaks on
                // non-4-digit passwords (its parseInt yields NaN) — steer
                // users to the cross-site-safe form via the tooltip.
                passwordInput.title = isSmallTomato
                    ? ''
                    : this._t('tools.bigTomatoPasswordHint', 'Leave empty for a fixed scramble. To decode on the site too, use a 4-digit numeric password (e.g. 0512); other formats fail on the site.');
            }

            // Protect and restore both emit a PNG, and a PNG can always carry
            // tEXt, so metadata now survives in Simple mode too (backend commit
            // 8982d08 removed the same gate server-side). Nothing here is
            // disabled by compat mode any more; the one path that genuinely
            // cannot carry it is the Simple-mode .jpg download, and
            // _renderMetadataDownloadNote says so next to the checkbox.
            this._sayPassword();
            if (legacyInput) legacyInput.disabled = false;
            if (metadataInput) metadataInput.disabled = false;
            legacyRow?.classList.remove('is-disabled');
            metadataRow?.classList.remove('is-disabled');
            this._renderMetadataDownloadNote(isSmallTomato);
            window.ImageDisguise?.syncUI?.();
        },

        _renderMetadataDownloadNote(isSmallTomato) {
            const metadataRow = document.getElementById('obfuscate-metadata-row');
            if (!metadataRow) return;

            let note = document.getElementById('obfuscate-metadata-download-note');
            if (!note) {
                note = document.createElement('p');
                note.id = 'obfuscate-metadata-download-note';
                note.className = 'reader-editor-warning';
                metadataRow.insertAdjacentElement('afterend', note);
            }

            note.textContent = this._t(
                'tools.smallTomatoMetadataDownloadNote',
                'With Small Tomato the scrambled and the restored PNG keep the image info, but a download is a .jpg, as its site wants it, and a JPEG cannot hold the info. Copy or drag the result, or use Big Tomato, when the receiver needs it.'
            );
            note.hidden = !isSmallTomato;
        },

        _revealAdvancedSettingsForCaveat() {
            // The note above lives in Advanced settings, collapsed by default, so
            // picking Simple mode would otherwise hide the download limitation
            // until after the user had already downloaded and shared a copy.
            if (this._getCompatMode() !== 'small_tomato') return;
            const panel = document.getElementById('obfuscate-advanced-settings');
            if (panel && panel.style.display === 'none') panel.style.display = 'flex';
        },

        async addLibraryImages(imageIds) {
            const ids = Array.from(
                new Set(
                    (Array.isArray(imageIds) ? imageIds : [imageIds])
                        .map((value) => Number(value))
                        .filter((value) => Number.isFinite(value) && value > 0)
                )
            );
            if (!ids.length) {
                return false;
            }
            this.init();
            // The queue fills at once with thumbnails; each original is fetched
            // when that image is processed (_ensureSourceFile). Downloading every
            // original up front filled tab memory before anything showed up.
            const added = ids.map((id) => ({
                file: null,
                libraryImageId: id,
                name: `image-${id}.png`,
                status: 'pending',
                mode: null,
                compatMode: null,
                previewUrl: `/api/image-thumbnail/${id}?size=256`,
                resultBlob: null,
                resultUrl: '',
                resultName: '',
            }));
            this._queue.push(...added);
            this._renderQueue();
            this._learnNames(added).catch((error) => Logger.warn('The file names of the pictures could not be read', error));
            window.App?.showToast?.(
                this._t('tools.addedImages', `Added ${ids.length} images`, { count: ids.length }),
                'success'
            );
            return true;
        },

        /** Library pictures come as ids: their file names follow, and a result is named after the picture. */
        async _learnNames(items) {
            const { API } = window.App;
            for (let from = 0; from < items.length; from += NAMES_AT_ONCE) {
                const part = items.slice(from, from + NAMES_AT_ONCE);
                const { images } = await API.getSelectionData(part.map((item) => item.libraryImageId));
                const names = new Map(images.map((image) => [Number(image.id), image.filename]));
                part.forEach((item) => this._setName(item, names.get(item.libraryImageId)));
                window.ImageDisguise?.afterRender?.();
            }
        },

        _setName(item, name) {
            if (!name) return;
            item.name = name;
            item.hasOwnName = true;
            const row = document.querySelector(`#obfuscate-queue .obfuscate-item[data-index="${this._queue.indexOf(item)}"]`);
            const field = row?.querySelector('.obfuscate-item-name-input');
            if (field && !item.editedName && field !== document.activeElement) field.value = this._getBaseName(item);
        },

        // The ORIGINAL file of an item: every run starts from it (a second
        // Protect must not scramble the first result again).
        async _ensureSourceFile(item) {
            if (item.file || !item.libraryImageId) return;
            const response = await fetch(`/api/image-file/${item.libraryImageId}`);
            if (!response.ok) {
                throw new Error(this._t(
                    'tools.loadLibraryImageFailed',
                    `Could not read image ${item.libraryImageId} from the library`,
                    { id: item.libraryImageId },
                ));
            }
            const blob = await response.blob();
            const ext = (blob.type || 'image/png').split('/').pop() || 'png';
            item.name = `${item.hasOwnName ? String(item.name).replace(/\.[^.]+$/, '') : `image-${item.libraryImageId}`}.${ext}`;
            item.file = new File([blob], item.name, {
                type: blob.type || 'image/png',
                lastModified: Date.now(),
            });
        },

        _addFiles(files) {
            const imageFiles = files.filter((file) => window.LocalPicture.isPictureFile(file));
            if (!imageFiles.length) {
                window.App?.showToast?.(this._t('tools.noImageFiles', 'No image files found'), 'error');
                return;
            }

            for (const file of imageFiles) {
                this._queue.push({
                    file,
                    name: file.name,
                    status: 'pending',
                    mode: null,
                    compatMode: null,
                    previewUrl: URL.createObjectURL(file),
                    resultBlob: null,
                    resultUrl: '',
                    resultName: '',
                });
            }

            this._renderQueue();
            window.App?.showToast?.(
                this._t('tools.addedImages', `Added ${imageFiles.length} images`, { count: imageFiles.length }),
                'success'
            );
        },

        _renderQueue() {
            const container = document.getElementById('obfuscate-queue');
            const countEl = document.getElementById('obfuscate-count');
            if (!container) return;

            if (countEl) {
                countEl.textContent = this._queue.length
                    ? this._t('tools.imageCount', `${this._queue.length} images`, { count: this._queue.length })
                    : '';
            }

            const batchBar = document.getElementById('obfuscate-batch-bar');
            if (batchBar) batchBar.style.display = this._queue.some((item) => item.resultUrl) ? 'flex' : 'none';

            if (!this._queue.length) {
                container.innerHTML = `<div class="obfuscate-empty">${this._t('tools.noImages', 'Drop images here or click to browse')}</div>`;
                return;
            }

            container.innerHTML = this._queue.map((item, index) => {
                const hasResult = Boolean(item.resultUrl);
                const copyDisabled = hasResult ? '' : 'disabled';
                const downloadDisabled = hasResult ? '' : 'disabled';
                const copyTitle = hasResult
                    ? this._t('tools.copyImage', 'Copy image')
                    : this._t('tools.processFirst', 'Process this image first');
                const downloadTitle = hasResult
                    ? this._t('tools.downloadImage', 'Download image')
                    : this._t('tools.processFirst', 'Process this image first');

                const displayName = this._escapeHtml(this._getBaseName(item));
                const editTitle = this._t('tools.editFilename', 'Edit filename');
                const lookName = this._t('tools.lookLarge', 'Look at {name} large', { name: displayName });
                const opensLarge = `role="button" tabindex="0" title="${lookName}" aria-label="${lookName}"`;

                const resultThumb = hasResult
                    ? `<span class="obfuscate-thumb-arrow">→</span><img src="${item.resultThumbUrl || item.resultUrl}" class="obfuscate-thumb result-thumb" ${opensLarge} draggable="true">`
                    : '';

                return `
                    <div class="obfuscate-item ${item.status}${item.isStillScrambled ? ' is-unsure' : ''}" data-index="${index}">
                        <div class="obfuscate-thumb-pair">
                            <img src="${item.previewUrl}" class="obfuscate-thumb" ${opensLarge}>
                            ${resultThumb}
                        </div>
                        <div class="obfuscate-item-info">
                            <input type="text" class="obfuscate-item-name-input" data-index="${index}" value="${displayName}" title="${this._escapeHtml(editTitle)}" aria-label="${this._escapeHtml(editTitle)}">
                            <span class="obfuscate-item-status" title="${this._escapeHtml(item.disguise?.path || '')}">${this._escapeHtml(this._statusText(item))}</span>
                        </div>
                        <div class="obfuscate-item-actions">
                            <button class="btn-icon obfuscate-copy" data-index="${index}" ${copyDisabled} title="${this._escapeHtml(copyTitle)}" aria-label="${this._escapeHtml(copyTitle)}"><svg class="icon" aria-hidden="true"><use href="#i-clipboard"/></svg></button>
                            <button class="btn-icon obfuscate-download" data-index="${index}" ${downloadDisabled} title="${this._escapeHtml(downloadTitle)}" aria-label="${this._escapeHtml(downloadTitle)}"><svg class="icon" aria-hidden="true"><use href="#i-download"/></svg></button>
                            ${item.disguise ? `<button class="btn-icon obfuscate-reveal" data-index="${index}" title="${this._escapeHtml(this._t('disguise.showInFolder', 'Show in folder'))}" aria-label="${this._escapeHtml(this._t('disguise.showInFolder', 'Show in folder'))}"><svg class="icon" aria-hidden="true"><use href="#i-folder"/></svg></button>` : ''}
                            <button class="btn-icon obfuscate-remove" data-index="${index}" title="${this._escapeHtml(this._t('tools.removeItem', 'Remove'))}" aria-label="${this._escapeHtml(this._t('tools.removeItem', 'Remove'))}"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>
                        </div>
                    </div>
                `;
            }).join('');

            container.querySelectorAll('.obfuscate-remove').forEach((button) => {
                button.addEventListener('click', (event) => {
                    const index = Number.parseInt(event.currentTarget.dataset.index, 10);
                    this._removeItem(index);
                });
            });

            container.querySelectorAll('.obfuscate-download').forEach((button) => {
                button.addEventListener('click', async (event) => {
                    const index = Number.parseInt(event.currentTarget.dataset.index, 10);
                    await this._downloadItem(index);
                });
            });

            container.querySelectorAll('.obfuscate-copy').forEach((button) => {
                button.addEventListener('click', async (event) => {
                    const index = Number.parseInt(event.currentTarget.dataset.index, 10);
                    await this._copyItem(index);
                });
            });

            container.querySelectorAll('.obfuscate-reveal').forEach((button) => {
                button.addEventListener('click', () => {
                    const item = this._queue[Number.parseInt(button.dataset.index, 10)];
                    if (item?.disguise) window.ImageDisguise.reveal(item.disguise.token);
                });
            });

            // Click thumbnails to open large preview
            container.querySelectorAll('.obfuscate-thumb').forEach((thumb) => {
                thumb.addEventListener('click', (event) => {
                    const index = Number.parseInt(event.currentTarget.closest('.obfuscate-item')?.dataset?.index, 10);
                    // A disguise's thumbnail is its cover; the preview plays the file itself.
                    const resultUrl = event.currentTarget.classList.contains('result-thumb') ? this._queue[index]?.resultUrl : '';
                    const src = resultUrl || event.currentTarget.src;
                    if (src) this._openPreview(src, index);
                });
                thumb.addEventListener('keydown', (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    event.currentTarget.click();
                });
            });

            // Editable filename
            container.querySelectorAll('.obfuscate-item-name-input').forEach((input) => {
                input.addEventListener('change', (event) => {
                    const index = Number.parseInt(event.currentTarget.dataset.index, 10);
                    const item = this._queue[index];
                    if (item) {
                        const newName = event.currentTarget.value.trim();
                        item.editedName = newName || null;
                        if (item.resultName && newName) {
                            item.resultName = this._getResultName(item, '.png');
                        }
                    }
                });
                // Prevent arrow keys from propagating to gallery navigation
                input.addEventListener('keydown', (event) => event.stopPropagation());
            });

            // Drag result images for direct sharing
            container.querySelectorAll('.result-thumb[draggable="true"]').forEach((thumb) => {
                thumb.addEventListener('dragstart', (event) => {
                    const index = Number.parseInt(thumb.closest('.obfuscate-item')?.dataset?.index, 10);
                    const item = this._queue[index];
                    if (item?.resultBlob) {
                        const name = item.resultName || this._getResultName(item, '.png');
                        const file = new File([item.resultBlob], name, { type: 'image/png' });
                        event.dataTransfer.setData('text/plain', name);
                        event.dataTransfer.items.add(file);
                    }
                });
            });

            window.ImageDisguise?.afterRender?.();
        },

        _removeItem(index) {
            const item = this._queue[index];
            if (!item) return;
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
            if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
            this._queue.splice(index, 1);
            this._renderQueue();
        },

        async _copyItem(index) {
            const item = this._queue[index];
            // A disguise must be copied as a file: a copied bitmap loses its hidden frames.
            if (item?.disguise) return window.ImageDisguise.copyItem(item);
            if (!item?.resultBlob) return;

            if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
                window.App?.showToast?.(this._t('tools.copyUnsupported', 'This browser cannot copy images directly. Use Download instead.'), 'warning');
                return;
            }

            try {
                await navigator.clipboard.write([
                    new ClipboardItem({
                        'image/png': item.resultBlob,
                    }),
                ]);
                window.App?.showToast?.(this._t('tools.copySuccess', 'Image copied to clipboard'), 'success');
            } catch (error) {
                window.App?.showToast?.(this._t('tools.copyFailed', 'Failed to copy image'), 'error');
            }
        },

        async _downloadItem(index) {
            const item = this._queue[index];
            if (!item?.resultUrl) return;

            if (item.compatMode === 'small_tomato') {
                try {
                    const jpegBlob = await this._createJpegBlob(item.resultBlob || item.resultUrl);
                    const jpegUrl = URL.createObjectURL(jpegBlob);
                    this._triggerDownload(jpegUrl, this._getResultName(item, '.jpg'));
                    this._noteDownloaded([item]);
                    setTimeout(() => URL.revokeObjectURL(jpegUrl), 1000);
                    return;
                } catch (error) {
                    // If browser-side JPEG conversion fails, keep the PNG fallback.
                }
            }

            this._triggerDownload(item.resultUrl, item.resultName || this._getResultName(item, '.png'));
            this._noteDownloaded([item]);
        },

        _triggerDownload(url, filename) {
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        },

        _replaceExtension(filename, nextExtension) {
            const stem = String(filename || 'image').replace(/\.[^.]+$/, '');
            return `${stem}${nextExtension}`;
        },

        async _createJpegBlob(source) {
            const objectUrl = source instanceof Blob ? URL.createObjectURL(source) : String(source || '');
            const shouldRevoke = source instanceof Blob;
            try {
                const image = await new Promise((resolve, reject) => {
                    const element = new Image();
                    element.onload = () => resolve(element);
                    element.onerror = () => reject(new Error('failed to load result image'));
                    element.src = objectUrl;
                });

                const canvas = document.createElement('canvas');
                canvas.width = image.naturalWidth;
                canvas.height = image.naturalHeight;
                const context = canvas.getContext('2d');
                if (!context) {
                    throw new Error('missing canvas context');
                }

                context.drawImage(image, 0, 0);
                return await new Promise((resolve, reject) => {
                    canvas.toBlob((blob) => {
                        if (blob) resolve(blob);
                        else reject(new Error('failed to create jpeg blob'));
                    }, 'image/jpeg', 1);
                });
            } finally {
                if (shouldRevoke) {
                    URL.revokeObjectURL(objectUrl);
                }
            }
        },

        _resolveDownloadName(response, itemName, mode) {
            const header = response.headers.get('Content-Disposition') || '';
            const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
            if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1]);

            const simpleMatch = header.match(/filename="?([^";]+)"?/i);
            if (simpleMatch?.[1]) return simpleMatch[1];

            const stem = itemName.replace(/\.[^.]+$/, '');
            return `${mode === 'encode' ? 'encoded' : 'decoded'}_${stem}.png`;
        },

        async _processAll(mode) {
            if (window.ImageDisguise?.isActive?.()) return window.ImageDisguise.run(mode, this);
            if (!this._queue.length) {
                window.App?.showToast?.(this._t('tools.noQueue', 'No images in queue'), 'error');
                return;
            }
            if (this._processing) return;

            const compatMode = this._getCompatMode();
            const password = document.getElementById('obfuscate-password')?.value || '';
            const preserveMetadata = document.getElementById('obfuscate-preserve-metadata')?.checked ?? true;
            const legacyPngInfo = document.getElementById('obfuscate-use-legacy-pnginfo')?.checked ?? false;
            const progressEl = document.getElementById('obfuscate-progress');

            // Always use client-side engine for pixel scrambling (instant).
            // Only fall back to backend if engine is missing.
            const hasEngine = Boolean(window.ObfuscateEngine);

            this._processing = true;
            let completed = 0;

            try {
                for (const item of this._queue) {
                    item.status = 'processing';
                    item.mode = mode;
                    item.compatMode = compatMode;
                    // What an earlier disguise left on the row is not this result.
                    item.disguise = null;
                    item.isStillScrambled = false;
                    item.wasNotScrambled = false;
                    this._renderQueue();

                    try {
                        // Protect always starts from the original, so pressing it
                        // twice gives the same result. Restore undoes this queue's
                        // own Protect when there was one, else restores the file.
                        const restoringOwnResult = mode !== 'encode' && Boolean(item.protectedBlob);
                        if (!restoringOwnResult) await this._ensureSourceFile(item);
                        const sourceBlob = restoringOwnResult ? item.protectedBlob : item.file;

                        if (hasEngine) {
                            const engineFn = mode === 'encode'
                                ? window.ObfuscateEngine.encode
                                : window.ObfuscateEngine.decode;
                            const result = await engineFn(sourceBlob, password, {
                                compatMode,
                                preserveMetadata,
                                legacyPngInfo,
                            });

                            if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
                            item.resultBlob = result.blob;
                            item.resultUrl = result.url;
                            item.isStillScrambled = result.isStillScrambled;
                            item.wasNotScrambled = result.wasNotScrambled;
                            item.resultName = this._getResultName(item, '.png');
                        } else {
                            // ── Backend fallback (only if engine unavailable) ──
                            const processingFile = sourceBlob
                                ? new File([sourceBlob], item.name, { type: sourceBlob.type || 'image/png' })
                                : null;
                            if (!processingFile) {
                                throw new Error(this._t('tools.processingFailed', 'Processing failed'));
                            }

                            const formData = new FormData();
                            formData.append('file', processingFile);
                            formData.append('password', password);
                            formData.append('mode', mode);
                            formData.append('preserve_metadata', String(preserveMetadata));
                            formData.append('legacy_pnginfo', String(legacyPngInfo));
                            formData.append('compat_mode', compatMode);

                            const response = await fetch('/api/obfuscate/preview', {
                                method: 'POST',
                                body: formData,
                            });

                            if (!response.ok) {
                                const err = await response.json().catch(() => ({}));
                                throw new Error(window.apiErrorText(err, this._t('tools.processingFailed', 'Processing failed')));
                            }

                            const blob = await response.blob();
                            if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
                            item.resultBlob = blob;
                            item.resultUrl = URL.createObjectURL(blob);
                            item.resultName = this._resolveDownloadName(response, item.name, mode);
                        }

                        item.status = 'done';
                        completed += 1;
                        if (mode === 'encode') item.protectedBlob = item.resultBlob;
                        // A library original can be fetched again (the next
                        // Protect does), so let it go.
                        if (item.libraryImageId) item.file = null;
                    } catch (error) {
                        item.status = 'error';
                        window.App?.showToast?.(String(error.message || this._t('tools.processingFailed', 'Processing failed')), 'error');
                    }

                    this._renderQueue();
                    if (progressEl) {
                        progressEl.textContent = this._t(
                            mode === 'encode' ? 'tools.encodeProgress' : 'tools.decodeProgress',
                            `${completed}/${this._queue.length}`,
                            { current: completed, total: this._queue.length }
                        );
                    }
                }

                const summary = this._t(
                    mode === 'encode' ? 'tools.encodeSummary' : 'tools.decodeSummary',
                    `${mode === 'encode' ? 'Protected' : 'Restored'} ${completed}/${this._queue.length} images`,
                    { current: completed, total: this._queue.length }
                );
                const unsure = this._queue.filter((item) => item.isStillScrambled);
                const counts = { count: unsure.length, total: completed };
                const warning = unsure.every((item) => item.wasNotScrambled)
                    ? this._t('tools.decodeNotScrambled', `Not scrambled here in the first place: ${unsure.length} of ${completed}.`, counts)
                    : this._t('tools.decodeStillScrambled', `Still scrambled by the look of it: ${unsure.length} of ${completed}. Check the password and the mode.`, counts);
                window.App?.showToast?.(
                    unsure.length ? warning : summary,
                    completed > 0 && !unsure.length ? 'success' : 'warning'
                );
            } finally {
                this._processing = false;
            }
        },

        _clearQueue() {
            this._queue.forEach((item) => {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
                if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
            });
            this._queue = [];
            window.ImageDisguise?.reset?.();
            const progressEl = document.getElementById('obfuscate-progress');
            if (progressEl) progressEl.textContent = '';
            this._renderQueue();
        },

        _escapeHtml(value) {
            return window.escapeHtml(value);
        },

        // ── Preview Modal ─────────────────────────────────────────
        _previewIndex: -1,

        _openPreview(src, index) {
            const modal = document.getElementById('obfuscate-preview-modal');
            const img = document.getElementById('obfuscate-preview-img');
            if (!modal || !img) return;
            img.src = src;
            this._previewIndex = Number.isFinite(index) ? index : -1;
            if (typeof window.App?.showModal === 'function') window.App.showModal('obfuscate-preview-modal');
            else modal.classList.add('visible');
        },

        _closePreview() {
            if (typeof window.App?.hideModal === 'function') {
                window.App.hideModal('obfuscate-preview-modal');
                return;
            }
            const modal = document.getElementById('obfuscate-preview-modal');
            if (modal) modal.classList.remove('visible');
        },

        async _copyPreviewItem() {
            if (this._previewIndex >= 0) {
                await this._copyItem(this._previewIndex);
            }
        },

        _downloadPreviewItem() {
            if (this._previewIndex >= 0) {
                this._downloadItem(this._previewIndex);
            }
        },

        // ── Batch Download as ZIP ─────────────────────────────────
        async _downloadAllAsZip() {
            const doneItems = this._queue.filter((item) => item.resultBlob);
            if (!doneItems.length) {
                window.App?.showToast?.(this._t('tools.noResults', 'No processed results to download'), 'warning');
                return;
            }

            try {
                // Simple ZIP creation (store method, no compression — images are already compressed)
                const files = [];
                for (const item of doneItems) {
                    let name = item.resultName || this._getResultName(item, '.png');
                    let blob = item.resultBlob;
                    if (item.compatMode === 'small_tomato') {
                        blob = await this._createJpegBlob(blob);
                        name = this._getResultName(item, '.jpg');
                    }
                    const data = new Uint8Array(await blob.arrayBuffer());
                    files.push({ name, data });
                }

                const zipBlob = this._createZipBlob(files);
                const url = URL.createObjectURL(zipBlob);
                const zipPrefix = window.ImageDisguise?.isActive?.() ? 'disguise' : 'obfuscated';
                this._triggerDownload(url, `${zipPrefix}_${Date.now()}.zip`);
                this._noteDownloaded(doneItems);
                setTimeout(() => URL.revokeObjectURL(url), 2000);
                window.App?.showToast?.(this._t('tools.downloadAllSuccess', `Downloaded ${files.length} images as ZIP`), 'success');
            } catch (error) {
                window.App?.showToast?.(this._t('tools.downloadAllFailed', 'Failed to create ZIP'), 'error');
            }
        },

        _createZipBlob(files) {
            // Minimal ZIP implementation (store method, no compression)
            const localHeaders = [];
            const centralHeaders = [];
            let offset = 0;

            for (const file of files) {
                const nameBytes = new TextEncoder().encode(file.name);
                const crc = this._crc32(file.data);
                const size = file.data.length;

                // Local file header
                const local = new Uint8Array(30 + nameBytes.length + size);
                const lv = new DataView(local.buffer);
                lv.setUint32(0, 0x04034b50, true); // signature
                lv.setUint16(4, 20, true); // version needed
                lv.setUint16(6, 0x0800, true); // flags: bit 11 = file names are UTF-8
                lv.setUint16(8, 0, true); // compression (store)
                lv.setUint16(10, 0, true); // mod time
                lv.setUint16(12, 0, true); // mod date
                lv.setUint32(14, crc, true);
                lv.setUint32(18, size, true); // compressed size
                lv.setUint32(22, size, true); // uncompressed size
                lv.setUint16(26, nameBytes.length, true);
                lv.setUint16(28, 0, true); // extra length
                local.set(nameBytes, 30);
                local.set(file.data, 30 + nameBytes.length);
                localHeaders.push(local);

                // Central directory header
                const central = new Uint8Array(46 + nameBytes.length);
                const cv = new DataView(central.buffer);
                cv.setUint32(0, 0x02014b50, true);
                cv.setUint16(4, 20, true); // version made by
                cv.setUint16(6, 20, true); // version needed
                cv.setUint16(8, 0x0800, true); // flags: bit 11 = file names are UTF-8
                cv.setUint16(10, 0, true); // compression
                cv.setUint16(12, 0, true); // mod time
                cv.setUint16(14, 0, true); // mod date
                cv.setUint32(16, crc, true);
                cv.setUint32(20, size, true);
                cv.setUint32(24, size, true);
                cv.setUint16(28, nameBytes.length, true);
                cv.setUint16(30, 0, true); // extra length
                cv.setUint16(32, 0, true); // comment length
                cv.setUint16(34, 0, true); // disk start
                cv.setUint16(36, 0, true); // internal attrs
                cv.setUint32(38, 0, true); // external attrs
                cv.setUint32(42, offset, true); // local header offset
                central.set(nameBytes, 46);
                centralHeaders.push(central);

                offset += local.length;
            }

            const centralSize = centralHeaders.reduce((s, c) => s + c.length, 0);
            const endRecord = new Uint8Array(22);
            const ev = new DataView(endRecord.buffer);
            ev.setUint32(0, 0x06054b50, true);
            ev.setUint16(4, 0, true); // disk number
            ev.setUint16(6, 0, true); // disk with central dir
            ev.setUint16(8, files.length, true);
            ev.setUint16(10, files.length, true);
            ev.setUint32(12, centralSize, true);
            ev.setUint32(16, offset, true);
            ev.setUint16(20, 0, true); // comment length

            return new Blob([...localHeaders, ...centralHeaders, endRecord], { type: 'application/zip' });
        },

        _crc32(data) {
            let crc = 0xFFFFFFFF;
            for (let i = 0; i < data.length; i++) {
                crc ^= data[i];
                for (let j = 0; j < 8; j++) {
                    crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
                }
            }
            return (crc ^ 0xFFFFFFFF) >>> 0;
        },
    };

    window.ImageObfuscator = ImageObfuscator;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => ImageObfuscator.init());
    } else {
        ImageObfuscator.init();
    }
})();
