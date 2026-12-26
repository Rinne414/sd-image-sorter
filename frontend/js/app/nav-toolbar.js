/**
 * app/nav-toolbar.js — app.js decomposition, stage 5 (feature flows).
 * Extracted VERBATIM (byte-identical) from frontend/js/app.js, stage-5
 * pre-cut lines 2312-2474 (of 10,152): nav overflow ladder + tools menu.
 * Classic script: shares ONE global lexical environment with app.js and
 * the other app/ parts; index.html loads every app/ file BEFORE app.js
 * (tag order = original line order). No behavior change intended.
 */
// Tabs animate their size (0.25 s). A measure taken mid-animation read the old
// widths, decided the bar fits and dropped the compact layout; once the
// animation ended, More sat under the settings button (seen after leaving a
// mission at 1366 px). Transitions are off while the ladder measures.
function updateNavigationOverflowState() {
    const navBar = $('.nav-bar');
    navBar?.classList.add('nav-measuring');
    try {
        return measureNavigationOverflowState();
    } finally {
        navBar?.classList.remove('nav-measuring');
        fitVisitingTab();
        markMoreForHiddenTab();
    }
}

/**
 * The tab of a page opened from More is no part of the measure, or the whole
 * bar would move for it. It stands where only the Gallery has buttons; where
 * that is too narrow for its name, its icon has to do.
 */
function fitVisitingTab() {
    const tab = $('.nav-tab-visiting');
    if (!tab) return;
    tab.classList.remove('is-short');
    const isCut = tab.getBoundingClientRect().right > tab.parentElement.getBoundingClientRect().right + 1;
    tab.classList.toggle('is-short', isCut);
}

/** More says where the user is only while the open page's own tab is not in the bar. */
function markMoreForHiddenTab() {
    const tab = $('.nav-tabs > .nav-tab.active');
    $('#nav-tools-toggle')?.classList.toggle('active', Boolean(tab) && !tab.checkVisibility());
}

function measureNavigationOverflowState() {
    const navBar = $('.nav-bar');
    const navTabs = $('.nav-tabs');
    if (!navBar || !navTabs) return window.innerWidth <= 768;

    const forceMobileLayout = window.innerWidth <= 768;
    navBar.classList.remove(
        'nav-tabs-overflow',
        'nav-actions-compact',
        'nav-tabs-icon-only',
        'nav-tabs-compact-labels',
        'nav-tabs-compact-secondary',
        'nav-tabs-compact-brand',
        'nav-priority-tools-overflow',
        'nav-priority-overflow'
    );
    if (forceMobileLayout) {
        navBar.classList.add('nav-tabs-overflow');
        return true;
    }

    // Owner 2026-07-05: the Aurora left rail is reverted to the classic top
    // bar, so the horizontal width-degradation ladder below is live again
    // (it was a no-op at >=769px while the rail was vertical).
    const needsOverflow = () => {
        // v3.2.2: simplest possible overflow detection — does the
        // ``navTabs`` flex container's scrollWidth (its natural,
        // un-clipped width) exceed its clientWidth (what the layout
        // gave it)? If yes, content is being clipped, regardless of
        // what nav-actions-compact / brand width / etc. compute to.
        // The previous formula tried to predict the available width
        // from sibling sizes; on 1440 px laptops it under-counted the
        // gap and let the last tab silently clip.
        //
        // Also treat a visible tab whose right edge past the tabs box
        // as overflow. scrollWidth can lag a frame after display:none
        // on priority tabs, leaving "更多" half-clipped (QA 1366).
        if (navTabs.scrollWidth > navTabs.clientWidth + 1) return true;
        const tabsBox = navTabs.getBoundingClientRect();
        const visibleTabs = navTabs.querySelectorAll(
            '.nav-tab:not([hidden]), .nav-tools-toggle'
        );
        for (const el of visibleTabs) {
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0) continue;
            if (rect.right > tabsBox.right + 1) return true;
        }
        return false;
    };

    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    // More gave up its word early; a later step may have made room for it.
    const giveMoreItsWordBack = () => {
        navBar.classList.remove('nav-tabs-compact-secondary');
        if (needsOverflow()) navBar.classList.add('nav-tabs-compact-secondary');
    };

    // Density before removal: at 1920px the bar overflows by only ~65px, and
    // compact-labels (smaller brand/tab/action paddings) reclaims far more
    // than that — so Prompt Helper / Style Finder stay as direct tabs on
    // ordinary desktop widths, as the v3.4.3 design intends. Dropping tabs
    // into More is now the SECOND resort, not the first.
    navBar.classList.add('nav-tabs-compact-labels');
    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    // The newest tool goes first. Measured at 1920: compact-labels alone left
    // the bar fitting with eight tabs, and a ninth pushed it over — which would
    // have demoted Prompt Helper and Style Finder from direct tabs at an
    // ordinary desktop width, the exact thing the note above says must not
    // happen. One extra rung keeps that promise and still leaves the newcomer
    // reachable through its More-menu mirror.
    navBar.classList.add('nav-priority-tools-overflow');
    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    // Only when compacting is not enough: move the low-priority tools into More.
    navBar.classList.add('nav-priority-overflow');
    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    navBar.classList.add('nav-tabs-compact-secondary');
    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    navBar.classList.add('nav-tabs-compact-brand');
    if (!needsOverflow()) {
        giveMoreItsWordBack();
        closeMobileMenu();
        return false;
    }

    navBar.classList.add('nav-actions-compact');
    if (!needsOverflow()) {
        giveMoreItsWordBack();
        closeMobileMenu();
        return false;
    }

    navBar.classList.add('nav-tabs-icon-only');
    if (!needsOverflow()) {
        closeMobileMenu();
        return false;
    }

    navBar.classList.remove(
        'nav-actions-compact',
        'nav-tabs-icon-only',
        'nav-tabs-compact-labels',
        'nav-tabs-compact-secondary',
        'nav-tabs-compact-brand',
        'nav-priority-tools-overflow',
        'nav-priority-overflow'
    );
    navBar.classList.add('nav-tabs-overflow');
    return true;
}

