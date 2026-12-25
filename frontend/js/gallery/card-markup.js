/**
 * gallery/card-markup.js — gallery.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/gallery.js pre-cut
 * lines 1178-1509 + 1761-1865 (of 4,708): card markup + createVirtualGalleryItem + skeleton + order badge.
 * Classic script: joins the ONE unsealed window.Gallery object declared in
 * gallery/base.js, which loads FIRST (the shared consts + module helpers
 * live there); index.html lists the family in original line order.
 */
Object.assign(window.Gallery, {
    _formatLargeCardRating(image) {
        const rating = String(image?.rating || '').trim().toLowerCase();
        return ['general', 'sensitive', 'questionable', 'explicit'].includes(rating)
            ? rating
            : 'unrated';
    },

    _formatLargeCardAspect(image) {
        const width = Number(image?.width || 0);
        const height = Number(image?.height || 0);
        if (!width || !height) return this._t('gallery.largeUnknownRatio', null, 'Unknown ratio');
        if (width === height) return this._t('filter.square', null, 'Square');
        return width > height
            ? this._t('filter.landscape', null, 'Landscape')
            : this._t('filter.portrait', null, 'Portrait');
    },

    /** How the prompt begins; that there is none is only said when that is known. */
    _largeCardPrompt(image) {
        const words = String(image.prompt_start ?? image.prompt ?? '').replace(/\s+/g, ' ').trim();
        if (words) return words.slice(0, 200);
        if (image.metadata_status === 'pending') return this._t('gallery.noPromptPreview', null, 'Prompt not read yet');
        return image.prompt_start === undefined && image.prompt === undefined ? '' : this._t('modal.noPrompt', null, 'No prompt');
    },

    _buildGalleryItemMarkup(image, viewMode, initialUrl, finalUrl, generatorColor, immediateLoad = false) {
        const safeFilename = (image.filename || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const isWaterfall = viewMode === 'waterfall';
        const isLarge = viewMode === 'large';
        const generatorValue = this._normalizeGenerator(image.generator);
        const generatorLabel = this._formatGeneratorLabel(generatorValue);
        const imgAttributes = immediateLoad
            ? `src="${initialUrl}" loading="lazy" decoding="async"`
            : `data-src="${initialUrl}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" decoding="async"`;
        const highResAttr = finalUrl ? ` data-highres-src="${finalUrl}"` : '';

        if (!isLarge) {
            // Waterfall cards are always virtual (immediateLoad) unless the
            // thumbnail gate defers them during a flick.
            const imageTag = isWaterfall && immediateLoad
                ? `<img src="${initialUrl}" alt="${safeFilename}" loading="lazy" decoding="async" draggable="false"${highResAttr}>`
                : `<img ${imgAttributes} alt="${safeFilename}" draggable="false"${highResAttr}>`;

            const aestheticBadge = image.aesthetic_score != null
                ? `<span class="gallery-item-aesthetic" title="${this._escapeHtml(window.I18n.joinLabel(this._t('filter.aestheticTitle', null, 'Aesthetic Score'), Number(image.aesthetic_score).toFixed(1)))}">${Number(image.aesthetic_score).toFixed(1)}</span>`
                : '';

            return `
                ${imageTag}
                ${this._favoriteButtonHtml(image)}
                ${this._ratingBadgeHtml(image)}
                <div class="gallery-item-overlay" aria-hidden="true">
                    <span class="gallery-item-generator" data-generator-value="${this._escapeHtml(generatorValue)}" style="background: ${generatorColor}">
                        ${this._escapeHtml(generatorLabel)}
                    </span>
                    ${aestheticBadge}
                </div>
            `;
        }

        const rating = this._formatLargeCardRating(image);
        const ratingFallback = rating === 'unrated' ? 'Unrated' : rating.charAt(0).toUpperCase() + rating.slice(1);
        const ratingLabel = this._t(`gallery.rating.${rating}`, null, ratingFallback);
        const noCheckpointLabel = this._t('gallery.noCheckpoint', null, 'No checkpoint');
        const checkpoint = String(image?.checkpoint || '').trim() || noCheckpointLabel;
        const checkpointLabel = checkpoint
            ? checkpoint.replace(/\\/g, '/').split('/').pop()?.replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '') || checkpoint
            : noCheckpointLabel;
        const sizeLabel = image.width && image.height ? `${image.width}x${image.height}` : this._t('gallery.unknownSize', null, 'Unknown size');
        const aspectLabel = this._formatLargeCardAspect(image);
        const promptPreview = this._largeCardPrompt(image);
        const pathMeta = (() => {
            if (!image.path) return '';
            const dir = image.path.replace(/\\/g, '/').split('/');
            dir.pop(); // remove filename
            const last = dir.pop(); // get parent folder
            const parent = last || '';
            const fullDir = dir.length ? `${dir.join('/')}/${parent}` : parent;
            return {
                parent,
                fullDir,
            };
        })();

        return `
            <div class="gallery-item-media">
                <img ${imgAttributes} alt="${safeFilename}" draggable="false"${highResAttr}>
                ${this._favoriteButtonHtml(image)}
                ${this._ratingBadgeHtml(image)}
            </div>
            <div class="gallery-item-large-meta">
                <div class="gallery-item-large-top">
                    <span class="gallery-item-generator" data-generator-value="${this._escapeHtml(generatorValue)}" style="background: ${generatorColor}">
                        ${this._escapeHtml(generatorLabel)}
                    </span>
                    <span class="gallery-item-rating rating-${rating}">
                        ${this._escapeHtml(ratingLabel)}
                    </span>
                </div>
                <div class="gallery-item-title" title="${safeFilename}">
                    ${safeFilename}
                </div>
                ${pathMeta?.parent ? `
                    <div class="gallery-item-subfolder" title="${this._escapeHtml(image.path || '')}">
                        <span class="gallery-item-subfolder-label">${this._t('modal.folder', null, 'Folder')}</span>
                        <span class="gallery-item-subfolder-name">${this._escapeHtml(pathMeta.parent)}</span>
                    </div>
                ` : ''}
                ${pathMeta?.fullDir ? `<div class="gallery-item-path" title="${this._escapeHtml(image.path || '')}">${this._escapeHtml(pathMeta.fullDir)}</div>` : ''}
                <div class="gallery-item-subline">
                    <span>${this._escapeHtml(sizeLabel)}</span>
                    <span>${this._escapeHtml(aspectLabel)}</span>
                </div>
                <div class="gallery-item-checkpoint" title="${this._escapeHtml(checkpoint)}">
                    ${this._escapeHtml(checkpointLabel)}
                </div>
                <div class="gallery-item-prompt" title="${this._escapeHtml(promptPreview)}">
                    ${this._escapeHtml(promptPreview)}
                </div>
            </div>
        `;
    },

    /**
     * One thumbnail gate (gallery/thumb-gate.js) per scroll container: it hears
     * every scroll and holds back the pictures of cards rendered mid-flick.
     * @param {HTMLElement} scrollContainer
     */
    _ensureThumbGate(scrollContainer) {
        if (!window.GalleryThumbGate) return;
        if (this._thumbGate && this._thumbGateContainer === scrollContainer) return;
        if (this._thumbGateTarget && this._thumbGateListener) {
            this._thumbGateTarget.removeEventListener('scroll', this._thumbGateListener);
        }
        this._thumbGate?.dispose();
        const isViewport = this._isViewportScrollContainer(scrollContainer);
        this._thumbGate = window.GalleryThumbGate.create({
            getScrollTop: () => (isViewport ? window.scrollY : scrollContainer.scrollTop),
            load: (item) => this._loadImage(item),
            requestFrame: (fn) => window.requestAnimationFrame(fn),
        });
        this._thumbGateContainer = scrollContainer;
        this._thumbGateTarget = isViewport ? window : scrollContainer;
        this._thumbGateListener = () => this._thumbGate.noteScroll();
        this._thumbGateTarget.addEventListener('scroll', this._thumbGateListener, { passive: true });
    },

    /**
     * Initialize virtual scrolling if needed
     * @param {string} viewMode - Current view mode ('grid', 'large', 'waterfall')
     */
    initVirtualScroll(viewMode) {
        const { $ } = getGalleryAppContext();
        const grid = $('#gallery-grid');
        if (!grid) return null;

        if (window.VirtualGallery?.initialized && typeof window.VirtualGallery.destroy === 'function') {
            window.VirtualGallery.destroy();
        }

        const scrollContainer = this._getScrollContainer();
        if (!scrollContainer) return null;

        this._cancelPendingRender();
        this._cancelLargeUpgradeWork();
        this._resetGridLayoutState();

        if (this.lazyObserver) {
            this.lazyObserver.disconnect();
            this.lazyObserver = null;
        }

        // Cleanup existing virtual list
        if (this.virtualList) {
            this.virtualList.destroy();
            this.virtualList = null;
        }

        const isWaterfall = viewMode === 'waterfall';
        const VirtualListClass = isWaterfall ? window.WaterfallVirtualList : window.VirtualList;
        if (!VirtualListClass) return null;

        this._ensureThumbGate(scrollContainer);

        try {
            const options = this._buildVirtualListOptions(grid, scrollContainer, viewMode);
            this.virtualList = new VirtualListClass(options);
            this.virtualList.init(this._displayItems ? this._displayItems() : this.images);
            this.useVirtualScroll = true;
            this._scheduleVisibleLargeImageUpgrade();

            return this.virtualList;
        } catch (error) {
            if (window.Logger) window.Logger.warn('Gallery: Failed to initialize virtual scrolling, falling back to standard rendering:', error);
            this.useVirtualScroll = false;
            return null;
        }
    },

    /**
     * Create a gallery item for virtual scrolling (without lazy loading)
     * @param {number} index - Item index
     * @param {Object} image - Image data
     * @param {string} viewMode - Current view mode
     * @returns {HTMLElement}
     */
    createVirtualGalleryItem(index, image, viewMode) {
        const { AppState } = getGalleryAppContext();
        // With "Group runs" the grid position differs from the picture's place
        // in Gallery.images; range selection and the order badge use the latter.
        const flatIndex = Number.isInteger(image._flatIndex) ? image._flatIndex : index;
        const genColors = this._getGenColors();
        const generatorValue = this._normalizeGenerator(image.generator);
        const generatorLabel = this._formatGeneratorLabel(generatorValue);

        const isWaterfall = viewMode === 'waterfall';
        const isLarge = viewMode === 'large';
        const { initialUrl, finalUrl } = this._getThumbnailSources(image.id, viewMode);

        const item = document.createElement('div');
        item.className = 'gallery-item';
        if (isWaterfall) {
            item.classList.add('waterfall-item');
        }
        if (isLarge) {
            item.classList.add('large-card');
        }
        // A stack (Group runs) is marked only when every picture of its run is selected.
        const isSelected = this._isTileSelected(AppState, image.id, image._stack?.ids);
        if (isSelected) {
            item.classList.add('selected');
        }
        item.dataset.id = image.id;
        item.dataset.index = flatIndex;
        item.draggable = true;
        item.setAttribute('tabindex', '0');
        item.setAttribute('role', 'gridcell');
        item.setAttribute('aria-label', `${image.filename || 'Image'} - ${generatorLabel}`);
        item.setAttribute('aria-selected', isSelected ? 'true' : 'false');

        // A card rendered mid-flick waits for its picture until the gallery settles.
        const deferThumb = Boolean(this._thumbGate?.shouldDefer());
        item.innerHTML = this._buildGalleryItemMarkup(
            image,
            viewMode,
            initialUrl,
            finalUrl,
            genColors[generatorValue] || genColors.unknown,
            !deferThumb
        );
        if (deferThumb) this._thumbGate.defer(item);
        this._attachGalleryOrderBadge(item, flatIndex);
        this._decorateVideoCard?.(item, image);
        this._decorateRunStack?.(item, image);

        // Add event listeners
        item.addEventListener('click', (event) => {
            // v3.3.0 FEAT-COLLECTIONS: heart button toggles favorite without
            // triggering selection/preview.
            const favBtn = event.target.closest?.('.gallery-item-fav');
            if (favBtn) {
                event.preventDefault();
                event.stopPropagation();
                this.toggleFavorite(image.id);
                return;
            }
            if (AppState.selectionMode && image._stack) {
                this._handleStackSelection(event, image._stack.ids, flatIndex);
            } else if (AppState.selectionMode) {
                this.handleSelectionInteraction(event, image.id, Number(item.dataset.index));
            } else {
                this.openPreview(image.id);
            }
        });

        item.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this._showContextMenu(e, image);
        });

        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (AppState.selectionMode && image._stack) {
                    this._handleStackSelection(e, image._stack.ids, flatIndex);
                } else if (AppState.selectionMode) {
                    this.handleSelectionInteraction(e, image.id, Number(item.dataset.index));
                } else {
                    this.openPreview(image.id);
                }
            }
        });

        item.addEventListener('dragstart', (e) => {
            // Which pictures this drag carries, for a drop on a sidebar collection (collections-tree.js).
            window.CollectionsTree?.markImageDrag?.(e, image, item);
            // Desktop shell: drag the real files instead (desktop-bridge.js).
            if (window.DesktopBridge?.startNativeDrag?.(e, image)) return;
            // Use full image URL (not thumbnail) so ComfyUI gets the original with workflow metadata
            const imgUrl = `/api/image-file/${image.id}`;
            const absoluteUrl = new URL(imgUrl, window.location.origin).href;
            const originalFilename = image.filename || `image_${image.id}.png`;
            e.dataTransfer.setData('text/uri-list', absoluteUrl);
            e.dataTransfer.setData('text/plain', absoluteUrl);
            const mimeType = originalFilename.toLowerCase().endsWith('.png') ? 'image/png' :
                originalFilename.toLowerCase().endsWith('.webp') ? 'image/webp' :
                /\.webm$/i.test(originalFilename) ? 'video/webm' :
                /\.(mp4|m4v|mov|mkv)$/i.test(originalFilename) ? 'video/mp4' : 'image/jpeg';
            e.dataTransfer.setData('DownloadURL', `${mimeType}:${originalFilename}:${absoluteUrl}`);
            const img = item.querySelector('img');
            if (img && img.src) {
                e.dataTransfer.setDragImage(img, 50, 50);
            }
            item.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'copyMove';
        });

        item.addEventListener('dragend', () => {
            item.classList.remove('dragging');
        });

        return item;
    },

    /**
     * Show skeleton gallery while loading
     * @param {string} viewMode - 'grid', 'large', or 'waterfall'
     */
    showSkeleton(viewMode = 'grid') {
        const grid = document.getElementById('gallery-grid');
        if (!grid) return;

        // Hide existing content
        grid.innerHTML = '';

        // Use SkeletonGallery if available
        if (window.SkeletonGallery) {
            window.SkeletonGallery.show(viewMode);
        } else {
            // Fallback: create simple skeleton items
            const count = viewMode === 'large' ? 12 : 20;
            for (let i = 0; i < count; i++) {
                const item = document.createElement('div');
                item.className = 'skeleton-gallery-item skeleton-item';
                item.innerHTML = '<div class="skeleton-image"></div>';
                grid.appendChild(item);
            }
        }
    },

    /**
     * Hide skeleton gallery
     */
    hideSkeleton() {
        if (window.SkeletonGallery) {
            window.SkeletonGallery.hide();
        }
        // Remove any skeleton items directly in grid
        const grid = document.getElementById('gallery-grid');
        if (grid) {
            grid.querySelectorAll('.skeleton-gallery-item').forEach(el => el.remove());
            grid.querySelectorAll('.skeleton-item').forEach(el => el.remove());
        }
    },

    _attachGalleryOrderBadge(item, index) {
        if (!item) return;
        const order = Number(index) + 1;
        if (!Number.isFinite(order) || order <= 0) return;
        item.querySelector('.gallery-item-order')?.remove();
        const badge = document.createElement('span');
        badge.className = 'gallery-item-order';
        badge.textContent = String(order);
        badge.title = this._t('gallery.order', null, 'Current gallery order');
        item.appendChild(badge);
    },

    createGalleryItem(image, index, viewMode = null) {
        const { AppState } = getGalleryAppContext();
        const genColors = this._getGenColors();
        const generatorValue = this._normalizeGenerator(image.generator);
        const generatorLabel = this._formatGeneratorLabel(generatorValue);
        const resolvedViewMode = viewMode || AppState.viewMode;
        const isWaterfall = resolvedViewMode === 'waterfall';
        const isLarge = resolvedViewMode === 'large';
        const { initialUrl, finalUrl } = this._getThumbnailSources(image.id, resolvedViewMode);

        const item = document.createElement('div');
        item.className = 'gallery-item';
        if (isWaterfall) {
            item.classList.add('waterfall-item');
        }
        if (isLarge) {
            item.classList.add('large-card');
        }
        if (isGalleryImageSelected(AppState, image.id)) {
            item.classList.add('selected');
        }
        item.dataset.id = image.id;
        item.dataset.index = index;
        item.draggable = true;

        // Accessibility: make item focusable and add ARIA attributes
        item.setAttribute('tabindex', '0');
        item.setAttribute('role', 'gridcell');
        item.setAttribute('aria-label', `${image.filename || 'Image'} - ${generatorLabel}`);
        item.setAttribute('aria-selected', isGalleryImageSelected(AppState, image.id) ? 'true' : 'false');
        item.innerHTML = this._buildGalleryItemMarkup(
            image,
            resolvedViewMode,
            initialUrl,
            finalUrl,
            genColors[generatorValue] || genColors.unknown,
            false
        );
        this._attachGalleryOrderBadge(item, index);
        this._decorateVideoCard?.(item, image);

        // Prevent the browser from dragging the rendered thumbnail/webp directly.
        // We always want the gallery card drag payload to point at the original file URL.
        item.querySelectorAll('img').forEach((img) => {
            img.draggable = false;
        });

        item.addEventListener('click', (event) => {
            // v3.3.0 FEAT-COLLECTIONS: heart button toggles favorite without
            // triggering selection/preview.
            const favBtn = event.target.closest?.('.gallery-item-fav');
            if (favBtn) {
                event.preventDefault();
                event.stopPropagation();
                this.toggleFavorite(image.id);
                return;
            }
            if (AppState.selectionMode) {
                this.handleSelectionInteraction(event, image.id, Number(item.dataset.index));
            } else {
                this.openPreview(image.id);
            }
        });

        item.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this._showContextMenu(e, image);
        });

        // Keyboard navigation: Enter/Space to open preview or toggle selection
        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (AppState.selectionMode) {
                    this.handleSelectionInteraction(e, image.id, Number(item.dataset.index));
                } else {
                    this.openPreview(image.id);
                }
            }
        });

        item.addEventListener('dragstart', (e) => {
            // Which pictures this drag carries, for a drop on a sidebar collection (collections-tree.js).
            window.CollectionsTree?.markImageDrag?.(e, image, item);
            // Desktop shell: drag the real files instead (desktop-bridge.js).
            if (window.DesktopBridge?.startNativeDrag?.(e, image)) return;
            // Use full image URL (not thumbnail) so ComfyUI gets the original with workflow metadata
            const imgUrl = `/api/image-file/${image.id}`;
            const absoluteUrl = new URL(imgUrl, window.location.origin).href;
            const originalFilename = image.filename || `image_${image.id}.png`;
            e.dataTransfer.setData('text/uri-list', absoluteUrl);
            e.dataTransfer.setData('text/plain', absoluteUrl);
            const mimeType = originalFilename.toLowerCase().endsWith('.png') ? 'image/png' :
                originalFilename.toLowerCase().endsWith('.webp') ? 'image/webp' :
                /\.webm$/i.test(originalFilename) ? 'video/webm' :
                /\.(mp4|m4v|mov|mkv)$/i.test(originalFilename) ? 'video/mp4' : 'image/jpeg';
            e.dataTransfer.setData('DownloadURL', `${mimeType}:${originalFilename}:${absoluteUrl}`);
            const img = item.querySelector('img');
            if (img && img.src) {
                e.dataTransfer.setDragImage(img, 50, 50);
            }
            item.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'copyMove';
        });

        item.addEventListener('dragend', () => {
            item.classList.remove('dragging');
        });

        return item;
    },

});
