/**
 * confirm-details.js - an optional list, a body of its own and a small note
 * under the shared confirm dialog's message (#confirm-modal).
 *
 * The dialog took plain text only, so a question about several folders typed
 * "•" lines by hand and a size such as "10.22 GB" broke across two lines
 * (UI audit 2026-11-08). showConfirm(title, message, onOk, onCancel,
 * { list, note, body }) hands them here: list rows are { text, meta }, the note
 * is one quiet paragraph, the body is an element with controls of its own (the
 * models to download). Every open writes all of them, so nothing leaks into the
 * next question.
 *
 * Classic script, loaded before app/analytics-export.js: window.ConfirmDetails.
 */
(function () {
    'use strict';

    function row({ text, meta }) {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.className = 'confirm-list-text';
        label.textContent = text || '';
        item.appendChild(label);
        if (meta) {
            const side = document.createElement('span');
            side.className = 'confirm-list-meta';
            side.textContent = meta;
            item.appendChild(side);
        }
        return item;
    }

    /** Write (or clear) the list, the body and the note of the confirm dialog. */
    function render({ list, note, body } = {}) {
        const listEl = document.getElementById('confirm-list');
        const noteEl = document.getElementById('confirm-note');
        const rows = Array.isArray(list) ? list.filter(Boolean) : [];
        if (listEl) {
            listEl.replaceChildren(...rows.map(row));
            listEl.hidden = rows.length === 0;
        }
        if (noteEl) {
            noteEl.textContent = note || '';
            noteEl.hidden = !note;
        }
        const bodyEl = document.getElementById('confirm-body');
        if (bodyEl) {
            bodyEl.replaceChildren(...(body ? [body] : []));
            bodyEl.hidden = !body;
        }
        document.getElementById('confirm-modal')?.classList.toggle('has-body', Boolean(body));
    }

    window.ConfirmDetails = { render };
})();
