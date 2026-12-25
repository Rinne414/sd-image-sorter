/**
 * modules/utils/filter-others.js - conditions without a row of their own in the short lists of "Sort with keys" and "By rule".
 *
 * Those lists have eight rows (source, tags, rating ...). A collection, a folder, stars
 * or a date counted as well, and nothing on the page said so.
 *
 * Classic script: window.FilterOthers.
 */
(function () {
    'use strict';

    const t = (key) => window.I18n.t(key);
    const isSet = (value) => value !== null && value !== undefined && value !== '';
    const without = (values) => (values || []).map((value) => `-${value}`).join(', ');
    const summary = (filters) => window.formatFilterSummary(filters);

    /** "≥ 4", "≤ 6", "2026-12-01 – 2026-12-24"; '' without either end. */
    function range(from, to) {
        if (!isSet(from) && !isSet(to)) return '';
        if (isSet(from) && isSet(to)) return from === to ? String(from) : `${from} – ${to}`;
        return isSet(from) ? `≥ ${from}` : `≤ ${to}`;
    }

    function collectionName({ collectionId: id }) {
        if (!isSet(id)) return '';
        const { _collections: known = [], _favoritesId: favorites } = window.CollectionsUI || {};
        if (favorites && Number(id) === Number(favorites)) return t('collections.favorites');
        return window.GalleryPin?.titleOf(id) || window.GalleryScope?.nameOf(id) || known.find((each) => Number(each.id) === Number(id))?.name || t('manual.summarySetCollection');
    }

    function colors(filters) {
        const says = summary(filters).colors;
        return says === t('filter.any') ? '' : says;
    }

    /** Which filters belong together, the key of their name, and what they say ('' when they are off). */
    const PARTS = [
        [['collectionId'], 'manual.summarySet', collectionName],
        [['folder'], 'searchKey.folder', ({ folder }) => folder || ''],
        [['dateFrom', 'dateTo'], 'filter.dateShort', ({ dateFrom, dateTo }) => range(dateFrom, dateTo)],
        [['mediaType'], 'manual.summarySet', ({ mediaType }) => (mediaType ? t(mediaType === 'video' ? 'gallery.mediaVideos' : 'gallery.mediaPictures') : '')],
        [['artist'], 'searchKey.artist', (filters) => summary(filters).artist || ''],
        [['excludePrompts'], 'searchKey.prompt', ({ excludePrompts }) => without(excludePrompts)],
        [['minUserRating'], 'searchKey.stars', ({ minUserRating }) => range(minUserRating, null)],
        [['minAesthetic', 'maxAesthetic'], 'searchKey.score', ({ minAesthetic, maxAesthetic }) => range(minAesthetic, maxAesthetic)],
        [['aestheticUnscored'], 'manual.summarySet', ({ aestheticUnscored }) => (aestheticUnscored ? t('filter.aestheticUnscored') : '')],
        [['animeGrades'], 'filter.animeGradeTitle', ({ animeGrades }) => (animeGrades || []).join(', ')],
        [['minWaifu', 'maxWaifu'], 'filter.waifuTitle', ({ minWaifu, maxWaifu }) => range(minWaifu, maxWaifu)],
        [['brightnessMin', 'brightnessMax', 'minSaturation', 'maxSaturation', 'colorTemperature', 'brightnessDistribution', 'colorHues', 'excludeColorHues'], 'filter.colors', colors],
        [['excludeColors'], 'filter.colors', ({ excludeColors }) => without(excludeColors)],
        [['hasMetadata'], 'manual.summarySet', ({ hasMetadata }) => (typeof hasMetadata === 'boolean' ? t(hasMetadata ? 'filter.metadataWith' : 'filter.metadataWithout') : '')],
        [['noCaption'], 'manual.summarySet', ({ noCaption }) => (noCaption ? t('gallerySearch.chipNoCaption') : '')],
        [['untagged'], 'manual.summarySet', ({ untagged }) => (untagged ? t('gallerySearch.chipUntagged') : '')],
        [['seed'], 'searchKey.seed', ({ seed }) => (isSet(seed) ? String(seed) : '')],
    ];

    /** The words of the search ("folder", "my stars") stand beside "Tags" and "Date" here. */
    const named = (key) => t(key).replace(/^./u, (first) => first.toUpperCase());

    /** The ones that are on: [{ fields, label, says }]. */
    const parts = (filters) => PARTS.map(([fields, key, say]) => ({ fields, label: named(key), says: say(filters || {}) })).filter(({ says }) => says);

    /** The same in one line; what only limits ("Only: ...") goes without its name. */
    const line = (filters) => parts(filters)
        .map(({ label, says }) => (label === named('manual.summarySet') ? says : `${label} ${says}`)).join(' · ');

    /** The filters with these fields off again. */
    function dropped(filters, fields) {
        const all = window.FilterStore.createDefaultFilterState();
        return { ...filters, ...Object.fromEntries(fields.map((name) => [name, all[name]])) };
    }

    window.FilterOthers = { parts, line, dropped };
})();
