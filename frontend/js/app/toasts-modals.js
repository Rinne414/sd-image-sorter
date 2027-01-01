/**
 * app/toasts-modals.js — app.js decomposition, stage 2 (leaf sections).
 * Extracted VERBATIM (byte-identical) from frontend/js/app.js,
 * pre-split lines 2092-2666. Classic script: shares ONE global lexical
 * environment with app.js and the other app/ parts; index.html loads
 * every app/ file BEFORE app.js, so these top-level declarations stay
 * visible there. No behavior change intended.
 */
// ============== UI Utilities ==============

function $(selector) {
    return document.querySelector(selector);
}

function $$(selector) {
    return document.querySelectorAll(selector);
}

// Recent folders management
const RECENT_FOLDERS_KEY = 'sd-image-sorter-recent-folders';
const MAX_RECENT_FOLDERS = 5;

function getRecentFolders() {
    try {
        const saved = localStorage.getItem(RECENT_FOLDERS_KEY);
        return saved ? JSON.parse(saved) : [];
    } catch (e) { return []; }
}

function addRecentFolder(path) {
    if (!path || typeof path !== 'string') return;
    const folders = getRecentFolders().filter(f => f !== path);
    const updated = [path, ...folders].slice(0, MAX_RECENT_FOLDERS);
    localStorage.setItem(RECENT_FOLDERS_KEY, JSON.stringify(updated));
}

function showToast(rawMessage, type = 'info', options = {}) {
    // A server sentence passed on as is: "<English> / <中文>" shows one half.
    const message = typeof rawMessage === 'string' && typeof window.pickUiLanguageHalf === 'function'
        ? window.pickUiLanguageHalf(rawMessage)
        : rawMessage;
    let container = $('#toast-container');

    // Create container if it doesn't exist
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        container.setAttribute('role', 'status');
        container.setAttribute('aria-live', 'polite');
        container.setAttribute('aria-label', appT('a11y.notifications', 'Notifications'));
        document.body.appendChild(container);
    }


    // The same message is not shown twice. With a button the new one takes its
    // place: "Moved 1 image" with Undo means the last move, not the one before.
    const existingToasts = container.querySelectorAll('.toast');
    for (const existing of existingToasts) {
        const existingMsg = existing.querySelector('.toast-message');
        if (existingMsg && existingMsg.textContent === message && existing.classList.contains(type)) {
            if (typeof options.onAction !== 'function') return existing;
            existing.remove();
        }
    }
    // Limit max visible toasts
    while (container.children.length >= 5) {
        container.firstChild.remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', 'alert');

    const icons = { success: 'i-check', error: 'i-close', info: 'i-info', warning: 'i-alert' };
    toast.innerHTML = `
        <span class="toast-icon" aria-hidden="true">${window.UiIcon ? window.UiIcon.html(icons[type] || 'i-info') : ''}</span>
        <span class="toast-message"></span>
    `;
    toast.querySelector('.toast-message').textContent = message;

    // Add action button if provided (e.g., Undo)
    if (options.actionLabel && typeof options.onAction === 'function') {
        const actionBtn = document.createElement('button');
        actionBtn.className = 'toast-action-btn';
        actionBtn.textContent = options.actionLabel;
        actionBtn.onclick = (e) => {
            e.stopPropagation();
            options.onAction();
            toast.remove();
        };
        toast.appendChild(actionBtn);
    }

    // A message that stays needs a visible way to close it (it only closed on
    // a click anywhere on it, which nothing showed).
    if (options.persistent) {
        toast.dataset.persistent = '1';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'toast-close-btn';
        const closeLabel = window.I18n?.t?.('common.close');
        closeBtn.setAttribute('aria-label', closeLabel && closeLabel !== 'common.close' ? closeLabel : 'Close');
        _setSpriteIcon(closeBtn, 'i-close');
        closeBtn.onclick = (e) => {
            e.stopPropagation();
            toast.remove();
        };
        toast.appendChild(closeBtn);
    }

    container.appendChild(toast);

    // Announce to screen readers using A11y module
    if (window.A11y && typeof window.A11y.announce === 'function') {
        const priority = type === 'error' ? 'assertive' : 'polite';
        window.A11y.announce(message, priority);
    }

    // options.persistent keeps the toast until the user clicks it or its action.
    const duration = options.duration || 3000;
    const timeoutId = options.persistent ? null : setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(50px)';
        setTimeout(() => toast.remove(), 300);
    }, duration);

    // A good message that is gone in a moment never swallows a click: what lies
    // under it (the tabs of the censor editor) works while it is shown.
    if (!options.persistent && !options.onAction && duration <= 4000 && ['success', 'info'].includes(type)) {
        toast.style.pointerEvents = 'none';
        return toast;
    }

    // Allow manual dismissal and cancel timeout
    if (options.dismissible !== false) {
        toast.style.cursor = 'pointer';
        toast.onclick = () => {
            clearTimeout(timeoutId);
            toast.remove();
        };
    }

    return toast;
}

