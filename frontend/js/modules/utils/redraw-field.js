/**
 * A card that is drawn anew as answers come in, while somebody types in its text field.
 * Classic script: window.redrawKeepingField.
 */
(function () {
    'use strict';

    /**
     * Draws `html` into `host`. The text field `selector` in it keeps the caret and the focus, and what was typed;
     * with `text` it gets that text instead.
     */
    window.redrawKeepingField = function redrawKeepingField(host, selector, html, text) {
        const before = host.querySelector(selector);
        const wasFocused = before !== null && before === document.activeElement;
        const { value, selectionStart, selectionEnd } = before || {};
        host.innerHTML = html;
        const field = host.querySelector(selector);
        if (!field) return;
        field.value = text ?? value ?? field.value;
        if (!wasFocused) return;
        field.focus();
        field.setSelectionRange(selectionStart, selectionEnd);
    };
})();
