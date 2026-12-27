/**
 * The shared AI runtime, made visible.
 *
 * WD14 tagging, censor detection, similarity embedding, aesthetic scoring and
 * artist identification all take one lease from `ai_runtime_guard`, and the
 * Gallery's AI Tag job takes it from a spawned CHILD PROCESS. Two consequences
 * were invisible in the UI:
 *
 *   - `GET /api/system/ai-jobs` has published the live lease registry since
 *     v3.3.0 (label, tier, elapsed seconds, and the `stuck` flag the guard
 *     itself computes) and nothing read it, so "why is this slow" or "is
 *     something already running" had no answer on screen. The badge is that
 *     answer, and it shows only while something holds the runtime.
 *
 *   - A refused request comes back 409 with a structured `blocker`, and the
 *     frontend used only the raw sentence. That lost the one distinction that
 *     changes what the user should DO: a `process`-scope holder is the Gallery
 *     tag job in another process, cancelled from the Gallery's tagging bar,
 *     while a `thread`-scope holder is a job inside this server, which frees
 *     itself and is cancelled where it was started. `stale_lock_holder_gone` is
 *     neither - the owner is verifiably dead, so waiting is not advice and a
 *     restart is.
 *
 * Nothing here reports a capability or a queue position it cannot see: with no
 * blocker in the payload it says another job is running and names nobody.
 *
 * The server's names for its jobs ("clip-text-inference") are for the log; the
 * screen says what is being done. Upkeep of a moment (looking whether a model
 * file is intact, giving memory back) is not shown as work at all.
 */
