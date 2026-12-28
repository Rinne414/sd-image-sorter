/**
 * smart-tag/run.js — smart-tag.js decomposition.
 * Extracted VERBATIM from frontend/js/smart-tag.js pre-split lines
 * 897-1098: applyPathCaptions (hosts the `/api/smart-tag/results`
 * literal pinned by backend/tests/test_frontend_contract.py; answers which
 * pictures had a text the run took the place of, see own-texts.js; runs.js
 * says which training set they go into),
 * onJobFinished (toasts + Dataset Maker caption reseed/refresh),
 * runSmartTag (empty-source guard, pick-one-mode guard,
 * destructive-replace confirm, pipeline-queued branch) and
 * cancelSmartTag (404-already-finished swallow). Classic script;
 * family renames applied.
 */
'use strict';
    function replaceSmartTagChannel(_existing, incoming, _separator) {
        return incoming;
    }

    function appendSmartTagChannel(existing, incoming, separator) {
        if (!existing || existing === incoming) return incoming;
        return `${existing}${separator}${incoming}`;
    }

    function nextSmartTagChannel(pendingEdits, shown, id, incoming, separator, mergeChannel) {
        const normalized = String(incoming || '').trim();
        if (!normalized) return null;
        const existing = smartTagText(pendingEdits.has(id) ? pendingEdits.get(id) : shown);
        const next = mergeChannel(existing, normalized, separator);
        return next === existing ? null : next;
    }

    // Everything a run wrote for pictures of a folder.
    async function readRunTexts(jobId) {
        const texts = [];
        while (true) {
            const page = await getJson(`/api/smart-tag/results?job_id=${encodeURIComponent(jobId)}&offset=${texts.length}&limit=1000`);
            if (!Array.isArray(page.results)) {
                throw new TypeError(`Smart Tag results for job "${jobId}" must contain a results array.`);
            }
            page.results.forEach((item, index) => {
                if (
                    !item
                    || typeof item.path !== 'string'
                    || typeof item.booru_text !== 'string'
                    || typeof item.nl_text !== 'string'
                ) {
                    throw new TypeError(
                        `Smart Tag result ${texts.length + index} for job "${jobId}" must contain path, booru_text, and nl_text strings.`
                    );
                }
            });
            texts.push(...page.results);
            if (!page.has_more || !page.results.length) return texts;
        }
    }

    // Puts them into the open training set in one go, so that nobody can open
    // another set in between.
    function applyPathCaptions(texts, mergeStrategy) {
        const dm = window.DatasetMaker;
        if (!dm?.localItemPaths || !dm?.captionEdits || !dm?.nlEdits) return [];
        const mergeChannel = mergeStrategy === 'replace'
            ? replaceSmartTagChannel
            : mergeStrategy === 'append'
                ? appendSmartTagChannel
                : null;
        if (!mergeChannel) {
            throw new TypeError(
                `Unsupported Smart Tag merge strategy "${mergeStrategy}". Expected "replace" or "append".`
            );
        }
        const idByPath = new Map();
        for (const [id, path] of dm.localItemPaths.entries()) {
            idByPath.set(String(path), Number(id));
        }
        // What is being typed at this moment is one of your texts too.
        dm._flushPendingDatasetEdits?.();
        const appliedIds = new Set();
        const pendingBooruEdits = new Map();
        const pendingNlEdits = new Map();
        for (const item of texts) {
            const id = idByPath.get(item.path);
            if (id === undefined) continue;
            // Typed, saved as a version or written before: what the page shows.
            const shown = smartTagShown(dm, id);
            // `caption` is the legacy combined field. Writing it into the
            // Booru editor would duplicate NL prose when both modes run.
            const nextBooru = nextSmartTagChannel(
                pendingBooruEdits,
                shown.booru,
                id,
                item.booru_text,
                ', ',
                mergeChannel
            );
            const nextNl = nextSmartTagChannel(
                pendingNlEdits,
                shown.nl,
                id,
                item.nl_text,
                ' ',
                mergeChannel
            );
            if (nextBooru !== null) pendingBooruEdits.set(id, nextBooru);
            if (nextNl !== null) pendingNlEdits.set(id, nextNl);
            if (nextBooru !== null || nextNl !== null) appliedIds.add(id);
        }
        const replaced = [];
        if (appliedIds.size > 0) {
            for (const id of mergeStrategy === 'replace' ? appliedIds : []) {
                const shown = smartTagShown(dm, id);
                const hadText = (pendingBooruEdits.has(id) && smartTagText(shown.booru))
                    || (pendingNlEdits.has(id) && smartTagText(shown.nl));
                if (hadText) replaced.push({ id, key: smartTagPictureKey(dm, id), own: readSmartTagSide(dm, id) });
            }
            for (const [id, value] of pendingBooruEdits.entries()) {
                dm.captionEdits.set(id, value);
            }
            for (const [id, value] of pendingNlEdits.entries()) {
                dm.nlEdits.set(id, value);
            }
            dm._scheduleSaveSession?.();
            dm._renderQueue?.();
            if (dm.activeId != null) dm._setActive?.(dm.activeId);
            dm._refreshVocab?.();
            dm._refreshExportPreview?.();
        }
        return replaced.map(({ id, key, own }) => ({ key, own, fresh: readSmartTagSide(dm, id) }));
    }

    // Puts what a run wrote into its training set, when that is the open one:
    // 'done', 'waiting' (another set is open) or 'failed' (tried again when
    // the set, or the window, is opened next).
    async function putRunTexts(run) {
        smartTagBeingPut.add(run.jobId);
        let put = 'failed';
        try {
            const texts = run.hasFolderTexts && !run.isApplied ? await readRunTexts(run.jobId) : null;
            put = await isRunAtHome(run) ? 'done' : 'waiting';
            if (put === 'done' && texts) {
                run.replaced = keepReplacedTexts(run, applyPathCaptions(texts, run.strategy));
                run.isApplied = true;
                keepWaitingRuns();
            }
        } catch (err) {
            if (err?.status === 404 && run.home) {
                // The server keeps the last few runs, and none over a restart.
                smartTagBeingPut.delete(run.jobId);
                letGoOfSmartTagRun(run);
                window.showToast?.(smartTagSetText('smartTag.waitingLost',
                    'The texts written for the training set “{name}” are no longer kept. Run it once more.', run.home), 'warning');
                return 'failed';
            }
            put = 'failed';
            const errorMessage = I18n.format(
                smartTagT('smartTag.applyFailed', 'Smart Tag captions were generated but could not be applied: {error}'),
                { error: String(err.message || err) },
            );
            if (typeof window.showToast === 'function') {
                window.showToast(errorMessage, 'error');
            } else {
                (window.Logger?.error || console.error)('[smart-tag]', errorMessage);
            }
        }
        if (put !== 'done') {
            smartTagBeingPut.delete(run.jobId);
            holdSmartTagRun(run);
        }
        return put;
    }

    // Surface the new captions in Dataset Maker so they show up in the
    // editor + queue without requiring a re-import (Bug: gallery-source
    // images previously needed a manual re-import from the gallery before
    // Smart Tag results appeared here), then say what became of your texts.
    async function settleSmartTagRun(run) {
        const dm = window.DatasetMaker;
        try {
            // When the run produced natural-language captions, seed them
            // from the DB ai_caption into the editor — the booru-tags
            // template the editor renders omits {nl_caption}, so VLM/API
            // captions were only visible in the gallery before.
            if (run.isDescribed && typeof dm?._seedAiCaptions === 'function' && Array.isArray(dm.imageIds)) {
                const galleryIds = dm.imageIds.filter((id) => !(dm.isLocalId?.(id)));
                if (galleryIds.length) await dm._seedAiCaptions(galleryIds);
            }
        } catch (_e) { /* non-fatal: gallery still shows ai_caption */ }
        // Re-render queue tiles + export preview + active editor from the
        // refreshed caption state (this is what a re-import used to force).
        try { await dm?._refreshAllCaptions?.(); } catch (_e) { /* ignore */ }
        smartTagBeingPut.delete(run.jobId);
        if (await isRunAtHome(run)) {
            letGoOfSmartTagRun(run);
            settleOwnTexts(run);
        } else {
            holdSmartTagRun(run);
        }
    }

    async function onJobFinished(snap) {
        const status = snap.status || 'completed';
        const ok = (snap.succeeded || 0);
        const fail = (snap.failed || 0);
        const total = snap.total || 0;
        const run = endSmartTagRun(snap);
        // Kept until its texts are in: a reload finds it, "Save as" takes it along.
        if (run.home) holdSmartTagRun(run);
        showProgress(false);
        const put = await putRunTexts(run);

        // Reuse the existing toast helper if available; fall back to alert.
        const noiseStripped = snap.noise_stripped_count || 0;
        const noiseSuffix = noiseStripped > 0
            ? I18n.format(smartTagT('smartTag.noiseSuffix', ' · {count} noise tags removed'), { count: String(noiseStripped) })
            : '';
        const firstError = Array.isArray(snap.errors)
            ? snap.errors.find((entry) => entry && entry.error)
            : null;
        const errorSource = String(firstError?.image_id || '').trim();
        const errorLabel = errorSource
            ? (/^-?\d+$/.test(errorSource)
                ? I18n.format(smartTagT('smartTag.errorImageId', 'Image #{id}'), { id: errorSource })
                : I18n.format(smartTagT('smartTag.errorImagePath', 'Image {id}'), { id: errorSource }))
            : smartTagT('smartTag.errorImage', 'Image');
        const errorSuffix = firstError
            ? ` · ${window.I18n.joinLabel(errorLabel, String(firstError.error))}`
            : '';
        const errorText = firstError ? String(firstError.error) : '';
        const failedErrorSuffix = firstError
            ? `${smartTagStatusText(snap)} ${snap.message || ''}`.includes(errorText)
                ? ` · ${errorLabel}`
                : errorSuffix
            : '';
        // Already-tagged images left alone by "skip existing" got nothing, not
        // even the caption or trigger word, so the toast counts them.
        const skipped = snap.skipped || 0;
        const skippedSuffix = skipped > 0
            ? I18n.format(smartTagT('smartTag.skippedSuffix', ' · {count} skipped (already had tags)'), { count: String(skipped) })
            : '';
        // Another training set is open: say which one this was about.
        const setSuffix = put === 'waiting'
            ? smartTagSetText('smartTag.ofSetSuffix', ' · training set “{name}”', run.home)
            : '';
        const fill = (template, values) => I18n.format(template, values);
        const isWarning = status === 'warning' || (status === 'completed' && fail > 0);
        const message = status === 'cancelled'
            ? fill(smartTagT('smartTag.cancelledToast', 'Smart Tag cancelled at {done}/{total}{extra}'),
                { done: ok + fail, total, extra: noiseSuffix + skippedSuffix + setSuffix })
            : status === 'failed'
                ? (smartTagStatusText(snap)
                    ? `${smartTagStatusText(snap)}${failedErrorSuffix}${setSuffix}`
                    : fill(smartTagT('smartTag.failedToast', 'Smart Tag failed: {reason}{extra}'),
                        { reason: snap.message || smartTagT('smartTag.unknownError', 'unknown error'), extra: failedErrorSuffix + setSuffix }))
                : isWarning
                    ? fill(smartTagT('smartTag.finishedWarningsToast', 'Smart Tag finished with warnings: {ok} ok, {fail} failed{extra}.'),
                        { ok, fail, extra: noiseSuffix + skippedSuffix + smartTagDescriptionNote(snap) + errorSuffix + setSuffix })
                    : fill(smartTagT('smartTag.finishedToast', 'Smart Tag finished: {ok} ok, {fail} failed{extra}.'),
                        { ok, fail, extra: noiseSuffix + skippedSuffix + setSuffix });
        const toastType = status === 'failed'
            ? 'error'
            : status === 'cancelled'
                ? 'info'
                : isWarning
                    ? 'warning'
                    : 'success';

        if (put !== 'failed' && typeof window.showToast === 'function') {
            window.showToast(message, toastType);
        } else if (put !== 'failed') {
            (window.Logger?.info || console.log)('[smart-tag]', message);
        }
        if (put === 'waiting' && run.hasFolderTexts) {
            showSmartTagMessage(smartTagSetText('smartTag.waitingForSet',
                'The new texts belong to the training set “{name}”. They go in when you open it.', run.home), { duration: 12000 });
        }
        // Another run may have been started meanwhile: the window shows that one.
        if (!isSmartTagProgressShown()) showSmartTagDone(snap);
        if (put === 'done') await settleSmartTagRun(run);
        // Everybody else who shows these pictures' words: the Batch export
        // preview, and another training set that is open now.
        window.LibraryWords.changed({ isTrainingSetRead: put === 'done' });
    }

    let pendingExistingChoice = null;

    function answerExistingChoice(choice) {
        const resolve = pendingExistingChoice;
        if (!resolve) return;
        pendingExistingChoice = null;
        const panel = smartTag$('#smart-tag-existing-check');
        if (panel) panel.hidden = true;
        resolve(choice);
    }

    function showExistingChoice(count) {
        answerExistingChoice('cancel');
        const panel = smartTag$('#smart-tag-existing-check');
        if (!panel) return Promise.resolve('skip');
        const fill = (key, fallback) => I18n.format(smartTagT(key, fallback), { count: String(count) });
        smartTag$('#smart-tag-existing-title').textContent = fill('smartTag.existingTitle',
            '{count} of these images already have tags.');
        smartTag$('#btn-smart-tag-existing-skip').textContent = fill('smartTag.existingSkip', 'Skip those {count}');
        smartTag$('#btn-smart-tag-existing-include').textContent = fill('smartTag.existingInclude', 'Process those {count} too');
        panel.hidden = false;
        smartTag$('#btn-smart-tag-existing-skip').focus();
        return new Promise((resolve) => { pendingExistingChoice = resolve; });
    }

    // Returns 'skip' | 'include' | 'cancel'. A failed count does not block
    // the run: the finish toast still reports what was skipped.
    async function askAboutAlreadyTagged(form) {
        if (!form.image_ids.length && !form.selection_token) return 'skip';
        let counts;
        try {
            counts = await postJson('/api/smart-tag/tagged-count', {
                image_ids: form.image_ids,
                selection_token: form.selection_token || undefined,
            });
        } catch (err) {
            (window.Logger?.warn || console.warn)('[smart-tag] tagged-count failed', err);
            return 'skip';
        }
        const count = Number(counts?.already_tagged) || 0;
        if (!count) return 'skip';
        const choice = await showExistingChoice(count);
        // Files of a folder are never skipped; with none of them nothing is left to run.
        const isAll = count >= Number(counts.checked) && !form.image_paths.length && !form.dataset_scan_token;
        if (choice !== 'skip' || !isAll) return choice;
        window.showToast(I18n.format(smartTagT('smartTag.allSkipped', 'All {count} images have tags already, so nothing was run.'), { count: String(count) }), 'info');
        return 'cancel';
    }

    // The trigger typed in Smart Tag is the dataset's trigger too: fill an
    // empty Dataset Maker trigger so it need not be typed twice. A trigger
    // already typed there is the user's and stays.
    function carryTriggerToDatasetMaker(trigger) {
        const value = String(trigger || '').trim();
        const field = document.getElementById('dataset-trigger');
        if (!value || !field || String(field.value || '').trim()) return;
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // Counts the presses of Run: while one still asks or fetches a model, the
    // next takes its place, so one run is started and not two.
    let smartTagPress = 0;

    async function runSmartTag() {
        smartTagPress += 1;
        const press = smartTagPress;
        answerExistingChoice('cancel');
        // A run of this page that was lost sight of goes on: show it instead.
        if (await resumeOwnSmartTagRun() || press !== smartTagPress) return;
        const form = readForm();
        if (
            !form.image_ids.length
            && !form.image_paths.length
            && !form.selection_token
            && !form.dataset_scan_token
        ) {
            window.showToast(smartTagT('smartTag.noImages', 'No images in Dataset Maker. Add images first.'), 'warning');
            return;
        }
        if ((form.image_ids.length + form.image_paths.length) > LARGE_EXPLICIT_SOURCE_LIMIT
            && !form.selection_token
            && !form.dataset_scan_token) {
            console.warn(
                '[smart-tag] large explicit source list; selection_token or dataset_scan_token would be more efficient.',
                form.image_ids.length + form.image_paths.length
            );
        }
        if (!form.enable_wd14 && !form.enable_vlm) {
            if (typeof window.showToast === 'function') {
                window.showToast(smartTagT('smartTag.pickOneMode', 'Pick booru tags, natural-language captioning, or both.'), 'warning');
            }
            return;
        }
        // Stop here, before any model download, when the start route would
        // refuse the captioner anyway (same rule, read from VLM Settings).
        if (form.enable_vlm && form.natural_language_mode === 'vlm'
            && await readSmartTagCaptionerReady() === false) {
            syncNaturalLanguageHint();
            smartTag$('#smart-tag-natural-section')?.scrollIntoView({ block: 'nearest' });
            window.showToast(smartTagT('smartTag.nlNotConfiguredRun',
                'Descriptions are on, but no cloud API or Ollama is set up. Nothing was downloaded. Pick ToriiGate or Florence-2, set one up in VLM Settings, or turn descriptions off.'), 'error');
            return;
        }

        // "Skip existing" drops already-tagged images entirely: no tags, no
        // caption, no trigger word. Say how many first and let the user pick.
        if (form.skip_existing) {
            const choice = await askAboutAlreadyTagged(form);
            if (choice === 'cancel') return;
            if (choice === 'include') form.skip_existing = false;
        }

        // Destructive-replace guard: replace mode overwrites existing
        // captions and DB images don't get a backup, so confirm before
        // we commit a large overwrite the user can't undo.
        if (form.merge_strategy === 'replace') {
            const explicitTotal = (form.image_ids?.length || 0) + (form.image_paths?.length || 0);
            const tokenTotal = Number(form.selection_token ? (getDatasetSources().selectionTotal || 0) : 0)
                + Number(form.dataset_scan_token ? (getDatasetSources().datasetScanTotal || 0) : 0);
            const total = explicitTotal + tokenTotal;
            if (total > 100) {
                const proceed = await window.App.confirmAsync({
                    message: I18n.format(
                        smartTagT('smartTag.confirmOverwriteCaptions', 'This will overwrite existing captions on {total} images. Continue?'),
                        { total },
                    ),
                    okKey: 'answer.replace',
                });
                if (!proceed) return;
            }
        }

        if (typeof window.ensureFeatureModel === 'function') {
            const specs = [];
            if (form.enable_wd14) {
                const names = form.taggers
                    ? form.taggers.map((item) => item.model)
                    : (form.tagger_model ? [form.tagger_model] : ['wd-swinv2-tagger-v3']);
                for (const name of names) {
                    if (typeof window.prepareSpecForTagger === 'function') {
                        specs.push(window.prepareSpecForTagger(name));
                    }
                }
            }
            if (form.enable_vlm && form.natural_language_mode === 'florence2') {
                specs.push({
                    modelId: 'florence2',
                    label: 'Florence-2 Base',
                    sizeHint: '~465 MB',
                    confirmBytes: 465 * 1024 * 1024,
                });
            }
            if (form.enable_vlm && form.natural_language_mode === 'toriigate') {
                specs.push({
                    modelId: 'toriigate',
                    label: 'ToriiGate 0.5',
                    sizeHint: '~9.6 GB',
                    confirmBytes: 9.6 * 1024 * 1024 * 1024,
                });
            }
            const seen = new Set();
            for (const spec of specs) {
                const key = `${spec.modelId}:${spec.variant || ''}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const ensured = await window.ensureFeatureModel(spec.modelId, spec);
                if (!ensured.ok) return;
            }
        }
        if (press !== smartTagPress) return;

        showProgress(true);
        setProgressUI({ percent: 0, text: smartTagT('modal.scanStarting', 'Starting...'), preview: '' });
        const run = planSmartTagRun(form);
        const fromDatasetMaker = ['dataset', 'dataset-dom'].includes(getDatasetSources().source);
        try {
            const snap = await postJson('/api/smart-tag/start', form);
            rememberSmartTagCaptioner(form);
            rememberSmartTaggers(form);
            if (fromDatasetMaker) carryTriggerToDatasetMaker(form.trigger_word);
            if (snap && snap.pipeline_queued === true) {
                // v3.4.1 AI job queue: another AI job is running, so this
                // run was queued (200) instead of rejected with 409. The
                // poll loop renders the queued state until the dispatcher
                // starts the job.
                pipelineQueuedSince = Date.now();
                followSmartTagRun({ ...run, queueId: snap.queue_id || null });
                if (typeof window.showToast === 'function') {
                    window.showToast(snap.duplicate
                        ? smartTagT('aiQueue.duplicateToast', 'An identical job is already queued')
                        : smartTagT('aiQueue.queuedToast', 'Queued — starts automatically after the current AI job finishes'), 'info');
                }
                renderSmartTagQueued(snap.queue_position);
                startProgressPolling();
                return;
            }
            pipelineQueuedSince = 0;
            followSmartTagRun({ ...run, jobId: snap.job_id || null });
            renderSnapshot(snap);
            startProgressPolling();
        } catch (err) {
            showProgress(false);
            window.showToast(I18n.format(smartTagT('smartTag.failedToast', 'Smart Tag failed: {reason}{extra}'), {
                reason: err.message || String(err),
                extra: '',
            }), 'error');
        }
    }

    async function cancelSmartTag() {
        const cancelBtn = smartTag$('#btn-smart-tag-cancel-job');
        // Name our own run: its queue place while it waits (the backend also
        // finds the job it started as), else its job id. A page that knows
        // neither shows a run another page queued: it cancels nothing.
        const runParam = activeQueueId
            ? `?queue_id=${encodeURIComponent(activeQueueId)}`
            : (activeJobId ? `?job_id=${encodeURIComponent(activeJobId)}` : '');
        if (!runParam) {
            if (typeof window.showToast === 'function') {
                window.showToast(smartTagT('smartTag.cancelNotOwnRun', 'This queued Smart Tag run was started on another page. Cancel it there.'), 'info');
            }
            return;
        }
        try {
            const result = await postJson(`/api/smart-tag/cancel${runParam}`, null);
            if (result && result.status === 'queue_cleared') {
                // Our run never started: it is gone from the queue, nothing to wait for.
                stopProgressPolling();
                pipelineQueuedSince = 0;
                forgetSmartTagRun();
                showProgress(false);
                if (typeof window.showToast === 'function') {
                    window.showToast(smartTagT('smartTag.queuedRunRemoved', 'Removed this Smart Tag run from the queue'), 'info');
                }
                return;
            }
            // Immediately reflect intent in the UI so the user gets
            // feedback instead of watching the progress bar keep moving
            // for ~1s until the worker checks the cancel flag.
            if (cancelBtn) cancelBtn.disabled = true;
            setProgressUI({ text: smartTagT('smartTag.cancellingKept', 'Stopping; finished pictures are kept') });
            if (typeof window.showToast === 'function') {
                window.showToast(smartTagT('smartTag.cancelRequested', 'Smart Tag cancellation requested'), 'info');
            }
        } catch (err) {
            // 404 means the job already finished between the user
            // clicking Stop and the request landing — surface that
            // explicitly instead of swallowing it silently.
            if (err && err.status === 404) {
                if (typeof window.showToast === 'function') {
                    window.showToast(smartTagT('smartTag.jobAlreadyFinished', 'Job already finished'), 'info');
                }
            }
        }
    }

