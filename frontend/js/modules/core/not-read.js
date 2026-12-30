/**
 * modules/core/not-read.js - what a list says while nobody knows yet what is in it: it is being read, or it could not be read and can be tried again. Never that it is empty.
 *
 * Classic script: window.NotRead.
 */
(function () {
    'use strict';

    /** failed: the key of the sentence when the answer did not come; without it the list is still being read. */
    function show(container, { className, failed = null, retry }) {
        const line = document.createElement('p');
        line.className = className;
        line.textContent = window.I18n.t(failed || 'common.loading');
        container.replaceChildren(line);
        if (!failed) return;
        const again = document.createElement('button');
        again.type = 'button';
        again.className = 'btn btn-secondary btn-small not-read-retry';
        again.textContent = window.I18n.t('common.retry');
        again.addEventListener('click', retry);
        container.append(again);
    }

    window.NotRead = { show };
})();
