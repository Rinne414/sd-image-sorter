/**
 * smart-tag/modal.js — smart-tag.js decomposition.
 * Extracted VERBATIM from frontend/js/smart-tag.js pre-split lines
 * 307-360 + 625-640: openModal (count/suffix summary, run-disable,
 * loadSmartTaggerModels + syncSmartTagVoteUi + resumeActiveSmartTagJob,
 * showModal) and closeSmartTagModal (renamed
 * from closeModal for global uniqueness — gallery modules read
 * window.closeModal as an App fallback and must not resolve to this
 * function). Classic script; family renames applied.
 */
'use strict';
    const smartTagCountText = (key, fallback, count) => I18n.format(smartTagT(key, fallback), { count: String(count) });

    // Pictures picked in the training set are most likely the ones meant, so a
    // run takes those; the whole set stays one click away.
    function syncSmartTagScope() {
        const dm = window.DatasetMaker;
        const all = Array.isArray(dm?.imageIds) ? dm.imageIds : [];
        const wanted = askedDatasetIds || dm?._queueSelection;
        smartTagPart = new Set(pendingExplicitScope ? [] : all.map(Number).filter((id) => wanted?.has?.(id)));
        const isChoice = smartTagPart.size > 0 && smartTagPart.size < all.length;
        isSmartTagOnlyPart = isChoice;
        const scope = smartTag$('#smart-tag-scope');
        if (!scope) return;
        scope.hidden = !isChoice;
        smartTag$('#smart-tag-image-count').hidden = isChoice;
        smartTag$('#smart-tag-image-count-suffix').hidden = isChoice;
        if (!isChoice) return;
        smartTag$('#smart-tag-scope-picked').checked = true;
        smartTag$('#smart-tag-scope-picked-text').textContent = askedDatasetIds
            ? smartTagCountText('smartTag.scopeThese', 'the {count} you asked for', smartTagPart.size)
            : smartTagCountText('smartTag.scopePicked', 'the {count} you selected', smartTagPart.size);
        smartTag$('#smart-tag-scope-all-text').textContent = smartTagCountText('smartTag.scopeAll', 'all {count} in Dataset Maker', all.length);
    }

    let taggedNoteAsked = 0;

    /** How many of the pictures have tags already; the run asks what to do with them. */
    async function sayAlreadyTagged() {
        const note = smartTag$('#smart-tag-tagged-note');
        if (!note) return;
        const mine = ++taggedNoteAsked;
        note.hidden = true;
        const { imageIds, selectionToken } = getDatasetSources();
        // All of them are tagged again then: nothing to tell.
        if ((!imageIds.length && !selectionToken) || smartTag$('#smart-tag-retag-existing')?.checked) return;
        try {
            const counts = await postJson('/api/smart-tag/tagged-count', { image_ids: imageIds, selection_token: selectionToken || undefined });
            const count = Number(counts?.already_tagged) || 0;
            if (mine !== taggedNoteAsked || !count) return;
            note.textContent = smartTagCountText('smartTag.taggedNote', 'Already tagged: {count}.', count);
            note.hidden = false;
        } catch (error) {
            // The question before the run counts again.
            window.Logger?.warn?.('[smart-tag] the tagged pictures could not be counted', { message: error.message });
        }
    }

    async function openModal() {
        const modal = smartTag$('#smart-tag-modal');
        if (!modal) return;
        // A question left open when the modal was closed (Esc) is void.
        answerExistingChoice('cancel');
        // The last run's finish notice belongs to that visit only; the choice
        // between your texts and the new ones stays.
        if (!progressTimer) hideSmartTagDone();
        takeDownSmartTagMessages();
        void takeOverWaitingRuns();
        recallSmartTagCaptioner();
        syncSmartTagScope();

        // Refresh image-count summary every time we open.
        const sources = getDatasetSources();
        const total = sources.total || 0;
        const countEl = smartTag$('#smart-tag-image-count');
        if (countEl) countEl.textContent = String(total);

        // Aurora Phase 3 (#25b): word the summary suffix for the actual scope —
        // a Gallery selection reads "selected images", not "in Dataset Maker".
        const suffixEl = smartTag$('#smart-tag-image-count-suffix');
        if (suffixEl) {
            const gallery = typeof sources.source === 'string' && sources.source.indexOf('gallery') === 0;
            const key = gallery ? 'smartTag.imageCountSuffixSelected' : 'smartTag.imageCountSuffix';
            suffixEl.setAttribute('data-i18n', key);
            suffixEl.textContent = smartTagT(key, gallery ? 'selected images.' : 'images currently in Dataset Maker.');
        }

        void sayAlreadyTagged();

        // Disable run button if there are no images to process.
        const runBtn = smartTag$('#btn-smart-tag-run');
        if (runBtn) {
            runBtn.disabled = Boolean(progressTimer)
                || (total === 0 && !sources.selectionToken && !sources.datasetScanToken);
        }

        loadSmartTaggerModels();
        syncSmartTagVoteUi();
        // No captioner set up -> natural-language captioning starts off, and
        // the section offers the local models. Asked again on every open.
        syncNaturalLanguageDefault();

        // Reload-resume: after an F5 (or close/reopen of this modal) a job
        // started earlier may still be running on the backend. Re-attach the
        // progress bar + cancel button instead of leaving the run invisible
        // and a re-start to bounce off the backend's 409.
        resumeActiveSmartTagJob();

        // Use the project-wide showModal helper so Escape, focus-trap,
        // focus-restore, and aria semantics all work the same way as
        // every other modal in the app. The helper applies the
        // ``visible`` class (the canonical project convention) which
        // matches the modal stylesheet — the older ``show`` class this
        // file used to write was a no-op CSS selector.
        if (typeof window.showModal === 'function') {
            window.showModal('smart-tag-modal');
        } else {
            // Fallback for very early bootstrapping where app.js
            // hasn't registered the helper yet.
            modal.classList.add('visible');
            modal.setAttribute('aria-hidden', 'false');
        }
    }

    function closeSmartTagModal() {
        const modal = smartTag$('#smart-tag-modal');
        if (!modal) return;
        if (typeof window.hideModal === 'function') {
            window.hideModal('smart-tag-modal');
        } else {
            modal.classList.remove('visible');
            modal.setAttribute('aria-hidden', 'true');
        }
        answerExistingChoice('cancel');
        // A run goes on without its window, and so does listening to it: its
        // texts are written into the training set when it is done, not only
        // when somebody opens the window again in time.
        if (!progressTimer) {
            showProgress(false);
            setProgressUI({ percent: 0, text: '', preview: '' });
        }
        // One-shot: the scope asked for does not survive a close.
        pendingExplicitScope = null;
        askedDatasetIds = null;
    }