// v3.4.3: Prompt Helper + Style Finder render as direct tabs when space allows.
// The More dropdown is a responsive fallback for narrow windows / long labels.
// Menu items stay .nav-tab buttons, so switchView and the shared click binding
// continue to treat them like normal tabs.
function setupNavToolsMenu() {
    const toggle = document.getElementById('nav-tools-toggle');
    const menu = document.getElementById('nav-tools-menu');
    if (!toggle || !menu) return;

    const close = () => {
        if (menu.hidden) return;
        menu.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.classList.remove('menu-open');
    };
    const open = () => {
        menu.hidden = false;
        window.PopupPosition?.place(menu, {
            anchor: toggle,
            placement: 'bottom-end',
            gap: 8,
        });
        toggle.setAttribute('aria-expanded', 'true');
        toggle.classList.add('menu-open');
    };

    toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menu.hidden) open(); else close();
    });
    // Close on any outside click.
    document.addEventListener('click', (e) => {
        if (menu.hidden) return;
        if (toggle.contains(e.target) || menu.contains(e.target)) return;
        close();
    });
    // A row that opens a window leaves no open menu behind it.
    menu.addEventListener('click', (e) => {
        if (e.target.closest('button')) close();
    });
    // Close on Escape and return focus to the toggle.
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !menu.hidden) {
            close();
            toggle.focus();
        }
    });

    // Exposed so switchView can collapse the menu after a tool is chosen.
    window._closeNavToolsMenu = close;
}

function updateNavToolsActive(viewName) {
    // Two kinds of menu row mirror a view: the grandfathered ones carry
    // data-view, the newer ones data-mirror-view (a second [data-view] for the
    // same view would break Playwright strict mode). Both need the highlight,
    // or the open view's own row is the one row in the menu that looks unvisited.
    document.querySelectorAll('.nav-tools-mirror, [data-mirror-view]').forEach((item) => {
        const isActive = (item.dataset.view || item.dataset.mirrorView) === viewName;
        item.classList.toggle('active', isActive);
        item.setAttribute('aria-selected', String(isActive));
    });
}

