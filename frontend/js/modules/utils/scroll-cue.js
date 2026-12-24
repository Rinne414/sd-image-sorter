/**
 * "More below" cue for fixed-height side panels, "more to the right" for rows.
 *
 * At laptop heights (1366x768) several panels end in the middle of a row, with
 * nothing saying the rest is one scroll away: the censor sidebar under its
 * pinned save card, the artist settings under the pinned run buttons, and the
 * Auto-Separate panes. Each panel listed here carries data-more-below while
 * content sits past its bottom edge; ui-refresh.css draws the fade from it.
 *
 * The sources and the quick filters above the pictures are rows that scroll
 * sideways without a scroll bar. An arrow stands at each end that hides
 * something; pressing it brings the rest.
 */
(function () {
    'use strict';

    var PANEL_SELECTOR = [
        '#view-censor .censor-sidebar-v2.right',
        '#view-artist .artist-controls',
        '#view-sorting .autosep-pane-body',
    ].join(', ');
    var ROW_SELECTOR = '#generator-tabs-scroll, .gallery-quick-chips';

    // Fractional layout leaves scrollHeight a pixel or two past a fully
    // scrolled panel; that is the end, not "more below".
    var END_TOLERANCE_PX = 2;

    function sync(panel) {
        var hasMore = panel.scrollTop + panel.clientHeight < panel.scrollHeight - END_TOLERANCE_PX;
        panel.toggleAttribute('data-more-below', hasMore);
    }

    function syncRow(row) {
        row.toggleAttribute('data-more-before', row.scrollLeft > END_TOLERANCE_PX);
        row.toggleAttribute('data-more-after', row.scrollLeft + row.clientWidth < row.scrollWidth - END_TOLERANCE_PX);
    }

    /** Tab brings a control out from under the arrow. Not a press: the control would move away under the pointer. */
    function showFocused(event) {
        if (event.target.matches(':focus-visible')) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    /** The keyboard reaches what is hidden without it (showFocused), so the arrow is no stop for Tab. */
    function addArrow(row, direction) {
        var isAfter = direction > 0;
        var arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.className = 'row-arrow ' + (isAfter ? 'row-arrow-after' : 'row-arrow-before');
        arrow.tabIndex = -1;
        arrow.dataset.i18nTitle = arrow.dataset.i18nAria = isAfter ? 'row.moreAfter' : 'row.moreBefore';
        arrow.title = isAfter ? 'More to the right' : 'More to the left';
        arrow.setAttribute('aria-label', arrow.title);
        arrow.innerHTML = window.UiIcon.html(isAfter ? 'i-arrow-right' : 'i-arrow-left');
        arrow.addEventListener('click', function () {
            var isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: isCalm ? 'auto' : 'smooth' });
        });
        row.insertBefore(arrow, isAfter ? null : row.firstChild);
    }

    // A panel's content height changes without the panel resizing (a section
    // opens, a list fills), so its children are watched as well as the panel.
    var resizeObserver = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
            var row = entry.target.closest(ROW_SELECTOR);
            if (row) {
                syncRow(row);
                return;
            }
            var panel = entry.target.matches(PANEL_SELECTOR)
                ? entry.target
                : entry.target.parentElement;
            if (panel) sync(panel);
        });
    });

    function watch(box, whenScrolled) {
        box.dataset.scrollCueBound = '1';
        box.addEventListener('scroll', whenScrolled, { passive: true });
        resizeObserver.observe(box);
        Array.prototype.forEach.call(box.children, function (child) {
            resizeObserver.observe(child);
        });
        whenScrolled();
    }

    function bind() {
        document.querySelectorAll(PANEL_SELECTOR).forEach(function (panel) {
            if (panel.dataset.scrollCueBound === '1') return;
            watch(panel, function () { sync(panel); });
        });
        document.querySelectorAll(ROW_SELECTOR).forEach(function (row) {
            if (row.dataset.scrollCueBound === '1') return;
            watch(row, function () { syncRow(row); });
            row.addEventListener('focusin', showFocused);
            addArrow(row, -1);
            addArrow(row, 1);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }
})();
