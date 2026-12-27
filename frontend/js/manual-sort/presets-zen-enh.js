/**
 * manual-sort/presets-zen-enh.js — manual-sort.js decomposition.
 * Extracted VERBATIM (byte-identical) from frontend/js/manual-sort.js,
 * pre-split lines 635-948 + 1120-1207 (Aurora Phase 3 Slice 2 sort
 * enhancements): setup-visibility guard, the live scoped image count, focus
 * (zen) mode, the HUD mute-button sync, named full-config presets,
 * maybeAdoptManualSortFiltersFromGallery, folder summaries and the resume
 * banner renderer. Classic script: loads after manual-sort/state-constants.js.
 */
// ============== Sort enhancements (Aurora Phase 3 Slice 2) ==============
//
// Three additive setup-screen conveniences: a live scoped image count above the
// Start button, a focus (zen) mode toggle on the sorting stage, and named
// full-config presets. All are localStorage-backed and never touch the server
// session shape.

// --- Live scoped image count ---------------------------------------------
// Only fetch when the manual-sort setup is actually on screen; the summary hook
// fires on init/languageChange even while the view is hidden.
/** The sorting page is the one on the screen: a sort that starts while another page is open waits there without keys. */
function isManualSortPageOpen() {
    const page = document.getElementById('view-sorting');
    return !page || page.classList.contains('active');
}

function isManualSortSetupVisible() {
    const sortingView = document.getElementById('view-sorting');
    if (sortingView && !sortingView.classList.contains('active')) return false;
    const manualView = document.getElementById('view-manual');
    if (!manualView || manualView.style.display === 'none') return false;
    const setup = document.getElementById('sort-setup');
    if (!setup || setup.style.display === 'none') return false;
    return !ManualSortState.active;
}

let _manualSortScopeCountSeq = 0;

// --- Already-sorted pictures ------------------------------------------------
// "Auto-sort first, hand-sort the rest": pictures Auto-Separate or an earlier
// Manual Sort already copied/moved are left out of the next session unless the
// user includes them again. Per-viewer preference, default on.
function isManualSortExcludeSortedOn() {
    try {
        return localStorage.getItem(MANUAL_SORT_EXCLUDE_SORTED_KEY) !== '0';
    } catch (_) {
        return true;
    }
}

function setManualSortExcludeSorted(on) {
    try {
        localStorage.setItem(MANUAL_SORT_EXCLUDE_SORTED_KEY, on ? '1' : '0');
    } catch (_) { /* storage unavailable: the choice lasts until reload */ }
    refreshManualSortScopeCount();
}

// The "18 already sorted left out · Include them" part of the count pill.
// Hidden when nothing in scope was sorted yet: there is nothing to choose.
function renderManualSortSortedNote(sortedCount) {
    const note = document.getElementById('sort-scope-sorted');
    const text = document.getElementById('sort-scope-sorted-text');
    const toggle = document.getElementById('btn-sort-scope-sorted-toggle');
    if (!note || !text || !toggle) return;
    if (!(sortedCount > 0)) {
        note.hidden = true;
        return;
    }
    const excluding = isManualSortExcludeSortedOn();
    const count = sortedCount.toLocaleString();
    text.textContent = excluding
        ? formatManualSortI18n('manual.sortedExcluded', '{count} already sorted left out', { count })
        : formatManualSortI18n('manual.sortedIncluded', 'includes {count} already sorted', { count });
    // The button names what a click gives you and flips after it; its key
    // moves with the text so the i18n re-apply keeps the right label.
    const toggleKey = excluding ? 'manual.sortedIncludeAgain' : 'manual.sortedLeaveOut';
    toggle.setAttribute('data-i18n', toggleKey);
    toggle.textContent = excluding
        ? manualSortText(toggleKey, 'Include them', '重新包含')
        : manualSortText(toggleKey, 'Leave them out', '排除它们');
    note.hidden = false;
}

