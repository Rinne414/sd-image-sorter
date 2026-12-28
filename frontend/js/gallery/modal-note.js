/**
 * The viewer's Note: a few words the user writes on a picture (why it was
 * kept, what to fix, whom it is for). It is saved when the field is left, or
 * with Ctrl+Enter, and the Gallery's search finds its words like a caption's.
 *
 * PATCH /api/images/{id}/note stores it (routers/images_parts/note.py).
 */
(function initModalNote(global) {
    'use strict';

    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );
    const field = () => document.getElementById('modal-note-text');
    const status = () => document.getElementById('modal-note-status');

    let shownId = null;
    let stored = '';
    // The notes that are being saved, by picture: { text, before }. Until the answer the program still gives the old one.
    const underway = new Map();

    function say(text, tone) {
        const node = status();
        if (!node) return;
        node.textContent = text;
        node.dataset.tone = tone || 'hint';
    }

    const hint = () => tr('note.hint', 'Only in this program. The search finds its words.');

    /** Fill the field for the picture now in the viewer. Read again while a note is being typed, the picture keeps it. */
    function show(image) {
        const input = field();
        if (!input || !image?.id) return;
        const isBeingTyped = shownId === Number(image.id) && input.value !== stored;
        shownId = Number(image.id);
        const sent = underway.get(shownId);
        stored = sent ? sent.text : String(image.note || '');
        if (isBeingTyped) return;
        input.value = stored;
        input.disabled = false;
        say(sent ? tr('note.saving', 'Saving...') : hint());
    }

    async function save() {
        const input = field();
        if (!input || shownId === null) return;
        const text = input.value.trim();
        if (text === stored.trim()) return;
        say(tr('note.saving', 'Saving...'));
        await send(shownId, text);
    }

    async function send(id, text) {
        const mine = { text, before: underway.get(id)?.before ?? (id === shownId ? stored : '') };
        underway.set(id, mine);
        const isNewest = () => underway.get(id) === mine;
        try {
            const result = await global.App.API.patch(`/api/images/${id}/note`, { note: text });
            // The user may have moved to another picture while this was saving, or typed on and saved again.
            if (id !== shownId || !isNewest()) return;
            stored = String(result?.note ?? text);
            const shown = global.Gallery?._lastModalImage;
            if (shown && Number(shown.id) === id) shown.note = stored;
            say(stored ? tr('note.saved', 'Saved.') : tr('note.cleared', 'Note removed.'), 'ok');
        } catch (error) {
            const reason = global.formatUserError(error);
            if (id === shownId && isNewest()) stored = mine.before;
            if (id === shownId && field().checkVisibility()) say(tr('note.failed', 'Not saved: {reason}', { reason }), 'error');
            else sayElsewhere(id, text, reason);
        } finally {
            if (isNewest()) underway.delete(id);
        }
    }

    /** Its picture is no longer on the screen: the words are only in this message, so it stays. */
    function sayElsewhere(id, text, reason) {
        global.showToast(tr('note.failedElsewhere', 'The note "{text}" was not saved: {reason}', { text, reason }), 'error', {
            persistent: true,
            actionLabel: tr('common.retry', 'Retry'),
            onAction: () => send(id, text),
        });
    }

    function wire() {
        const input = field();
        if (!input) return;
        input.addEventListener('blur', save);
        input.addEventListener('keydown', (event) => {
            // Keys typed here are text, never the viewer's shortcuts (arrows change the picture).
            event.stopPropagation();
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                save();
            } else if (event.key === 'Escape') {
                // Esc gives the field back as it was stored; a second Esc closes the viewer.
                if (input.value !== stored) {
                    input.value = stored;
                    say(hint());
                } else {
                    input.blur();
                }
            }
        });
        document.addEventListener('languageChanged', () => say(hint()));
    }

    global.ModalNote = Object.freeze({ show, save });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
})(window);
