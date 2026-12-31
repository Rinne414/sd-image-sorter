/**
 * Gallery banner for rows whose image files are not on disk.
 *
 * It used to offer one action, "Find Moved Files", which relinks a file that
 * *moved*. For a file that was deleted that finds nothing, and nothing else let
 * the user see or clear those rows — so the banner could only be hidden, never
 * resolved, and it came back every session. This module now also offers the
 * missing half: clearing the records, which deletes no files.
 *
 * Two rules it exists to honour:
 * - A location we cannot read right now is never offered for clearing. An
 *   unplugged external drive looks identical to a deleted folder from here, and
 *   its files may be fine. The backend decides this; the UI never guesses.
 * - The cost is stated before asking. How many of the affected images carry
 *   tags, ratings or collections is read from the summary, not assumed.
 *
 * Files that are at their place again (a drive that was not connected) come
 * back by themselves: the summary takes them back before it counts, and it is
 * asked again when somebody comes back to the window while some are missing.
 *
 * Design:
 * - Stays hidden when there are zero missing rows.
 * - Polls /api/images/missing-summary when the gallery becomes active, with a
 *   60s cache so normal browsing does not spam the backend.
 * - "Hide for now" only hides until the next page load (sessionStorage). We
 *   deliberately do not persist a permanent dismissal — if files really are
 *   missing, the user needs to know.
 */