function createGuideOverlay({ id, title, description, steps = [], note = '', maxWidth = '520px', storageKey, closeLabel = 'Got it!' }) {
    const overlay = document.createElement('div');
    overlay.id = id;
    overlay.className = 'first-use-overlay';

    const stepsHtml = steps.length > 0
        ? `<ol class="guide-steps">${steps.map(step => `<li><strong>${escapeHtml(step.title)}</strong><span>${escapeHtml(step.text)}</span></li>`).join('')}</ol>`
        : '';

    const noteHtml = note ? `<p class="guide-note">${escapeHtml(note)}</p>` : '';

    overlay.innerHTML = `
        <div class="guide-backdrop"></div>
        <div class="guide-card" style="--guide-max-width: ${maxWidth};">
            <h3>${escapeHtml(title)}</h3>
            <p class="guide-description">${escapeHtml(description)}</p>
            ${stepsHtml}
            ${noteHtml}
            <button class="btn btn-primary guide-close-btn" data-guide-close="${escapeHtml(id)}">${escapeHtml(closeLabel)}</button>
        </div>
    `;

    overlay.dataset.storageKey = storageKey || '';
    let cleanedUp = false;

    const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        document.removeEventListener('keydown', handleEscape);
        removalObserver.disconnect();
    };

    const closeOverlay = () => {
        if (storageKey) {
            localStorage.setItem(storageKey, 'true');
        }
        cleanup();
        overlay.remove();
    };

    const handleEscape = (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeOverlay();
        }
    };

    const removalObserver = new MutationObserver(() => {
        if (!overlay.isConnected) {
            cleanup();
        }
    });

    overlay.querySelector('.guide-backdrop')?.addEventListener('click', closeOverlay);
    overlay.querySelector('[data-guide-close]')?.addEventListener('click', closeOverlay);
    document.addEventListener('keydown', handleEscape);
    removalObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });

    return overlay;
}

function copyTextToClipboard(text, successMessage = 'Copied to clipboard') {
    const value = String(text ?? '');
    if (!value) return Promise.resolve(false);

    const fallbackCopy = () => {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', 'true');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        const copied = document.execCommand('copy');
        textarea.remove();
        return copied;
    };

    if (navigator.clipboard?.writeText) {
        return navigator.clipboard.writeText(value)
            .then(() => {
                showToast(successMessage, 'success');
                return true;
            })
            .catch(() => {
                const copied = fallbackCopy();
                if (copied) showToast(successMessage, 'success');
                return copied;
            });
    }

    const copied = fallbackCopy();
    if (copied) showToast(successMessage, 'success');
    return Promise.resolve(copied);
}

// Focus trap for accessibility. Dialogs open on top of one another (a
// confirmation over a form): each keeps the element that opened it, and
// Escape and the Tab trap belong to the topmost.
const _openModalStack = [];
let _focusTrapHandler = null;

/** The topmost dialog still showing; dialogs hidden some other way drop out. */
function _topOpenModal() {
    for (let i = _openModalStack.length - 1; i >= 0; i -= 1) {
        const entry = _openModalStack[i];
        if (entry.modal.isConnected && entry.modal.classList.contains('visible')) return entry;
        _openModalStack.splice(i, 1);
    }
    return null;
}

