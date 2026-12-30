/**
 * After an update, say once what changed: the running version's summary from
 * its release notes (GET /api/updates/whats-new), in the UI language, with a
 * link to the full notes. A fresh install says nothing. Each window remembers
 * the version it has shown, so a reload does not show it again. An update that
 * could not be installed is told the same way, once, with its reason.
 */
(function () {
    'use strict';

    const SEEN_KEY = 'sd-whats-new-seen-version';
    const FAILED_SEEN_KEY = 'sd-update-failure-seen';
    const WHY = {
        file_locked: ['update.whyLocked', '{file} is in use by another program, often a virus scanner'],
        disk_full: ['update.whyDiskFull', 'the disk is full'],
        still_running: ['update.whyStillRunning', 'the program did not close in time'],
        interrupted: ['update.whyInterrupted', 'the update was cut off half way'],
        other: ['update.whyOther', 'the reason is written in the folder update/logs'],
    };
    // Automated browsers (browser tests) never get the notice unless a test asks
    // for it: every test starts with empty storage and a persistent toast would
    // sit over the controls the test drives.
    const AUTOMATION_OPT_IN_KEY = 'sd-whats-new-in-automation';
    const DELAY_MS = 2500;
    const SHOW_MS = 15000;

    function t(key, fallback, params) {
        const value = window.I18n?.t?.(key, params);
        if (value && value !== key) return value;
        return typeof window.I18n?.format === 'function' ? window.I18n.format(fallback, params) : fallback;
    }

    function readSeen(key) {
        try {
            return localStorage.getItem(key);
        } catch (_error) {
            return null;
        }
    }

    function writeSeen(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (_error) {
            // Private window or blocked storage: the notice may show again, nothing breaks.
        }
    }

    function automatedWithoutOptIn() {
        if (!navigator.webdriver) return false;
        try {
            return localStorage.getItem(AUTOMATION_OPT_IN_KEY) !== '1';
        } catch (_error) {
            return true;
        }
    }

    async function tryAgain() {
        try {
            const status = await window.refreshUpdateStatus({ force: true });
            if (status?.has_update) await window.applyAppUpdate(status);
        } catch (_error) {
            // Both have said on the page what went wrong.
        }
    }

    /** The old version runs again and nothing on the page looks different: say what happened. */
    function tellFailure(failed, downloadUrl) {
        if (readSeen(FAILED_SEEN_KEY) === String(failed.at)) return;
        writeSeen(FAILED_SEEN_KEY, String(failed.at));
        const [whyKey, whyText] = WHY[failed.reason] || WHY.other;
        const why = t(whyKey, whyText, { file: failed.file || t('update.aFile', 'a file') });
        const params = { version: failed.version, why };
        const text = failed.is_restored
            ? t('update.failedBack', 'Version {version} could not be installed: {why}. The version you had is back and works as before.', params)
            : t('update.failedHalf', 'Version {version} could not be installed: {why}. Some of the old files could not be put back either. Download the full package and unpack it over this folder; your library stays as it is.', params);
        window.showToast(text, 'error', {
            persistent: true,
            actionLabel: failed.is_restored ? t('update.tryAgain', 'Try again') : t('update.openDownload', 'Open the download page'),
            onAction: failed.is_restored
                ? () => { void tryAgain(); }
                : () => window.open(downloadUrl, '_blank', 'noopener'),
        });
    }

    async function check() {
        if (automatedWithoutOptIn()) return;
        let state = null;
        try {
            const response = await fetch('/api/updates/whats-new', { headers: { Accept: 'application/json' } });
            state = response.ok ? await response.json() : null;
        } catch (_error) {
            state = null;
        }
        if (!state?.version) return;
        if (state.failed_update) tellFailure(state.failed_update, state.notes_url.replace(/\/tag\/.*$/, '/latest'));
        const seen = readSeen(SEEN_KEY);
        writeSeen(SEEN_KEY, state.version);
        if (seen === state.version || !state.available) return;
        // A version this window saw before, or the backend saw an older run.
        if (!seen && !state.updated) return;
        const chinese = String(window.I18n?.currentLang || '').startsWith('zh');
        const summary = chinese
            ? (state.summary_zh || state.summary_en)
            : (state.summary_en || state.summary_zh);
        if (!summary || typeof window.showToast !== 'function') return;
        window.showToast(
            t('whatsNew.toast', 'Updated to {version}. {summary}', { version: state.version, summary }),
            'info',
            {
                // Long enough to read, then out of the way: it sits over the
                // top-right of banners, so it must not stay there.
                duration: SHOW_MS,
                actionLabel: t('whatsNew.fullNotes', 'Full notes'),
                onAction: () => window.open(state.notes_url, '_blank', 'noopener'),
            },
        );
    }

    function start() {
        setTimeout(check, DELAY_MS);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