(function () {
    'use strict';

    var SESSION_KEY = 'sd-image-sorter:unreadable-banner-dismissed';
    var CACHE_MS = 60 * 1000;
    var MAX_RENDERED_GROUPS = 6;
    // Coming back to the window sends more than one event.
    var LOOK_AGAIN_MS = 3000;

    var state = {
        cachedAt: 0,
        cachedCount: null,
        summary: null,
        inFlight: null,
        // Newest request / newest look: an answer from an older one is dropped.
        requestSeq: 0,
        refreshSeq: 0,
        lookedAgainAt: 0,
        // A look asked for while the gallery was loading waits for that load.
        deferred: false,
        // The library the kept count belongs to.
        libraryId: null,
        detailsOpen: false,
        clearing: false
    };

    function $(selector) {
        return document.querySelector(selector);
    }

    function appT(key, fallback, params) {
        var value = window.I18n.t(key, params);
        return value && value !== key ? value : window.I18n.format(fallback || key, params);
    }

    function isDismissedThisSession() {
        try {
            return window.sessionStorage.getItem(SESSION_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    function markDismissedForSession() {
        try {
            window.sessionStorage.setItem(SESSION_KEY, '1');
        } catch (e) {
            /* noop — sessionStorage may be disabled */
        }
    }

    /** Dynamic text must claim the i18n lock or the #app observer resets it. */
    function lockedText(element, text) {
        if (!element) return element;
        element.dataset.i18nLocked = '1';
        element.textContent = text;
        return element;
    }

    function reasonLabel(reason) {
        if (reason === 'file_deleted') {
            return appT('missing.reasonFileDeleted', 'folder is there, files were deleted');
        }
        if (reason === 'folder_deleted') {
            return appT('missing.reasonFolderDeleted', 'folder no longer exists');
        }
        return appT('missing.reasonUnreachable', 'cannot read this location right now');
    }

    /** Work that clearing would really destroy, i.e. inside clearable groups only. */
    function clearableWork(summary) {
        if (typeof summary.clearable_user_work_total === 'number') {
            return summary.clearable_user_work_total;
        }
        return summary.user_work_total || 0;
    }

    /** The banner's own sentence, chosen from what the summary actually says. */
    function detailFor(summary) {
        var clearable = summary.clearable_total || 0;
        var blocked = summary.blocked_total || 0;
        if (blocked > 0 && clearable === 0) {
            return appT(
                'missing.detailAllBlocked',
                'The app can\'t read that location right now, which is what an unplugged drive looks like. Plug it in and the images come back by themselves; nothing needs clearing.'
            );
        }
        if (blocked > 0) {
            return appT(
                'missing.detailMixed',
                '{blocked} are in a location the app can\'t read right now, so they are left alone and come back by themselves once it is there. The other {clearable} point at files that are really gone.',
                { blocked: blocked, clearable: clearable }
            );
        }
        var base = appT(
            'missing.detailAllGone',
            'Their files were deleted, or the folders were removed. Clearing the records deletes nothing on disk.'
        );
        // Cost of the action offered, not of the whole library: blocked rows
        // keep their tags because they are never cleared.
        var work = clearableWork(summary);
        var cost = work > 0
            ? appT(
                'missing.costSome',
                '{count} of them carry tags, ratings or collections you added — clearing loses those.',
                { count: work }
            )
            : appT(
                'missing.costNone',
                'Nothing you made is attached to these records, so clearing them loses nothing.'
            );
        return base + ' ' + cost;
    }

    function renderGroups(summary) {
        var list = $('#gallery-missing-panel-list');
        if (!list) return;
        list.textContent = '';

        var groups = (summary.groups || []).slice(0, MAX_RENDERED_GROUPS);
        groups.forEach(function (group) {
            var item = document.createElement('li');
            item.className = 'missing-panel-item' +
                (group.clearable ? '' : ' is-blocked');

            var copy = document.createElement('div');
            copy.className = 'missing-panel-item-copy';

            var where = document.createElement('span');
            where.className = 'missing-panel-item-location';
            lockedText(where, group.location || '');
            copy.appendChild(where);

            var meta = document.createElement('span');
            meta.className = 'missing-panel-item-meta';
            var parts = [
                appT('missing.groupCount', '{count} images', { count: group.count }),
                reasonLabel(group.reason)
            ];
            if (group.user_work_total > 0) {
                parts.push(appT(
                    'missing.groupWork',
                    '{count} with your tags or ratings',
                    { count: group.user_work_total }
                ));
            }
            lockedText(meta, parts.join(' · '));
            copy.appendChild(meta);

            item.appendChild(copy);

            if (group.clearable) {
                var button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-ghost btn-small';
                lockedText(button, appT('missing.clearOne', 'Clear'));
                button.addEventListener('click', function () {
                    requestClear(group.location, group.count, group.user_work_total);
                });
                item.appendChild(button);
            }

            list.appendChild(item);
        });

        var extra = (summary.location_total || 0) - groups.length;
        if (extra > 0) {
            var more = document.createElement('li');
            more.className = 'missing-panel-item is-note';
            lockedText(
                more,
                appT('missing.moreLocations', 'and {count} more locations', { count: extra })
            );
            list.appendChild(more);
        }
    }

    function applySummary(summary) {
        var banner = $('#gallery-unreadable-banner');
        if (!banner) return;

        lockedText($('#gallery-unreadable-banner-title'), appT(
            'reconnect.banner.title',
            '{count} images can\'t be opened: their original files are missing.',
            { count: summary.total }
        ));
        lockedText($('#gallery-unreadable-banner-detail'), detailFor(summary));
        // An empty gallery shown before this count arrived said "no images yet"; let it say why.
        var emptyState = document.getElementById('gallery-empty-state');
        if (emptyState && typeof window._applyGalleryEmptyStateVariant === 'function') {
            window._applyGalleryEmptyStateVariant(emptyState);
        }

        var clearAll = $('#gallery-missing-clear-all');
        var clearable = summary.clearable_total || 0;
        if (clearAll) {
            clearAll.hidden = clearable <= 0;
            clearAll.disabled = state.clearing;
            lockedText($('#gallery-missing-clear-all-label'), state.clearing
                ? appT('missing.clearing', 'Clearing…')
                : appT('missing.clearAllCount', 'Clear {count} records', { count: clearable }));
        }

        var toggle = $('#gallery-missing-toggle-details');
        if (toggle) {
            toggle.hidden = !(summary.groups && summary.groups.length);
            toggle.setAttribute('aria-expanded', state.detailsOpen ? 'true' : 'false');
            lockedText($('#gallery-missing-toggle-details-label'), state.detailsOpen
                ? appT('missing.hideDetails', 'Hide folders')
                : appT('missing.showDetails', 'Show folders'));
        }

        var panel = $('#gallery-missing-panel');
        if (panel) {
            panel.hidden = !state.detailsOpen;
            if (state.detailsOpen) renderGroups(summary);
        }
    }

    // The banner sits above the Gallery toolbar and comes or goes on its own
    // (after the first load, a scan, a reconnect): keep the picture being read
    // where it is.
    function keepReaderInPlace(toggle) {
        if (window.Gallery && typeof window.Gallery.keepReaderInPlace === 'function') {
            window.Gallery.keepReaderInPlace(toggle);
        } else {
            toggle();
        }
    }

    function showBanner(summary) {
        var banner = $('#gallery-unreadable-banner');
        if (!banner) return;
        if (isDismissedThisSession()) return;
        keepReaderInPlace(function () {
            applySummary(summary);
            banner.hidden = false;
        });
    }

    function hideBanner() {
        var banner = $('#gallery-unreadable-banner');
        if (!banner) return;
        keepReaderInPlace(function () {
            banner.hidden = true;
            var panel = $('#gallery-missing-panel');
            if (panel) panel.hidden = true;
        });
        state.detailsOpen = false;
    }

    function emptySummary() {
        return {
            total: 0,
            clearable_total: 0,
            blocked_total: 0,
            user_work_total: 0,
            location_total: 0,
            groups: []
        };
    }

    async function apiGet(path) {
        var api = window.App && window.App.API;
        if (api && typeof api.get === 'function') return api.get(path);
        var response = await fetch(path);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
    }

    async function apiPost(path, body) {
        var api = window.App && window.App.API;
        if (api && typeof api.post === 'function') return api.post(path, body);
        var response = await fetch(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
    }

    async function fetchSummary(force) {
        var now = Date.now();
        if (!force && state.summary && (now - state.cachedAt) < CACHE_MS) {
            return state.summary;
        }
        // A forced read never joins one already running: that one may have been
        // asked before the gallery listing marked its missing rows, and says 0.
        if (!force && state.inFlight) return state.inFlight;

        var seq = ++state.requestSeq;
        var request = (async function () {
            try {
                var data = await apiGet('/api/images/missing-summary');
                var summary = data && typeof data.total === 'number' ? data : emptySummary();
                // Only the newest answer is kept, so a slow old one cannot
                // put a stale 0 back for the next 60 seconds.
                if (seq === state.requestSeq) {
                    state.summary = summary;
                    state.cachedCount = summary.total;
                    state.cachedAt = Date.now();
                }
                if (summary.returned > 0) onReturned(summary.returned);
                return summary;
            } catch (e) {
                // Soft-fail: never break the gallery because the audit failed.
                return state.summary || emptySummary();
            } finally {
                if (state.inFlight === request) state.inFlight = null;
            }
        })();
        state.inFlight = request;
        return request;
    }

    /** Pictures turned out to be away, or are back: what was counted before is old. */
    function tellPages() {
        window.dispatchEvent(new CustomEvent('library-files-changed'));
    }

    /** Files are at their place again: every page that shows pictures reads them anew. */
    function onReturned(count) {
        if (window.showToast) {
            window.showToast(appT('missing.returned', '{count} images are back: their files are where they were again.', { count: count }), 'success');
        }
        tellPages();
        if (typeof window._refreshScanDrivenViews === 'function') {
            window._refreshScanDrivenViews(true, { refreshGallery: true });
        }
    }

    /** Somebody comes back to the window, maybe after plugging the drive in. */
    function onLookedAt() {
        if (document.hidden || !(state.cachedCount > 0)) return;
        if (Date.now() - state.lookedAgainAt < LOOK_AGAIN_MS) return;
        state.lookedAgainAt = Date.now();
        refresh(true);
    }

    function galleryIsLoading() {
        var appState = window.App && window.App.AppState;
        return Boolean(appState && appState.isLoading);
    }

    function requestClear(location, count, workCount) {
        if (state.clearing) return;
        var title = appT(
            'missing.confirmTitle',
            'Clear {count} gallery records?',
            { count: count }
        );
        var body = workCount > 0
            ? appT(
                'missing.confirmBodyWithWork',
                'No file on disk is deleted or moved. But {count} of these records carry tags, ratings or collections you added, and those are not recoverable by re-scanning.',
                { count: workCount }
            )
            : appT(
                'missing.confirmBody',
                'No file on disk is deleted or moved. These records point at files that are not there, and re-scanning the folder brings them back if the files return.'
            );

        var ask = (window.App && window.App.showConfirm) || window.showConfirm;
        if (typeof ask !== 'function') {
            performClear(location);
            return;
        }
        ask(title, body, function () { performClear(location); });
    }

    async function performClear(location) {
        state.clearing = true;
        if (state.summary) applySummary(state.summary);
        try {
            var result = await apiPost('/api/images/missing/clear',
                location ? { location: location } : {});
            var removed = (result && result.removed) || 0;
            var status = result && result.status;
            if (window.showToast) {
                if (status === 'refused') {
                    window.showToast(appT(
                        'missing.refused',
                        'Left alone: the app can\'t read that location right now. If it\'s a removable drive, plug it in and the images come back by themselves.'
                    ), 'info');
                } else if (removed > 0) {
                    window.showToast(appT(
                        'missing.cleared',
                        'Cleared {count} records. No files were deleted.',
                        { count: removed }
                    ), 'success');
                } else {
                    window.showToast(appT('missing.clearedNone', 'Nothing to clear.'), 'info');
                }
            }
            if (removed > 0 && typeof window.loadImages === 'function') {
                window.loadImages(false, { keepPosition: true });
            }
        } catch (e) {
            if (window.showToast) {
                var reason = (window.formatUserError && window.formatUserError(e))
                    || (e && e.message)
                    || '';
                window.showToast(appT(
                    'missing.clearFailed',
                    'Could not clear those records: {reason}',
                    { reason: reason }
                ), 'error');
            }
        } finally {
            state.clearing = false;
            await refresh(true);
        }
    }

    async function refresh(force) {
        // Mid-load the rows are only partly marked, so the answer would be a
        // wrong count (or 0). The load asks again when it ends.
        if (!force && galleryIsLoading()) {
            state.deferred = true;
            return;
        }
        state.deferred = false;
        var mine = ++state.refreshSeq;
        var summary = await fetchSummary(force);
        if (mine !== state.refreshSeq) return;
        if ((summary.total || 0) > 0) {
            showBanner(summary);
        } else {
            hideBanner();
        }
        // The gallery count label explains a shown/total gap with this number
        // in its tooltip, and this poll resolves after the first load.
        if (typeof window.applyGalleryCountLabel === 'function') {
            window.applyGalleryCountLabel();
        }
    }

    function bind() {
        var cta = $('#gallery-unreadable-banner-cta');
        if (cta && !cta.dataset.bound) {
            cta.dataset.bound = '1';
            cta.addEventListener('click', function () {
                if (typeof window.openReconnectModal === 'function') {
                    window.openReconnectModal();
                } else {
                    var trigger = $('#btn-reconnect-missing');
                    if (trigger) trigger.click();
                }
            });
        }

        var dismiss = $('#gallery-unreadable-banner-dismiss');
        if (dismiss && !dismiss.dataset.bound) {
            dismiss.dataset.bound = '1';
            dismiss.addEventListener('click', function () {
                markDismissedForSession();
                hideBanner();
                if (window.showToast) {
                    window.showToast(appT('reconnect.banner.dismissed', 'Banner hidden. Reopen the gallery to see it again.'), 'info');
                }
            });
        }

        var clearAll = $('#gallery-missing-clear-all');
        if (clearAll && !clearAll.dataset.bound) {
            clearAll.dataset.bound = '1';
            clearAll.addEventListener('click', function () {
                var summary = state.summary;
                if (!summary) return;
                requestClear(null, summary.clearable_total || 0, clearableWork(summary));
            });
        }

        var toggle = $('#gallery-missing-toggle-details');
        if (toggle && !toggle.dataset.bound) {
            toggle.dataset.bound = '1';
            toggle.addEventListener('click', function () {
                state.detailsOpen = !state.detailsOpen;
                if (state.summary) applySummary(state.summary);
            });
        }

        document.addEventListener('languageChanged', function () {
            if (state.summary && (state.summary.total || 0) > 0) {
                applySummary(state.summary);
            }
        });
    }

    function init() {
        if (!$('#gallery-unreadable-banner')) return;
        bind();
        state.libraryId = (window.LibraryWorkspace && window.LibraryWorkspace.getCurrentLibraryId()) || null;
        window.addEventListener('library-workspace-changed', onLibraryChanged);
        window.addEventListener('focus', onLookedAt);
        document.addEventListener('visibilitychange', onLookedAt);
        // Initial check after first paint, with a small delay so we do not
        // contend with the first /api/images load.
        setTimeout(function () { refresh(false); }, 1500);
    }

    /** Another library: the old one's count says nothing here, and the load that follows asks again. */
    function onLibraryChanged(event) {
        var id = event && event.detail && event.detail.id;
        if (id === state.libraryId) return;
        state.libraryId = id;
        invalidate();
        state.inFlight = null;
        state.requestSeq += 1;
        state.refreshSeq += 1;
        state.deferred = true;
        hideBanner();
    }

    function invalidate() {
        state.cachedCount = null;
        state.summary = null;
        state.cachedAt = 0;
    }

    /**
     * The gallery listing just ended. It marks the rows it cannot find, so a
     * summary read before now can be 0 or short: when it skipped any, forget
     * that answer, count them at once (the empty card must not say "no images
     * yet" while the new summary is on its way) and read the summary again.
     */
    function afterGalleryLoad(info) {
        var skipped = Number(info && info.missingSkipped) || 0;
        if (skipped > 0) {
            invalidate();
            state.cachedCount = skipped;
            refresh(true);
            tellPages();
        } else if (state.deferred) {
            // The load is still flagged as running until its caller returns.
            queueMicrotask(function () { refresh(false); });
        }
    }

    /** Where Find Moved Files should look first: '' when the backend has no sensible folder. */
    async function suggestedSearchFolder() {
        var summary = await fetchSummary(false);
        return (summary && summary.suggested_search_folder) || '';
    }

    window.UnreadableBanner = {
        init: init,
        refresh: refresh,
        invalidate: invalidate,
        afterGalleryLoad: afterGalleryLoad,
        suggestedSearchFolder: suggestedSearchFolder,
        // Last known unreadable-row count (null = not checked yet). Read by
        // the gallery image-count label to explain shown/total mismatches.
        getLastCount: function () {
            return state.cachedCount;
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