// One Escape closes one dialog. The first dialog to answer it marks the
// keypress, so the dialog under it, topmost a moment later in the same
// keypress, waits for the next one.
const _answeredEscapes = new WeakSet();

/** False when another dialog already answered this Escape keypress. */
function claimEscape(event) {
    if (_answeredEscapes.has(event)) return false;
    _answeredEscapes.add(event);
    return true;
}

/**
 * A dialog opened from another one stands over it, wherever the two are in the
 * page: the later one in the file used to cover the one just asked for.
 */
function standOverOpenModals(modal) {
    modal.style.zIndex = '';
    const layerOf = (node) => Number.parseInt(getComputedStyle(node).zIndex, 10) || 0;
    const covers = _openModalStack
        .map((entry) => entry.modal)
        .filter((other) => other !== modal && other.classList.contains('visible')
            && (layerOf(other) > layerOf(modal) || (layerOf(other) === layerOf(modal)
                && other.compareDocumentPosition(modal) & Node.DOCUMENT_POSITION_PRECEDING)));
    if (covers.length) modal.style.zIndex = String(Math.max(...covers.map(layerOf)) + 1);
}

/** True when this dialog is open and nothing sits on top of it. */
function isTopModal(modalId) {
    return _topOpenModal()?.modal.id === modalId;
}

function readWindowScrollPosition() {
    const mainContent = document.getElementById('main-content');
    return {
        x: window.scrollX || document.documentElement.scrollLeft || document.body.scrollLeft || 0,
        y: window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0,
        mainContentX: mainContent?.scrollLeft || 0,
        mainContentY: mainContent?.scrollTop || 0,
    };
}

function restoreWindowScrollPosition(position) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return;
    window.scrollTo(position.x, position.y);
    const mainContent = document.getElementById('main-content');
    if (mainContent && Number.isFinite(position.mainContentX) && Number.isFinite(position.mainContentY)) {
        mainContent.scrollLeft = position.mainContentX;
        mainContent.scrollTop = position.mainContentY;
    }
}

/** Tab stays in this dialog (modules/utils/a11y.js) until another one opens or this one closes. */
function trapFocus(modal) {
    // Remove existing trap if any
    if (_focusTrapHandler) {
        document.removeEventListener('keydown', _focusTrapHandler);
    }

    _focusTrapHandler = (event) => { if (event.key === 'Tab') window.A11y.keepTabInside(event, modal); };

    document.addEventListener('keydown', _focusTrapHandler);
}

/**
 * Give focus back to what opened a dialog. An entry of a menu that has closed
 * since cannot take it: the button of that menu does.
 */
function focusOpener(opener) {
    if (!opener?.isConnected) return;
    let target = opener;
    for (let box = opener; box && !target.checkVisibility(); box = box.parentElement) {
        const button = box.id && document.querySelector(`[aria-haspopup][aria-controls="${CSS.escape(box.id)}"]`);
        if (button) target = button;
    }
    target.focus();
}

/**
 * Take a closing dialog off the stack. When it was the topmost one, focus goes
 * back to what opened it and the Tab trap to the dialog under it, if any.
 */
function releaseFocus(modal) {
    const index = _openModalStack.findIndex((entry) => entry.modal === modal);
    if (index < 0) return;
    const [entry] = _openModalStack.splice(index, 1);
    const wasTopmost = !_openModalStack.slice(index).some(
        (other) => other.modal.isConnected && other.modal.classList.contains('visible'),
    );
    if (!wasTopmost) return;
    const below = _topOpenModal();
    if (below) {
        trapFocus(below.modal);
    } else if (_focusTrapHandler) {
        document.removeEventListener('keydown', _focusTrapHandler);
        _focusTrapHandler = null;
    }
    focusOpener(entry.returnFocus);
}

/**
 * Show a dialog. options.onEscape runs instead of a plain hide when the
 * dialog's own close also tidies up; it returns false when Escape answered
 * something inside the dialog and the dialog stays open. options.initialFocus
 * is where focus starts; otherwise the dialog's data-initial-focus selector,
 * then its close button.
 */