// Count how many images the current Manual Sort filters would pull in and show
// it above the Start button. Posts the same arguments as the slot start to
// /api/sort/scope-count, so the number is the queue a session would build
// (minus already-sorted pictures while those are left out). Best-effort: on
// any failure the row shows an unavailable note rather than a stale count.
async function refreshManualSortScopeCount() {
    const wrap = document.getElementById('sort-scope-count');
    const text = document.getElementById('sort-scope-count-text');
    if (!wrap || !text) return;

    // Don't spend a request while the setup is off-screen.
    if (!isManualSortSetupVisible()) {
        wrap.hidden = true;
        return;
    }

    const API = window.App?.API;
    if (!API || typeof API.countSortScope !== 'function') {
        wrap.hidden = true;
        return;
    }

    let args;
    try {
        args = buildManualSortStartArgs(buildManualSortFilterContract(getManualSortFilters()));
    } catch (_) {
        wrap.hidden = true;
        return;
    }

    // Reflect a counting state immediately so a slow fetch never looks frozen.
    wrap.hidden = false;
    wrap.classList.add('is-counting');
    wrap.classList.remove('is-failed');
    text.textContent = manualSortText('manual.scopeCountCounting', 'Counting images…', '正在统计图片…');
    // The "already sorted" note keeps its last value until the new count
    // arrives; hiding it on every keystroke made the row jump.

    const seq = ++_manualSortScopeCountSeq;
    try {
        const data = await API.countSortScope(...args);
        if (seq !== _manualSortScopeCountSeq) return; // a newer refresh superseded us
        const total = Number(data?.total);
        const sorted = Number(data?.sorted) || 0;
        wrap.classList.remove('is-counting');
        if (!Number.isFinite(total) || total < 0) {
            wrap.hidden = true;
            return;
        }
        const queued = isManualSortExcludeSortedOn() ? Math.max(0, total - sorted) : total;
        text.textContent = formatManualSortI18n('manual.scopeCount', '≈{count} images in scope', {
            count: queued.toLocaleString(),
        });
        renderManualSortSortedNote(sorted);
    } catch (e) {
        if (seq !== _manualSortScopeCountSeq) return;
        wrap.classList.remove('is-counting');
        wrap.classList.add('is-failed');
        text.textContent = manualSortText('manual.scopeCountFailed', 'Count unavailable', '无法统计数量');
        renderManualSortSortedNote(0);
    }
}

// --- Focus (zen) mode -----------------------------------------------------
function getManualSortZenPref() {
    try { return localStorage.getItem(MANUAL_SORT_ZEN_KEY) === '1'; } catch (_) { return false; }
}

// Collapse the app chrome for a distraction-free WASD stage. A single
// html.sort-zen class does the work in CSS (--nav-height:0 + hidden top bar);
// the preference persists so the next session remembers it.
function applyManualSortZen(on, { persist = true } = {}) {
    const enabled = !!on;
    document.documentElement.classList.toggle('sort-zen', enabled);
    if (persist) {
        try { localStorage.setItem(MANUAL_SORT_ZEN_KEY, enabled ? '1' : '0'); } catch (_) { /* ignore */ }
    }
    const btn = document.getElementById('btn-sort-zen');
    if (btn) {
        btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        btn.classList.toggle('is-active', enabled);
        btn.title = enabled
            ? manualSortText('manual.zenExit', 'Exit focus mode', '退出专注模式')
            : manualSortText('manual.zenEnter', 'Focus mode', '专注模式');
    }
}

// Visual-only strip used when leaving the stage — never clears the saved
// preference, so re-entering a session restores the chosen focus state.
function clearManualSortZen() {
    document.documentElement.classList.remove('sort-zen');
}

// Repaint the on-stage mute button from the live AudioManager state. Module-level
// so it can re-sync on stage entry — the global Settings sound toggle mutates
// AudioManager without notifying this button, which would otherwise show a stale
// icon/aria-pressed until its own next click.
function syncSortMuteButton() {
    const muteBtn = document.getElementById('btn-sort-mute');
    const muteIcon = document.getElementById('sort-mute-icon');
    if (!muteBtn) return;
    // Read the real boolean: the sort blip defaults OFF, and if audio.js never
    // loaded nothing can play, so "muted" is the honest paint in both cases.
    const on = window.AudioManager?.enabled === true;
    if (muteIcon) muteIcon.innerHTML = on ? "<svg class=\"icon\" aria-hidden=\"true\"><use href=\"#i-volume\"/></svg>" : "<svg class=\"icon\" aria-hidden=\"true\"><use href=\"#i-volume-off\"/></svg>";
    muteBtn.setAttribute('aria-pressed', on ? 'false' : 'true');
    muteBtn.title = on
        ? manualSortText('manual.muteSounds', 'Mute sort sounds', '静音排序音效')
        : manualSortText('manual.unmuteSounds', 'Unmute sort sounds', '取消静音');
}

