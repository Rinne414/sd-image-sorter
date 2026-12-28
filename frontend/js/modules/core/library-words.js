/**
 * library-words.js: the words of library pictures (tags, descriptions) were changed somewhere.
 * A page that shows a copy of them reads them again. Whoever changes them says LibraryWords.changed(); a page
 * listens with LibraryWords.onChange(listener). Tagging, batch descriptions and the batch editor have events of their
 * own, they are passed on from here, so that no page has to know the whole list.
 */
(function () {
    'use strict';

    const NAME = 'library-words-changed';

    /** detail.isTrainingSetRead: the open training set has read its words anew already. */
    const changed = (detail = {}) => document.dispatchEvent(new CustomEvent(NAME, { detail }));
    const onChange = (listener) => document.addEventListener(NAME, listener);

    document.addEventListener('taggingCompleted', () => changed());
    document.addEventListener('vlmBatchCompleted', () => changed());
    window.addEventListener('massTagOperationApplied', () => changed());

    window.LibraryWords = Object.freeze({ NAME, changed, onChange });
})();
