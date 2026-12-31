/**
 * Long-lived multi-library workspaces (DESIGN.md §product-narrative).
 *
 * - One current library id per tab (localStorage read once + X-SD-Library-Id)
 * - Entry home: switch / create / rename / delete (main cannot delete) / clear
 * - Clear gallery clears **current** library only (backend scoped)
 */
(function () {
    'use strict';

    const STORAGE_KEY = LIBRARY_WORKSPACE_STORAGE_KEY;
    const HEADER = 'X-SD-Library-Id';
    const DEFAULT_ID = 'main';
    // Name the backend seeds for the default library (db_libraries.py, migration 037).
    const DEFAULT_LIBRARY_SEED_NAME = 'Main library';
    const MENU_VIEWPORT_GAP_PX = 12;
    const MENU_SWITCHER_GAP_PX = 4;
    const MENU_MIN_HEIGHT_PX = 160;
    // offsetTop is a rounded integer, so a menu parked right under the
    // button row can measure up to half a pixel into it; that is not cover.
    const MENU_COVER_TOLERANCE_PX = 1;

    // This tab's library, read from the shared key once. Only a switch made in
    // this tab changes it; another tab (V3.5 or V4) writing the key never
    // does, or this tab's requests would name a library it does not show.
    let _currentId = _readLocal().currentId;
    let _cache = null; // { libraries }
    // For ask(): the last question under each name, and the last one whose answer was shown.
    const _asked = new Map();
    const _shown = new Map();

    function _t(key, fallback, params) {
        if (typeof window.appT === 'function') return window.appT(key, fallback, params);
        const val = window.I18n?.t?.(key, params);
        if (val && val !== key) return val;
        return window.I18n.format(fallback || key, params);
    }

    function _readLocal() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return { currentId: DEFAULT_ID };
            const parsed = JSON.parse(raw);
            return {
                currentId: (parsed && parsed.currentId) || DEFAULT_ID,
            };
        } catch (_e) {
            return { currentId: DEFAULT_ID };
        }
    }

    function _writeLocal(currentId) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                v: 2,
                currentId: currentId || DEFAULT_ID,
            }));
        } catch (_e) { /* ignore */ }
    }

    function getCurrentLibraryId() {
        return _currentId;
    }

    function libraryHeaders(extra) {
        const headers = {};
        // Accept Headers instance or plain object from bare fetch call sites.
        if (extra && typeof Headers !== 'undefined' && extra instanceof Headers) {
            extra.forEach((value, key) => { headers[key] = value; });
        } else if (extra && typeof extra === 'object') {
            Object.assign(headers, extra);
        }
        headers[HEADER] = getCurrentLibraryId();
        return headers;
    }

    /**
     * A page is about to ask the program for something it can ask for again: `name` is the same every time.
     * The answer says whether what comes back is still to be shown; what was asked in another library never is.
     *   isLast(): nothing was asked under this name since. For what follows a choice of the person.
     *   isNews(): no newer answer was shown yet. For a list that others wait for.
     */
    function ask(name) {
        const library = _currentId;
        const turn = (_asked.get(name) || 0) + 1;
        _asked.set(name, turn);
        return {
            isLast: () => library === _currentId && _asked.get(name) === turn,
            isNews: () => {
                if (library !== _currentId || turn < (_shown.get(name) || 0)) return false;
                _shown.set(name, turn);
                return true;
            },
        };
    }

    /** A run over the library `id` starts after a wait (for its model). False, and said, when another library was opened meanwhile. */
    function isStillIn(id) {
        if (id === _currentId) return true;
        window.showToast?.(_t('library.nothingStarted', 'Nothing was started: another library was opened before it could begin. Press Start again in the library you want.'), 'warning', { duration: 10000 });
        return false;
    }

    /** What a run over the library `id` says, with the name of that library in front while another one is open. */
    function ofLibrary(id, words) {
        const name = id && id !== _currentId ? getLibraryNameById(id) : '';
        return name ? window.I18n.joinLabel(name, words) : words;
    }

    /** Fetch with X-SD-Library-Id for image-scoped / library-scoped APIs. */
    function apiFetch(url, options) {
        const opts = Object.assign({}, options || {});
        opts.headers = libraryHeaders(opts.headers || {});
        // Use native fetch to avoid re-entrancy once the global guard is installed.
        const native = window.__sdNativeFetch || window.fetch;
        return native.call(window, url, opts);
    }

    /**
     * Patch window.fetch so every /api/* call carries X-SD-Library-Id.
     * Closes residual bare-fetch leaks without editing every call site.
     */
    function installFetchGuard() {
        if (window.__sdLibraryFetchPatched) return;
        if (typeof window.fetch !== 'function') return;
        window.__sdLibraryFetchPatched = true;
        const original = window.fetch.bind(window);
        window.__sdNativeFetch = original;
        window.fetch = function sdLibraryFetch(input, init) {
            try {
                let url = '';
                if (typeof input === 'string') url = input;
                else if (input && typeof input.url === 'string') url = input.url;
                const isApi = typeof url === 'string' && url.indexOf('/api/') !== -1;
                if (!isApi) return original(input, init);

                if (typeof Request !== 'undefined' && input instanceof Request) {
                    const merged = libraryHeaders(input.headers);
                    if (init && init.headers) {
                        Object.assign(merged, libraryHeaders(init.headers));
                    }
                    const nextInit = Object.assign({}, init || {}, { headers: merged });
                    return original(new Request(input, nextInit));
                }
                const next = Object.assign({}, init || {});
                next.headers = libraryHeaders(next.headers || {});
                return original(input, next);
            } catch (_e) {
                return original(input, init);
            }
        };
    }

    // The backend seeds the default library as "Main library". Until the user
    // renames it, show it in the UI language (主图库); a chosen name is kept.
    function libraryDisplayName(lib) {
        if (lib && lib.is_default && lib.name === DEFAULT_LIBRARY_SEED_NAME) {
            return _t('library.defaultName', DEFAULT_LIBRARY_SEED_NAME);
        }
        return lib ? lib.name : '';
    }

    /** Pictures that can be shown: a record whose file is gone is not one of them. */
    function openableCount(lib) {
        return Math.max(0, Number(lib?.image_count || 0) - Number(lib?.missing_count || 0));
    }

    function getCurrentLibrary() {
        const id = getCurrentLibraryId();
        const list = (_cache && _cache.libraries) || [];
        const found = list.find((lib) => lib.id === id);
        if (found) {
            return {
                id: found.id,
                name: libraryDisplayName(found),
                is_default: Boolean(found.is_default),
                image_count: Number(found.image_count || 0),
                openable_count: openableCount(found),
            };
        }
        return {
            id: id || DEFAULT_ID,
            name: _t('library.defaultName', 'Main library'),
            is_default: id === DEFAULT_ID,
            image_count: 0,
            openable_count: 0,
        };
    }

    /** Display name of a library in the loaded list ('' when it is not listed yet). */
    function getLibraryNameById(libraryId) {
        const list = (_cache && _cache.libraries) || [];
        const found = list.find((lib) => lib.id === libraryId);
        if (found) return libraryDisplayName(found);
        if (libraryId === DEFAULT_ID) return _t('library.defaultName', 'Main library');
        return '';
    }

    // The list refreshes names and counts only; it never moves this tab to
    // another tab's choice (see _currentId).
    async function refreshFromServer() {
        let data = null;
        try {
            const res = await fetch('/api/libraries', { headers: libraryHeaders({ Accept: 'application/json' }) });
            if (!res.ok) throw new Error('libraries_list_failed');
            data = await res.json();
        } catch (_e) { /* offline / pre-migration backend: a main-only list */ }
        const offline = [{ id: DEFAULT_ID, name: _t('library.defaultName', 'Main library'), is_default: true, image_count: 0 }];
        const libraries = !data ? offline : (Array.isArray(data.libraries) ? data.libraries : []);
        _cache = { libraries };
        if (data && !libraries.some((lib) => lib.id === _currentId)) {
            await leaveMissingLibrary(libraries, data.current_id);
        }
        refreshEntryHome();
        return { libraries, currentId: _currentId };
    }

    // This tab's library is gone (deleted in another window or in V4): switch
    // the whole way (filters, gallery, chip) to one that exists, and say so.
    async function leaveMissingLibrary(libraries, serverCurrentId) {
        const listed = libraries.some((lib) => lib.id === serverCurrentId);
        await setCurrentLibraryId(listed ? serverCurrentId : ((libraries[0] && libraries[0].id) || DEFAULT_ID));
        const text = 'The library that was open no longer exists (it may have been deleted in another window). Switched to “{name}”.';
        window.showToast?.(_t('library.goneSwitched', text, { name: getCurrentLibrary().name }), 'warning');
    }

    // Filters, selection and the folder tree belong to the library they were
    // made in. Counts come from the awaited loadStats() below.
    function applyIsolatedLibrarySwitch(nextId) {
        replaceGalleryFiltersForLibrary(nextId);
        setSelectionState({
            selectionMode: false,
            selectedIds: new Set(),
            scope: 'visible',
            filterKey: null,
            selectionToken: null,
            selectionTotal: 0,
        });
        window.FolderTreeUI?.refresh?.();
    }

    async function setCurrentLibraryId(id, { reloadGallery } = { reloadGallery: true }) {
        const prev = getCurrentLibraryId();
        const next = String(id || DEFAULT_ID);
        if (prev !== next) {
            saveFilterState();
        }
        // The shared key records the last choice, for the next launch.
        _writeLocal(next);
        _currentId = next;
        refreshEntryHome();
        try {
            window.dispatchEvent(new CustomEvent('library-workspace-changed', {
                detail: getCurrentLibrary(),
            }));
        } catch (_e) { /* ignore */ }

        if (prev !== next) {
            applyIsolatedLibrarySwitch(next);
        }
        // Force long-term library query scope (not process session).
        applyLibraryDefaultScope();

        if (reloadGallery && typeof window.loadImages === 'function') {
            // coalesce:false cancels a load still running for the old library.
            try { await window.loadImages(false, { coalesce: false }); } catch (_e) { /* ignore */ }
        }
        if (typeof window.loadStats === 'function') {
            try { await window.loadStats(); } catch (_e) { /* ignore */ }
        }
        return getCurrentLibrary();
    }

    function applyLibraryDefaultScope() {
        try {
            if (typeof window.updateAppFilters === 'function') {
                window.updateAppFilters((filters) => {
                    filters.scope = 'library';
                });
            }
        } catch (_e) { /* boot order */ }
    }

    function clearConfirmCopy() {
        const current = getCurrentLibrary();
        const count = Number(current.image_count || 0);
        const countText = count > 0
            ? _t('gallery.clearCountPart', '{count} indexed images', { count: String(count) })
            : _t('gallery.clearCountUnknown', 'all indexed images');
        return {
            title: _t('gallery.clearTitle', 'Clear current library'),
            message: _t(
                'gallery.clearMessageNamedCount',
                'Clear {countText} from library “{name}”? Other libraries and files on disk are not affected.',
                { name: current.name, countText, count: String(count) },
            ),
            success: _t(
                'gallery.clearSuccessNamed',
                'Library “{name}” cleared',
                { name: current.name },
            ),
        };
    }

    /**
     * "<name> · <count>" as two spans, so a look can drop the count where the
     * gallery title already shows it (look-pro.css); the text reads the same.
     */
    function writeNameAndCount(el, name, imageCount) {
        const count = Number(imageCount || 0);
        const nameSpan = document.createElement('span');
        nameSpan.className = 'library-name-text';
        nameSpan.textContent = name;
        if (count <= 0) {
            el.replaceChildren(nameSpan);
            return;
        }
        const countSpan = document.createElement('span');
        countSpan.className = 'library-name-count';
        countSpan.textContent = ` · ${count.toLocaleString()}`;
        el.replaceChildren(nameSpan, countSpan);
    }

    /** The gallery sidebar's line: which library a clear would empty. */
    function refreshSidebarLine() {
        const nameEl = document.getElementById('sidebar-library-name');
        if (!nameEl) return;
        const current = getCurrentLibrary();
        writeNameAndCount(nameEl, current.name, current.openable_count);
        const button = document.getElementById('btn-sidebar-clear-library');
        if (button) {
            button.title = _t('library.clearTitle', 'Clears only the records of "{name}"; the image files on disk stay. You are asked first.', { name: current.name });
        }
    }

    function refreshNavChip() {
        refreshSidebarLine();
        const chip = document.getElementById('nav-library-chip');
        const label = document.getElementById('nav-library-chip-label');
        if (!chip || !label) return;
        const current = getCurrentLibrary();
        writeNameAndCount(label, current.name, current.openable_count);
        chip.hidden = false;
        chip.title = _t(
            'nav.libraryChipTitle',
            'Current library: {name}. Click to manage libraries.',
            { name: current.name },
        );
        chip.setAttribute(
            'aria-label',
            _t('entry.currentLibraryAria', 'Current library: {name}', { name: current.name }),
        );
    }

    function refreshEntryHome() {
        const current = getCurrentLibrary();
        const nameEl = document.getElementById('entry-library-name');
        if (nameEl) {
            nameEl.textContent = current.name;
            nameEl.title = current.name;
            // The i18n re-apply would put the static 主图库 back over a chosen
            // name; only the untouched default keeps following the language.
            if (current.name === _t('library.defaultName', DEFAULT_LIBRARY_SEED_NAME)) {
                delete nameEl.dataset.i18nLocked;
            } else {
                nameEl.dataset.i18nLocked = '1';
            }
        }
        refreshNavChip();

        const switcher = document.getElementById('entry-library-switcher');
        if (switcher) {
            switcher.setAttribute(
                'aria-label',
                _t('entry.currentLibraryAria', 'Current library: {name}', { name: current.name }),
            );
        }

        const countEl = document.getElementById('entry-count-gallery');
        if (countEl && current.image_count != null && document.getElementById('entry-page')
            && !document.getElementById('entry-page').hidden) {
            // Prefer server summary when present; otherwise show library count.
            if (!countEl.textContent || countEl.dataset.fromLibrary === '1') {
                countEl.textContent = String(current.openable_count);
                countEl.dataset.fromLibrary = '1';
            }
        }

        const menu = document.getElementById('entry-library-menu');
        if (menu && !menu.hidden) {
            renderMenu(menu);
            fitMenuToViewport(menu);
        }
    }

    function renderMenu(menu) {
        const current = getCurrentLibrary();
        const libs = (_cache && _cache.libraries) || [current];
        menu.innerHTML = '';

        libs.forEach((lib) => {
            const row = document.createElement('div');
            row.className = 'entry-library-menu-row';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'entry-library-menu-item' + (lib.id === current.id ? ' is-current' : '');
            btn.setAttribute('role', 'option');
            btn.setAttribute('aria-selected', String(lib.id === current.id));
            btn.dataset.libraryId = lib.id;
            const count = openableCount(lib);
            const shownName = libraryDisplayName(lib);
            btn.textContent = count > 0 ? `${shownName} (${count})` : shownName;
            btn.addEventListener('click', async () => {
                closeMenu();
                await setCurrentLibraryId(lib.id);
            });
            row.appendChild(btn);

            const rename = document.createElement('button');
            rename.type = 'button';
            rename.className = 'entry-library-menu-rename';
            rename.title = _t('library.renameTitle', 'Rename library');
            rename.setAttribute('aria-label', _t('library.renameTitle', 'Rename library'));
            rename.innerHTML = "<svg class=\"icon\" aria-hidden=\"true\"><use href=\"#i-edit\"/></svg>";
            rename.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                await renameLibraryInteractive(lib.id, lib.name);
            });
            row.appendChild(rename);

            if (!lib.is_default && lib.id !== DEFAULT_ID) {
                const del = document.createElement('button');
                del.type = 'button';
                del.className = 'entry-library-menu-delete';
                del.title = _t('library.deleteTitle', 'Delete library');
                del.setAttribute('aria-label', _t('library.deleteTitle', 'Delete library'));
                del.textContent = '⌫';
                del.addEventListener('click', async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    await deleteLibrary(lib.id, lib.name);
                });
                row.appendChild(del);
            }

            menu.appendChild(row);
        });

        const createBtn = document.createElement('button');
        createBtn.type = 'button';
        createBtn.className = 'entry-library-menu-create';
        createBtn.textContent = _t('library.create', 'New library…');
        createBtn.addEventListener('click', async () => {
            await createLibraryInteractive();
        });
        menu.appendChild(createBtn);

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'entry-library-menu-create';
        exportBtn.textContent = _t(
            'library.exportCurrent',
            'Export current library index…',
        );
        exportBtn.addEventListener('click', async () => {
            closeMenu();
            await exportLibraryIndex(current.id, current.name);
        });
        menu.appendChild(exportBtn);

        // Move gallery selection into a chosen library (when selection exists).
        // "Select all matching" counts too; its ids are fetched on click.
        const selectedIds = _selectedImageIds();
        const selectedCount = selectedIds.length
            || Number(typeof window.getSelectedGalleryCount === 'function' ? window.getSelectedGalleryCount() : 0);
        if (selectedCount > 0) {
            const moveLabel = document.createElement('p');
            moveLabel.className = 'entry-library-menu-note';
            moveLabel.textContent = _t(
                'library.moveSelectionHint',
                'Move {count} selected images into…',
                { count: String(selectedCount) },
            );
            menu.appendChild(moveLabel);
            libs.forEach((lib) => {
                if (lib.id === current.id) return;
                const moveBtn = document.createElement('button');
                moveBtn.type = 'button';
                moveBtn.className = 'entry-library-menu-create';
                moveBtn.textContent = _t(
                    'library.moveSelectionTo',
                    '→ {name}',
                    { name: lib.name },
                );
                moveBtn.addEventListener('click', async () => {
                    closeMenu();
                    const ids = selectedIds.length || typeof window.expandGallerySelectionIds !== 'function'
                        ? selectedIds
                        : await window.expandGallerySelectionIds();
                    await moveImagesToLibrary(ids, lib.id, lib.name);
                });
                menu.appendChild(moveBtn);
            });
        }

        const note = document.createElement('p');
        note.className = 'entry-library-menu-note';
        note.textContent = _t(
            'entry.multiLibraryNote',
            'Clearing the gallery only empties the current library. Other libraries stay intact.',
        );
        menu.appendChild(note);

        // Danger last, behind a divider (owner 2026-09-28: it used to sit
        // right under the everyday Select Images button in the gallery).
        const divider = document.createElement('div');
        divider.className = 'entry-library-menu-divider';
        divider.setAttribute('role', 'separator');
        menu.appendChild(divider);

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'entry-library-menu-clear';
        clearBtn.textContent = _t('action.clearGallery', 'Clear current library…');
        clearBtn.title = _t('action.clearGalleryTooltip', 'Clear the current library index (files on disk stay)');
        clearBtn.addEventListener('click', () => {
            closeMenu();
            void window.clearCurrentLibraryInteractive();
        });
        menu.appendChild(clearBtn);
    }

    function _selectedImageIds() {
        try {
            if (typeof window.AppFilterAccess?.getSelectedImageIds === 'function') {
                const ids = window.AppFilterAccess.getSelectedImageIds();
                if (Array.isArray(ids)) return ids.map(Number).filter((n) => n > 0);
            }
        } catch (_e) { /* ignore */ }
        return [];
    }

    async function moveImagesToLibrary(imageIds, targetLibraryId, targetName) {
        const ids = (imageIds || []).map(Number).filter((n) => n > 0);
        if (!ids.length || !targetLibraryId) return null;
        const data = { moved: 0 };
        const refreshAfterMove = async () => {
            await refreshFromServer();
            if (typeof window.loadImages === 'function') {
                try { await window.loadImages(false, { coalesce: true, keepPosition: true }); } catch (_e) { /* ignore */ }
            }
        };
        try {
            for (let start = 0; start < ids.length; start += LIBRARY_BATCH_SIZE) {
                const res = await apiFetch('/api/libraries/move-images', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                    },
                    body: JSON.stringify({
                        image_ids: ids.slice(start, start + LIBRARY_BATCH_SIZE),
                        target_library_id: targetLibraryId,
                    }),
                });
                if (!res.ok) throw new Error('move_failed');
                const batch = await res.json();
                data.moved += Number(batch.moved || 0);
            }
            await refreshAfterMove();
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t(
                        'library.movedToast',
                        'Moved {count} images to “{name}”',
                        {
                            count: String(data.moved || 0),
                            name: targetName || targetLibraryId,
                        },
                    ),
                    'success',
                );
            }
            return data;
        } catch (_e) {
            // Earlier batches are already in the other library: show that, and how many.
            if (data.moved > 0) {
                try { await refreshAfterMove(); } catch (_refreshError) { /* the toast still reports it */ }
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    data.moved > 0
                        ? _t(
                            'library.movePartiallyFailed',
                            'Moved {moved} of {total} images to “{name}”; the rest could not be moved',
                            { moved: String(data.moved), total: String(ids.length), name: targetName || targetLibraryId },
                        )
                        : _t('library.moveFailed', 'Could not move images'),
                    'error',
                );
            }
            return null;
        }
    }

    // Requests stay under the endpoint's per-call cap; every path is sent.
    const LIBRARY_BATCH_SIZE = 2000;

    async function claimPaths(paths, targetLibraryId) {
        const list = Array.isArray(paths) ? paths.filter(Boolean) : [];
        if (!list.length) return null;
        try {
            const data = { moved: 0 };
            for (let start = 0; start < list.length; start += LIBRARY_BATCH_SIZE) {
                const res = await apiFetch('/api/libraries/claim-paths', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                    },
                    body: JSON.stringify({
                        paths: list.slice(start, start + LIBRARY_BATCH_SIZE),
                        target_library_id: targetLibraryId || getCurrentLibraryId(),
                    }),
                });
                if (!res.ok) throw new Error('claim_failed');
                const batch = await res.json();
                data.moved += Number(batch.moved || 0);
            }
            await refreshFromServer();
            if (typeof window.loadImages === 'function') {
                try { await window.loadImages(false, { coalesce: true, keepPosition: true }); } catch (_e) { /* ignore */ }
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t(
                        'library.claimedToast',
                        'Claimed {count} images into this library',
                        { count: String(data.moved || 0) },
                    ),
                    'success',
                );
            }
            return data;
        } catch (_e) {
            if (typeof window.showToast === 'function') {
                window.showToast(_t('library.claimFailed', 'Could not claim images'), 'error');
            }
            return null;
        }
    }

    async function exportLibraryIndex(libraryId, libraryName) {
        const id = libraryId || getCurrentLibraryId();
        try {
            const res = await apiFetch(
                `/api/libraries/${encodeURIComponent(id)}/export?download=1`,
                { headers: { Accept: 'application/json' } },
            );
            if (!res.ok) throw new Error('export_failed');
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const safe = String(libraryName || id).replace(/[^\w\-]+/g, '_').slice(0, 40);
            a.href = url;
            a.download = `library-export-${safe || 'library'}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t('library.exportToast', 'Library index downloaded'),
                    'success',
                );
            }
        } catch (_e) {
            if (typeof window.showToast === 'function') {
                window.showToast(_t('library.exportFailed', 'Could not export library'), 'error');
            }
        }
    }

    async function createLibraryInteractive() {
        const suggested = _t('library.newNamePlaceholder', 'New library');
        // The program's own dialog: the desktop program (Electron) has no
        // browser prompt box: it throws, so the button did nothing there.
        let name = await window.App.showInputModal(
            _t('library.createTitle', 'New library'),
            _t('library.createPrompt', 'Name for the new library:'),
            suggested,
        );
        if (name == null) return;
        name = String(name).trim();
        if (!name) return;
        // Close now, not after the switch and gallery reload below: a menu
        // the user reopens meanwhile must not vanish under the pointer.
        closeMenu();
        try {
            const res = await fetch('/api/libraries', {
                method: 'POST',
                headers: libraryHeaders({
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                }),
                body: JSON.stringify({ name }),
            });
            if (!res.ok) throw new Error('create_failed');
            const data = await res.json();
            await refreshFromServer();
            if (data.library && data.library.id) {
                await setCurrentLibraryId(data.library.id);
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t('library.createdToast', 'Library “{name}” created', { name: data.library.name }),
                    'success',
                );
            }
        } catch (_e) {
            if (typeof window.showToast === 'function') {
                window.showToast(_t('library.createFailed', 'Could not create library'), 'error');
            }
        }
    }

    async function renameLibraryInteractive(id, currentName) {
        const suggested = currentName || _t('library.newNamePlaceholder', 'New library');
        const nameRaw = await window.App.showInputModal(
            _t('library.renameTitle', 'Rename library'),
            _t('library.renamePrompt', 'Rename library:'),
            suggested,
        );
        if (nameRaw == null) return;
        const name = String(nameRaw).trim();
        if (!name || name === currentName) return;
        try {
            const res = await apiFetch(`/api/libraries/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({ name }),
            });
            if (!res.ok) throw new Error('rename_failed');
            await refreshFromServer();
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t('library.renamedToast', 'Library renamed to “{name}”', { name }),
                    'success',
                );
            }
        } catch (_e) {
            if (typeof window.showToast === 'function') {
                window.showToast(_t('library.renameFailed', 'Could not rename library'), 'error');
            }
        }
    }

    async function deleteLibrary(id, name) {
        if (id === DEFAULT_ID) {
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t('library.cannotDeleteMain', 'The main library cannot be deleted. Clear it instead.'),
                    'error',
                );
            }
            return;
        }
        const ok = await window.App.confirmAsync({
            message: _t(
                'library.deleteConfirm',
                'Delete library “{name}”? Its indexed images, collections and dataset projects are removed. Files on disk are kept. Other libraries are not affected.',
                { name: name || id },
            ),
            okKey: 'common.delete',
        });
        if (!ok) return;
        closeMenu();
        try {
            const res = await fetch(`/api/libraries/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: libraryHeaders({ Accept: 'application/json' }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                if (err?.detail?.code === 'default_library_protected') {
                    throw new Error('protected');
                }
                throw new Error('delete_failed');
            }
            if (getCurrentLibraryId() === id) {
                await setCurrentLibraryId(DEFAULT_ID, { reloadGallery: true });
            }
            await refreshFromServer();
            if (typeof window.showToast === 'function') {
                window.showToast(
                    _t('library.deletedToast', 'Library “{name}” deleted', { name: name || id }),
                    'success',
                );
            }
        } catch (e) {
            if (typeof window.showToast === 'function') {
                window.showToast(
                    e && e.message === 'protected'
                        ? _t('library.cannotDeleteMain', 'The main library cannot be deleted. Clear it instead.')
                        : _t('library.deleteFailed', 'Could not delete library'),
                    'error',
                );
            }
        }
    }

    // The entry page clips overflow, so a menu that would run off the window
    // bottom first slides up over the tile's lower half (never above the
    // library name that anchors it), then, if it still does not fit, scrolls
    // inside the window. At 1366x768 three libraries already cut off the
    // last item, "Clear current library…", when the menu only scrolled.
    function fitMenuToViewport(menu) {
        menu.style.maxHeight = '';
        menu.style.top = '';
        const limit = window.innerHeight - MENU_VIEWPORT_GAP_PX;
        const rect = menu.getBoundingClientRect();
        const overflow = rect.bottom - limit;
        const switcher = document.getElementById('entry-library-switcher');
        const actions = document.querySelector('.entry-library-actions');
        if (overflow > 0 && switcher) {
            const ceiling = switcher.getBoundingClientRect().bottom + MENU_SWITCHER_GAP_PX;
            const maxLift = Math.max(0, rect.top - ceiling);
            let lift = Math.min(overflow, maxLift);
            if (lift > 0 && actions) {
                // The tile's buttons (Enter library, Manage libraries…) are
                // either left whole or covered whole: a button showing its
                // top 90% but swallowing clicks reads as broken. Cover it
                // only when the menu can clear the row without passing the
                // library name; otherwise stop above the row and scroll.
                const row = actions.getBoundingClientRect();
                const liftedTop = rect.top - lift;
                if (liftedTop > row.top && liftedTop < row.bottom) {
                    const coverRow = rect.top - (row.top - MENU_SWITCHER_GAP_PX);
                    lift = coverRow <= maxLift ? coverRow : Math.max(0, rect.top - row.bottom);
                }
            }
            if (lift > 0) menu.style.top = `${menu.offsetTop - lift}px`;
        }
        const top = menu.getBoundingClientRect().top;
        menu.style.maxHeight = `${Math.max(MENU_MIN_HEIGHT_PX, limit - top)}px`;
        // Covered buttons leave the Tab order and the click path until
        // closeMenu(): otherwise Tab from the switcher landed on a button
        // nobody could see, and Enter left for the gallery. Focus that sat on
        // one of them (the menu opened from Manage libraries… by keyboard)
        // moves into the menu first instead of dropping to the body.
        if (actions) {
            const covers = top < actions.getBoundingClientRect().bottom - MENU_COVER_TOLERANCE_PX;
            if (covers && actions.contains(document.activeElement)) {
                const current = menu.querySelector('.entry-library-menu-item.is-current')
                    || menu.querySelector('.entry-library-menu-item');
                if (current) current.focus();
            }
            actions.inert = covers;
        }
    }

    // The menu shows only after the server answers. A close or a newer open
    // made in that time wins: Esc pressed while it loads keeps it closed.
    let _menuRequest = 0;

    function openMenu() {
        const menu = document.getElementById('entry-library-menu');
        const switcher = document.getElementById('entry-library-switcher');
        if (!menu || !switcher) return;
        const request = ++_menuRequest;
        refreshFromServer().then(() => {
            if (request !== _menuRequest) return;
            renderMenu(menu);
            menu.hidden = false;
            fitMenuToViewport(menu);
            switcher.setAttribute('aria-expanded', 'true');
        });
    }

    function closeMenu() {
        _menuRequest += 1;
        const menu = document.getElementById('entry-library-menu');
        const switcher = document.getElementById('entry-library-switcher');
        if (menu) menu.hidden = true;
        if (switcher) switcher.setAttribute('aria-expanded', 'false');
        const actions = document.querySelector('.entry-library-actions');
        if (actions) actions.inert = false;
    }

    function toggleMenu() {
        const menu = document.getElementById('entry-library-menu');
        if (!menu || menu.hidden) openMenu();
        else closeMenu();
    }

    function wireEntry() {
        document.getElementById('entry-library-switcher')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleMenu();
        });
        document.getElementById('entry-library-manage')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openMenu();
        });
        const openLibraryManagement = (e) => {
            e.preventDefault();
            e.stopPropagation();
            // Prefer entry home management; if entry hidden, still open menu if present.
            const entry = document.getElementById('entry-page');
            if (entry && entry.hidden && typeof window.EntryPage?.show === 'function') {
                try { window.EntryPage.show(); } catch (_e) { /* ignore */ }
            }
            openMenu();
        };
        document.getElementById('nav-library-chip')?.addEventListener('click', openLibraryManagement);
        // The sidebar's library name opens the same place (the pro look shows
        // only this one: the chip beside the Gallery tab repeated the name).
        document.getElementById('btn-sidebar-library')?.addEventListener('click', openLibraryManagement);
        document.addEventListener('click', (e) => {
            const home = document.getElementById('entry-library-home');
            const chip = document.getElementById('nav-library-chip');
            if (home && home.contains(e.target)) return;
            if (chip && chip.contains(e.target)) return;
            const menu = document.getElementById('entry-library-menu');
            if (menu && menu.contains(e.target)) return;
            closeMenu();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeMenu();
        });
        // Its height was fitted to the window on open; close on resize rather
        // than keep a height that no longer fits.
        window.addEventListener('resize', closeMenu);
        window.addEventListener('library-workspace-changed', () => {
            refreshNavChip();
        });
    }

    function init() {
        installFetchGuard();
        wireEntry();
        applyLibraryDefaultScope();
        refreshFromServer();
        // The default library's name and the chip titles are written by script,
        // so the i18n pass over the markup never reaches them.
        document.addEventListener('languageChanged', () => refreshEntryHome());
        // Pictures were taken out or put back: the number beside the name follows.
        window.addEventListener('library-stats-loaded', () => {
            const known = _cache?.libraries?.find((lib) => lib.id === _currentId);
            if (known && Number(known.image_count) !== window.App.AppState.analytics.totalImages) refreshFromServer();
        });
        // The gallery sidebar's and Settings' entrances run the library menu's clear (rule 11).
        for (const id of ['btn-sidebar-clear-library', 'btn-settings-clear-library']) {
            document.getElementById(id)?.addEventListener('click', () => {
                if (id === 'btn-settings-clear-library' && typeof window.hideModal === 'function') window.hideModal('model-manager-modal');
                void window.clearCurrentLibraryInteractive();
            });
        }
    }

    // Install as early as this classic script loads (before DOMContentLoaded),
    // so subsequent module fetches still get the library header.
    installFetchGuard();

    window.LibraryWorkspace = {
        HEADER,
        getCurrentLibraryId,
        getCurrentLibrary,
        getLibraryNameById,
        libraryHeaders,
        ask,
        isStillIn,
        ofLibrary,
        apiFetch,
        setCurrentLibraryId,
        refreshFromServer,
        refreshEntryHome,
        refreshNavChip,
        clearConfirmCopy,
        applyLibraryDefaultScope,
        createLibraryInteractive,
        renameLibraryInteractive,
        deleteLibrary,
        moveImagesToLibrary,
        claimPaths,
        exportLibraryIndex,
        _STORAGE_KEY: STORAGE_KEY,
        _DEFAULT_ID: DEFAULT_ID,
    };
    window.libraryFetchHeaders = libraryHeaders;
    window.apiFetch = apiFetch;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