// --- Named full-config presets -------------------------------------------
function getManualSortPresets() {
    try {
        const parsed = JSON.parse(localStorage.getItem(MANUAL_SORT_PRESETS_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p.name === 'string') : [];
    } catch (_) {
        return [];
    }
}

function saveManualSortPresets(list) {
    try { localStorage.setItem(MANUAL_SORT_PRESETS_KEY, JSON.stringify(list)); } catch (_) { /* ignore */ }
}

// Snapshot everything the setup screen holds. Folder paths read straight from
// the DOM inputs (the source of truth for folder-typed slots); slots/filters/
// mode/action come from state.
function captureManualSortPreset(name) {
    const folders = {};
    document.querySelectorAll('.folder-path-input').forEach((input) => {
        const key = input.dataset.key;
        const value = (input.value || '').trim();
        if (key && value) folders[key] = value;
    });
    return {
        name,
        mode: getManualSortSelectedMode(),
        operationMode: getManualSortOperationMode(),
        filters: serializeManualSortFilters(getManualSortFilters()),
        collectionSlots: { ...(ManualSortState.collectionSlots || {}) },
        folders,
    };
}

// Restore a captured preset into the live setup and repaint every derived UI.
function applyManualSortPreset(preset) {
    if (!preset) return;

    setManualSortFilters(preset.filters || {});
    markManualSortScopeCustomized();

    // Collection slots — drop ids that no longer exist so the UI can't show a
    // ghost assignment.
    const validIds = new Set((ManualSortState.collectionsCache || []).map((c) => c.id));
    const slots = {};
    MANUAL_SORT_SLOT_KEYS.forEach((key) => {
        const id = preset.collectionSlots?.[key];
        slots[key] = Number.isInteger(id) && id > 0 && validIds.has(id) ? id : null;
    });
    ManualSortState.collectionSlots = slots;
    saveManualSortSlotCollections();

    // Folder inputs + persisted per-slot folder paths.
    document.querySelectorAll('.folder-path-input').forEach((input) => {
        const key = input.dataset.key;
        const value = preset.folders?.[key] || '';
        input.value = value;
        ManualSortState.folders[key] = value;
        try { localStorage.setItem(`sort-folder-${key}`, value); } catch (_) { /* ignore */ }
    });

    setManualSortSelectedMode(preset.mode || 'slot');
    setManualSortOperationMode(preset.operationMode || 'copy', { persist: true, updateUi: true });

    // Reset each slot's folder/collection radio to match the preset BEFORE
    // refreshing the slot UI. refreshManualSortSlotUi reads the LIVE radio state
    // (explicitCollectionType), so a slot still checked "collection" from a
    // previous preset would otherwise hide the restored folder path behind an
    // empty collection dropdown.
    MANUAL_SORT_SLOT_KEYS.forEach((key) => {
        const isCollection = Number.isInteger(slots[key]) && slots[key] > 0;
        document.querySelectorAll(`input[name="slot-type-${key}"]`).forEach((radio) => {
            radio.checked = isCollection ? radio.value === 'collection' : radio.value === 'folder';
        });
    });

    populateManualSortCollectionSelects();
    MANUAL_SORT_SLOT_KEYS.forEach(refreshManualSortSlotUi);
    if (typeof updateFolderNames === 'function') updateFolderNames();
    updateManualSortFilterSummary();
}

// Rebuild the preset <select> with DOM methods (the security hook blocks
// innerHTML). Keeps the current selection if it still exists.
function populateManualSortPresetSelect() {
    const select = document.getElementById('sort-preset-select');
    if (!select) return;
    const presets = getManualSortPresets();
    const prev = select.value;
    while (select.firstChild) select.removeChild(select.firstChild);

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.dataset.i18n = presets.length ? 'manual.presetChoose' : 'manual.presetNone';
    placeholder.textContent = presets.length
        ? manualSortText('manual.presetChoose', 'Choose a preset…', '选择预设…')
        : manualSortText('manual.presetNone', 'No saved presets', '暂无预设');
    select.appendChild(placeholder);

    presets.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        select.appendChild(opt);
    });

    if (prev && presets.some((p) => p.name === prev)) select.value = prev;
    const del = document.getElementById('btn-sort-preset-delete');
    if (del) del.disabled = presets.length === 0;
}

