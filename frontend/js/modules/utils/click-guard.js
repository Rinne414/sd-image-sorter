/**
 * Global button click guard — prevents double-click / rapid-fire issues.
 *
 * Attaches a single delegated listener on document that intercepts clicks
 * on any .btn element. If the button was clicked within the last 300ms,
 * the duplicate click is swallowed. The button gets a brief .is-busy class
 * for visual feedback.
 *
 * This does NOT interfere with buttons that manage their own disabled state
 * (e.g., form submit buttons that disable themselves). It only guards
 * against the "user clicks 3 times because nothing happened" pattern.
 *
 * A double click on a button that closes its window or menu is one press too:
 * the second click would land on what lay behind it (a double click on "Yes,
 * proceed" opened the picture under the question). The same for a button that
 * leads to another page.
 */
(function () {
    const PLACE = '.modal, [role="dialog"], [role="menu"], .view';
    let pressedIn = null; // the window, menu or page the first click of a row of clicks was in

    const isGone = (place) => !place.isConnected
        || (place.classList.contains('modal') && !place.classList.contains('visible'))
        || place.getClientRects().length === 0;

    function dropWhatFallsThrough(event) {
        // `detail` counts the clicks of a row; a click by keyboard or script has 0.
        if (event.type === 'click' && event.detail <= 1) {
            pressedIn = event.target.closest?.(PLACE) || null;
            return;
        }
        if (!pressedIn || pressedIn.contains(event.target) || !isGone(pressedIn)) return;
        event.stopImmediatePropagation();
        event.preventDefault();
    }
    document.addEventListener('click', dropWhatFallsThrough, true);
    document.addEventListener('dblclick', dropWhatFallsThrough, true);
})();

(function () {
    const DEBOUNCE_MS = 300;
    const busyButtons = new WeakMap();

    document.addEventListener('click', function (event) {
        const btn = event.target.closest('.btn');
        if (!btn) return;
        // Skip if button is already disabled by its own logic
        if (btn.disabled) return;
        // Skip if it's a toggle/checkbox-style button (aria-pressed)
        if (btn.getAttribute('aria-pressed') !== null) return;
        // Skip small tool buttons (tag add/remove, chip clear) — users
        // legitimately rapid-fire these. Only guard primary actions and
        // large CTA buttons where double-click causes real problems.
        if (btn.classList.contains('btn-small') || btn.classList.contains('btn-ghost')) return;

        const lastClick = busyButtons.get(btn) || 0;
        const now = Date.now();

        if (now - lastClick < DEBOUNCE_MS) {
            // Duplicate click within debounce window — swallow it
            event.stopImmediatePropagation();
            event.preventDefault();
            return;
        }

        busyButtons.set(btn, now);

        // Brief visual feedback
        btn.classList.add('is-busy');
        setTimeout(() => btn.classList.remove('is-busy'), DEBOUNCE_MS);
    }, true); // capture phase so it runs before other handlers
})();