function showModal(modalId, options = {}) {
    const modal = $(`#${modalId}`);
    if (modal) {
        // Remember what opened this dialog. Shown again while it is open (the
        // preview's next picture, a refresh), it keeps its place, its first
        // opener and the scroll to restore: a dialog above it stays on top.
        // An entry left by a dialog hidden with a class toggle is stale.
        const previous = _openModalStack.findIndex((entry) => entry.modal === modal);
        const isAlreadyOpen = previous >= 0 && modal.classList.contains('visible');
        if (!isAlreadyOpen) {
            if (previous >= 0) _openModalStack.splice(previous, 1);
            _openModalStack.push({ modal, returnFocus: document.activeElement });
            modal._previousWindowScrollPosition = readWindowScrollPosition();
        }
        if (!isAlreadyOpen) standOverOpenModals(modal);
        modal.classList.add('visible');
        const isTopmost = _topOpenModal()?.modal === modal;

        // Populate recent folders datalist when scan modal opens
        if (modalId === 'scan-modal') {
            const recentFolders = getRecentFolders();
            const scanInput = document.getElementById('scan-folder-path');
            if (scanInput && recentFolders.length > 0) {
                let datalist = document.getElementById('recent-folders-list');
                if (!datalist) {
                    datalist = document.createElement('datalist');
                    datalist.id = 'recent-folders-list';
                    scanInput.parentNode.appendChild(datalist);
                    scanInput.setAttribute('list', 'recent-folders-list');
                }
                datalist.innerHTML = recentFolders
                    .map(f => '<option value="' + f.replace(/"/g, '&quot;') + '">')
                    .join('');
            }
            syncScanAdvancedUi({ resetToPreference: true });
            resetScanFolderValidation();
        }

        // Load system hardware info when tag modal opens
        if (modalId === 'tag-modal') {
            _tagMinimizedToBackground = false;
            _hideBgTagProgress();
            syncTaggerModelUi({ applyModelDefaults: false, resetAdvancedToPreference: true });
            if (typeof loadSystemInfo === 'function') loadSystemInfo();
        }

        // Set up focus trap (a dialog above keeps its own)
        if (isTopmost) trapFocus(modal);

        // Add escape key handler to close modal, replacing the one from an
        // earlier show
        if (modal._escapeHandler) {
            document.removeEventListener('keydown', modal._escapeHandler);
        }
        const escapeHandler = (e) => {
            // Only the topmost dialog answers; one under it waits its turn.
            if (e.key === 'Escape' && _topOpenModal()?.modal === modal && claimEscape(e)) {
                e.preventDefault();
                if (typeof options.onEscape === 'function') {
                    // Still open: keep answering Escape.
                    if (options.onEscape() === false) return;
                } else if (modalId === 'tag-modal') {
                    minimizeTaggingToBackground();
                } else if (modalId === 'filter-modal') {
                    closeFilterModal();
                } else {
                    hideModal(modalId);
                }
                document.removeEventListener('keydown', escapeHandler);
            }
        };
        document.addEventListener('keydown', escapeHandler);

        // Store escape handler for cleanup
        modal._escapeHandler = escapeHandler;

        // Focus the close button for accessibility, or the field the dialog
        // starts in
        const namedStart = modal.dataset.initialFocus ? modal.querySelector(modal.dataset.initialFocus) : null;
        const firstFocus = options.initialFocus || namedStart || modal.querySelector('.modal-close');
        if (firstFocus && isTopmost) {
            // Until then no key belongs to what lies behind: a quick arrow walked along the pictures there, a second Enter
            // pressed the opener again.
            if (!modal.contains(document.activeElement)) document.activeElement?.blur();
            setTimeout(() => {
                // Not when another dialog opened on top in the meantime, nor when
                // focus is already inside this one (the user, or the code that
                // opened it, put it there): a late focus used to pull it out of
                // a confirmation or off the control it had just been handed back to.
                if (_topOpenModal()?.modal !== modal || modal.contains(document.activeElement)) return;
                firstFocus.focus();
                // A path from last time is chosen whole: what is typed or pasted takes its place instead of standing behind it.
                if (firstFocus instanceof HTMLInputElement) firstFocus.select();
            }, 100);
        }
    }
}

function hideModal(modalId) {
    const modal = $(`#${modalId}`);
    if (modal) {
        const previousWindowScrollPosition = modal._previousWindowScrollPosition;
        // Quick exit animation (non-blocking — remove class immediately for E2E compatibility)
        const content = modal.querySelector('.modal-content');
        if (content) {
            content.style.transition = 'opacity 120ms ease, transform 120ms ease';
            content.style.opacity = '0';
            content.style.transform = 'scale(0.97)';
        }
        // Remove visible immediately so Playwright/tests can detect closure
        modal.classList.remove('visible');
        if (modalId === 'image-modal') {
            window.Gallery?._cleanupZoomHandlers?.();
        }

        // Clean up animation styles after transition
        if (content) {
            setTimeout(() => {
                content.style.transition = '';
                content.style.opacity = '';
                content.style.transform = '';
            }, 130);
        }

        // Remove escape key handler
        if (modal._escapeHandler) {
            document.removeEventListener('keydown', modal._escapeHandler);
            modal._escapeHandler = null;
        }

        if (modalId === 'confirm-modal') {
            unlockDynamicI18nText('#confirm-title', 'modal.confirm', 'Are you sure?');
            unlockDynamicI18nText('#confirm-message', 'modal.confirmAction', 'This action cannot be undone.');
            unlockDynamicI18nText('#btn-confirm-ok', 'modal.yes', 'Yes, proceed');
        } else if (modalId === 'input-modal') {
            unlockDynamicI18nText('#input-modal-title', 'modal.enterValue', 'Enter Value');
            const messageEl = $('#input-modal-message');
            if (messageEl) messageEl.textContent = '';
        }

        // Release focus trap and restore focus
        releaseFocus(modal);
        restoreWindowScrollPosition(previousWindowScrollPosition);
        modal._previousWindowScrollPosition = null;
    }
}

function openVlmSettings() {
    if (window.VLMCaption && typeof window.VLMCaption.openSettingsModal === 'function') {
        window.VLMCaption.openSettingsModal();
        return true;
    }
    if (typeof showModal === 'function') {
        showModal('vlm-settings-modal');
        return true;
    }
    document.getElementById('vlm-settings-modal')?.classList.add('visible');
    return !!document.getElementById('vlm-settings-modal');
}

function openColorAnalysis() {
    showModal('tag-modal');
    const selectColorTab = () => {
        if (window.V321Integration && typeof window.V321Integration.setTaggerTab === 'function') {
            window.V321Integration.setTaggerTab('color');
            if (typeof window.V321Integration._refreshColorTab === 'function') {
                window.V321Integration._refreshColorTab();
            }
            return true;
        }
        const colorTab = document.querySelector('#tag-modal .tagger-tab[data-tagger-tab="color"]');
        colorTab?.click();
        return !!colorTab;
    };
    if (selectColorTab()) return true;
    setTimeout(selectColorTab, 0);
    return true;
}

// ============== FLOW-05/06/07: post-action "next step" CTA banner ==============
// Every pipeline step (scan / tag / sort) used to end with a toast that vanished
// after a few seconds, leaving the user at a dead-end with no hint what to do
// next. This one shared banner replaces that success toast with a persistent,
// dismissible "what's next" prompt that offers one-click routes to the following
// step. Other modules (autosep, manual-sort) reach it via
// window.App.showPipelineNextStep().
function _runPipelineNextStepAction(action) {
    if (typeof action === 'function') { action(); return; }
    if (typeof action !== 'string') return;
    const sep = action.indexOf(':');
    const kind = sep === -1 ? action : action.slice(0, sep);
    const arg = sep === -1 ? '' : action.slice(sep + 1);
    if (kind === 'view') {
        switchView(arg);
    } else if (kind === 'modal') {
        showModal(arg);
    }
}

/** With a run token: only the banner that reports this move or copy goes. */
function hidePipelineNextStep(runToken = null) {
    const banner = document.getElementById('pipeline-next-step');
    if (!banner || (runToken && banner.dataset.runToken !== runToken)) return;
    banner.classList.remove('visible');
    banner.hidden = true;
}

// Going to another page is the user's answer to "what next?": the banner and
// the messages that were kept on screen go, so they do not sit over the next
// page's controls (walkthrough 2026-11-10: a "saved, open folder" message
// covered the Dataset header five minutes later).
window.addEventListener('view-changed', () => {
    hidePipelineNextStep();
    document.querySelectorAll('.toast[data-persistent="1"]').forEach((toast) => toast.remove());
});

// Render a Graphite sprite icon into `el`, replacing whatever was there.
// Callers name a sprite symbol ("i-check"); anything else is treated as plain
// text so a stray string can never become markup. Built with DOM APIs rather
// than innerHTML, so there is no HTML parsing on this path at all.
const _SPRITE_NAME = /^i-[a-z0-9-]+$/;
function _setSpriteIcon(el, icon) {
    el.textContent = '';
    if (!icon) return;
    if (!_SPRITE_NAME.test(icon)) { el.textContent = icon; return; }
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svgNs, 'use');
    use.setAttribute('href', '#' + icon);
    svg.appendChild(use);
    el.appendChild(svg);
}

let _pipelineNextStepDismissBound = false;
function showPipelineNextStep(opts = {}) {
    const banner = document.getElementById('pipeline-next-step');
    if (!banner) return;
    // "Make a set" has its own next step; an import that ends meanwhile must not cover it.
    if (AppState.currentView === 'makeset') return;
    const iconEl = banner.querySelector('.pns-icon');
    const titleEl = banner.querySelector('.pns-title');
    const actionsEl = banner.querySelector('.pns-actions');
    if (!iconEl || !titleEl || !actionsEl) return;

    _setSpriteIcon(iconEl, opts.icon || 'i-check');
    titleEl.textContent = opts.title || '';
    actionsEl.innerHTML = '';
    const actions = Array.isArray(opts.actions) ? opts.actions : [];
    actions.forEach((a, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-small ' + (i === 0 ? 'btn-primary' : 'btn-ghost');
        if (String(a.icon || '').startsWith('#i-')) {
            // A sprite icon ('#i-folders') instead of a text glyph.
            const iconEl = document.createElement('span');
            _setSpriteIcon(iconEl, a.icon.slice(1));
            btn.append(iconEl, ' ', a.label || '');
        } else {
            btn.textContent = (a.icon ? a.icon + ' ' : '') + (a.label || '');
        }
        btn.addEventListener('click', () => {
            hidePipelineNextStep();
            _runPipelineNextStepAction(a.action);
        });
        actionsEl.appendChild(btn);
    });

    // Bind the dismiss (×) once.
    if (!_pipelineNextStepDismissBound) {
        _pipelineNextStepDismissBound = true;
        banner.querySelector('.pns-dismiss')?.addEventListener('click', () => hidePipelineNextStep());
    }
    // The move or copy this banner reports, if any: undone from anywhere, the banner goes.
    banner.dataset.runToken = opts.runToken || '';

    banner.hidden = false;
    void banner.offsetWidth; // force reflow so the slide-in transition replays
    banner.classList.add('visible');
}

function closeFilterModal() {
    hideModal('filter-modal');
    resetFilterModalController();
}

// The program's own yes/no question as a promise: the browser's question box
// looks unfinished ("127.0.0.1 says", untranslated buttons; an OS box in the
// desktop program). Resolves true on OK, false on anything else (Cancel, the
// backdrop, Escape, a newer question replacing this one). A dangerous question
// (the default: removing, deleting, overwriting) has the red button and starts
// on Cancel, so a stray Enter keeps things as they are; any other question
// starts on OK, so Enter says yes. okKey / okLabel: the words of the button, as in showConfirm.
function confirmAsync({ title = '', message = '', danger = true, okKey = '', okLabel = '' } = {}) {
    return new Promise((resolve) => {
        showConfirm(title, message, () => resolve(true), () => resolve(false), {
            tone: danger ? 'danger' : 'primary',
            focusOk: !danger,
            okKey,
            okLabel,
        });
    });
}

// Custom input modal (replaces native prompt())
let inputModalResolve = null;

// options.browseFolder: show a Browse button that fills the field from the
// folder browser; options.suggestions: values offered as the user types;
// options.folderChoices: [{path, count?, recent?}] listed under the field.
function showInputModal(title, message, defaultValue = '', options = {}) {
    return new Promise((resolve) => {
        // Resolve previous if still pending
        if (inputModalResolve) {
            inputModalResolve(null);
        }
        inputModalResolve = resolve;

        // Set modal content
        const titleEl = $('#input-modal-title');
        const messageEl = $('#input-modal-message');
        const inputEl = $('#input-modal-field');

        lockDynamicI18nText('#input-modal-title', 'modal.enterValue');
        if (titleEl) titleEl.textContent = title || appT('modal.enterValue', 'Enter Value');
        if (messageEl) messageEl.textContent = message || '';
        if (inputEl) {
            inputEl.value = defaultValue;
            inputEl.placeholder = '';
            inputEl.dataset.folderBrowserContainer = 'input-modal-folder-browser';
        }
        const browseBtn = $('#btn-input-browse');
        if (browseBtn) browseBtn.hidden = !options.browseFolder;
        const suggestionsEl = $('#input-modal-suggestions');
        if (suggestionsEl) {
            suggestionsEl.replaceChildren(...(options.suggestions || []).map((value) => {
                const option = document.createElement('option');
                option.value = value;
                return option;
            }));
        }
        if (typeof window.hideFolderBrowser === 'function') window.hideFolderBrowser();
        // options.folderChoices: places shown as a list to click (Move / Copy).
        const choicesEl = $('#input-modal-folder-choices');
        if (options.folderChoices?.length && inputEl) {
            window.FolderChoices?.render(choicesEl, inputEl, options.folderChoices);
        } else {
            window.FolderChoices?.clear(choicesEl);
        }

        // Show modal
        showModal('input-modal');

        // Focus input after modal is visible
        setTimeout(() => {
            inputEl?.focus();
            inputEl?.select();
        }, 100);
    });
}

function initInputModal() {
    const inputField = $('#input-modal-field');
    const okBtn = $('#btn-input-ok');
    const cancelBtn = $('#btn-input-cancel');
    const backdrop = $('#input-modal .modal-backdrop');

    const handleOk = () => {
        const value = inputField?.value || '';
        hideModal('input-modal');
        if (inputModalResolve) {
            inputModalResolve(value);
            inputModalResolve = null;
        }
    };

    const handleCancel = () => {
        hideModal('input-modal');
        if (inputModalResolve) {
            inputModalResolve(null);
            inputModalResolve = null;
        }
    };

    okBtn?.addEventListener('click', handleOk);
    cancelBtn?.addEventListener('click', handleCancel);
    backdrop?.addEventListener('click', handleCancel);
    $('#btn-input-browse')?.addEventListener('click', () => {
        if (inputField && typeof window.showFolderBrowser === 'function') window.showFolderBrowser(inputField);
    });

    // Handle Enter key in input field
    inputField?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleOk();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            handleCancel();
        }
    });
}

// Global Loading Overlay. The message is locked while shown: a change of
// language would put the generic "Loading..." back.
function showGlobalLoading(message = '') {
    const overlay = $('#global-loading');
    const msgEl = $('#global-loading-msg');
    if (overlay) {
        if (msgEl) {
            msgEl.dataset.i18nLocked = '1';
            msgEl.textContent = message || appT('common.loading', 'Loading...');
        }
        overlay.style.display = 'flex';
    }
}

function hideGlobalLoading() {
    const overlay = $('#global-loading');
    if (overlay) {
        overlay.style.display = 'none';
    }
    const msgEl = $('#global-loading-msg');
    if (msgEl) delete msgEl.dataset.i18nLocked;
}

