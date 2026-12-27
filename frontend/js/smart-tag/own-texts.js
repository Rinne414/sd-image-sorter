/**
 * smart-tag/own-texts.js — texts that were in the training set before a run.
 * A gallery picture shows your own text in front of the one the run wrote, so
 * "Replace" changed nothing you could see; a picture from a folder has only
 * one place for a text, so the run took it. Both are said in the finish
 * notice, each with a button that shows the other text instead.
 * Both texts are kept for each picture of each training set until the tab is
 * closed, and what is on the page is read again before every change, so
 * nothing typed in between is lost.
 * Classic script; reads window.DatasetMaker at event time.
 */
'use strict';
    // A text is a string, or null for "what the program wrote last".
    // training set -> picture -> { isOwn, own: { booru, nl }, fresh: { booru, nl } };
    // isOwn: your text is the one on the page. A picture from a folder is named
    // by its path: its number changes when the set is opened again.
    const SMART_TAG_TEXTS_KEY = 'smart-tag-own-texts';
    const SMART_TAG_CHANNELS = Object.freeze(['booru', 'nl']);
    const smartTagTexts = new Map(
        (readSmartTagStore(SMART_TAG_TEXTS_KEY) || []).map(([home, pictures]) => [home, new Map(pictures)]),
    );

    const smartTagText = (value) => String(value || '').trim();

    // Enough of a text to see whether it was written anew.
    function smartTagMark(value) {
        const text = smartTagText(value);
        let sum = 5381;
        for (let i = 0; i < text.length; i += 1) sum = ((sum * 33) ^ text.charCodeAt(i)) >>> 0;
        return text ? `${text.length}:${sum}` : '';
    }

    const keepOwnTexts = () => writeSmartTagStore(SMART_TAG_TEXTS_KEY, smartTagTexts.size
        ? [...smartTagTexts].map(([home, pictures]) => [home, [...pictures]])
        : null);

    const smartTagPictureKey = (dm, id) => (dm.isLocalId?.(id) ? dm.localItemPaths?.get?.(id) : id);

    function smartTagPicturesHere(dm) {
        return new Map(dm.imageIds.map((rawId) => [smartTagPictureKey(dm, Number(rawId)), Number(rawId)]));
    }

    const canReadSmartTagTexts = (dm) => Array.isArray(dm?.imageIds)
        && typeof dm._booruTextFor === 'function' && typeof dm._nlTextFor === 'function';

    const smartTagWritten = (dm, id) => ({
        booru: String(dm.captions?.get?.(id) || ''),
        nl: String(dm.nlCaptions?.get?.(id) || ''),
    });

    const smartTagShown = (dm, id) => ({
        booru: String(dm._booruTextFor(id) || ''),
        nl: String(dm._nlTextFor(id) || ''),
    });

    function readSmartTagSide(dm, id) {
        const shown = smartTagShown(dm, id);
        const written = smartTagWritten(dm, id);
        const side = (channel) => (smartTagText(shown[channel]) === smartTagText(written[channel]) ? null : shown[channel]);
        return { booru: side('booru'), nl: side('nl') };
    }

    function putSmartTagSide(dm, id, side) {
        const edits = { booru: dm.captionEdits, nl: dm.nlEdits };
        for (const channel of SMART_TAG_CHANNELS) {
            const wanted = side[channel] ?? smartTagWritten(dm, id)[channel];
            if (smartTagShown(dm, id)[channel] === wanted) continue;
            edits[channel].delete(id);
            // A saved version, or a text the program wrote, stands in front.
            if (smartTagShown(dm, id)[channel] !== wanted && (wanted || side[channel] !== null)) {
                edits[channel].set(id, wanted);
            }
        }
    }

    const isSmartTagSideShown = (dm, id, side) => SMART_TAG_CHANNELS.every((channel) => {
        const wanted = smartTagText(side[channel] ?? smartTagWritten(dm, id)[channel]);
        return side[channel] === null && !wanted ? true : wanted === smartTagText(smartTagShown(dm, id)[channel]);
    });

    // What the program had written about the run's gallery pictures so far.
    function markTextsBeforeRun(form) {
        const dm = window.DatasetMaker;
        if (!Array.isArray(dm?.imageIds)) return [];
        const wanted = form.selection_token ? null : new Set(form.image_ids.map(Number));
        return dm.imageIds.map(Number)
            .filter((id) => !dm.isLocalId?.(id) && (!wanted || wanted.has(id)))
            .map((id) => [id, ...SMART_TAG_CHANNELS.map((channel) => smartTagMark(smartTagWritten(dm, id)[channel]))]);
    }

    // Gallery pictures the run wrote something new about, while a text of
    // yours, or a saved version, still stands in front of it.
    function nameTextsLeftAlone(dm, pictures, here, marks) {
        const named = [];
        for (const [key, ...before] of marks) {
            const id = here.get(key);
            if (id === undefined) continue;
            const isNew = (channel) => {
                const written = smartTagMark(smartTagWritten(dm, id)[channel]);
                return written && written !== before[SMART_TAG_CHANNELS.indexOf(channel)];
            };
            let own = readSmartTagSide(dm, id);
            if (pictures.get(key)?.isOwn === false) {
                // The last run's text was chosen over a saved version: this run's takes its place.
                const isLastRun = (channel, at) => own[channel] !== null && smartTagMark(own[channel]) === before[at];
                const [booru, nl] = SMART_TAG_CHANNELS.map((channel, at) => (isLastRun(channel, at) ? null : own[channel]));
                if (booru !== own.booru || nl !== own.nl) putSmartTagSide(dm, id, { booru, nl });
                own = readSmartTagSide(dm, id);
            }
            const [booru, nl] = SMART_TAG_CHANNELS.map((channel) => (own[channel] !== null && isNew(channel) ? null : own[channel]));
            if (booru === own.booru && nl === own.nl) continue;
            pictures.set(key, { isOwn: true, own, fresh: { booru, nl } });
            named.push(key);
        }
        return named;
    }

    // Folder pictures whose text the run took. After a second run that is the
    // text of the first one; yours is still the one from before.
    function keepReplacedTexts(run, replaced) {
        const home = (run.home || openTrainingSet()).key;
        const pictures = smartTagTexts.get(home) || new Map();
        replaced.forEach(({ key, own, fresh }) => {
            const last = pictures.get(key);
            const isLastRun = last?.isOwn === false && SMART_TAG_CHANNELS.every((channel) => last.fresh[channel] === own[channel]);
            pictures.set(key, { isOwn: false, own: isLastRun ? last.own : own, fresh });
        });
        if (replaced.length > 0) smartTagTexts.set(home, pictures);
        keepOwnTexts();
        return replaced.map(({ key }) => key);
    }

    function settleOwnTexts(run) {
        const dm = window.DatasetMaker;
        if (!canReadSmartTagTexts(dm)) return;
        const home = run.home || openTrainingSet();
        const pictures = smartTagTexts.get(home.key) || new Map();
        const groups = [
            { isOwn: true, keys: nameTextsLeftAlone(dm, pictures, smartTagPicturesHere(dm), run.marks) },
            { isOwn: false, keys: run.replaced },
        ].filter((group) => group.keys.length > 0);
        if (pictures.size > 0) smartTagTexts.set(home.key, pictures);
        keepOwnTexts();
        renderSmartTagTexts();
        if (!smartTag$('#smart-tag-modal')?.classList.contains('visible')) sayWhatHappenedToOwnTexts(home, groups);
    }

    // The set it was saved from still has its own copy of every picture.
    function copyOwnTexts(fromKey, toKey) {
        const pictures = smartTagTexts.get(fromKey);
        if (!pictures) return;
        smartTagTexts.set(toKey, new Map(pictures));
        keepOwnTexts();
    }

    function showSmartTagTexts(dm, ids) {
        dm._markReadinessStale?.();
        dm._scheduleSaveSession?.();
        dm._renderQueue?.();
        if (ids.includes(Number(dm.activeId))) dm._setActive?.(dm.activeId);
        dm._refreshVocab?.();
        dm._refreshExportPreview?.();
        window.dispatchEvent(new CustomEvent('dataset:changed'));
    }

    // Show the other text of these pictures of the open training set. What is
    // on the page is kept as it is now, with everything typed since.
    function swapSmartTagTexts(isOwn, keys) {
        const dm = window.DatasetMaker;
        const pictures = smartTagTexts.get(openTrainingSet()?.key);
        if (!pictures || !canReadSmartTagTexts(dm)) return 0;
        dm._flushPendingDatasetEdits?.();
        const here = smartTagPicturesHere(dm);
        const ids = [];
        for (const key of keys) {
            const id = here.get(key);
            const picture = pictures.get(key);
            if (id === undefined || picture?.isOwn !== isOwn) continue;
            const now = readSmartTagSide(dm, id);
            putSmartTagSide(dm, id, isOwn ? picture.fresh : picture.own);
            pictures.set(key, { ...picture, isOwn: !isOwn, [isOwn ? 'own' : 'fresh']: now });
            ids.push(id);
        }
        keepOwnTexts();
        if (ids.length > 0) showSmartTagTexts(dm, ids);
        return ids.length;
    }

    const smartTagTextsSentence = (isOwn, count) => I18n.format(isOwn
        ? smartTagT('smartTag.ownTextsLeft', 'Pictures that kept your own text: {count}.')
        : smartTagT('smartTag.ownTextsReplaced', 'Pictures now showing the new text: {count}.'),
    { count: String(count) });

    const smartTagTextsButton = (isOwn) => (isOwn
        ? smartTagT('smartTag.ownTextsUseNew', 'Use the new text')
        : smartTagT('smartTag.ownTextsBringBack', 'Bring the old text back'));

    // Pictures of the open training set that have another text to show.
    function findSmartTagTexts() {
        const dm = window.DatasetMaker;
        const pictures = smartTagTexts.get(openTrainingSet()?.key);
        const groups = [{ isOwn: true, keys: [] }, { isOwn: false, keys: [] }];
        if (!pictures || !canReadSmartTagTexts(dm)) return [];
        const here = smartTagPicturesHere(dm);
        for (const [key, picture] of pictures) {
            const id = here.get(key);
            if (id === undefined || isSmartTagSideShown(dm, id, picture.isOwn ? picture.fresh : picture.own)) continue;
            groups[picture.isOwn ? 0 : 1].keys.push(key);
        }
        return groups.filter((group) => group.keys.length > 0);
    }

    function smartTagTextsRow({ isOwn, keys }) {
        const row = document.createElement('p');
        const sentence = document.createElement('span');
        sentence.textContent = smartTagTextsSentence(isOwn, keys.length);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary btn-small';
        button.dataset.isOwn = String(isOwn);
        button.textContent = smartTagTextsButton(isOwn);
        button.addEventListener('click', () => {
            swapSmartTagTexts(isOwn, keys);
            renderSmartTagTexts();
            smartTag$(`#smart-tag-done-texts [data-is-own="${!isOwn}"]`)?.focus();
        });
        row.append(sentence, button);
        return row;
    }

    // Not during a run: it is about to write some of these texts.
    function renderSmartTagTexts() {
        const place = smartTag$('#smart-tag-done-texts');
        const box = smartTag$('#smart-tag-done');
        if (!place || !box) return;
        const isRunning = isSmartTagProgressShown();
        const groups = isRunning ? [] : findSmartTagTexts();
        place.replaceChildren(...groups.map(smartTagTextsRow));
        place.hidden = groups.length === 0;
        box.hidden = isRunning || (place.hidden && smartTag$('#smart-tag-done-title').hidden);
    }

    // The window is closed: the same choice in a message that waits for it.
    function sayWhatHappenedToOwnTexts(home, groups) {
        groups.forEach(({ isOwn, keys }) => {
            window.showToast?.(smartTagTextsSentence(isOwn, keys.length), 'info', {
                duration: 12000,
                actionLabel: smartTagTextsButton(isOwn),
                onAction: () => {
                    if (openTrainingSet()?.key !== home.key) {
                        window.showToast?.(smartTagSetText('smartTag.ownTextsElsewhere',
                            'These texts are in the training set “{name}”. Open it, then open Smart Tag: the button is there too.', home), 'info');
                        return;
                    }
                    const count = swapSmartTagTexts(isOwn, keys);
                    renderSmartTagTexts();
                    if (count > 0) window.showToast?.(smartTagTextsSentence(!isOwn, count), 'info');
                },
            });
        });
    }
