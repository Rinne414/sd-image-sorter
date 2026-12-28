/**
 * gallery/lifecycle-a11y.js — gallery.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/gallery.js pre-cut
 * lines 4407-4514 (of 4,708): destroy + virtual stats + keyboard navigation + aria announcers.
 * Classic script: joins the ONE unsealed window.Gallery object declared in
 * gallery/base.js, which loads FIRST (the shared consts + module helpers
 * live there); index.html lists the family in original line order.
 */
Object.assign(window.Gallery, {
    // Cleanup when switching views
    destroy() {
        this._cancelPendingWork();
        if (this.lazyObserver) {
            this.lazyObserver.disconnect();
            this.lazyObserver = null;
        }
        // Cleanup virtual list
        if (this.virtualList) {
            this.virtualList.destroy();
            this.virtualList = null;
        }
        this.useVirtualScroll = false;
        // Also cleanup legacy VirtualGallery if it's active
        if (window.VirtualGallery && typeof window.VirtualGallery.destroy === 'function') {
            window.VirtualGallery.destroy();
        }
    },

    /**
     * Get virtual scrolling statistics
     * @returns {Object} Statistics object
     */
    getVirtualStats() {
        return {
            enabled: this.useVirtualScroll,
            itemCount: this.images.length,
            renderedCount: this.virtualList ? this.virtualList.getRenderedCount() : this.images.length,
            threshold: GALLERY_VIRTUAL_CONFIG.threshold,
        };
    },

    /**
     * Arrow keys walk over the cards: left and right in the order of the page,
     * up and down to the nearest card on screen, from the results into the
     * closest pictures under them and back. Enter and Space open a card through
     * its own keydown.
     */
    initKeyboardNavigation() {
        if (this._keyboardNavInitialized) return;
        this._keyboardNavInitialized = true;
        document.getElementById('view-gallery')?.addEventListener('keydown', (event) => {
            const from = event.target;
            if (!from.classList.contains('gallery-item') || event.ctrlKey || event.metaKey || event.altKey) return;
            const next = this._cardForKey(event.key, from);
            if (!next) return;
            event.preventDefault();
            next.focus();
            this._announceCard(next);
        });
    },

    _cardForKey(key, from) {
        const cards = [...document.querySelectorAll('#view-gallery .gallery-item[data-id]')];
        switch (key) {
            case 'ArrowLeft': return this._cardBeside(cards, from, -1);
            case 'ArrowRight': return this._cardBeside(cards, from, 1);
            case 'ArrowUp': return this._cardInColumn(cards, from, -1);
            case 'ArrowDown': return this._cardInColumn(cards, from, 1);
            case 'Home': return this._outermostCard(cards, -1);
            case 'End': return this._outermostCard(cards, 1);
            default: return null;
        }
    },

    /** The pictures a card stands for: one, or every picture of a stacked run. */
    _picturesOfCard(card) {
        return (card.dataset.runIds || card.dataset.id).split(',').map(Number);
    },

    /** The card before (-1) or after (1) this one in the page's order; a long list draws only the cards near by. */
    _cardBeside(cards, from, step) {
        const own = this._picturesOfCard(from);
        const edge = step > 0 ? own[own.length - 1] : own[0];
        const list = galleryPageList();
        const place = list.findIndex((image) => Number(image.id) === edge);
        const beside = place < 0 ? null : list[place + step];
        return beside ? cards.find((card) => this._picturesOfCard(card).includes(Number(beside.id))) : null;
    },

    /** The nearest card above (-1) or below (1), whatever the layout. */
    _cardInColumn(cards, from, step) {
        const start = from.getBoundingClientRect();
        const distance = (card) => {
            const box = card.getBoundingClientRect();
            const gap = step > 0 ? box.top - start.bottom : start.top - box.bottom;
            return gap < 0 ? Infinity : gap + 2 * Math.abs(box.left + box.width / 2 - start.left - start.width / 2);
        };
        const nearest = cards.reduce((best, card) => (distance(card) < distance(best) ? card : best), from);
        return nearest === from ? null : nearest;
    },

    /** The first (-1) or last (1) card drawn, in the page's order. */
    _outermostCard(cards, step) {
        const places = new Map(galleryPageList().map((image, place) => [Number(image.id), place]));
        const placeOf = (card) => places.get(Number(card.dataset.id)) ?? -1;
        return cards.reduce((best, card) => ((placeOf(card) - placeOf(best)) * step > 0 ? card : best), cards[0]);
    },

    /** The picture the arrow keys stand on, then where to go when it is gone: those after it, then those before. */
    _keyboardPlace() {
        const card = document.activeElement?.closest?.('#gallery-grid .gallery-item[data-id]');
        if (!card) return [];
        const ids = this.images.map((image) => Number(image.id));
        const place = ids.indexOf(Number(card.dataset.id));
        return place < 0 ? [] : [...ids.slice(place), ...ids.slice(0, place).reverse()];
    },

    /** The cards were made anew and the focus went with the old ones: it goes back, unless it is somewhere else by now. */
    _restoreKeyboardPlace(ids, tries = 4) {
        if (!ids.length || document.activeElement !== document.body) return;
        const there = new Set(this.images.map((image) => Number(image.id)));
        const id = ids.find((one) => there.has(one));
        if (!id) return;
        const card = [...document.querySelectorAll('#gallery-grid .gallery-item[data-id]')].find((one) => this._picturesOfCard(one).includes(id));
        if (card) card.focus({ preventScroll: true });
        else if (tries > 0) requestAnimationFrame(() => this._restoreKeyboardPlace(ids, tries - 1));
    },

    /** Tell screen readers which picture has the focus now. */
    _announceCard(card) {
        const list = galleryPageList();
        const place = list.findIndex((image) => Number(image.id) === Number(card.dataset.id));
        if (place < 0) return;
        window.A11y?.announce?.(this._t(
            'a11y.imagePosition',
            { n: place + 1, total: list.length, name: list[place].filename || '' },
            `Image ${place + 1} of ${list.length}: ${list[place].filename || ''}`
        ), 'polite');
    },

    /**
     * Announce loading state to screen readers
     * @param {string} message - The message to announce
     */
    announceLoading(message) {
        if (window.A11y && typeof window.A11y.announce === 'function') {
            window.A11y.announce(message, 'polite');
        }
    },

    /**
     * Announce selection change to screen readers
     * @param {string} imageId - The image ID
     * @param {boolean} selected - Whether the image is selected
     */
    announceSelection(imageId, selected) {
        const filename = galleryPicture(imageId)?.filename || 'Image';
        const message = selected ? `${filename} selected` : `${filename} deselected`;
        if (window.A11y && typeof window.A11y.announce === 'function') {
            window.A11y.announce(message, 'polite');
        }
    },

});
