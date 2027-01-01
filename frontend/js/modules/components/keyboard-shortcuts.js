/**
 * SD Image Sorter - Keyboard Shortcuts Panel
 */
const KeyboardShortcutsPanel = (function () {
    const PANEL_ID = 'keyboard-shortcuts-panel';
    const SHORTCUTS = {
        global: [
            { key: '?', descKey: 'shortcuts.global.help', fallback: 'Open the keyboard shortcuts panel.' },
            { key: 'Esc', descKey: 'shortcuts.global.escape', fallback: 'Close a window or cancel the current action. With nothing open: back to the entry page.' },
            { key: 'Ctrl+K', descKey: 'shortcuts.global.find', fallback: 'Find a feature by name.' },
        ],
        gallery: [
            { key: 'Arrow keys', descKey: 'shortcuts.gallery.move', fallback: 'Move between pictures (starts at the first one on screen).' },
            { key: 'Enter', descKey: 'shortcuts.gallery.open', fallback: 'Open the picture in focus.' },
            { key: 'Space', descKey: 'shortcuts.gallery.peek', fallback: 'Quick look: tap to open and close, hold to peek.' },
            { key: '/', descKey: 'shortcuts.gallery.search', fallback: 'Put the cursor in the search box.' },
            { key: 'Ctrl+A', descKey: 'shortcuts.gallery.selectAll', fallback: 'Select everything in the current filter.' },
            { key: 'Arrow Left/Right', descKey: 'shortcuts.gallery.navigate', fallback: 'Navigate images in the detail modal.' },
            { key: '1-5 / 0', descKey: 'shortcuts.gallery.rate', fallback: 'With a picture open: set the stars, 0 clears them.' },
            { key: 'S', descKey: 'shortcuts.gallery.selection', fallback: 'Toggle selection mode.' },
            { key: 'F', descKey: 'shortcuts.gallery.filters', fallback: 'Open the filter editor.' },
            { key: 'G / L / W', descKey: 'shortcuts.gallery.views', fallback: 'Grid, large or waterfall view.' },
            { key: 'R', descKey: 'shortcuts.gallery.random', fallback: 'Show a random image.' },
            { key: '[ / ]', descKey: 'shortcuts.gallery.thumbSize', fallback: 'Smaller or larger thumbnails.' },
            { key: 'Delete', descKey: 'shortcuts.gallery.remove', fallback: 'Remove the selected images from the gallery (the files stay on disk).' },
            { key: 'Ctrl+V', descKey: 'shortcuts.gallery.paste', fallback: 'Save a copied picture or picture address into collected/<date>.' },
            { key: 'Space / K', descKey: 'shortcuts.gallery.videoPlay', fallback: 'Play or pause the video in the preview.' },
            { key: ', / .', descKey: 'shortcuts.gallery.videoStep', fallback: 'Step the video one frame back or forward.' },
        ],
        manual: [
            { key: 'W/A/S/D', descKey: 'shortcuts.manual.move', fallback: 'Send the image to one of the four folders.' },
            { key: 'Space', descKey: 'shortcuts.manual.skip', fallback: 'Skip the current image.' },
            { key: 'Z', descKey: 'shortcuts.manual.undo', fallback: 'Undo the last move.' },
        ],
        censor: [
            { key: 'B', descKey: 'shortcuts.censor.brush', fallback: 'Switch to the brush tool.' },
            { key: 'P', descKey: 'shortcuts.censor.pen', fallback: 'Switch to the pen tool.' },
            { key: 'E', descKey: 'shortcuts.censor.eraser', fallback: 'Switch to the eraser tool.' },
            { key: 'G', descKey: 'shortcuts.censor.clone', fallback: 'Switch to clone mode.' },
            { key: 'R', descKey: 'shortcuts.censor.removeBg', fallback: 'Remove the background.' },
            { key: 'D', descKey: 'shortcuts.censor.detect', fallback: 'Detect on the current image.' },
            { key: 'H', descKey: 'shortcuts.censor.showChanges', fallback: 'Show what was changed.' },
            { key: '[ / ]', descKey: 'shortcuts.censor.brushSize', fallback: 'Smaller or larger brush.' },
            { key: 'Ctrl+Z / Ctrl+Y', descKey: 'shortcuts.censor.undo', fallback: 'Undo or redo.' },
            { key: 'Ctrl+S', descKey: 'shortcuts.censor.save', fallback: 'Open the save window.' },
        ],
    };

    let isPanelOpen = false;
    let panelElement = null;

    function t(key, fallback) {
        if (window.I18n && typeof window.I18n.t === 'function') {
            const translated = window.I18n.t(key);
            if (translated && translated !== key) {
                return translated;
            }
        }
        return fallback || key;
    }

    function getSectionLabel(section) {
        const labels = {
            global: { key: 'shortcuts.section.global', fallback: 'Global', icon: 'i-globe' },
            gallery: { key: 'shortcuts.section.gallery', fallback: 'Gallery', icon: 'i-image' },
            manual: { key: 'shortcuts.section.manual', fallback: 'Manual Sort', icon: 'i-layers' },
            censor: { key: 'shortcuts.section.censor', fallback: 'Censor Edit', icon: 'i-grid' },
        };
        const label = labels[section] || { key: section, fallback: section, icon: 'i-menu' };
        const iconHtml = window.UiIcon ? window.UiIcon.html(label.icon) : '';
        return `${iconHtml} ${escapeText(t(label.key, label.fallback))}`;
    }

    // Keys and descriptions are text (", / .", "collected/<date>"), not markup.
    function escapeText(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderPanel(panel) {
        let bodyHtml = '';
        for (const [section, items] of Object.entries(SHORTCUTS)) {
            bodyHtml += `<div class="shortcuts-group"><h4 class="shortcuts-group-title">${getSectionLabel(section)}</h4><ul class="shortcuts-list">`;
            bodyHtml += items.map((shortcut) => (
                `<li class="shortcut-item"><span class="shortcut-key">${escapeText(shortcut.key)}</span><span class="shortcut-description">${escapeText(t(shortcut.descKey, shortcut.fallback))}</span></li>`
            )).join('');
            bodyHtml += '</ul></div>';
        }

        panel.innerHTML = `
            <div class="shortcuts-panel-content">
                <div class="shortcuts-panel-header">
                    <h3>${t('shortcuts.title', 'Keyboard Shortcuts')}</h3>
                    <button class="shortcuts-panel-close" aria-label="${t('common.close', 'Close')}">${window.UiIcon ? window.UiIcon.html('i-close') : ''}</button>
                </div>
                <div class="shortcuts-panel-body">${bodyHtml}</div>
                <div class="shortcuts-panel-footer">
                    <p class="shortcuts-hint">${t('shortcuts.hint', 'Press ? any time to open this panel.')}</p>
                </div>
            </div>`;

        panel.querySelector('.shortcuts-panel-close').addEventListener('click', hide);
        panel.addEventListener('click', function (e) {
            if (e.target === panel) hide();
        });
    }

    function createPanel() {
        if (panelElement) return panelElement;
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.className = 'keyboard-shortcuts-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        renderPanel(panel);
        document.body.appendChild(panel);
        panelElement = panel;
        return panel;
    }

    function show() {
        if (isPanelOpen) return;
        createPanel();
        renderPanel(panelElement);
        isPanelOpen = true;
        // Through the app's dialog handling: focus moves in and comes back,
        // and Escape closes only the topmost dialog.
        if (typeof window.App?.showModal === 'function') {
            window.App.showModal(PANEL_ID, {
                onEscape: hide,
                initialFocus: panelElement.querySelector('.shortcuts-panel-close'),
            });
        } else {
            panelElement.classList.add('visible');
            document.addEventListener('keydown', handleKeydown);
        }
    }

    function hide() {
        if (!isPanelOpen || !panelElement) return;
        isPanelOpen = false;
        if (typeof window.App?.hideModal === 'function') {
            window.App.hideModal(PANEL_ID);
        } else {
            panelElement.classList.remove('visible');
            document.removeEventListener('keydown', handleKeydown);
        }
    }

    function handleKeydown(e) {
        if (e.key === 'Escape') hide();
    }

    function showGuideForCurrentTab() {
        if (!window.Guide || typeof window.Guide.show !== 'function') return false;
        const currentTab = typeof window.Guide.getCurrentTab === 'function'
            ? window.Guide.getCurrentTab()
            : (window.App && window.App.AppState && window.App.AppState.currentView) || 'gallery';
        // Propagate whether the guide actually opened. When a tab has no guide
        // copy, Guide.show() returns false and the caller falls back to the
        // keyboard-shortcuts panel instead of silently doing nothing.
        return window.Guide.show(currentTab) === true;
    }

    function init() {
        document.addEventListener('keydown', function (e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (KeyGuard.hasModifier(e)) return;
            if (e.key === '?' && !isPanelOpen) {
                e.preventDefault();
                show();
            }
        });

        document.addEventListener('languageChanged', function () {
            if (panelElement) {
                renderPanel(panelElement);
            }
        });

        // Help menu > Keyboard shortcuts (the panel had no entrance but the "?" key).
        document.getElementById('btn-shortcuts')?.addEventListener('click', show);

        const helpBtn = document.getElementById('btn-help');
        if (helpBtn) {
            helpBtn.addEventListener('click', function () {
                if (!showGuideForCurrentTab()) {
                    show();
                }
            });
        }

        // Mobile mirror of the same help action. The desktop nav-actions row
        // is hidden by CSS at <=768px viewports, so the only way for users on
        // narrow screens / split-screen / tablet to reach the guide is via
        // the hamburger menu.
        const mobileHelpBtn = document.getElementById('mobile-btn-help');
        if (mobileHelpBtn) {
            mobileHelpBtn.addEventListener('click', function () {
                // Close the mobile nav so the guide modal is not stacked
                // underneath the hamburger overlay.
                var overlay = document.getElementById('mobile-nav-overlay');
                if (overlay) {
                    overlay.classList.remove('visible');
                    document.body.style.overflow = '';
                }
                if (!showGuideForCurrentTab()) {
                    show();
                }
            });
        }
    }

    return { init, show, hide, SHORTCUTS };
})();

document.addEventListener('DOMContentLoaded', KeyboardShortcutsPanel.init);
window.KeyboardShortcutsPanel = KeyboardShortcutsPanel;
