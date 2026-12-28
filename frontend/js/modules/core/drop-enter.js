/**
 * modules/core/drop-enter.js - who takes what is dragged over it takes it in the moment it comes in, too.
 *
 * The browser asks twice: once when something comes over a place, then again
 * and again while it stays there. A place that answers only the second question
 * refuses what is let go right after the first: a quick flick did nothing, and
 * so did a drop on a picture that was just drawn anew. Here the first question
 * is put to the place as the second one, for every place of the page.
 *
 * Classic script with no dependencies; it installs itself.
 */
(function () {
    'use strict';

    window.addEventListener('dragenter', (event) => {
        if (event.defaultPrevented) return;
        const { dataTransfer, clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = event;
        const over = new DragEvent('dragover', {
            bubbles: true, cancelable: true, dataTransfer, clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey,
        });
        const isTaken = !event.target.dispatchEvent(over);
        if (isTaken) event.preventDefault();
    });
})();
