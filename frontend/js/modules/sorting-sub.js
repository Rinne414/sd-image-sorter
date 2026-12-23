/**
 * The two halves of the Organize page: Auto-Separate and Manual Sort.
 *
 * Classic script; exposes window._switchSortingSub(name), which the page's two
 * tabs, the Home page and other pages call.
 */
(function () {
    'use strict';

    window._switchSortingSub = function switchSortingSub(sub) {
        const autosep = document.getElementById('view-autosep');
        const manual = document.getElementById('view-manual');
        if (!autosep || !manual) return;
        const isAutosep = sub === 'autosep';
        if (isAutosep) window.maybeAdoptAutoSepFiltersFromGallery?.();
        else window.maybeAdoptManualSortFiltersFromGallery?.();
        autosep.style.display = isAutosep ? '' : 'none';
        manual.style.display = isAutosep ? 'none' : '';
        // The number of pictures is not asked for while Manual Sort is hidden.
        if (!isAutosep) window.refreshManualSortScopeCount?.();
        // The half left behind may have been scrolled; its offset would open
        // this one partway down.
        window.resetViewScrollPosition?.();
        document.querySelectorAll('.sorting-sub-tab').forEach((tab) => {
            tab.classList.toggle('active', tab.dataset.sortingSub === sub);
        });
    };

    document.querySelectorAll('.sorting-sub-tab').forEach((tab) => {
        tab.addEventListener('click', () => window._switchSortingSub(tab.dataset.sortingSub));
    });
})();
