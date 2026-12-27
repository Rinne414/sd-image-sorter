/**
 * smart-tag/state.js — smart-tag.js decomposition (the base; loads FIRST).
 * Extracted VERBATIM from frontend/js/smart-tag.js pre-split lines 1-20 +
 * 22-58 (of 1,246): the file docblock, the IIFE's 'use strict' (kept as a
 * file-level directive here and ADDED to every other family file — the
 * image-reader precedent; the original file was strict throughout), the
 * DOM query helpers, the closure state shared by the whole family
 * (progressTimer, pollFailureCount, activeJobId, pipelineQueuedSince,
 * taggerModelCatalog, taggerModelDefault, pendingExplicitScope),
 * LARGE_EXPLICIT_SOURCE_LIMIT, the i18n helper and toFiniteThreshold.
 * Classic script: top-level let/const/function declarations land in the
 * one shared global lexical environment (autosep/censor precedent), so
 * the family keeps a single call graph. Only the IIFE frame lines
 * (pre-split 21 and 1,246) were dropped.
 * Family renames (global-uniqueness census; applied at every use site
 * across the family): $ -> smartTag$, $$ -> smartTag$$, t -> smartTagT,
 * closeModal -> closeSmartTagModal. Everything else is byte-identical.
 */
/**
 * Smart Tag wizard wiring (frontend half of the local smart-caption pipeline).
 *
 * Owns:
 *   - The "✨ Smart Tag (WD14 + VLM)" button inside Dataset Maker
 *   - The Smart Tag modal (#smart-tag-modal) with its purpose / trigger / merge / toggles
 *   - The progress bar + preview ticker that polls /api/smart-tag/progress
 *   - Cancel + close handlers
 *
 * Talks to the backend through:
 *   POST /api/smart-tag/start
 *   GET  /api/smart-tag/progress
 *   POST /api/smart-tag/cancel
 *
 * Reads the current dataset image_ids from the global Dataset Maker state
 * (window.DatasetMaker exposes getImageIds()). If that helper isn't
 * present we fall back to scraping data-image-id attributes off the
 * dataset queue list, so this module doesn't hard-couple to the
 * dataset-maker module's internal state shape.
 */
    'use strict';

    const smartTag$ = (sel) => document.querySelector(sel);
    const smartTag$$ = (sel) => Array.from(document.querySelectorAll(sel));

    /** Shared timer handle for the progress poll loop. */
    let progressTimer = null;
    /** Consecutive poll failures — reset on every successful poll. */
    let pollFailureCount = 0;
    let activeJobId = null;
    // The AI-queue place of our run while it waits (and after it starts):
    // Cancel names it so other pages' queued Smart Tag runs stay queued.
    let activeQueueId = null;

    // This tab's own run (queue place and/or job id), kept across a reload of
    // the tab in sessionStorage. After a reload only these ids are cancelled:
    // a queued run the tab did not start is never taken for its own.
    const SMART_TAG_OWN_RUN_KEY = 'smart-tag-own-run';

    // What the tab keeps over a reload; without storage, or when it is full,
    // the page still knows everything until the reload.
    function readSmartTagStore(key) {
        try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_e) { return null; }
    }

    function writeSmartTagStore(key, value) {
        try {
            if (value === null) sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (_e) {
            return false;
        }
    }

    // With the training set the run writes for and what its pictures had
    // before (runs.js). The ids matter most: they are kept in any case.
    function rememberOwnSmartTagRun({ queueId = null, jobId = null, home = null, marks = [] }) {
        const isKept = writeSmartTagStore(SMART_TAG_OWN_RUN_KEY, { queueId, jobId, home, marks });
        if (!isKept) writeSmartTagStore(SMART_TAG_OWN_RUN_KEY, { queueId, jobId, home, marks: [] });
    }

    function readOwnSmartTagRun() {
        const run = readSmartTagStore(SMART_TAG_OWN_RUN_KEY) || {};
        return { queueId: run.queueId || null, jobId: run.jobId || null, home: run.home || null, marks: run.marks || [] };
    }

    const forgetOwnSmartTagRun = () => writeSmartTagStore(SMART_TAG_OWN_RUN_KEY, null);

    // v3.4.1 AI job queue: timestamp of our queued (not-yet-started) start.
    // 0 when we are not waiting in the unified pipeline queue. Guards the
    // pipeline_queue.last_start_error check against stale errors from
    // older runs.
    let pipelineQueuedSince = 0;
    let taggerModelCatalog = [];
    let taggerModelDefault = '';
    const LARGE_EXPLICIT_SOURCE_LIMIT = 5000;

    // Aurora Phase 3 (#25b): a one-shot explicit scope handed in when the modal
    // is opened from the Gallery [打标] armed selection (via openScoped). It takes
    // priority over the Dataset-Maker-first heuristic so the run + summary reflect
    // "the images I selected in Gallery", not a stale Dataset Maker queue. Cleared
    // on close and on a plain (unscoped) open.
    let pendingExplicitScope = null;
    // Pictures of the training set the opener asked for (openScoped with
    // datasetIds, folder pictures too); null = those picked there.
    let askedDatasetIds = null;
    // The part of the training set that can be chosen beside "Will run on", and
    // whether a run takes only that part; both are set on every open.
    let smartTagPart = new Set();
    let isSmartTagOnlyPart = false;

    const smartTagT = (key, fallback) => {
        const value = window.I18n?.t?.(key);
        return value && value !== key ? value : fallback;
    };

    function toFiniteThreshold(value, fallback) {
        const num = parseFloat(value);
        if (!Number.isFinite(num)) return fallback;
        return Math.max(0, Math.min(1, num));
    }