async function handleManualSortPresetSave() {
    const raw = await window.App.showInputModal(
        manualSortText('manual.presetSaveTitle', 'Save Sort Preset', '保存排序预设'),
        manualSortText(
            'manual.presetSavePrompt',
            'Name this preset. It stores the folders/collections, slot layout, mode, action, and filters currently set here.',
            '给这套预设取个名字。它会记住当前的文件夹/收藏夹、槽位布局、模式、动作和筛选。'
        ),
        ''
    );
    if (raw == null) return; // cancelled
    const name = raw.trim();
    if (!name) {
        window.App.showToast(manualSortText('manual.presetNameRequired', 'Enter a preset name', '请输入预设名称'), 'error');
        return;
    }

    const presets = getManualSortPresets();
    const existingIdx = presets.findIndex((p) => p.name === name);
    if (existingIdx >= 0) {
        const ok = await new Promise((resolve) => {
            window.App.showConfirm(
                manualSortText('manual.presetOverwriteTitle', 'Replace Preset', '覆盖预设'),
                formatManualSortI18n('manual.presetOverwrite', 'A preset named "{name}" already exists. Replace it?', { name }),
                () => resolve(true),
                () => resolve(false),
                { okKey: 'answer.replace' }
            );
        });
        if (!ok) return;
        presets[existingIdx] = captureManualSortPreset(name);
    } else {
        presets.push(captureManualSortPreset(name));
    }
    saveManualSortPresets(presets);
    populateManualSortPresetSelect();
    const select = document.getElementById('sort-preset-select');
    if (select) select.value = name;
    window.App.showToast(formatManualSortI18n('manual.presetSaved', 'Preset "{name}" saved', { name }), 'success');
}

function handleManualSortPresetLoad() {
    const name = document.getElementById('sort-preset-select')?.value || '';
    if (!name) {
        window.App.showToast(manualSortText('manual.presetPickFirst', 'Choose a preset to load first', '请先选择要载入的预设'), 'info');
        return;
    }
    const preset = getManualSortPresets().find((p) => p.name === name);
    if (!preset) return;
    applyManualSortPreset(preset);
    window.App.showToast(formatManualSortI18n('manual.presetLoaded', 'Preset "{name}" loaded', { name }), 'success');
}

async function handleManualSortPresetDelete() {
    const name = document.getElementById('sort-preset-select')?.value || '';
    if (!name) {
        window.App.showToast(manualSortText('manual.presetPickFirst', 'Choose a preset to load first', '请先选择要载入的预设'), 'info');
        return;
    }
    const ok = await new Promise((resolve) => {
        window.App.showConfirm(
            manualSortText('manual.presetDeleteTitle', 'Delete Preset', '删除预设'),
            formatManualSortI18n('manual.presetDeleteConfirm', 'Delete the preset "{name}"? This cannot be undone.', { name }),
            () => resolve(true),
            () => resolve(false),
            { okKey: 'common.delete' }
        );
    });
    if (!ok) return;
    saveManualSortPresets(getManualSortPresets().filter((p) => p.name !== name));
    populateManualSortPresetSelect();
    window.App.showToast(formatManualSortI18n('manual.presetDeleted', 'Preset "{name}" deleted', { name }), 'success');
}

function maybeAdoptManualSortFiltersFromGallery() {
    if (ManualSortState.hasSavedFilterState || ManualSortState.inheritedCurrentGalleryFilters) {
        return false;
    }

    syncManualSortFiltersFromGallery({ toastKey: null });
    return true;
}

