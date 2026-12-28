/**
 * make-set/state.js - what "Make a set" knows: pictures, choices, covered areas, order.
 *
 * The progress is kept by the program (PATCH /api/make-set, per library), so a
 * reload, the browser and the desktop program continue the same set. Nothing
 * here touches a file: a picture that is not kept is only left out of the set.
 *
 * Classic script: window.MakeSetState.
 */
(function () {
    'use strict';

    const SAVE_DELAY_MS = 400;
    const PAGE_SIZE = 500;
    // Browsers refuse a keepalive request with a larger body.
    const KEEPALIVE_LIMIT = 60000;
    // The same prompt again within this time joins the earlier pictures, also
    // when another program's pictures came in between.
    const SAME_PROMPT_GAP_MS = 6 * 60 * 60 * 1000;
    // Pictures made one at a time are looked at together, up to this many.
    const SINGLES_TOGETHER = 10;
    // The detector's own names for what a public post has to cover.
    const COVERED_CLASSES = new Set(['pussy', 'dick', 'penis', 'anus', 'testicles']);
    const DETECT_CONFIDENCE = 0.35;

    const fresh = () => ({ step: 'pick', days: 7, choice: {}, order: [], boxes: {}, failed: [], ok: [], seen: [], name: '', folder: '' });
    const api = () => window.App.API;

    let state = fresh();
    let pictures = [];
    let undoStack = [];
    let saveTimer = 0;
    let saveFailed = false;
    let detectLine = Promise.resolve();
    let generation = 0;
    let library = '';
    const detecting = new Map();
    const boxUndo = new Map();

    const timeOf = (picture) => Date.parse(String(picture.library_order_time || picture.created_at || '').replace(' ', 'T')) || 0;

    // The library the set belongs to, not the one open now: a save may still be
    // waiting when the user switches libraries (the page's own fetch names the open one).
    const send = (options = {}) => (window.__sdNativeFetch || window.fetch)('/api/make-set', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-SD-Library-Id': library },
        body: JSON.stringify(state),
        ...options,
    });

    async function saveNow() {
        window.clearTimeout(saveTimer);
        saveTimer = 0;
        try {
            const response = await send();
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            saveFailed = false;
        } catch (error) {
            if (!saveFailed) window.showToast?.(window.appT('makeSet.saveFailed', 'Your progress could not be saved: {reason}', { reason: error.message }), 'error');
            saveFailed = true;
        }
    }

    function save() {
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(saveNow, SAVE_DELAY_MS);
    }

    function change(patch) {
        state = { ...state, ...patch };
        save();
    }

    /** Pictures of the chosen days that no earlier set dealt with, newest first. */
    async function readPictures() {
        const since = new Date(Date.now() - state.days * 86400000);
        const pad = (n) => String(n).padStart(2, '0');
        const after = `${since.getFullYear()}-${pad(since.getMonth() + 1)}-${pad(since.getDate())} ${pad(since.getHours())}:${pad(since.getMinutes())}:00`;
        const wanted = new Set((await api().get(`/api/new-pictures?after=${encodeURIComponent(after)}`)).ids);
        const seen = new Set(state.seen);
        const found = [];
        let cursor = wanted.size ? '' : null;
        while (cursor !== null) {
            const page = await api().get(`/api/images?sort_by=newest&limit=${PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
            const inWindow = page.images.filter((picture) => wanted.has(picture.id));
            found.push(...inWindow.filter((picture) => picture.media_type !== 'video' && picture.is_readable !== 0 && picture.is_readable !== false && !seen.has(picture.id)));
            cursor = inWindow.length && page.next_cursor ? page.next_cursor : null;
        }
        return [...found, ...await keptEarlier(found)];
    }

    /** Kept pictures that are older than the chosen days still belong to this set. */
    async function keptEarlier(found) {
        const here = new Set(found.map((picture) => picture.id));
        const missing = Object.keys(state.choice).map(Number).filter((id) => state.choice[id] === 'keep' && !here.has(id));
        const older = [];
        for (const id of missing) {
            try {
                older.push((await api().get(`/api/images/${id}`)).image);
            } catch (error) {
                if (error.apiStatus !== 404) throw error;
                const choice = { ...state.choice };
                delete choice[id];
                state = { ...state, choice };
            }
        }
        return older.sort((a, b) => timeOf(b) - timeOf(a));
    }

    function orderFor(choice, order) {
        const kept = pictures.filter((picture) => choice[picture.id] === 'keep').map((picture) => picture.id);
        const keptIds = new Set(kept);
        const placed = order.filter((id) => keptIds.has(id));
        const placedIds = new Set(placed);
        // A set reads in the order it was made: oldest of the new ones first.
        return [...placed, ...kept.reverse().filter((id) => !placedIds.has(id))];
    }

    /** Returns false when a newer load (another library, another range) took over. */
    async function load() {
        const mine = ++generation;
        if (saveTimer) await saveNow();
        library = window.LibraryWorkspace.getCurrentLibraryId();
        const kept = (await api().get('/api/make-set')).state;
        if (mine !== generation) return false;
        state = { ...fresh(), ...(kept || {}) };
        undoStack = [];
        boxUndo.clear();
        // A check started for the set shown before answers to nobody now.
        detecting.clear();
        detectLine = Promise.resolve();
        const found = await readPictures();
        if (mine !== generation) return false;
        pictures = found;
        state = { ...state, order: orderFor(state.choice, state.order) };
        if (!state.order.length) state = { ...state, step: 'pick' };
        return true;
    }

    /**
     * Batches, newest first: pictures of one prompt together, single ones in groups.
     * @returns {Array<{ items: object[], singles: boolean }>}
     */
    function batchesOf(list) {
        const open = new Map();
        const byPrompt = [];
        // Oldest first, so new pictures add batches instead of re-cutting the old ones.
        [...list].reverse().forEach((picture) => {
            const batch = picture.run_key ? open.get(picture.run_key) : null;
            if (batch && timeOf(picture) - timeOf(batch.at(-1)) <= SAME_PROMPT_GAP_MS) {
                batch.push(picture);
                return;
            }
            const started = [picture];
            byPrompt.push(started);
            if (picture.run_key) open.set(picture.run_key, started);
        });
        const batches = [];
        byPrompt.forEach((items) => {
            const last = batches.at(-1);
            if (items.length === 1 && last?.singles && last.items.length < SINGLES_TOGETHER) last.items.push(items[0]);
            else batches.push({ items: [...items], singles: items.length === 1 });
        });
        return batches.reverse();
    }

    function choose(ids, value) {
        if (!ids.length) return;
        undoStack.push(ids.map((id) => [id, state.choice[id]]));
        const choice = { ...state.choice };
        ids.forEach((id) => {
            if (value) choice[id] = value;
            else delete choice[id];
        });
        change({ choice, order: orderFor(choice, state.order) });
    }

    function undo() {
        const last = undoStack.pop();
        if (!last) return null;
        const choice = { ...state.choice };
        last.forEach(([id, value]) => {
            if (value) choice[id] = value;
            else delete choice[id];
        });
        change({ choice, order: orderFor(choice, state.order) });
        return last.map(([id]) => id);
    }

    function setBoxes(id, boxes) {
        boxUndo.set(id, [...(boxUndo.get(id) || []), state.boxes[id]]);
        change({ boxes: { ...state.boxes, [id]: boxes } });
    }

    const canUndoBoxes = (id) => Boolean(boxUndo.get(id)?.length);

    function undoBoxes(id) {
        if (!canUndoBoxes(id)) return;
        const steps = boxUndo.get(id);
        boxUndo.set(id, steps.slice(0, -1));
        change({ boxes: { ...state.boxes, [id]: steps.at(-1) } });
    }

    const agree = (ids) => change({ ok: [...new Set([...state.ok, ...ids])] });

    async function detectNow(id) {
        const mine = generation;
        let boxes = [];
        let failed = false;
        try {
            // Without an answer the detector that is there looks at the picture.
            await window.offerAnimePair?.();
            const answer = await api().post('/api/censor/detect', {
                image_id: id, model_type: 'legacy', shape: 'box', upright: true, confidence_threshold: DETECT_CONFIDENCE,
            });
            // A general model that knows none of these parts did not check anything.
            failed = Array.isArray(answer.model_classes) && !answer.model_classes.some((name) => COVERED_CLASSES.has(String(name).toLowerCase()));
            boxes = answer.detections
                .filter((found) => COVERED_CLASSES.has(String(found.class ?? found.label).toLowerCase()))
                .map((found) => found.box.map(Math.round));
        } catch (_error) {
            failed = true;
        }
        if (mine !== generation) return;
        change({
            boxes: { ...state.boxes, [id]: boxes },
            failed: failed ? [...new Set([...state.failed, id])] : state.failed.filter((other) => other !== id),
        });
    }

    /** Find what to cover, one picture at a time; resolves once this picture's areas are known. */
    function detect(id) {
        if (state.boxes[id]) return Promise.resolve();
        if (!detecting.has(id)) {
            const run = detectLine.then(() => (state.choice[id] === 'keep' ? detectNow(id) : undefined)).finally(() => { if (detecting.get(id) === run) detecting.delete(id); });
            detectLine = run;
            detecting.set(id, run);
        }
        return detecting.get(id);
    }

    function forgetFailed() {
        const boxes = { ...state.boxes };
        state.failed.forEach((id) => {
            if (!boxes[id]?.length) delete boxes[id];
        });
        change({ boxes, failed: [] });
    }

    /** The set is out: what was looked at does not come back; returns how to put it back. */
    function startNext() {
        const before = { state, pictures, library };
        const done = new Set(Object.keys(state.choice).map(Number));
        pictures = pictures.filter((picture) => !done.has(picture.id));
        undoStack = [];
        boxUndo.clear();
        change({ ...fresh(), days: state.days, folder: state.folder, seen: [...new Set([...state.seen, ...done])] });
        return () => {
            // Another library is open by now: its own set stays as it is.
            if (library !== before.library) return false;
            pictures = before.pictures;
            state = before.state;
            save();
            return true;
        };
    }

    window.addEventListener('pagehide', () => {
        if (!saveTimer) return;
        window.clearTimeout(saveTimer);
        saveTimer = 0;
        send({ keepalive: JSON.stringify(state).length < KEEPALIVE_LIMIT });
    });

    window.MakeSetState = Object.freeze({
        get: () => state,
        pictures: () => pictures,
        canUndo: () => undoStack.length > 0,
        batches: () => batchesOf(pictures),
        batchesOf, load, change, choose, undo, setBoxes, undoBoxes, canUndoBoxes, agree, detect, forgetFailed, startNext,
    });
})();
