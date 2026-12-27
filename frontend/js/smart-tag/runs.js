/**
 * smart-tag/runs.js — which training set a run writes for.
 * A run goes on when its window is closed, so another training set may be open
 * when it ends. Its texts then wait until their own set is open again; they are
 * never put into another one. Runs and waiting texts are kept over a reload of
 * the tab (sessionStorage). Classic script; the family's state is in state.js.
 */
'use strict';
    // The run this page listens to: { queueId, jobId, home, marks }.
    let smartTagRun = null;

    const SMART_TAG_WAITING_KEY = 'smart-tag-waiting-runs';
    // Runs that are over and whose texts are not (all) in their training set.
    let smartTagWaiting = readSmartTagStore(SMART_TAG_WAITING_KEY) || [];
    // Job ids whose texts are being put in at this moment.
    const smartTagBeingPut = new Set();

    const smartTagDraftKey = (libraryId) => `draft:${libraryId || 'main'}`;
    const smartTagProjectKey = (projectId) => `project:${projectId}`;

    // The training set on the page: a saved one, or the draft of a library.
    // None until its page was opened once: only then the draft is read.
    function openTrainingSet() {
        const dm = window.DatasetMaker;
        if (!dm?.boundOnce) return null;
        const project = dm._activeProject;
        return project
            ? { key: smartTagProjectKey(project.id), name: String(project.name || '') }
            : { key: smartTagDraftKey(dm._draftOwnerLibraryId?.()), name: '' };
    }

    const isTrainingSetOpenFor = (run) => !run.home || run.home.key === openTrainingSet()?.key;

    // The name it has now: it may have been given another one since.
    function smartTagSetName(home) {
        const dm = window.DatasetMaker;
        const project = [...(dm?._projects || []), ...(dm?._archivedProjects || [])]
            .find(({ id }) => smartTagProjectKey(id) === home?.key);
        return project?.name || home?.name || smartTagT('dataset.projectUnsavedDraft', 'Unsaved draft');
    }

    const smartTagSetText = (key, fallback, home) => I18n.format(smartTagT(key, fallback), { name: smartTagSetName(home) });

    // A run of pictures that are not in the training set has no home.
    function planSmartTagRun(form) {
        const marks = markTextsBeforeRun(form);
        const isFromSet = marks.length > 0 || form.image_paths.length > 0 || Boolean(form.dataset_scan_token);
        return { queueId: null, jobId: null, home: isFromSet ? openTrainingSet() : null, marks };
    }

    function followSmartTagRun(run) {
        smartTagRun = run;
        activeJobId = run.jobId || null;
        activeQueueId = run.queueId || null;
        rememberOwnSmartTagRun(run);
    }

    function forgetSmartTagRun() {
        smartTagRun = null;
        activeJobId = null;
        activeQueueId = null;
        forgetOwnSmartTagRun();
    }

    // The run is over: from here on another one can be started without
    // touching what still has to be done for this one.
    function endSmartTagRun(snap) {
        const isOurs = smartTagRun && (!smartTagRun.jobId || !snap.job_id || smartTagRun.jobId === snap.job_id);
        const run = isOurs ? smartTagRun : { home: null, marks: [] };
        forgetSmartTagRun();
        const hasEnded = ['completed', 'warning', 'cancelled'].includes(snap.status || 'completed');
        const strategy = snap.settings?.merge_strategy || 'replace';
        // Did every picture of the run get a text? Then none was left out without a word.
        const isWhole = (snap.status || 'completed') === 'completed' && strategy === 'replace' && !snap.failed && !snap.skipped;
        return {
            ...run,
            jobId: snap.job_id || null,
            strategy,
            isDescribed: smartTagDescribes(snap),
            wroteAll: { booru: isWhole && snap.settings?.enable_wd14 === true, nl: isWhole && smartTagDescribes(snap) },
            hasFolderTexts: Boolean(snap.job_id) && hasEnded && (snap.caption_result_count || 0) > 0,
            isApplied: false,
            replaced: [],
        };
    }

    const keepWaitingRuns = () => writeSmartTagStore(SMART_TAG_WAITING_KEY, smartTagWaiting.length ? smartTagWaiting : null);

    function holdSmartTagRun(run) {
        if (!run.jobId) return;
        smartTagWaiting = [...smartTagWaiting.filter((one) => one.jobId !== run.jobId), run];
        keepWaitingRuns();
    }

    function letGoOfSmartTagRun(run) {
        smartTagWaiting = smartTagWaiting.filter((one) => one.jobId !== run.jobId);
        keepWaitingRuns();
    }

    // Is the run's training set the one on the page? Saving or loading one
    // takes a moment in which neither the old nor the new one is whole.
    const SMART_TAG_SET_WAITS = 600;

    async function isRunAtHome(run) {
        if (!run.home) return true;
        const dm = window.DatasetMaker;
        const isBusy = () => dm?._projectBusy || dm?._isDraftSwitching || dm?._annotationHeadsStatus === 'loading';
        for (let i = 0; i < SMART_TAG_SET_WAITS && isBusy(); i += 1) {
            await new Promise((resolve) => { setTimeout(resolve, 100); });
        }
        return !isBusy() && isTrainingSetOpenFor(run);
    }

    // The texts that waited for the training set that is open now.
    async function takeOverWaitingRuns() {
        for (const run of smartTagWaiting.slice()) {
            if (!isTrainingSetOpenFor(run) || smartTagBeingPut.has(run.jobId)) continue;
            const isNew = run.hasFolderTexts && !run.isApplied;
            if (await putRunTexts(run) !== 'done') continue;
            takeDownSmartTagMessages();
            if (isNew) {
                window.showToast?.(smartTagSetText('smartTag.waitingArrived',
                    'The texts written for the training set “{name}” are in it now.', run.home), 'success');
            }
            await settleSmartTagRun(run);
        }
    }

    // "Save as" gives the open set a name of its own: everything that belongs
    // to the pictures on the page goes with it.
    function moveSmartTagHome(fromKey, home) {
        const moved = (run) => (run?.home?.key === fromKey ? { ...run, home } : run);
        if (smartTagRun?.home?.key === fromKey) {
            smartTagRun = moved(smartTagRun);
            rememberOwnSmartTagRun(smartTagRun);
        }
        smartTagWaiting.forEach((run) => { if (run.home?.key === fromKey) run.home = home; });
        keepWaitingRuns();
        copyOwnTexts(fromKey, home.key);
    }

    function bindSmartTagSets() {
        window.addEventListener('dataset:changed', ({ detail }) => {
            if (detail?.projectLoad || detail?.unsavedDraftRestore) void takeOverWaitingRuns();
        });
        window.addEventListener('dataset:ready', () => void takeOverWaitingRuns());
        window.addEventListener('dataset:saved-as', ({ detail }) => {
            moveSmartTagHome(
                detail.fromProjectId ? smartTagProjectKey(detail.fromProjectId) : smartTagDraftKey(detail.libraryId),
                { key: smartTagProjectKey(detail.projectId), name: detail.name },
            );
        });
    }
