/**
 * smart-tag/progress-ui.js — smart-tag.js decomposition.
 * Extracted VERBATIM from frontend/js/smart-tag.js pre-split lines
 * 175-199 + 730-896: setProgressUI/showProgress (bar + run/cancel button
 * state), stopProgressPolling, resumeActiveSmartTagJob (reload-resume on
 * modal open), startProgressPolling, pollProgressOnce (v3.4.1 AI-queue
 * rendering + 3-strike transient-failure retry) and renderSnapshot
 * (two-phase percent math). Classic script: cross-file callees
 * (smartTagT, getJson, onJobFinished) resolve at event time after the
 * whole family has executed; family renames applied.
 */
'use strict';
    function setProgressUI({ percent, text, preview }) {
        const fill = smartTag$('#smart-tag-progress-fill');
        const txt = smartTag$('#smart-tag-progress-text');
        const prev = smartTag$('#smart-tag-progress-preview');
        if (fill && Number.isFinite(percent)) {
            fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
        }
        if (txt && typeof text === 'string') txt.textContent = text;
        if (prev && typeof preview === 'string') prev.textContent = preview;
    }

    // The finish notice sits in the pinned action bar, beside Run, so it is
    // where the user is looking; the toast alone vanished and the form
    // looked unchanged.
    const SMART_TAG_DONE_TITLES = Object.freeze({
        completed: ['smartTag.doneTitle', 'Smart Tag finished'],
        warning: ['smartTag.doneTitleWarning', 'Smart Tag finished with warnings'],
        cancelled: ['smartTag.doneTitleCancelled', 'Smart Tag was stopped'],
        failed: ['smartTag.doneTitleFailed', 'Smart Tag failed'],
    });

    // One "Cancel" beside "Stop" left open which of them ends the run.
    const SMART_TAG_CLOSE_LABELS = Object.freeze({
        idle: ['smartTag.cancel', 'Cancel'],
        running: ['smartTag.closeKeepsRunning', 'Close (the run goes on)'],
        done: ['common.close', 'Close'],
    });

    function labelSmartTagClose(state) {
        const button = smartTag$('#btn-smart-tag-cancel-modal');
        if (!button) return;
        const [key, fallback] = SMART_TAG_CLOSE_LABELS[state];
        button.setAttribute('data-i18n', key);
        button.textContent = smartTagT(key, fallback);
    }

    const isSmartTagProgressShown = () => smartTag$('#smart-tag-progress')?.hidden === false;

    // The notice has two parts: what the last run did, and the choice between
    // your texts and the new ones (own-texts.js), which stays.
    function hideSmartTagDone() {
        ['#smart-tag-done-title', '#smart-tag-done-counts'].forEach((part) => { smartTag$(part).hidden = true; });
        delete smartTag$('#smart-tag-done').dataset.status;
        renderSmartTagTexts();
        labelSmartTagClose('idle');
    }

    function showSmartTagDone(snap) {
        const done = smartTag$('#smart-tag-done');
        const title = smartTag$('#smart-tag-done-title');
        const counts = smartTag$('#smart-tag-done-counts');
        if (!done || !title || !counts) return;
        const status = snap.status || 'completed';
        const failed = snap.failed || 0;
        const tone = status === 'completed' && failed > 0 ? 'warning' : status;
        const [titleKey, titleFallback] = SMART_TAG_DONE_TITLES[tone] || SMART_TAG_DONE_TITLES.completed;
        const values = { tagged: snap.succeeded || 0, skipped: snap.skipped || 0, failed };
        done.dataset.status = tone;
        title.textContent = smartTagT(titleKey, titleFallback);
        counts.textContent = I18n.format(
            smartTagT('smartTag.doneCounts', '{tagged} done · {skipped} skipped · {failed} failed'),
            values,
        ) + smartTagDescriptionNote(snap);
        title.hidden = false;
        counts.hidden = false;
        done.hidden = false;
        labelSmartTagClose('done');
    }

    // Descriptions the run was asked for and did not write, or not in full.
    function smartTagDescriptionNote(snap) {
        const args = snap?.message_args || {};
        const missing = args.caption_unavailable
            ? smartTagT('smartTag.msg.undescribedAll', 'No descriptions were written')
            : args.undescribed > 0
                ? I18n.format(smartTagT('smartTag.msg.undescribed', '{count} images got no description'), { count: args.undescribed })
                : '';
        const shortened = args.shortened > 0
            ? I18n.format(smartTagT('smartTag.msg.shortened', '{count} descriptions stop at the last whole sentence (token limit reached)'), { count: args.shortened })
            : '';
        return [missing && window.I18n.joinLabel(missing, window.pickUiLanguageHalf(args.undescribed_reason || '')), shortened]
            .filter(Boolean)
            .map((note) => ` · ${note}`)
            .join('');
    }

    function showProgress(show) {
        const wrap = smartTag$('#smart-tag-progress');
        if (wrap) wrap.hidden = !show;
        if (show) hideSmartTagDone();
        else renderSmartTagTexts();
        labelSmartTagClose(show ? 'running' : 'idle');
        if (!show) smartTagPace = null;
        // The run has its pictures: another choice would change nothing now.
        smartTag$('#smart-tag-summary').hidden = show;
        const runBtn = smartTag$('#btn-smart-tag-run');
        const cancelBtn = smartTag$('#btn-smart-tag-cancel-job');
        if (runBtn) runBtn.disabled = show;
        if (cancelBtn) {
            cancelBtn.hidden = !show;
            // Reset the disabled state so a fresh job can be cancelled
            // even if a previous cancel left the button disabled.
            if (show) cancelBtn.disabled = false;
        }
    }

    // Counts the times the page began or ended listening to a run: an answer
    // to a question from before that is nobody's any more.
    let smartTagWatch = 0;
    let smartTagAskedIn = null;

    function stopProgressPolling() {
        smartTagWatch += 1;
        if (progressTimer) {
            clearInterval(progressTimer);
            progressTimer = null;
        }
    }

    /**
     * Probe the backend once for an in-flight Smart Tag job and, if one is
     * active, rebuild the progress UI (bar + cancel button) and resume the
     * poll loop. Used on modal open so a page reload doesn't strand a
     * running job with no visible progress and no way to cancel it.
     */
    async function resumeActiveSmartTagJob() {
        if (await resumeOwnSmartTagRun()) return;
        try {
            // Another page's run: shown here, and stopped only while it runs.
            const snap = await getJson('/api/smart-tag/progress');
            if (progressTimer) return;
            if (isSmartTagLive(snap)) activeJobId = snap.job_id || null;
            watchSmartTagRun(snap);
        } catch (_err) {
            // idle / 404 / unreachable backend — nothing to resume.
        }
    }

    let smartTagResuming = null;

    /**
     * The run this page started, found again after a reload or after the
     * server could not be reached: watched while it goes on, its texts taken
     * over when it has ended meanwhile. Answers whether it goes on.
     */
    function resumeOwnSmartTagRun() {
        smartTagResuming = smartTagResuming || findOwnSmartTagRun().finally(() => { smartTagResuming = null; });
        return smartTagResuming;
    }

    async function findOwnSmartTagRun() {
        const own = readOwnSmartTagRun();
        if (progressTimer || !(own.jobId || own.queueId)) return Boolean(progressTimer);
        try {
            const snap = await getJson(smartTagProgressUrl(own));
            if (progressTimer) return true;
            followSmartTagRun(own);
            if (watchSmartTagRun(snap)) return true;
            if (isSmartTagRunLost(snap)) dropLostSmartTagRun();
            else await onJobFinished(snap);
        } catch (_err) {
            // The server cannot be reached: the run stays ours, asked for again later.
        }
        return false;
    }

    // The server knows its runs only until it is started again.
    const isSmartTagRunLost = (snap) => !snap?.job_id || snap.found === false || ['idle', 'unknown'].includes(snap.status);

    function dropLostSmartTagRun() {
        const isOurs = Boolean(smartTagRun);
        forgetSmartTagRun();
        showProgress(false);
        if (!isOurs) return;
        window.showToast?.(smartTagT('smartTag.runLost',
            'This Smart Tag run is no longer known; the program was probably started again. What it had finished for library pictures is saved. Run it once more for the rest.'), 'warning', { duration: 12000 });
    }

    const isSmartTagLive = (snap) => snap?.active === true || snap?.status === 'queued' || snap?.status === 'running';

    const smartTagProgressUrl = ({ jobId, queueId }) => (jobId
        ? `/api/smart-tag/progress?job_id=${encodeURIComponent(jobId)}`
        : queueId
            ? `/api/smart-tag/progress?queue_id=${encodeURIComponent(queueId)}`
            : '/api/smart-tag/progress');

    // Our place in the AI queue while the run still waits there. Without a
    // place of our own the first one is shown.
    function smartTagQueuePlace(snap) {
        if (snap?.active === true || activeJobId) return null;
        const queued = snap?.pipeline_queue?.queued || [];
        return (activeQueueId ? queued.find((entry) => entry.queue_id === activeQueueId) : queued[0]) || null;
    }

    function renderSmartTagQueued(position) {
        setProgressUI({
            percent: 0,
            text: I18n.format(smartTagT('aiQueue.queuedProgress', 'Queued #{position}, waiting for the current AI job to finish'), {
                position: String(position || 1),
            }),
            preview: '',
        });
    }

    // Show a run that waits or works and go on listening to it.
    function watchSmartTagRun(snap) {
        const place = smartTagQueuePlace(snap);
        if (!place && !isSmartTagLive(snap)) return false;
        showProgress(true);
        if (place) {
            pipelineQueuedSince = Date.now();
            renderSmartTagQueued(place.position);
        } else {
            renderSnapshot(snap);
        }
        startProgressPolling();
        return true;
    }

    function startProgressPolling() {
        stopProgressPolling();
        pollFailureCount = 0;
        progressTimer = setInterval(pollProgressOnce, 1000);
    }

    // An answer can take longer than the second between two questions: one
    // question at a time, so a run is never finished twice.
    async function pollProgressOnce() {
        const watch = smartTagWatch;
        if (smartTagAskedIn === watch) return;
        smartTagAskedIn = watch;
        try {
            const snap = await getJson(smartTagProgressUrl({ jobId: activeJobId, queueId: activeQueueId }));
            if (watch !== smartTagWatch) return;
            pollFailureCount = 0;
            // v3.4.1 AI job queue: no live Smart Tag job yet, but ours is
            // still waiting in the unified pipeline queue — render the
            // queued state and keep polling.
            const place = smartTagQueuePlace(snap);
            if (place) {
                renderSmartTagQueued(place.position);
                return;
            }
            // The queued run has begun: from now on it has a job id.
            if (smartTagRun && !smartTagRun.jobId && snap.job_id) followSmartTagRun({ ...smartTagRun, jobId: snap.job_id });
            const isLive = isSmartTagLive(snap);
            if (isLive) pipelineQueuedSince = 0;
            renderSnapshot(snap);
            if (!isLive) {
                // Queued entry left the queue without going live: surface a
                // failed queued start (recorded per kind by the backend).
                const startError = snap?.pipeline_queue?.last_start_error;
                const startErrorAt = startError ? Date.parse(startError.at || '') : NaN;
                if (pipelineQueuedSince && startError && Number.isFinite(startErrorAt)
                    && startErrorAt >= (pipelineQueuedSince - 2000)) {
                    pipelineQueuedSince = 0;
                    stopProgressPolling();
                    forgetSmartTagRun();
                    showProgress(false);
                    if (typeof window.showToast === 'function') {
                        window.showToast(
                            I18n.format(smartTagT('aiQueue.startFailed', 'Queued job failed to start: {error}'), {
                                error: String(startError.error || ''),
                            }),
                            'error'
                        );
                    }
                    return;
                }
                pipelineQueuedSince = 0;
                stopProgressPolling();
                if (isSmartTagRunLost(snap)) dropLostSmartTagRun();
                else await onJobFinished(snap);
            }
        } catch (err) {
            // A transient fetch failure (server busy, network blip) must not
            // kill the poll loop — the backend job keeps running either way.
            // Mirror the scan poller: retry, and only stop + surface an error
            // after 3 consecutive failures. The run stays ours: opening the
            // window again finds it.
            if (watch !== smartTagWatch) return;
            pollFailureCount += 1;
            if (pollFailureCount < 3) return;
            pollFailureCount = 0;
            stopProgressPolling();
            showProgress(false);
            const msg = err?.message || String(err);
            if (typeof window.showToast === 'function') {
                window.showToast(
                    window.I18n.joinLabel(smartTagT('smartTag.progressCheckFailed', 'Smart Tag progress check failed'), msg),
                    'error'
                );
            }
        } finally {
            if (smartTagAskedIn === watch) smartTagAskedIn = null;
        }
    }

    // The backend still sends an English `message` for API compatibility; the UI
    // builds its own sentence from message_key + message_args + the counters so
    // it follows the language. An unknown key falls back to a generic localized
    // line. Raw provider errors (`detail`) are shown as received.
    function smartTagStatusText(snap) {
        const text = smartTagKeyText(snap);
        if (!text || !snap.message_args || snap.message_args.device_note !== 'cpu_fallback') return text;
        return `${text} ${smartTagT('smartTag.msg.cpuFallback', 'The caption model ran on the CPU because no usable NVIDIA GPU (CUDA) was found, so captions are slower.')}`;
    }

    function smartTagKeyText(snap) {
        const key = snap && snap.message_key;
        if (!key) return '';
        const args = snap.message_args || {};
        const fill = (i18nKey, fallback, values = {}) => I18n.format(smartTagT(i18nKey, fallback), values);
        const withDetail = (text, detail) => (detail ? window.I18n.joinLabel(text, window.pickUiLanguageHalf(detail)) : text);
        const ok = snap.succeeded || 0;
        const failed = snap.failed || 0;
        const skipped = snap.skipped || 0;
        const countsText = () => {
            let text = fill('smartTag.msg.counts', 'Succeeded: {ok}, failed: {failed}', { ok, failed });
            if (skipped > 0) {
                text += fill('smartTag.msg.countsSkipped', ', skipped (already tagged): {skipped}', { skipped });
            }
            return text;
        };
        switch (key) {
            case 'cancel_requested': return smartTagT('smartTag.cancelRequested', 'Smart Tag cancellation requested');
            case 'smart_tagging_vlm': return fill('smartTag.msg.workingVlm', 'Smart Tag is working on {total} images (VLM workers: {workers})...', { total: snap.total || 0, workers: args.workers || 1 });
            case 'smart_tagging': return fill('smartTag.msg.working', 'Smart Tag is working on {total} images...', { total: snap.total || 0 });
            case 'tagging_batch': return fill('smartTag.msg.taggingBatch', 'Tagging a batch of {count} images...', { count: args.count || 0 });
            case 'phase1': return fill('smartTag.msg.phase1', 'Phase 1 of 2: booru tags ({total} images)...', { total: snap.total || 0 });
            case 'phase1_progress': return fill('smartTag.msg.phase1Progress', 'Phase 1 of 2: tagged {done}/{total}', { done: args.done || 0, total: args.total || 0 });
            case 'phase2': return fill('smartTag.msg.phase2', 'Phase 2 of 2: captioning {count} images with {captioner}...', { count: args.count || 0, captioner: args.captioner || '' });
            case 'describing': return fill('smartTag.msg.describing', 'Describing {count} images with {captioner}...', { count: args.count || 0, captioner: args.captioner || '' });
            case 'captioner_not_started': return withDetail(fill('smartTag.msg.captionerNotStarted', '{captioner} could not start, so no description was written', { captioner: args.captioner || '' }), args.detail);
            case 'cancelled': return smartTagT('smartTag.msg.cancelled', 'Cancelled.');
            case 'booru_saved_caption_failed': return withDetail(fill('smartTag.msg.booruSavedCaptionFailed', 'Booru tags were saved, but the {captioner} caption phase could not start', { captioner: args.captioner || '' }), args.detail);
            case 'resolving': return smartTagT('smartTag.msg.resolving', 'Resolving images...');
            case 'no_images': return smartTagT('smartTag.msg.noImages', 'No matching images found.');
            case 'taggers_sequential': return smartTagT('smartTag.msg.taggersSequential', 'The local booru taggers will run one at a time...');
            case 'loading_tagger': return smartTagT('smartTag.msg.loadingTagger', 'Loading the local booru tagger...');
            case 'captioner_after_booru': return fill('smartTag.msg.captionerAfterBooru', '{captioner} will load after the booru tagging phase...', { captioner: args.captioner || '' });
            case 'loading_vlm': return smartTagT('smartTag.msg.loadingVlm', 'Loading the VLM provider...');
            case 'loading_tagger_n': return fill('smartTag.msg.loadingTaggerN', 'Loading tagger {index}/{count}: {model}...', { index: args.index || 1, count: args.count || 1, model: args.model || '' });
            case 'tagging_model': return fill('smartTag.msg.taggingModel', 'Tagging ({model}) {done}/{total}', { model: args.model || '', done: args.done || 0, total: args.total || 0 });
            case 'consensus_vlm': return smartTagT('smartTag.msg.consensusVlm', 'Running consensus and VLM...');
            case 'consensus': return smartTagT('smartTag.msg.consensus', 'Running consensus...');
            case 'captioning_progress': return smartTagT('smartTag.stageVlm', 'Writing descriptions');
            case 'processing_progress': return smartTagT('smartTag.msg.processing', 'Processing');
            case 'vram_refresh': return smartTagT('smartTag.msg.vramRefresh', 'Video memory was nearly full. It was cleared, and the work goes on.');
            case 'memory_critical': return fill('smartTag.msg.memoryCritical', 'Memory pressure is high. Pausing briefly and reducing the batch to {chunk}.', { chunk: args.chunk || 1 });
            case 'ram_high': return fill('smartTag.msg.ramHigh', 'High RAM usage. Reducing the batch to {chunk}.', { chunk: args.chunk || 1 });
            case 'loading_captioner': return fill('smartTag.msg.loadingCaptioner', 'Loading the {captioner} natural-language model...', { captioner: args.captioner || '' });
            case 'done': return smartTagT('smartTag.msg.done', 'Done.') + ' ' + countsText();
            case 'done_warning': return smartTagT('smartTag.msg.doneWarning', 'Completed with warnings.') + ' ' + countsText()
                + (args.degraded ? ' ' + smartTagT('smartTag.msg.degraded', 'Some of the selected tagger models could not be loaded.') : '')
                + smartTagDescriptionNote(snap);
            case 'failed_all': return withDetail(fill('smartTag.msg.failedAll', 'Smart Tag failed for all {count} images', { count: failed }), args.detail);
            case 'failed_caption_profile': return withDetail(fill('smartTag.msg.failedCaptionProfile', 'Caption profile {profile} failed for all {count} images', { profile: args.profile || '', count: failed }), args.detail);
            case 'failed': return withDetail(smartTagT('smartTag.msg.failed', 'Smart Tag failed'), args.detail);
            case 'cpu_memory_short': return fill('smartTag.msg.stoppedBecause', 'Smart Tag stopped: {reason}', { reason: typeof taggerCpuMemoryShortText === 'function' ? taggerCpuMemoryShortText(args, snap.message) : (snap.message || '') });
            case 'queued_unknown': return smartTagT('smartTag.msg.queuedUnknown', 'This queued Smart Tag run is no longer known (the program restarted or its result was dropped).');
            case 'queued_start_failed': return fill('aiQueue.startFailed', 'Queued job failed to start: {error}', { error: args.detail || '' });
            default: return smartTagT('smartTag.msg.generic', 'Smart Tag is working...');
        }
    }

    // What the run does now says more than "0 of 3": loading a model takes a
    // minute in which no picture is finished.
    const SMART_TAG_DOING_KEYS = Object.freeze(new Set([
        'resolving', 'loading_tagger', 'loading_tagger_n', 'loading_captioner', 'loading_vlm',
        'phase2', 'describing', 'vram_refresh', 'memory_critical', 'ram_high', 'cancel_requested',
    ]));

    // Since when this page counts the pictures of the present stage. It starts
    // with the first finished one: before that a model is being loaded.
    let smartTagPace = null;

    function smartTagClock(seconds) {
        const whole = Math.max(0, Math.round(seconds));
        const pad = (value) => String(value).padStart(2, '0');
        const hours = Math.floor(whole / 3600);
        const minutes = Math.floor(whole / 60) % 60;
        return hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
    }

    const smartTagDescribes = (snap) => snap.settings?.enable_vlm === true && snap.settings.natural_language_mode !== 'off';

    // How much longer, from the pictures finished so far; '' while that would
    // be a guess. Pictures left out because they have tags took no time.
    function smartTagTimeLeft(snap, now) {
        const pictures = smartTagPace.last - smartTagPace.first;
        const measured = smartTagPace.until - smartTagPace.since;
        const left = (snap.total || 0) - (snap.processed || 0);
        // Less than two seconds of work says nothing about the rest, and the
        // descriptions that follow the tags take much longer than these.
        if (measured < 2 || left <= 0 || (snap.stage === 'tagging' && smartTagDescribes(snap))) return '';
        const perPicture = measured / pictures;
        // A picture that takes longer than the others does not shorten them.
        const seconds = perPicture * (left - Math.min(1, (now - smartTagPace.until) / perPicture));
        return seconds < 1 ? '' : I18n.format(smartTagT('smartTag.remaining', 'about {time} to go'), { time: smartTagClock(seconds) });
    }

    function smartTagTimeText(snap, now = Date.now() / 1000) {
        if (!Number.isFinite(snap.started_at)) return '';
        const done = Math.max(0, (snap.processed || 0) - (snap.skipped || 0));
        if (!done) smartTagPace = null;
        else if (smartTagPace?.stage !== snap.stage || done < smartTagPace.last) {
            smartTagPace = { stage: snap.stage, first: done, last: done, since: now, until: now };
        } else if (done > smartTagPace.last) {
            smartTagPace = { ...smartTagPace, last: done, until: now };
        }
        const elapsed = I18n.format(smartTagT('smartTag.elapsed', '{time} so far'), {
            time: smartTagClock(now - snap.started_at),
        });
        const remaining = smartTagPace ? smartTagTimeLeft(snap, now) : '';
        return ` · ${elapsed}${remaining && ` · ${remaining}`}`;
    }

    function renderSnapshot(snap) {
        if (!snap) return;
        const total = snap.total || 0;
        const processed = snap.processed || 0;
        const status = snap.status || 'idle';
        const stage = snap.stage || '';

        // v3.2.2: prefer phase_completion (0-1 within current phase) over raw
        // processed/total so a multi-tagger + VLM run shows a single smooth bar
        // instead of jumping back to 0% between phases.
        const phaseCompletion = typeof snap.phase_completion === 'number' ? snap.phase_completion : null;
        let percent;
        if (phaseCompletion != null) {
            const settings = snap.settings || {};
            const hasVlm = smartTagDescribes(snap);
            const hasTagging = (settings.taggers && settings.taggers.length > 0)
                || settings.enable_wd14 === true;
            const bothPhases = hasTagging && hasVlm;
            if (!bothPhases) {
                percent = Math.max(0, Math.min(1, phaseCompletion)) * 100;
            } else if (stage === 'tagging' || stage === 'consensus') {
                percent = Math.max(0, Math.min(1, phaseCompletion)) * 50;
            } else if (stage === 'vlm') {
                percent = 50 + Math.max(0, Math.min(1, phaseCompletion)) * 50;
            } else {
                percent = total > 0 ? (processed / total) * 100 : 0;
            }
        } else {
            percent = total > 0 ? (processed / total) * 100 : 0;
        }

        const keyedText = smartTagStatusText(snap);
        const counts = I18n.format(smartTagT('smartTag.msg.progressCounts', 'succeeded {ok}, failed {failed}'), {
            ok: String(snap.succeeded || 0),
            failed: String(snap.failed || 0),
        });
        let text = keyedText || snap.message || status;
        if (total > 0 && !(keyedText && SMART_TAG_DOING_KEYS.has(snap.message_key))) {
            let stagePrefix = '';
            if (stage === 'tagging') {
                stagePrefix = smartTagT('smartTag.stageTagging', 'Tagging');
            } else if (stage === 'vlm') {
                stagePrefix = smartTagT('smartTag.stageVlm', 'Writing descriptions');
            }
            if (stagePrefix) {
                text = `${stagePrefix} ${processed}/${total} — ${counts}`;
            } else {
                text = `${keyedText || snap.message || status} — ${processed}/${total} (${counts})`;
            }
        }
        setProgressUI({
            percent,
            text: text + smartTagTimeText(snap),
            preview: snap.last_caption_preview || '',
        });
    }

