/**
 * SD Image Sorter - Collections / Favorites browsing & management UI
 *
 * v3.3.1 FEAT-COLLECTIONS: renders the "Collections" section inside the
 * gallery filter sidebar, lets the user browse a collection (or Favorites)
 * in the gallery via the collection_id filter, and create / rename / delete
 * collections. Also exposes an "Add to collection" picker reused by the
 * gallery context menu.
 *
 * Backend contract (already built & tested) is reached through the global
 * `API` object: listCollections / createCollection / renameCollection /
 * deleteCollection / setCollectionMembership / getFavoriteIds.
 *
 * "Collections 贯穿全站": the sidebar section is the single source of truth
 * for which collection the gallery is scoped to, driven through
 * App.updateFilters(f => { f.collectionId = id; }).
 */
(function () {
    'use strict';

    const FAVORITES_SLUG = 'favorites';

    function appRef() {
        return window.App || {};
    }

    function log(level, message, error) {
        const logger = appRef().Logger || window.Logger;
        if (logger && typeof logger[level] === 'function') {
            logger[level](message, error);
        }
    }

    function t(key, fallback, params) {
        const value = window.I18n.t(key, params);
        return value && value !== key ? value : window.I18n.format(fallback, params);
    }

    function toast(message, type, options) {
        appRef().showToast?.(message, type, options);
    }

    const UNDO_TOAST_MS = 12000;

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        }[ch]));
    }

    const CollectionsUI = {
        _collections: [],
        _deleted: [],
        _favoritesId: null,
        _activeId: null,
        _library: null, // whose collections these are; null until they were read once
        _drawnFor: null, // the library the list on the screen speaks of
        _hasFailed: false,
        _initialized: false,

        async init() {
            if (this._initialized) {
                await this.refresh();
                return;
            }
            this._initialized = true;
            const newBtn = document.getElementById('btn-new-collection');
            if (newBtn) {
                newBtn.addEventListener('click', () => this.createPrompt());
            }
            const list = document.getElementById('collections-list');
            if (list) {
                // Event delegation keeps row handlers simple and avoids
                // re-binding on every refresh.
                list.addEventListener('click', (event) => this._onListClick(event));
            }
            // Drag pictures onto a collection, or a collection into another (collections-tree.js).
            window.CollectionsTree?.bind?.();
            // Rows are JS-rendered HTML (no data-i18n), so re-render on a
            // language switch or the built-in Favorites keeps showing the
            // previous language's name (QA P3-7c).
            document.addEventListener('languageChanged', () => this._renderList());
            window.addEventListener('library-workspace-changed', () => {
                this.refresh();
            });
            await this.refresh();
        },

        async refresh() {
            const library = window.LibraryWorkspace.getCurrentLibraryId();
            const question = window.LibraryWorkspace.ask('collections');
            this._hasFailed = false;
            // Back in the library that was read last, the list still speaks of the one between.
            if (!this._isRead() || this._drawnFor !== library) this._renderList();
            try {
                const api = appRef().API;
                const [result, deleted] = await Promise.all([api?.listCollections?.(), this._readDeleted()]);
                if (!question.isNews()) return;
                this._library = library;
                const collections = Array.isArray(result?.collections) ? result.collections : [];
                this._collections = collections;
                this._deleted = deleted;
                const favorites = collections.find((c) => c.slug === FAVORITES_SLUG);
                this._favoritesId = favorites ? favorites.id : null;
                const activeId = Number(appRef()?.AppState?.filters?.collectionId);
                this._activeId = Number.isFinite(activeId)
                    && collections.some((collection) => Number(collection.id) === activeId)
                    ? activeId
                    : null;
                this._renderList();
            } catch (error) {
                log('warn', 'Failed to load collections', error);
                if (!question.isLast()) return;
                this._hasFailed = true;
                if (this._isRead()) return;
                // Nothing of another library stays behind, and what is empty now was never read.
                Object.assign(this, { _library: null, _collections: [], _deleted: [], _favoritesId: null, _activeId: null });
                this._renderList();
            }
        },

        /** The collections in the list are those of the library that is open. */
        _isRead() {
            return this._library === window.LibraryWorkspace.getCurrentLibraryId();
        },

        notifyChanged() {
            this.refresh();
        },

        _favoritesFirst() {
            const favorites = this._collections.filter((c) => c.slug === FAVORITES_SLUG);
            const others = this._collections
                .filter((c) => c.slug !== FAVORITES_SLUG)
                .sort((a, b) => (b.id || 0) - (a.id || 0));
            return [...favorites, ...others];
        },

        /** Without this list the others are still there. */
        async _readDeleted() {
            try {
                return (await appRef().API.listDeletedCollections()).collections;
            } catch (error) {
                log('warn', 'Failed to load the deleted collections', error);
                return [];
            }
        },

        /** The way back to a deleted collection after its message is gone; no line while there is none. */
        _renderDeleted(list) {
            document.getElementById('collections-deleted')?.remove();
            if (!this._deleted.length) return;
            const line = document.createElement('button');
            line.type = 'button';
            line.id = 'collections-deleted';
            line.className = 'collections-deleted';
            line.setAttribute('aria-haspopup', 'menu');
            line.textContent = t('collections.bringBack', 'Bring back a deleted one ({count})', { count: this._deleted.length });
            line.addEventListener('click', () => {
                window._lastPointerEvent = this._pointAt(line);
                this._openMenu(t('collections.bringBackWhich', 'Bring back'), this._deleted.map((one) => ({ label: this._deletedLabel(one), run: () => this._bringBack(one) })));
            });
            list.after(line);
        },

        _deletedLabel({ name, count, deleted_at: when }) {
            const day = new Date(when * 1000).toLocaleString(window.I18n?.getLang?.(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            return t('collections.deletedRow', '{name} · {count} images · {when}', { name, count, when: day });
        },

        async _bringBack({ restore_id: restoreId, name }) {
            try {
                await appRef().API.restoreCollection(restoreId);
                toast(t('collections.restored', '"{name}" is back.', { name }), 'success');
            } catch (error) {
                log('warn', 'Failed to bring a collection back', error);
                toast(window.formatUserError(error, t('collections.bringBackFailed', 'Could not bring it back')), 'error');
            }
            await this.refresh();
        },

        _renderList() {
            const list = document.getElementById('collections-list');
            if (!list) return;
            this._drawnFor = window.LibraryWorkspace.getCurrentLibraryId();
            if (!this._isRead()) {
                document.getElementById('collections-deleted')?.remove();
                document.getElementById('collections-browsing')?.remove();
                window.NotRead.show(list, {
                    className: 'collections-empty', failed: this._hasFailed ? 'collections.loadFailed' : null, retry: () => this.refresh(),
                });
                return;
            }
            this._renderDeleted(list);

            const rows = this._treeRows();
            if (rows.length === 0) {
                list.innerHTML = `<p class="collections-empty">${escapeHtml(t('collections.empty', 'No collections yet'))}</p>`;
                this._renderBrowsingIndicator();
                return;
            }

            // Rows line up in a tree only once something is nested; a flat list looks as before.
            const nested = rows.some((row) => row.depth > 0);
            list.innerHTML = rows
                .filter((row) => !row.hidden)
                .map((row) => this._rowHtml(row.collection, row, nested))
                .join('');
            this._renderBrowsingIndicator();
        },

        /** Favorites, then every collection followed by the ones inside it (collections-tree.js). */
        _treeRows() {
            const tree = window.CollectionsTree;
            if (!tree) {
                return this._favoritesFirst().map((collection) => ({ collection, depth: 0, hasChildren: false, folded: false, hidden: false }));
            }
            return tree.order(this._collections);
        },

        _rowHtml(collection, row = { depth: 0, hasChildren: false, folded: false }, nested = false) {
            const isFavorites = collection.slug === FAVORITES_SLUG;
            const isActive = this._activeId != null && Number(this._activeId) === Number(collection.id);
            const name = isFavorites
                ? t('collections.favorites', 'Favorites')
                : (collection.name || '');
            const count = Number(collection.item_count || 0);
            // Line icons like the rest of the interface: a folder, and Favorites' heart.
            const iconName = isFavorites ? 'i-heart' : 'i-folder';
            const icon = window.UiIcon ? window.UiIcon.html(iconName) : (isFavorites ? '♥' : '');

            const renameBtn = isFavorites ? '' : (
                `<button type="button" class="collection-row-action" data-action="rename" `
                + `data-id="${collection.id}" title="${escapeHtml(t('collections.rename', 'Rename'))}" `
                + `aria-label="${escapeHtml(t('collections.rename', 'Rename'))}">`
                + `<span aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg></span></button>`
            );
            const moreLabel = t('collections.more', 'More: new collection inside, move to');
            const moreBtn = isFavorites ? '' : (
                `<button type="button" class="collection-row-action" data-action="more" `
                + `data-id="${collection.id}" title="${escapeHtml(moreLabel)}" aria-label="${escapeHtml(moreLabel)}" `
                + `aria-haspopup="menu"><span aria-hidden="true">${window.UiIcon ? window.UiIcon.html('i-more') : ''}</span></button>`
            );
            let foldSlot = '';
            if (row.hasChildren) {
                const foldLabel = row.folded
                    ? t('collections.unfold', 'Show the collections inside')
                    : t('collections.fold', 'Hide the collections inside');
                foldSlot = `<button type="button" class="collection-row-fold" data-action="fold" data-id="${collection.id}" `
                    + `aria-expanded="${row.folded ? 'false' : 'true'}" title="${escapeHtml(foldLabel)}" aria-label="${escapeHtml(foldLabel)}">`
                    + `<span aria-hidden="true">${window.UiIcon ? window.UiIcon.html('i-chevron-down') : ''}</span></button>`;
            } else if (nested) {
                foldSlot = '<span class="collection-row-fold-slot" aria-hidden="true"></span>';
            }
            const deleteBtn = isFavorites ? '' : (
                `<button type="button" class="collection-row-action collection-row-action-danger" data-action="delete" `
                + `data-id="${collection.id}" title="${escapeHtml(t('collections.delete', 'Delete'))}" `
                + `aria-label="${escapeHtml(t('collections.delete', 'Delete'))}">`
                + `<span aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></span></button>`
            );

            return `<div class="collection-row${isActive ? ' is-active' : ''}${isFavorites ? ' is-favorites' : ''}" `
                + `data-id="${collection.id}" data-depth="${row.depth}" style="--collection-depth: ${row.depth}"`
                + `${isFavorites ? '' : ' draggable="true"'}>`
                + foldSlot
                + `<button type="button" class="collection-row-open" data-action="browse" data-id="${collection.id}" `
                + `aria-pressed="${isActive ? 'true' : 'false'}">`
                + `<span class="collection-row-icon" aria-hidden="true">${icon}</span>`
                + `<span class="collection-row-name">${escapeHtml(name)}</span>`
                + `<span class="collection-row-count${count === 0 ? ' is-zero' : ''}">${count}</span>`
                + `</button>`
                + `<div class="collection-row-actions">${moreBtn}${renameBtn}${deleteBtn}</div>`
                + `</div>`;
        },

        _renderBrowsingIndicator() {
            const list = document.getElementById('collections-list');
            if (!list) return;
            this.syncTakeOutButton();
            const existing = document.getElementById('collections-browsing');
            if (existing) existing.remove();

            if (this._activeId == null) return;
            const active = this._collections.find((c) => Number(c.id) === Number(this._activeId));
            const name = active
                ? (active.slug === FAVORITES_SLUG ? t('collections.favorites', 'Favorites') : active.name)
                : '';

            const indicator = document.createElement('div');
            indicator.id = 'collections-browsing';
            indicator.className = 'collections-browsing';
            const label = t('collections.browsing', 'Browsing: {name}', { name });
            indicator.innerHTML = `<span class="collections-browsing-label">${escapeHtml(label)}</span>`
                + `<button type="button" id="collections-clear-browse" class="collections-browsing-clear" `
                + `title="${escapeHtml(t('collections.clearBrowse', 'Stop browsing this collection'))}" `
                + `aria-label="${escapeHtml(t('collections.clearBrowse', 'Stop browsing this collection'))}">`
                + `<span aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></span></button>`;
            indicator.querySelector('#collections-clear-browse')
                ?.addEventListener('click', () => this.clearBrowse());
            list.parentNode?.insertBefore(indicator, list.nextSibling);
        },

        _onListClick(event) {
            const trigger = event.target.closest('[data-action]');
            if (!trigger) return;
            const action = trigger.dataset.action;
            const id = Number(trigger.dataset.id);
            if (!Number.isFinite(id)) return;

            if (action === 'browse') {
                this.browse(id);
            } else if (action === 'fold') {
                window.CollectionsTree?.toggleFold?.(id);
                this._renderList();
            } else if (action === 'more') {
                window._lastPointerEvent = this._pointAt(trigger);
                window.CollectionsTree?.openRowMenu?.(id);
            } else if (action === 'rename') {
                const collection = this._collections.find((c) => Number(c.id) === id);
                this.renamePrompt(id, collection?.name || '');
            } else if (action === 'delete') {
                const collection = this._collections.find((c) => Number(c.id) === id);
                this.deleteCollection(id, collection?.name || '');
            }
        },

        browse(id) {
            const app = appRef();
            this._activeId = id;
            app.updateFilters?.((filters) => {
                filters.collectionId = id;
                filters.scope = 'library';
            });
            app.updateFilterSummary?.();
            app.loadImages?.();
            this._renderList();
        },

        clearBrowse() {
            const app = appRef();
            this._activeId = null;
            app.updateFilters?.((filters) => {
                filters.collectionId = null;
                filters.scope = 'library';
            });
            app.updateFilterSummary?.();
            app.loadImages?.();
            this._renderList();
        },

        isFavoritesActive() {
            return this._activeId != null
                && this._favoritesId != null
                && Number(this._activeId) === Number(this._favoritesId);
        },

        isBrowsing() {
            return this._activeId != null;
        },

        /** The collection whose pictures the gallery shows, or null. A set made for one look is none. */
        browsed() {
            const id = Number(appRef().AppState.filters.collectionId);
            const collection = this._collections.find((one) => Number(one.id) === id);
            if (!collection) return null;
            return { id, name: collection.slug === FAVORITES_SLUG ? t('collections.favorites', 'Favorites') : collection.name };
        },

        /** Pictures leave the collection that is shown and stay in the gallery. True when some did. */
        async takeOut(ids, selectionToken = null) {
            const from = this.browsed();
            if (!from) return false;
            const { id, name } = from;
            try {
                const { removed_ids: out } = await appRef().API.setCollectionMembershipBulk(id, { imageIds: ids, selectionToken, member: false });
                if (!out.length) {
                    toast(t('collections.takenOutNone', 'None of these images are in {name}', { name }), 'info');
                    return false;
                }
                await this._afterChange(id);
                this.sayTakenOut({ name, count: out.length, putBack: () => this._setMembers(id, out, true), takeOut: () => this._setMembers(id, out, false) });
                return true;
            } catch (error) {
                log('warn', 'Failed to take images out of the collection', error);
                toast(window.formatUserError(error, t('collections.takeOutFailed', 'Could not take the images out of the collection')), 'error');
                return false;
            }
        },

        syncTakeOutButton() {
            const button = document.getElementById('btn-take-out-of-collection');
            if (button) button.hidden = !this.browsed();
        },

        async createPrompt(parentId = null) {
            const app = appRef();
            const parent = parentId == null ? null : this._collections.find((c) => Number(c.id) === Number(parentId));
            try {
                let name = await app.showInputModal(
                    t('collections.create', 'New collection'),
                    parent
                        ? t('collections.namePromptInside', 'Name of the new collection inside "{name}":', { name: parent.name || '' })
                        : t('collections.namePrompt', 'Enter a name for the collection:'),
                    ''
                );
                name = (name || '').trim();
                if (!name) return;

                const created = await app.API?.createCollection?.(name, null, parent ? Number(parent.id) : null);
                if (parent) {
                    // Show the new one: its parent opens.
                    const folds = window.CollectionsTree?.readFolds?.();
                    if (folds?.has(Number(parent.id))) window.CollectionsTree.toggleFold(Number(parent.id));
                }
                await this.refresh();
                toast(t('collections.created', 'Collection created'), 'success');
                return created;
            } catch (error) {
                log('warn', 'Failed to create collection', error);
                toast(t('collections.createFailed', 'Failed to create collection'), 'error');
            }
        },

        async renamePrompt(id, currentName) {
            const app = appRef();
            try {
                let name = await app.showInputModal(
                    t('collections.rename', 'Rename collection'),
                    t('collections.namePrompt', 'Enter a name for the collection:'),
                    currentName || ''
                );
                name = (name || '').trim();
                if (!name || name === currentName) return;

                await app.API?.renameCollection?.(id, name);
                await this.refresh();
                toast(t('collections.renamed', 'Collection renamed'), 'success');
            } catch (error) {
                log('warn', 'Failed to rename collection', error);
                toast(t('collections.renameFailed', 'Failed to rename collection'), 'error');
            }
        },

        /** Deletes at once: the message has the way back. */
        async deleteCollection(id, name) {
            try {
                await this._delete(id, name);
            } catch (error) {
                const status = error?.apiStatus;
                const message = String(error?.message || '');
                // Favorites is non-deletable by design (HTTP 400). Surface a
                // friendly note rather than a scary error.
                if (status === 400 || /favorit/i.test(message)) {
                    toast(t('collections.deleteFavoritesBlocked', 'Favorites cannot be deleted'), 'info');
                    return;
                }
                log('warn', 'Failed to delete collection', error);
                toast(t('collections.deleteFailed', 'Failed to delete collection'), 'error');
            }
        },

        async _delete(id, name) {
            let restoreId = null;
            const remove = async () => {
                ({ restore_id: restoreId } = await appRef().API.deleteCollection(id));
                // If we were browsing the deleted collection, return to the
                // normal listing so the gallery isn't stuck on an empty scope.
                if (this._activeId != null && Number(this._activeId) === Number(id)) this.clearBrowse();
                await this.refresh();
            };
            const restore = async () => {
                await appRef().API.restoreCollection(restoreId);
                await this.refresh();
            };
            await remove();
            this.sayDeleted({ name, restore, remove });
        },

        async openAddToCollectionPicker(imageIds, options = {}) {
            // A filtered-selection token ("Select all matching") stands in for
            // an explicit id list, so the backend expands it server-side.
            const selectionToken = options.selectionToken || null;
            const ids = (Array.isArray(imageIds) ? imageIds : [imageIds])
                .map((id) => Number(id))
                .filter((id) => Number.isFinite(id) && id > 0);
            if (ids.length === 0 && !selectionToken) return;

            // Make sure the cached list is fresh before showing the picker.
            if (this._collections.length === 0) {
                await this.refresh();
            }
            this._buildPickerMenu(ids, selectionToken);
        },

        _buildPickerMenu(ids, selectionToken) {
            document.querySelector('.collections-picker-menu')?.remove();

            const menu = document.createElement('div');
            menu.className = 'collections-picker-menu gallery-context-menu';
            menu.setAttribute('role', 'menu');

            const header = document.createElement('div');
            header.className = 'collections-picker-header';
            header.textContent = t('collections.addTo', 'Add to collection');
            menu.appendChild(header);

            // Every collection, the ones inside others indented under them (folding is the sidebar's).
            const rows = window.CollectionsTree ? window.CollectionsTree.order(this._collections, new Set()) : this._treeRows();
            rows.forEach(({ collection, depth }) => {
                const name = collection.slug === FAVORITES_SLUG
                    ? t('collections.favorites', 'Favorites')
                    : (collection.name || '');
                const icon = collection.slug === FAVORITES_SLUG ? 'i-heart' : 'i-folder';
                const item = this._pickerItem(icon, name, () => {
                    menu.remove();
                    this._addToCollection(collection.id, name, ids, selectionToken);
                });
                item.style.setProperty('--picker-depth', String(depth));
                menu.appendChild(item);
            });

            const separator = document.createElement('div');
            separator.className = 'context-menu-separator';
            separator.setAttribute('role', 'separator');
            menu.appendChild(separator);

            menu.appendChild(this._pickerItem('i-plus', t('collections.new', 'New collection…'), async () => {
                menu.remove();
                const created = await this.createPrompt();
                if (created?.id != null) {
                    this._addToCollection(created.id, created.name || '', ids, selectionToken);
                }
            }));

            document.body.appendChild(menu);
            this._positionPickerAtPointer(menu);
            this._bindPickerDismiss(menu);
        },

        /** The point just under a row button, where a menu opened from it appears. */
        _pointAt(element) {
            const rect = element.getBoundingClientRect();
            return { clientX: Math.round(rect.left), clientY: Math.round(rect.bottom) };
        },

        /**
         * A small menu at the pointer: a header and items ({ label, depth, current, run }).
         * Used by the row's More menu and Move to... (collections-tree.js).
         */
        _openMenu(headerText, items) {
            document.querySelector('.collections-picker-menu')?.remove();
            const menu = document.createElement('div');
            menu.className = 'collections-picker-menu gallery-context-menu';
            menu.setAttribute('role', 'menu');
            const header = document.createElement('div');
            // It carries a collection's name: shown as typed, not in the heading capitals.
            header.className = 'collections-picker-header is-name';
            header.textContent = headerText;
            menu.appendChild(header);
            items.forEach((entry) => {
                const item = this._pickerItem(entry.current ? 'i-check' : '', entry.label, () => {
                    menu.remove();
                    entry.run();
                });
                item.style.setProperty('--picker-depth', String(entry.depth || 0));
                if (entry.current) item.setAttribute('aria-current', 'true');
                menu.appendChild(item);
            });
            document.body.appendChild(menu);
            this._positionPickerAtPointer(menu);
            this._bindPickerDismiss(menu);
        },

        _pickerItem(icon, labelText, onClick) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'context-menu-item';
            button.setAttribute('role', 'menuitem');

            const iconEl = document.createElement('span');
            iconEl.className = 'context-menu-icon';
            iconEl.setAttribute('aria-hidden', 'true');
            if (window.UiIcon) window.UiIcon.fill(iconEl, icon);
            else iconEl.textContent = icon;

            const labelEl = document.createElement('span');
            labelEl.className = 'context-menu-label';
            labelEl.textContent = labelText;

            button.append(iconEl, labelEl);
            button.addEventListener('click', onClick);
            return button;
        },

        _positionPickerAtPointer(menu) {
            const pointer = window._lastPointerEvent || {};
            const x = Number.isFinite(pointer.clientX) ? pointer.clientX : Math.round(window.innerWidth / 2);
            const y = Number.isFinite(pointer.clientY) ? pointer.clientY : Math.round(window.innerHeight / 3);
            window.PopupPosition?.place(menu, {
                x,
                y,
                placement: 'point',
                maxHeight: Math.min(420, Math.max(120, window.innerHeight - 16)),
            });
        },

        /** The keyboard goes into the menu; Escape closes it and goes back to where it was. */
        _bindPickerDismiss(menu) {
            const cameFrom = document.activeElement;
            menu.querySelector('.context-menu-item')?.focus({ preventScroll: true });
            const close = () => {
                menu.remove();
                document.removeEventListener('click', close);
                document.removeEventListener('keydown', onKey, true);
            };
            const onKey = (event) => {
                if (event.key !== 'Escape') return;
                // Another menu took its place: this key belongs to that one.
                if (!menu.isConnected) {
                    close();
                    return;
                }
                event.preventDefault();
                event.stopImmediatePropagation();
                close();
                if (cameFrom?.isConnected) cameFrom.focus({ preventScroll: true });
            };
            document.addEventListener('keydown', onKey, true);
            // Defer outside-click binding so the originating click doesn't immediately close it.
            setTimeout(() => {
                document.addEventListener('click', close);
            }, 0);
        },

        async _addToCollection(collectionId, name, ids, selectionToken) {
            const app = appRef();
            try {
                // One bulk call (single transaction server-side) instead of a
                // POST per image; a selection token covers ids the gallery
                // never materialized client-side.
                const result = await app.API?.setCollectionMembershipBulk?.(collectionId, {
                    imageIds: ids,
                    selectionToken,
                    member: true,
                });
                const added = result?.added_ids || [];
                // Keep favorite hearts in sync if the picker targeted Favorites.
                if (this._favoritesId != null && Number(collectionId) === Number(this._favoritesId)) {
                    window.Gallery?.hydrateFavorites?.();
                }
                if (added.length) this.sayAdded({ name, count: added.length, takeOut: () => this._setMembers(collectionId, added, false), putBack: () => this._setMembers(collectionId, added, true) });
                else toast(t('collections.alreadyIn', 'Already in {name}', { name }), 'info');
                if (added.length) this._readAgainIfShown(collectionId);
                await this.refresh();
            } catch (error) {
                log('warn', 'Failed to add images to collection', error);
                toast(t('collections.addFailed', 'Failed to add images to collection'), 'error');
            }
        },

        async _setMembers(collectionId, ids, member) {
            await appRef().API.setCollectionMembershipBulk(collectionId, { imageIds: ids, member });
            await this._afterChange(collectionId);
        },

        async _afterChange(collectionId) {
            if (Number(collectionId) === Number(this._favoritesId)) window.Gallery?.hydrateFavorites?.();
            this._readAgainIfShown(collectionId);
            await this.refresh();
        },

        /** The gallery lists this collection: now, or as soon as it is looked at again. */
        _readAgainIfShown(collectionId) {
            const app = appRef();
            const { filters, currentView } = app.AppState;
            if (Number(filters.collectionId) !== Number(collectionId)) return;
            if (currentView === 'gallery') app.loadImages(false, { keepPosition: true });
            else app.markGalleryNeedsRefresh();
        },

        /** A collection is gone; its message is the only way back here, so it stays until it is clicked away. */
        sayDeleted({ name, restore }) {
            toast(t('collections.deleted', 'Deleted "{name}". Its pictures stay.', { name }), 'success', {
                persistent: true,
                actionLabel: t('modal.undo', 'Undo'),
                onAction: async () => {
                    try {
                        await restore();
                        toast(t('collections.restored', '"{name}" is back.', { name }), 'success');
                    } catch (error) {
                        log('warn', 'Failed to bring a collection back', error);
                        toast(window.formatUserError(error, t('collections.addUndoFailed', 'Could not undo')), 'error');
                    }
                },
            });
        },

        /** What left a collection, with the way back. */
        sayTakenOut({ name, count, putBack }) {
            toast(t('collections.takenOut', 'Taken out of {name}: {count}. They are still in the gallery.', { name, count }), 'success', {
                duration: UNDO_TOAST_MS,
                actionLabel: t('modal.undo', 'Undo'),
                onAction: async () => {
                    try {
                        await putBack();
                        toast(t('collections.addedToast', 'Added {count} images to {name}', { count, name }), 'success');
                    } catch (error) {
                        log('warn', 'Failed to put images back into the collection', error);
                        toast(window.formatUserError(error, t('collections.addUndoFailed', 'Could not undo')), 'error');
                    }
                },
            });
        },

        /** What went into a collection, with the way back: only the pictures that were not in it before. */
        sayAdded({ name, count, takeOut }) {
            toast(t('collections.addedToast', 'Added {count} images to {name}', { count, name }), 'success', {
                duration: UNDO_TOAST_MS,
                actionLabel: t('modal.undo', 'Undo'),
                onAction: async () => {
                    try {
                        await takeOut();
                        toast(t('collections.addUndone', 'Taken out of {name} again: {count}.', { count, name }), 'success');
                    } catch (error) {
                        log('warn', 'Failed to take images out of the collection again', error);
                        toast(window.formatUserError(error, t('collections.addUndoFailed', 'Could not undo')), 'error');
                    }
                },
            });
        },
    };

    // Track the last pointer event so the add-to-collection picker can open
    // near the cursor even though it's triggered from a menu callback.
    document.addEventListener('pointerdown', (event) => {
        window._lastPointerEvent = { clientX: event.clientX, clientY: event.clientY };
    }, true);

    window.CollectionsUI = CollectionsUI;
})();
