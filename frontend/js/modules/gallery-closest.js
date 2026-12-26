/**
 * The closest pictures, after the last exact result of a Gallery search.
 *
 * The search box is exact: "girl reading under a tree" or 下雨天撑伞的女孩 found
 * nothing, although the library has such pictures. POST /api/images/closest
 * reads the same words one by one, in the tags and in the prompts, and needs no
 * model. What it finds stands in a section of its own under the exact results,
 * best first: the pictures that match every word, then those with some of them.
 * The section says how each word was read and which ones it could not use.
 *
 * An optional model also looks at the pictures themselves. One quiet line offers
 * it when the words alone found little, and says how far it is while it looks.
 *
 * Pictures that match every word are results like the exact ones: the numbers
 * above the grid, "select all" and "invert" take them in from the start, also
 * while more exact results wait to be loaded. Everything a card can do works
 * here too: open, previous / next, heart, select, menu, drag.
 */
(function initGalleryClosest(global) {
    'use strict';

    /** Pictures asked for at first and with every press of "show more"; the most one answer brings. */
    const PAGE = 60;
    const MOST = 500;
    /** A pasted prompt has more words than anybody reads back. */
    const LISTED = 12;
    /** How often the page asks how far looking at the pictures is. */
    const LOOK_AGAIN_MS = 3000;
    /** What looking at the pictures does: what the line says, and its button. */
    const LOOKING = {
        running: ['closest.sightRunning', 'Looking at your pictures too: {n} to go. Results get better as it goes.', 'pause'],
        waiting: ['closest.sightWaiting', 'Looking at your pictures too: {n} to go. It goes on when the other work is done.', 'pause'],
        paused: ['closest.sightPaused', 'Looking at your pictures is paused: {n} to go.', 'resume'],
        stopped: ['closest.sightStopped', 'Looking at your pictures stopped with an error: {n} to go.', 'retry'],
    };
    const SIGHT_BUTTONS = {
        get: ['closest.sightGet', 'Download the model'],
        pause: ['closest.sightPause', 'Pause'],
        resume: ['closest.sightResume', 'Go on'],
        retry: ['closest.retry', 'Try again'],
    };
    /** Headings for the pictures that match every word: [one picture, several]. */
    const TITLES = {
        word: [
            ['closest.wordOne', '1 picture matches “{word}”'],
            ['closest.word', '{n} pictures match “{word}”'],
        ],
        wordMore: [
            ['closest.wordMoreOne', '1 more picture matches “{word}”'],
            ['closest.wordMore', '{n} more pictures match “{word}”'],
        ],
        // "hat or glasses": a picture need not have every word.
        fit: [
            ['closest.fitOne', '1 picture matches your search'],
            ['closest.fit', '{n} pictures match your search'],
        ],
        fitMore: [
            ['closest.fitMoreOne', '1 more picture matches your search'],
            ['closest.fitMore', '{n} more pictures match your search'],
        ],
        every: [
            ['closest.everyOne', '1 picture matches every word'],
            ['closest.every', '{n} pictures match every word'],
        ],
        everyMore: [
            ['closest.everyMoreOne', '1 more picture matches every word'],
            ['closest.everyMore', '{n} more pictures match every word'],
        ],
        others: [
            ['closest.othersOne', '1 picture matches all the other words'],
            ['closest.others', '{n} pictures match all the other words'],
        ],
    };
    const LAYOUT_CLASSES = ['large', 'waterfall', 'selection-mode'];
    const NONE = Object.freeze([]);

    const byId = (id) => document.getElementById(id);
    const app = () => global.App || null;
    const count = (n) => Number(n).toLocaleString();
    const tr = (key, fallback, params) => (
        typeof global.appT === 'function' ? global.appT(key, fallback, params) : fallback
    );

    /** The last answer: its search, its request and every picture taken from it so far. */
    let found = null;
    /** The search that got no answer (`key`), and the `error` that says why. */
    let failure = null;
    /** The search whose results are on the page; '' for one without words and while others load. */
    let pageKey = '';
    /** The one before that, in case the others do not load. */
    let heldKey = '';
    let isAsking = false;
    let running = Promise.resolve();
    let turn = 0;
    /** Two of the Gallery's virtual lists, made for `mode`: every word, some of the words. */
    let lists = [null, null];
    let mode = '';
    /** The next question how far looking at the pictures is. */
    let nextLook = 0;

    // ------------------------------------------------------------------
    // Asking
    // ------------------------------------------------------------------

    /** The request for the words searched for, or null when there is nothing to ask. */
    function currentRequest() {
        const { AppState } = app() || {};
        const typed = AppState && global.GalleryToolbar?.wordsAndOtherFilters?.();
        if (!typed) return null;
        return {
            words: typed.words,
            filters: global.buildSelectionFilterRequest(typed.filters),
            shown: global.buildSelectionFilterRequest(AppState.filters),
        };
    }

    /** What tells one search from another. The order of the exact results does not. */
    function keyOf(request) {
        if (!request) return '';
        const library = global.LibraryWorkspace?.getCurrentLibraryId?.() || '';
        return JSON.stringify([library, request.words, { ...request.filters, sortBy: '' }]);
    }

    /** The answer for the search on the page, once it is there. */
    function current() {
        return found && found.key === pageKey ? found : null;
    }

    /** What the section shows: 'found', 'failed', 'looking', or '' for nothing at all. */
    function stateNow() {
        // The exact results come first, down to the last one.
        if (!pageKey || app().AppState.pagination?.hasMore) return '';
        if (current()?.pictures.length) return 'found';
        if (failure?.key === pageKey) return 'failed';
        return isAsking && !current() ? 'looking' : '';
    }

    /** The answer with its first `many` pictures. */
    async function ask(request, many) {
        const post = (offset) => app().API.post('/api/images/closest', {
            ...request, offset, limit: Math.min(MOST, many - offset),
        });
        let answer = await post(0);
        let pictures = answer.images;
        while (answer.images.length && pictures.length < Math.min(many, answer.image_ids.length)) {
            answer = await post(pictures.length);
            pictures = [...pictures, ...newOnes(answer.images, pictures)];
        }
        return { ...answer, images: pictures };
    }

    /** A file that vanished between two answers moves the list up: no picture comes twice. */
    function newOnes(pictures, drawn) {
        const known = new Set(drawn.map((picture) => picture.id));
        return pictures.filter((picture) => !known.has(picture.id));
    }

    /** Fresh results are on the page: look for the closest pictures of their search. */
    function refresh() {
        const request = currentRequest();
        if (request) running = look(request, keyOf(request));
        else clear();
    }

    async function look(request, key) {
        const mine = ++turn;
        const isSame = found?.key === key;
        const isOnPage = isSame && pageKey === key;
        pageKey = key;
        heldKey = '';
        failure = null;
        isAsking = true;
        // What is on the page stays until the same search is answered again.
        if (!isOnPage) draw();
        let answer = null;
        let problem = null;
        try {
            // Asked again (a job finished, another order): as many as the reader had opened.
            answer = await ask(request, Math.max(PAGE, isSame ? found.pictures.length : 0));
        } catch (error) {
            problem = error;
        }
        if (mine !== turn) return;
        isAsking = false;
        if (answer) {
            found = { key, request, answer, pictures: answer.images, ended: false };
        } else if (isSame) {
            sayFailed(problem);
        } else {
            found = null;
            failure = { key, error: problem };
        }
        draw();
    }

    /** Other results are loading: the closest pictures of the last search go. Another order is the same search. */
    function hold() {
        if (!pageKey || keyOf(currentRequest()) === pageKey) return;
        heldKey = pageKey;
        pageKey = '';
        draw();
    }

    /** They did not load: the page shows the last results again, and what stood under them. */
    function release() {
        if (!heldKey) return;
        pageKey = heldKey;
        heldKey = '';
        draw();
    }

    function clear() {
        const wasOpen = Boolean(pageKey || heldKey || found || failure);
        turn += 1;
        found = null;
        failure = null;
        pageKey = '';
        heldKey = '';
        isAsking = false;
        if (wasOpen) draw();
    }

    /** Resolves when no search waits for its answer any more. */
    async function answered() {
        let asked;
        do {
            asked = running;
            await asked;
        } while (asked !== running);
    }

    function sayFailed(error) {
        const reason = global.ServerWatch.reasonOf(error);
        app().showToast?.(tr('closest.failed', 'Could not look for the closest pictures: {reason}', { reason }), 'error');
    }

    /** Whether the answer names pictures that are not on the page yet. */
    function hasMore() {
        return stateNow() === 'found' && !found.ended && found.pictures.length < found.answer.image_ids.length;
    }

    /** The next ones, also for the large view when it comes to the last one. Resolves once they are on the page. */
    let growing = null;
    function more() {
        if (!hasMore()) return Promise.resolve();
        growing ||= showMore().finally(() => { growing = null; });
        return growing;
    }

    async function showMore() {
        const button = byId('gallery-closest-more');
        const asked = current();
        if (!asked) return;
        button.disabled = true;
        try {
            const from = asked.pictures.length;
            const answer = await app().API.post('/api/images/closest', { ...asked.request, offset: from, limit: PAGE });
            if (asked !== found) return;
            const fresh = newOnes(answer.images, asked.pictures);
            found = { ...asked, answer, pictures: [...asked.pictures, ...fresh], ended: !fresh.length };
            draw({ grown: true });
        } catch (error) {
            sayFailed(error);
        } finally {
            button.disabled = false;
        }
    }

    /** Every picture that matches all the words, the exact results first, as one set to work with. */
    async function openAsSet() {
        const closest = everyWordIds();
        if (!closest.length) return;
        // The button stands under the last exact result: all of them are loaded.
        const exact = app().AppState.images.map((picture) => picture.id);
        if (await global.GalleryPin.open([...exact, ...closest], { source: 'words', sortBy: 'set_order' })) {
            // "Work with": the bar with everything a selection can do stands ready.
            app().setSelectionMode?.(true);
        }
    }

    /** How many pictures match every word beside the exact results. */
    function everyWord() {
        return current()?.answer.complete || 0;
    }

    /** The same, by generator, whichever source tab is chosen. */
    function everyWordBySource() {
        return current()?.answer.complete_by_generator || {};
    }

    /** Those pictures; none once the filters are no longer those of the page. */
    function everyWordIds() {
        if (!everyWord() || keyOf(currentRequest()) !== pageKey) return NONE;
        return current().answer.image_ids.slice(0, everyWord());
    }

    /** Every picture the search on the page lists under its exact results, drawn or not. */
    function knownIds() {
        const now = current();
        return now ? [...now.answer.image_ids, ...now.pictures.map((picture) => picture.id)] : NONE;
    }

    // ------------------------------------------------------------------
    // Drawing
    // ------------------------------------------------------------------

    /** The numbers above the grid and the "select all" button take in the pictures that match every word. */
    function countAgain() {
        if (!app().AppState.isLoading) global.applyGalleryCountLabel?.();
        global.renderGeneratorTabCountsAgain?.();
        app().updateSelectionUI?.();
    }

    function dropLists() {
        lists.forEach((list) => list?.destroy());
        lists = [null, null];
    }

    /** The section, the "no matches" card and the numbers as they are now. */
    function draw({ grown = false } = {}) {
        const state = stateNow();
        const exact = app().AppState.images.length;
        const section = byId('gallery-closest');
        section.hidden = !state;
        section.classList.toggle('is-looking', state === 'looking');
        section.classList.toggle('is-failed', state === 'failed');
        // The card waits for the answer, and steps back for one that says more than it does.
        const card = byId('gallery-empty-state');
        card?.classList.toggle('is-looking', state === 'looking' && !exact);
        card?.classList.toggle('has-closest', !exact && (state === 'found' || state === 'failed'));
        if (state === 'found') drawFound(exact, grown);
        else dropLists();
        if (state === 'failed') drawFailure(exact);
        drawReading(!state && !exact && current()?.answer, byId('gallery-empty-reading'));
        // A slow answer (a whole prompt) says what it is doing.
        if (state === 'looking') byId('gallery-closest-title').textContent = tr('closest.looking', 'Looking for the closest pictures…');
        drawSight(state, exact);
        countAgain();
    }

    function drawFailure(exact) {
        byId('gallery-closest-title').textContent = exact
            ? tr('closest.failedTitle', 'The closest pictures could not be looked up')
            : tr('closest.failedNone', 'No exact match, and the closest pictures could not be looked up');
        const line = byId('gallery-closest-reading');
        line.textContent = global.ServerWatch.reasonOf(failure.error);
        line.hidden = false;
    }

    function drawFound(exact, grown) {
        const { answer, pictures } = found;
        const all = answer.complete;
        if (mode !== app().AppState.viewMode) dropLists();
        mode = app().AppState.viewMode;
        byId('gallery-closest-title').textContent = titleFor(answer, exact);
        drawReading(answer, byId('gallery-closest-reading'), isGuess(answer, exact));
        fill(0, pictures.slice(0, all), grown);
        fill(1, pictures.slice(all), grown);
        // No number here: the list stops at the closest few hundred, it does not count them.
        // Without a first group the title above says what these are.
        const some = byId('gallery-closest-some');
        some.hidden = !all || pictures.length <= all;
        some.textContent = answer.looking?.took_part
            ? tr('closest.someLooked', 'Some of the words, or a picture that looks like them, the closest first')
            : tr('closest.some', 'Some of the words, the closest first');
        drawButtons(exact, all, hasMore());
        follow();
    }

    /** One word that nothing written says: only how the pictures look was asked. */
    const isGuess = ({ complete, words, looking }, exact) => !complete && !exact && looking?.took_part && words.length === 1 && !words[0].pictures;

    /** What the first pictures of the section are. */
    function titleFor(answer, exact) {
        const { complete, words } = answer;
        if (!complete) {
            if (exact) return tr('closest.titleAlso', 'These pictures come close too');
            if (isGuess(answer, exact)) {
                return tr('closest.titleLooks', 'No tag or prompt says “{word}”. These are guesses from how the pictures look and may be wrong', { word: words[0].word });
            }
            return words.length === 1
                ? tr('closest.titleNoneWord', 'No picture matches “{word}”. These come closest', { word: words[0].word })
                : tr('closest.titleNone', 'No picture matches every word. These come closest');
        }
        let kind = exact ? 'everyMore' : 'every';
        if (words.length === 1 && !words[0].without) kind = exact ? 'wordMore' : 'word';
        else if (!exact && words.some((word) => (word.without ? !word.known : !word.pictures))) kind = 'others';
        else if (words.some((word) => word.either)) kind = exact ? 'fitMore' : 'fit';
        const [key, fallback] = TITLES[kind][complete === 1 ? 0 : 1];
        return tr(key, fallback, { n: count(complete), word: words[0].word });
    }

    function drawButtons(exact, all, isMore) {
        const open = byId('gallery-closest-open');
        const together = count(exact + all);
        open.hidden = !all || exact + all < 2;
        open.querySelector('span').textContent = exact
            ? tr('closest.openAll', 'Work with all {n} as a set, the exact ones too', { n: together })
            : tr('closest.open', 'Work with the {n} as a set', { n: together });
        byId('gallery-closest-more').hidden = !isMore;
    }

    /** A typed "flowers" is in the tag "flower field": it was read as itself. */
    function isInItsTags({ word, tags }) {
        const stem = (part) => part.toLowerCase().replace(/(?<=[a-z]{3})(s|ing|ed)$/, '');
        const partsOf = (text) => text.split(/[_\s]+/).map(stem);
        return tags.some((tag) => partsOf(word).every((part) => partsOf(tag).includes(part)));
    }

    /** "雨 = rain" for a word read as something else, the word alone for one read as itself. */
    function asRead(word) {
        if (!word.tags.length || isInItsTags(word)) return word.word;
        return `${word.word} = ${tagsOf(word)}`;
    }

    /** What each word of `list` was read as; "hat or glasses" stays one thing. */
    function asChoices(list, words) {
        const isTied = (word, at) => word.either && at > 0 && words[words.indexOf(word) - 1] === list[at - 1];
        return list.reduce((said, word, at) => (isTied(word, at)
            ? [...said.slice(0, -1), `${said.at(-1)} ${tr('closest.or', 'or')} ${asRead(word)}`]
            : [...said, asRead(word)]), []);
    }

    /** The tags a word stands for. */
    const tagsOf = (word) => word.tags.map((tag) => tag.replace(/_/g, ' ')).join(' / ');

    /** "red umbrella (closest: umbrella)" for a word no picture has, when something comes near it. */
    function asMissing(word) {
        return word.nearest
            ? tr('closest.nearest', '{word} (closest: {tags})', { word: word.word, tags: tagsOf(word) })
            : asRead(word);
    }

    /**
     * Every word typed, in one of four places of `line`: what it was read as, what
     * must not be there, what no picture has, what could not be read. Without an
     * `answer` the line goes. `isTitled`: the title says already that nothing written has the word.
     */
    function drawReading(answer, line, isTitled = false) {
        line.hidden = !answer;
        if (!answer) return;
        const { words, left_out: leftOut, looking } = answer;
        const wanted = words.filter((word) => word.known && !word.without);
        const missing = wanted.filter((word) => !isHere(word)).map(asMissing);
        const unknown = words.filter((word) => !word.known && !word.without).map(asRead);
        // Nobody looks for what must not be there.
        const unknownWithout = words.filter((word) => !word.known && word.without).map(asRead);
        const read = asChoices(wanted.filter(isHere), words);
        // One word read as itself is in the title already.
        const isPlain = words.length === 1 && read[0] === words[0].word;
        const unwritten = [...missing, ...unknown].filter((word) => !isTitled || word !== words[0].word);
        line.replaceChildren(...[
            readingPart('closest.readAs', 'Read as: {words}', isPlain ? [] : read),
            readingPart('closest.without', 'Without: {words}', words.filter((word) => word.known && word.without).map(asRead)),
            // The pictures were looked at for these words all the same.
            ...(looking?.took_part ? [
                readingPart('closest.notWritten', 'In no tag or prompt: {words}', unwritten),
                readingPart('closest.unknown', 'Not understood: {words}', unknownWithout),
            ] : [
                readingPart('closest.notWritten', 'In no tag or prompt: {words}', missing),
                readingPart('closest.unknown', 'Not understood: {words}', [...unknown, ...unknownWithout]),
            ]),
            readingPart('closest.leftOut', 'Not looked at: the last {words} words', leftOut ? [count(leftOut)] : []),
        ].filter(Boolean));
        line.hidden = !line.childElementCount;
    }

    /** A picture has this word, and not only something near it. */
    const isHere = (word) => word.pictures && !word.nearest;

    /** Nothing matches everything, or a word was found nowhere: looking at the pictures could help. */
    function isWeak({ complete, words }, exact) {
        return !(exact || complete) || words.some((word) => !word.without && !isHere(word));
    }

    /** What the line about looking at the pictures says, and what its button does; null for no line. */
    function sightLine(answer, exact) {
        const { installed, waiting, state, download_mb: size } = answer.looking || {};
        if (installed === false) {
            return isWeak(answer, exact) ? {
                text: tr('closest.sightOffer', 'Only tags and prompts were searched. A model ({size} MB) can also look at the pictures themselves.', { size }),
                action: 'get',
            } : null;
        }
        if (!waiting || !LOOKING[state]) return null;
        const [key, fallback, action] = LOOKING[state];
        return { text: tr(key, fallback, { n: count(waiting) }), action };
    }

    /** One quiet line under the reading, or in the "no matches" card when nothing came close. */
    function drawSight(state, exact) {
        global.clearTimeout(nextLook);
        const line = byId('gallery-sight');
        const answer = current()?.answer;
        const isCard = !state && !exact;
        const says = answer && (state === 'found' || isCard) ? sightLine(answer, exact) : null;
        line.hidden = !says;
        if (!says) return;
        const reading = byId(isCard ? 'gallery-empty-reading' : 'gallery-closest-reading');
        if (reading.nextElementSibling !== line) reading.after(line);
        line.querySelector('span').textContent = says.text;
        const button = byId('gallery-sight-btn');
        button.dataset.action = says.action;
        button.textContent = tr(...SIGHT_BUTTONS[says.action]);
        if (says.action === 'pause') nextLook = global.setTimeout(lookAgain, LOOK_AGAIN_MS);
    }

    /** How far is it? Once every picture was looked at, the search is asked again. */
    async function lookAgain() {
        if (document.hidden) {
            nextLook = global.setTimeout(lookAgain, LOOK_AGAIN_MS);
            return;
        }
        const asked = found;
        try {
            sayHowFar(asked, await app().API.get('/api/images/closest/looking'));
        } catch (error) {
            // The program is busy or gone (its own notice says so): the line stays as it is.
            if (asked === found) nextLook = global.setTimeout(lookAgain, LOOK_AGAIN_MS);
        }
    }

    function sayHowFar(asked, status) {
        if (asked !== found || !current()) return;
        if (status.state === 'idle') {
            refresh();
            return;
        }
        const looking = { ...found.answer.looking, ...status };
        found = { ...found, answer: { ...found.answer, looking } };
        drawSight(stateNow(), app().AppState.images.length);
    }

    /** The line's button: get the model, pause, go on, try again. */
    async function pressSight() {
        const button = byId('gallery-sight-btn');
        const { action } = button.dataset;
        const asked = found;
        button.disabled = true;
        try {
            if (action === 'get') {
                const outcome = await global.ensureFeatureModel?.('siglip2', {
                    label: tr('closest.sightModel', 'Search by what pictures show'),
                    sizeHint: `${asked.answer.looking.download_mb} MB`,
                });
                if (outcome?.ok) refresh();
            } else {
                const what = action === 'pause' ? 'pause' : 'resume';
                sayHowFar(asked, await app().API.post(`/api/images/closest/looking/${what}`, {}));
            }
        } catch (error) {
            app().showToast?.(global.ServerWatch.reasonOf(error), 'error');
        } finally {
            button.disabled = false;
        }
    }

    /** One part of the line, the words in it brighter than what is said about them. */
    function readingPart(key, fallback, words) {
        if (!words.length) return null;
        const listed = words.slice(0, LISTED).join(tr('closest.wordSeparator', ', '));
        const more = words.length - LISTED;
        const [before, after = ''] = tr(key, fallback).split('{words}');
        const part = document.createElement('span');
        const list = document.createElement('b');
        list.textContent = more > 0 ? `${listed} ${tr('closest.andMore', 'and {n} more', { n: count(more) })}` : listed;
        part.append(before, list, after);
        return part;
    }

    /** One group of pictures. */
    function fill(group, pictures, grown) {
        const grid = byId(['gallery-closest-first', 'gallery-closest-rest'][group]);
        grid.hidden = !pictures.length;
        const list = lists[group];
        if (!pictures.length) {
            list?.destroy();
            lists[group] = null;
        } else if (!list) {
            lists[group] = makeList(grid, pictures);
        } else if (grown) {
            list.appendItems(pictures.slice(list.items.length));
        } else {
            list.setItems(pictures);
        }
    }

    /** The Gallery's own virtual list: the same card sizes, thumbnails and layouts as the results above. */
    function makeList(grid, pictures) {
        const gallery = global.Gallery;
        LAYOUT_CLASSES.forEach((name) => grid.classList.toggle(name, name === mode));
        const options = gallery._buildVirtualListOptions(grid, gallery._getScrollContainer(), mode);
        const List = mode === 'waterfall' ? global.WaterfallVirtualList : global.VirtualList;
        const list = new List({
            ...options,
            renderItem: drawCard,
            config: { ...options.config, ...gapsOfResults(options.config), forceVirtual: true },
        });
        return list.init(pictures);
    }

    /** A few results lie in a plain CSS grid whose gaps are its own; both share the columns. */
    function gapsOfResults({ rowGap, columnGap }) {
        if (global.Gallery.useVirtualScroll) return { rowGap, columnGap };
        const style = getComputedStyle(byId('gallery-grid'));
        return { rowGap: parseFloat(style.rowGap) || rowGap, columnGap: parseFloat(style.columnGap) || columnGap };
    }

    /** The Gallery's own card. It has no place in the exact order, so it carries no number. */
    function drawCard(index, picture) {
        const card = global.Gallery.createVirtualGalleryItem(index, picture, mode);
        card.querySelector('.gallery-item-order')?.remove();
        delete card.dataset.index;
        return card;
    }

    /** The Gallery's layout, thumbnail size or select mode changed: so do the ones here. */
    function follow() {
        if (stateNow() !== 'found') return;
        const main = byId('gallery-grid');
        if (app().AppState.viewMode !== mode) {
            draw();
            return;
        }
        const minColumnWidth = global.Gallery._effectiveMinColumnWidth(mode);
        lists.filter(Boolean).forEach((list) => {
            LAYOUT_CLASSES.forEach((name) => list.container.classList.toggle(name, main.classList.contains(name)));
            if (list.config.minColumnWidth !== minColumnWidth) list.updateConfig({ minColumnWidth });
        });
    }

    // ------------------------------------------------------------------

    /** The pictures of the section, best first: the page's list goes on with them (galleryPageList). */
    function pictures() {
        return stateNow() === 'found' ? found.pictures : NONE;
    }

    function wire() {
        const main = byId('gallery-grid');
        if (!main || !byId('gallery-closest')) return;
        byId('gallery-closest-more').addEventListener('click', more);
        byId('gallery-closest-open').addEventListener('click', openAsSet);
        byId('gallery-closest-retry').addEventListener('click', refresh);
        byId('gallery-sight-btn').addEventListener('click', pressSight);
        global.addEventListener('gallery-images-loaded', ({ detail }) => {
            if (!detail?.appendMode) refresh();
            // The last page of the exact results: now the section has its place under them.
            else if (pageKey) draw();
        });
        document.addEventListener('languageChanged', () => { if (pageKey) draw(); });
        document.addEventListener('server-watch:back', () => { if (stateNow() === 'failed') refresh(); });
        new MutationObserver(follow).observe(main, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    global.GalleryClosest = Object.freeze({
        pictures,
        hasMore,
        more,
        find: (id) => pictures().find((picture) => Number(picture.id) === Number(id)) || null,
        everyWord,
        everyWordBySource,
        everyWordIds,
        knownIds,
        answered,
        hold,
        release,
        clear,
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
})(window);
