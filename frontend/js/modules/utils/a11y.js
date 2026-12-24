/**
 * SD Image Sorter - Accessibility Utilities
 * Shared functions for screen reader announcements and focus management
 */

/**
 * Announce a message to screen readers using ARIA live region.
 * Creates or reuses a live region element for the announcement.
 *
 * @param {string} message - The message to announce
 * @param {string} priority - 'polite' (default) or 'assertive' for urgent messages
 */
function announce(message, priority = 'polite') {
    if (!message) return;

    let liveRegion = document.getElementById('a11y-live-region');

    // Create live region if it doesn't exist
    if (!liveRegion) {
        liveRegion = document.createElement('div');
        liveRegion.id = 'a11y-live-region';
        liveRegion.setAttribute('aria-live', priority);
        liveRegion.setAttribute('aria-atomic', 'true');
        liveRegion.className = 'sr-only';
        liveRegion.style.cssText = `
            position: absolute;
            width: 1px;
            height: 1px;
            padding: 0;
            margin: -1px;
            overflow: hidden;
            clip: rect(0, 0, 0, 0);
            white-space: nowrap;
            border: 0;
        `;
        document.body.appendChild(liveRegion);
    } else {
        // Update priority if needed
        liveRegion.setAttribute('aria-live', priority);
    }

    // Clear and set message to trigger announcement
    liveRegion.textContent = '';
    // Small delay to ensure the announcement is triggered
    setTimeout(() => {
        liveRegion.textContent = message;
    }, 50);
}

/** What can be a stop for the Tab key. Links only: [href] alone also matches an icon's SVG <use href>. */
const TAB_STOPS = [
    'button', 'a[href]', 'area[href]', 'input', 'select', 'textarea',
    'details > summary:first-of-type', '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * What the Tab key reaches inside `root` right now, in its order: nothing that
 * is switched off or out of sight, nothing in a closed fold (its content keeps a
 * place on the page) and, of a group of radio buttons, only the chosen one.
 *
 * @param {HTMLElement} root
 * @returns {HTMLElement[]}
 */
function tabStops(root) {
    const stops = Array.from(root.querySelectorAll(TAB_STOPS)).filter((element) => (
        !element.matches(':disabled') && element.tabIndex >= 0 && element.checkVisibility({ checkVisibilityCSS: true })
    ));
    const chosen = new Set(stops.filter((stop) => stop.type === 'radio' && stop.checked).map((stop) => stop.name));
    return stops.filter((stop) => stop.type !== 'radio' || stop.checked || !chosen.has(stop.name));
}

/** Whether the open window `root` covers `element`: the page behind it does, a question above it does not. */
function isBehind(element, root) {
    if (root.contains(element) || element === document.body) return false;
    const box = element.getBoundingClientRect();
    const onTop = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !onTop || root.contains(onTop);
}

/**
 * For every press of Tab while the window `root` is open: from its last stop on
 * to the first one, and back, never to the page behind it.
 *
 * @param {KeyboardEvent} event
 * @param {HTMLElement} root
 */
function keepTabInside(event, root) {
    const stops = tabStops(root);
    const [edge, next] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
    const from = document.activeElement;
    if (!stops.length || from === edge || isBehind(from, root)) {
        event.preventDefault();
        next?.focus();
    } else if (from === document.body) {
        // With no control in use the browser goes on from the last click, which may lead behind the window.
        requestAnimationFrame(() => { if (isBehind(document.activeElement, root)) next.focus(); });
    }
}

/**
 * Create or get the ARIA live region for toast notifications.
 * Ensures toasts are announced to screen readers.
 *
 * @returns {HTMLElement} The live region element
 */
function getOrCreateToastLiveRegion() {
    let region = document.getElementById('toast-live-region');

    if (!region) {
        region = document.createElement('div');
        region.id = 'toast-live-region';
        region.setAttribute('aria-live', 'polite');
        region.setAttribute('aria-atomic', 'true');
        region.className = 'sr-only';
        region.style.cssText = `
            position: absolute;
            width: 1px;
            height: 1px;
            padding: 0;
            margin: -1px;
            overflow: hidden;
            clip: rect(0, 0, 0, 0);
            white-space: nowrap;
            border: 0;
        `;
        document.body.appendChild(region);
    }

    return region;
}

window.A11y = {
    announce,
    tabStops,
    keepTabInside,
    getOrCreateToastLiveRegion
};
