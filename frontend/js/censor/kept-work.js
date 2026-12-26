/**
 * Censor Editor - censoring that is not saved yet outlives the window.
 *
 * Every change of a queued picture is written to the browser's own database at
 * once: the pixels of a normal picture, the list of edits of a large
 * one. A saved or removed picture leaves it. After a reload, a crash or a
 * power cut the queue comes back with its censoring; what cannot be brought
 * back is told, a picture never looks censored without its pixels.
 *
 * Load order is pinned in index.html - see censor/state.js for the full note.
 */
const CensorWork = (() => {
    const DATABASE = 'sd-image-sorter-censor';
    const STORE = 'work';
    // Between two writes, while one change follows the other.
    const WRITE_EVERY_MS = 400;
    // A queue that is only put aside is off the page for a moment: it is not gone.
    const DROP_AFTER_MS = 50;
    // After a reload the page before this one may hold the work a moment longer.
    const OWNER_WAIT_MS = 1000;
    // Work of another copy of the program under the same address is left alone this long.
    const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
    const FIELDS = ['currentDataUrl', 'editOperations', 'isProcessed', 'isModified', 'autoDetection', 'places', 'isDoneHere'];

    // id -> what was written last, or null: it is there, but not on the page (yet).
    const stored = new Map();
    const owned = new Map();
    let opening = null;
    let timer = null;
    let writtenAt = -WRITE_EVERY_MS;
    let dropTimer = null;
    let turn = Promise.resolve();
    let returning = null;
    let hasWarned = false;

    /* ---- The database ---- */

    function open() {
        opening ??= new Promise((resolve, reject) => {
            const request = indexedDB.open(DATABASE, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const database = request.result;
                database.onclose = () => { opening = null; };
                database.onversionchange = () => { database.close(); opening = null; };
                resolve(database);
            };
        }).catch((error) => {
            opening = null;
            throw error;
        });
        return opening;
    }

    async function ask(mode, make) {
        const database = await open();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE, mode, { durability: 'strict' });
            const request = make(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(transaction.error);
        });
    }

    /**
     * Two windows show the same queue, but only one keeps and brings back its
     * covers: else the older copy of one window would replace or drop the newer
     * one of the other. The first one has it until it is closed.
     */
    function isOwner(library) {
        if (owned.has(library)) return owned.get(library);
        const asking = new Promise((resolve) => {
            navigator.locks.request(`${DATABASE}:${library}`, { signal: AbortSignal.timeout(OWNER_WAIT_MS) }, () => {
                resolve(true);
                return new Promise(() => {});
            }).catch(() => {
                owned.delete(library);
                resolve(false);
            });
        });
        owned.set(library, asking);
        return asking;
    }

    /* ---- One picture as a record: every picture inside it once, as a file ---- */

    const isPicture = (value) => typeof value === 'string' && value.startsWith('data:');

    function walk(value, change) {
        const changed = change(value);
        if (changed !== undefined) return changed;
        if (Array.isArray(value)) return value.map((one) => walk(one, change));
        if (value && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, walk(one, change)]));
        }
        return value;
    }

    const fileOf = async (url) => (await fetch(url)).blob();

    const urlOf = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });

    /** The server forgets the masks it made; the edit of a large picture takes its own along. */
    async function withItsMask(operation) {
        if (!operation?.mask_ref || operation.mask_data) return operation;
        const [left, top, right, bottom] = operation.mask_bounds || [];
        const answer = await fetch(buildCensorMaskCacheUrl(operation.mask_ref, right - left, bottom - top));
        if (!answer.ok) throw new Error(`The mask of an edit is gone (${answer.status})`);
        const { mask_ref: _gone, ...rest } = operation;
        return { ...rest, mask_data: await urlOf(await answer.blob()) };
    }

    async function recordOf(item, library) {
        const work = Object.fromEntries(FIELDS.map((name) => [name, item[name]]));
        work.editOperations = await Promise.all((item.editOperations || []).map(withItsMask));
        const urls = [];
        const packed = walk(work, (value) => {
            if (!isPicture(value)) return undefined;
            if (!urls.includes(value)) urls.push(value);
            return { picture: urls.indexOf(value) };
        });
        return {
            id: item.id,
            library,
            at: Date.now(),
            filename: item.originalFilename,
            outputFilename: item.outputFilename,
            width: item.width,
            height: item.height,
            work: packed,
            pictures: await Promise.all(urls.map(fileOf)),
        };
    }

    async function workOf(record) {
        const urls = await Promise.all(record.pictures.map(urlOf));
        return walk(record.work, (value) => (value && typeof value === 'object' && 'picture' in value ? urls[value.picture] : undefined));
    }

    /* ---- Writing ---- */

    const isUnsaved = (item) => itemHasCensorContent(item) && !isCensorSaveCurrent(item);
    const stateOf = (item) => ({ url: item.currentDataUrl, operations: [...(item.editOperations || [])], places: item.places, isDone: item.isDoneHere });

    /** The database holds this picture as it is now. */
    function isKept(item) {
        const last = stored.get(item.id);
        const operations = item.editOperations || [];
        return Boolean(last) && last.url === item.currentDataUrl && last.places === item.places && last.isDone === item.isDoneHere
            && last.operations.length === operations.length && last.operations.every((one, index) => one === operations[index]);
    }

    /** Pictures that were saved, cleared or taken out of the queue. */
    function dropDone() {
        dropTimer = null;
        const here = new Map(censorWorkQueues().flatMap(({ queue }) => queue).map((item) => [item.id, item]));
        [...stored].forEach(([id, last]) => {
            const item = here.get(id);
            if (item && (last === null || isUnsaved(item))) return;
            stored.delete(id);
            turn = turn.then(() => ask('readwrite', (store) => store.delete(id)))
                .catch((error) => Logger.warn('Finished censoring could not be dropped', error));
        });
    }

    const dropSoon = () => { dropTimer ??= setTimeout(dropDone, DROP_AFTER_MS); };

    async function writeChanged() {
        let hasWritten = false;
        for (const { library, queue } of censorWorkQueues()) {
            const changed = queue.filter((item) => isUnsaved(item) && !isKept(item));
            if (!changed.length || !await isOwner(library)) continue;
            for (const item of changed) {
                const now = stateOf(item);
                try {
                    const record = await recordOf(item, library);
                    await ask('readwrite', (store) => store.put(record));
                    stored.set(item.id, now);
                    hasWritten = true;
                } catch (error) {
                    Logger.warn('Unsaved censoring could not be kept', error);
                    // What was kept before is no longer how the picture looks: it must not come back as if it were.
                    if (stored.delete(item.id)) await ask('readwrite', (store) => store.delete(item.id)).catch(() => {});
                    if (hasWarned) continue;
                    hasWarned = true;
                    window.App?.showToast?.(censorT('censor.workNotKept', null,
                        'The browser could not keep the unsaved censoring. Save it before you close the program.'), 'warning');
                }
            }
        }
        dropSoon();
        if (hasWritten) persistCensorQueue({ hasNewWork: true });
    }

    function writeSoon() {
        clearTimeout(timer);
        timer = null;
        writtenAt = performance.now();
        turn = turn.then(writeChanged);
    }

    /** Something in the queue changed. */
    function note() {
        dropSoon();
        timer ??= setTimeout(writeSoon, Math.max(0, writtenAt + WRITE_EVERY_MS - performance.now()));
    }

    /* ---- Coming back ---- */

    /** The user's queue of this library, wherever it is now: on the page or put aside. */
    const queueOf = (library) => censorWorkQueues().find((one) => one.library === library)?.queue || [];

    /** The records of this library whose picture is still the same one; null when another window has them. */
    async function findRecords(library) {
        if (!await isOwner(library)) return null;
        const all = await ask('readonly', (store) => store.getAll());
        const mine = all.filter((record) => !record.library || record.library === library);
        if (!mine.length) return new Map();
        const { images } = await window.App.loadSelectionData(mine.map((record) => record.id));
        const now = new Map(images.map((image) => [image.id, image]));
        const isSame = (record, image) => image?.filename === record.filename
            && (!image.width || !record.width || (image.width === record.width && image.height === record.height));
        const records = new Map();
        mine.forEach((record) => {
            if (isSame(record, now.get(record.id))) {
                records.set(record.id, record);
                return;
            }
            if (Date.now() - record.at > FORGET_AFTER_MS) ask('readwrite', (store) => store.delete(record.id)).catch(() => {});
        });
        return records;
    }

    async function apply(item, record) {
        const work = await workOf(record);
        // Censored again before this arrived: the newer work stays.
        if (itemHasCensorContent(item)) return;
        Object.assign(item, work);
        if (shouldUseProxyEditMode(item)) await renderProxyPreviewDataForItem(item);
        stored.set(item.id, stateOf(item));
    }

    function bring({ applying }, records, item) {
        if (!applying.has(item.id)) applying.set(item.id, apply(item, records.get(item.id)));
        return applying.get(item.id);
    }

    /** The censoring of this picture is on its way: a promise, or null when nothing is. */
    function of(item) {
        const mine = returning;
        if (!mine || !queueOf(mine.library).includes(item)) return null;
        return mine.ready
            .then((records) => (records?.has(item.id) ? bring(mine, records, item) : null))
            .catch(() => null);
    }

    /**
     * Brings the censoring back for the queue on the page. Pictures the queue lost
     * (a power cut keeps the newest list from being written) join it again.
     */
    function restore(library) {
        const mine = { library, ready: turn.then(() => findRecords(library)), applying: new Map() };
        returning = mine;
        mine.done = bringAll(mine).finally(() => { if (returning === mine) returning = null; });
        return mine.done;
    }

    /** Answers whose censoring came back, and whether another window has it. */
    async function bringAll(mine) {
        const { library } = mine;
        const cameBack = new Set();
        let isWhole = true;
        try {
            const records = await mine.ready;
            if (!records) return { cameBack, isWhole, isElsewhere: true };
            if (CensorState.queue === queueOf(library)) {
                const missing = [...records.values()].filter(({ id }) => !CensorState.queue.some((item) => item.id === id));
                appendCensorQueueImages(missing).forEach((item) => { item.outputFilename = records.get(item.id).outputFilename || item.outputFilename; });
            }
            const queue = queueOf(library).filter(({ id }) => records.has(id));
            queue.filter(({ id }) => !stored.has(id)).forEach(({ id }) => stored.set(id, null));
            for (const item of queue) {
                try {
                    await bring(mine, records, item);
                    cameBack.add(item.id);
                } catch (error) {
                    isWhole = false;
                    Logger.error('The censoring of a picture could not be brought back', error);
                }
            }
        } catch (error) {
            isWhole = false;
            Logger.error('Unsaved censoring could not be brought back', error);
        }
        return { cameBack, isWhole, isElsewhere: false };
    }

    /** Waits until nothing is on its way: a batch must not take a picture for an uncensored one. False: some of it did not arrive. */
    const settled = async () => !returning || (await returning.done).isWhole;

    document.addEventListener('visibilitychange', () => {
        if (document.hidden && timer) writeSoon();
    });
    window.addEventListener('pagehide', () => {
        if (timer) writeSoon();
    });

    return { note, isKept, of, restore, settled };
})();