(function () {
    'use strict';

    const ENDPOINT = '/api/system/ai-jobs';
    // Idle polling is slow because nothing is happening; while a lease is held
    // the elapsed counter is the point, so it ticks.
    const IDLE_POLL_MS = 6000;
    const BUSY_POLL_MS = 1500;

    // What a job is called on the screen, by how the server's name for it begins; the first line that fits counts.
    // backend/tests/test_names_for_the_screen.py: every job of the server has a line here.
    const NAMES = [
        ['model-health-', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['model-idle-release:', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['gpu-residency:', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['tagger-release:', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['csd-switch-device', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['siglip2-release', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['lucida-cleanup', 'aiBusy.jobUpkeep', 'Checking the models'],
        ['tagger-load:', 'aiBusy.jobTags', 'Tagging pictures'],
        ['wd14-tagger', 'aiBusy.jobTags', 'Tagging pictures'],
        ['cl-tagger', 'aiBusy.jobTags', 'Tagging pictures'],
        ['oppai-oracle', 'aiBusy.jobTags', 'Tagging pictures'],
        ['florence2', 'aiBusy.jobWords', 'Describing pictures'],
        ['toriigate', 'aiBusy.jobWords', 'Describing pictures'],
        ['smart-tag-tags', 'aiBusy.jobTags', 'Tagging pictures'],
        ['smart-tag', 'aiBusy.jobWords', 'Describing pictures'],
        ['aesthetic', 'aiBusy.jobScore', 'Scoring pictures'],
        ['anime-aesthetic', 'aiBusy.jobScore', 'Scoring pictures'],
        ['artist-', 'aiBusy.jobStyle', 'Recognizing the style'],
        ['csd', 'aiBusy.jobStyle', 'Recognizing the style'],
        ['censor-', 'aiBusy.jobCover', 'Finding what to cover'],
        ['nudenet-', 'aiBusy.jobCover', 'Finding what to cover'],
        ['sam3-', 'aiBusy.jobCover', 'Finding what to cover'],
        ['lucida-', 'aiBusy.jobCutout', 'Removing a background'],
        ['birefnet', 'aiBusy.jobCutout', 'Removing a background'],
        ['clip-text', 'aiBusy.jobSearch', 'Searching by words'],
        ['clip-similarity', 'aiBusy.jobLook', 'Looking at pictures for the search'],
        // Reading the words takes a moment in the middle of looking at the pictures: one name for both, or the sign flickers.
        ['siglip2', 'aiBusy.jobLook', 'Looking at pictures for the search'],
        ['ccip', 'aiBusy.jobCharacter', 'Finding the same character'],
    ];
    const UPKEEP = 'aiBusy.jobUpkeep';

    const STATE = {
        timer: null,
        inFlight: false,
        snapshot: null,
    };

    function t(key, fallback, params) {
        const translated = window.I18n?.t?.(key, params);
        if (translated && translated !== key) return translated;
        return window.I18n.format(fallback, params);
    }

    function seconds(value) {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0) return null;
        if (n < 90) return t('aiBusy.seconds', '{n}s', { n: Math.round(n) });
        return t('aiBusy.minutes', '{n}m', { n: Math.round(n / 60) });
    }

    const nameOf = (label) => NAMES.find(([start]) => String(label || '').startsWith(start));

    /** What the job does, never the server's own name for it. */
    function jobName(label) {
        const [, key, fallback] = nameOf(label) || ['', 'aiBusy.jobOther', 'An AI job'];
        return t(key, fallback, {});
    }

    /** The jobs somebody waits for. Upkeep counts only when it hangs. */
    const shown = (snapshot) => (Array.isArray(snapshot?.jobs) ? snapshot.jobs : [])
        .filter((job) => job.stuck === true || nameOf(job.label)?.[1] !== UPKEEP);

    function chip() {
        return document.getElementById('nav-ai-busy');
    }

    function render(snapshot) {
        const element = chip();
        if (!element) return;
        const jobs = shown(snapshot);
        if (jobs.length === 0) {
            element.hidden = true;
            element.classList.remove('is-stuck');
            return;
        }
        // The snapshot is longest-running first, which is also the job most
        // likely to be the one in the user's way.
        const lead = jobs[0];
        const elapsed = seconds(lead.elapsed_seconds);
        const percent = lead.total ? Math.floor((lead.done / lead.total) * 100) : null;
        // For a layout that names the job beside its sign.
        element.dataset.job = jobName(lead.label);
        element.dataset.percent = percent ?? '';
        element.dataset.run = jobs.find((job) => job.run)?.run || '';
        const label = document.getElementById('nav-ai-busy-label');
        const stuck = jobs.some((job) => job.stuck === true);
        if (label) {
            if (stuck) label.textContent = '!';
            else if (percent !== null) label.textContent = `${percent}%`;
            else if (elapsed) label.textContent = elapsed;
            else label.textContent = '';
        }

        const lines = jobs.map((job) => {
            const each = seconds(job.elapsed_seconds);
            if (job.total) return `${jobName(job.label)} · ${job.done.toLocaleString()} / ${job.total.toLocaleString()}`;
            return each
                ? t('aiBusy.tooltipJob', '{label} · {elapsed} so far', { label: jobName(job.label), elapsed: each })
                : jobName(job.label);
        });
        lines.unshift(t(
            'aiBusy.tooltipHead',
            'The AI is busy:',
            {}
        ));
        if (stuck) {
            lines.push(t(
                'aiBusy.tooltipStuck',
                'It has run so long that the app treats it as stuck. If nothing is progressing, restart the app.',
                {}
            ));
        }
        element.title = lines.join('\n');
        element.setAttribute('aria-label', lines.join(' '));
        element.classList.toggle('is-stuck', stuck);
        element.hidden = false;
    }

    function schedule() {
        if (STATE.timer) clearTimeout(STATE.timer);
        const active = Array.isArray(STATE.snapshot?.jobs) && STATE.snapshot.jobs.length > 0;
        STATE.timer = setTimeout(poll, active ? BUSY_POLL_MS : IDLE_POLL_MS);
    }

    async function poll() {
        if (STATE.inFlight) return;
        STATE.inFlight = true;
        try {
            const response = await fetch(ENDPOINT, { headers: { Accept: 'application/json' } });
            if (response.ok) {
                STATE.snapshot = await response.json();
                render(STATE.snapshot);
            }
        } catch (_error) {
            // A status badge must never become the reason something looks
            // broken; an unreachable snapshot just leaves the last state.
        } finally {
            STATE.inFlight = false;
            schedule();
        }
    }

    async function refresh() {
        if (STATE.timer) clearTimeout(STATE.timer);
        STATE.inFlight = false;
        await poll();
    }

    function showDetails() {
        const jobs = shown(STATE.snapshot);
        if (jobs.length === 0) {
            window.App?.showToast?.(t('aiBusy.toastIdle', 'No AI job is running.', {}), 'info');
            return;
        }
        const element = chip();
        window.App?.showToast?.(
            (element?.title || '').replace(/\n/g, ' '),
            jobs.some((job) => job.stuck === true) ? 'warning' : 'info',
            // Its window can be closed while it goes on: here is the way back to it.
            element?.dataset.run === 'smart-tag'
                ? { actionLabel: t('aiBusy.openRun', 'Show it', {}), onAction: () => window.SmartTag.open() }
                : undefined
        );
    }

    // ---- 409 refusals ---------------------------------------------------

    function isBusyError(error) {
        const data = error && typeof error === 'object' ? error.apiData : null;
        return !!(data && data.type === 'AiRuntimeBusyError');
    }

    /** One or two sentences: what the AI is busy with, then the only thing that is
     *  true about reaching it. */
    function explain(data) {
        const payload = data || {};
        const blocker = payload.blocker || null;
        const label = blocker?.label ? jobName(blocker.label) : null;
        const elapsed = seconds(blocker?.elapsed_seconds);

        if (payload.reason === 'stale_lock_holder_gone') {
            return label
                ? t(
                    'aiBusy.staleNamed',
                    'The AI is still locked by a job that has already ended ({label}). Restart the app to free it.',
                    { label }
                )
                : t(
                    'aiBusy.stale',
                    'The AI is still locked by a job that has already ended. Restart the app to free it.',
                    {}
                );
        }

        if (!label) {
            return t(
                'aiBusy.busyUnnamed',
                'Another AI job is running. Only one can run at a time, so try again when it is done.',
                {}
            );
        }

        const fact = elapsed
            ? t('aiBusy.busyFact', 'The AI is busy: {label} ({elapsed} so far).', { label, elapsed })
            : t('aiBusy.busyFactNoTime', 'The AI is busy: {label}.', { label });

        const remedy = blocker.scope === 'process'
            ? t(
                'aiBusy.busyProcess',
                'Stop it from the tagging bar in the Gallery, or wait for it.',
                {}
            )
            : t(
                'aiBusy.busyThread',
                'Wait until it finishes, or cancel it where you started it.',
                {}
            );
        return `${fact} ${remedy}`;
    }

    function init() {
        const element = chip();
        element?.addEventListener('click', showDetails);
        // A refusal is fresher evidence than any poll, so read the registry
        // again the moment one arrives instead of leaving a stale idle badge.
        document.addEventListener('ai-runtime-busy', () => { refresh(); });
        document.addEventListener('languageChanged', () => {
            if (STATE.snapshot) render(STATE.snapshot);
        });
        poll();
    }

    window.AiBusy = { refresh, explain, isBusyError, showDetails };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