// Saved folders as compact chips: the folder name up front, the full path in
// the tooltip (a wall of raw paths buried the resume buttons).
function renderManualSortFolderChips(container, folders = {}) {
    container.textContent = '';
    const entries = Object.entries(folders || {}).filter(([, value]) => typeof value === 'string' && value.trim());
    if (entries.length === 0) {
        container.textContent = manualSortText('manual.resumeFoldersEmpty', 'No destination folders saved yet', '还没有保存目标文件夹');
        return;
    }
    const label = document.createElement('span');
    label.className = 'resume-folders-label';
    label.textContent = manualSortText('manual.resumeFoldersLabel', 'Saved folders:', '已保存的文件夹：');
    container.appendChild(label);
    entries.forEach(([key, value]) => {
        const chip = document.createElement('span');
        chip.className = 'resume-folder-chip';
        chip.title = value;
        const keyEl = document.createElement('strong');
        keyEl.textContent = String(key).toUpperCase();
        chip.appendChild(keyEl);
        chip.appendChild(document.createTextNode(` ${getManualSortFolderName(value)}`));
        container.appendChild(chip);
    });
}

// The one saved sort session is shared by every library. Returns null when
// its images are all in the library this tab has open, otherwise
// { mixed, name } so the page can say whose images a resume would sort.
function getForeignLibrarySortSession(session) {
    const workspace = window.LibraryWorkspace;
    if (!session || !workspace) return null;
    if (session.library_mixed) return { mixed: true, name: '' };
    const libraryId = session.library_id;
    if (!libraryId || libraryId === workspace.getCurrentLibraryId()) return null;
    const name = workspace.getLibraryNameById(libraryId);
    return { mixed: false, name: name || libraryId, known: Boolean(name) };
}

// The banner can render before the library list has loaded; look the name up
// once per library and repaint, instead of leaving the raw id on screen.
const manualSortLibraryNameLookups = new Set();

function lookUpManualSortLibraryName(libraryId) {
    if (manualSortLibraryNameLookups.has(libraryId)) return;
    manualSortLibraryNameLookups.add(libraryId);
    Promise.resolve(window.LibraryWorkspace.refreshFromServer())
        .then(() => {
            const snapshot = ManualSortState.resumeBannerSessionSnapshot;
            if (snapshot && snapshot.library_id === libraryId) {
                renderManualSortResumeBanner(snapshot, { visible: true });
            }
        })
        .catch((error) => {
            if (window.Logger) Logger.warn('Failed to load library names for the sort banner:', error);
        });
}

// Full sentence for a confirm dialog, or '' when the session is this library's.
function describeForeignLibrarySortSession(session) {
    const foreign = getForeignLibrarySortSession(session);
    if (!foreign) return '';
    const current = window.LibraryWorkspace.getCurrentLibrary().name;
    if (foreign.mixed) {
        return formatManualSortText(
            'manual.foreignLibraryMixedBody',
            'This unfinished sort has images from more than one library, and “{current}” is open. Resuming shows, moves and copies images from all of them.',
            '这份没排完的整理里有来自多个图库的图片，当前打开的是「{current}」。继续会显示、移动或复制所有这些图片。',
            { current }
        );
    }
    return formatManualSortText(
        'manual.foreignLibraryBody',
        'This unfinished sort belongs to library “{name}”, but “{current}” is open. Resuming shows, moves and copies the images of “{name}”.',
        '这份没排完的整理属于图库「{name}」，当前打开的是「{current}」。继续会显示、移动或复制「{name}」里的图片。',
        { name: foreign.name, current }
    );
}

// Sentence for the "discard it and start another mode" dialog: whose progress
// (and undo history) is thrown away. '' when the session is this library's.
function describeForeignLibraryDiscard(session) {
    const foreign = getForeignLibrarySortSession(session);
    if (!foreign) return '';
    if (foreign.mixed) {
        return manualSortText(
            'manual.discardMixedLibrary',
            'The progress to discard, and its undo history, has images from more than one library.',
            '要丢弃的这份进度（连同撤销记录）里有来自多个图库的图片。'
        );
    }
    return formatManualSortText(
        'manual.discardForeignLibrary',
        'The progress to discard, and its undo history, belongs to library “{name}”, not the library open now.',
        '要丢弃的这份进度（连同撤销记录）属于图库「{name}」，不是当前打开的图库。',
        { name: foreign.name }
    );
}

// Resolves true when the session is this library's or the user chose to go on.
function confirmForeignLibrarySortSession(session) {
    const body = describeForeignLibrarySortSession(session);
    if (!body) return Promise.resolve(true);
    return new Promise(resolve => {
        window.App.showConfirm(
            manualSortText('manual.foreignLibraryTitle', 'Resume a sort from another library?', '继续另一个图库的整理？'),
            body,
            () => resolve(true),
            () => resolve(false),
            { okKey: 'answer.goOn', tone: 'primary' }
        );
    });
}

function renderManualSortResumeLibraryLine(banner, session) {
    const libraryEl = banner.querySelector('.resume-library');
    if (!libraryEl) return;
    const foreign = getForeignLibrarySortSession(session);
    libraryEl.style.display = foreign ? '' : 'none';
    if (!foreign) return;
    if (!foreign.mixed && !foreign.known) lookUpManualSortLibraryName(session.library_id);
    libraryEl.textContent = foreign.mixed
        ? manualSortText('manual.resumeLibraryMixed', 'Has images from more than one library.', '这份进度里的图片来自多个图库。')
        : formatManualSortText(
            'manual.resumeLibraryOther',
            'Belongs to library “{name}”, not the library open now.',
            '这份进度属于图库「{name}」，不是当前打开的图库。',
            { name: foreign.name }
        );
}

function renderManualSortResumeBanner(session, { visible = true } = {}) {
    const banner = document.querySelector('#sort-resume-banner');
    if (!banner) return;

    if (!visible) {
        ManualSortState.resumeBannerSessionSnapshot = null;
        banner.style.display = 'none';
        return;
    }

    if (!session) {
        ManualSortState.resumeBannerSessionSnapshot = null;
        banner.style.display = 'none';
        return;
    }

    // The moment the panel appears, remember what the setup fields hold: only
    // fields changed after this count as edits to apply on resume.
    if (banner.style.display === 'none') captureManualSortResumeBaseline();
    banner.style.display = 'flex';
    const mode = MANUAL_SORT_MODES.has(session?.mode) ? session.mode : 'slot';
    const remaining = Number(session?.remaining || 0);
    ManualSortState.resumeBannerSessionSnapshot = {
        mode,
        remaining,
        // Resumed sessions keep whatever mode they were started with;
        // default for a brand-new session is 'copy' (Principle #11).
        operation_mode: session?.operation_mode || 'copy',
        folders: { ...(session?.folders || {}) },
        library_id: session?.library_id ?? null,
        library_mixed: Boolean(session?.library_mixed),
    };
    renderManualSortResumeLibraryLine(banner, session);

    const countEl = banner.querySelector('.resume-count');
    if (countEl) {
        if (mode === 'bracket') {
            countEl.textContent = formatManualSortText('manual.resumeBracketRemaining', '{count} comparisons left', '还剩 {count} 场对决', { count: remaining });
        } else if (mode === 'cull') {
            countEl.textContent = formatManualSortText('manual.resumeCullRemaining', '{count} images left to judge', '还有 {count} 张待筛选', { count: remaining });
        } else {
            countEl.textContent = formatManualSortI18n('manual.imagesRemaining', '{count} images remaining', { count: remaining });
        }
    }

    // Action mode + destination folders only apply to the slot (WASD) flow.
    // Bracket and cull are folder-free and non-destructive, so hide those lines
    // instead of showing meaningless "folders: none" / copy-mode text.
    const slotOnly = mode === 'slot';
    const operationEl = banner.querySelector('.resume-operation');
    if (operationEl) {
        operationEl.style.display = slotOnly ? '' : 'none';
        if (slotOnly) {
            const modeLabel = getManualSortOperationLabel(session?.operation_mode || 'copy');
            operationEl.textContent = formatManualSortI18n(
                'manual.resumeOperationMode',
                'Saved session action mode: {mode}',
                { mode: modeLabel }
            );
        }
    }

    const foldersEl = banner.querySelector('.resume-folders');
    if (foldersEl) {
        foldersEl.style.display = slotOnly ? '' : 'none';
        if (slotOnly) {
            renderManualSortFolderChips(foldersEl, session?.folders || {});
        }
    }
}

