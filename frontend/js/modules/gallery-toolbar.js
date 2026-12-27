/**
 * Aurora Phase 3 — Gallery toolbar (#25a): key:value search, quick filter
 * chips, and the sticky bottom batch action bar.
 *
 * Everything routes through the SAME FilterStore fields the filter modal
 * uses (window.App.updateFilters) — no parallel filter state. The action
 * bar's buttons are the original selection-panel buttons (same ids, same
 * app.js handlers); this module only owns bar visibility, the stats line,
 * the More dropdown, and the selection-scoped Tag button.
 */
(function () {
    'use strict';

    const SEARCH_DEBOUNCE_MS = 500;
    const CACHE_STATS_TTL_MS = 60000;
    const QUEUE_STATS_TTL_MS = 15000;

    // Legacy fallback aliases (used only if modules/gallery-search-query.js
    // failed to load — the full grammar lives there).
    const KEY_ALIASES = {
        tag: 'tag', '标签': 'tag',
        checkpoint: 'checkpoint', model: 'checkpoint', '模型': 'checkpoint',
        lora: 'lora',
        seed: 'seed',
    };

    // Search v2: FilterStore scalar fields the box may write, with the value
    // that means "not filtered". The box only ever clears fields IT set on a
    // previous apply (boxOwnedScalars) — modal/chip-set values are untouched.
    const SCALAR_DEFAULTS = {
        seed: null,
        minAesthetic: null, maxAesthetic: null, aestheticUnscored: null,
        minUserRating: null,
        minWidth: null, maxWidth: null, minHeight: null, maxHeight: null,
        aspectRatio: '',
        mediaType: '',
        brightnessMin: null, brightnessMax: null,
        minSaturation: null, maxSaturation: null,
        colorTemperature: '', brightnessDistribution: '',
        hasMetadata: null, noCaption: null, untagged: null,
        folder: null, artist: null,
        dateFrom: null, dateTo: null,
    };

    /** Letters that fit into the narrowest search box. */
    const LONG_SEARCH = 22;
    /** A box narrower than this shows too little of a sentence; then the field may grow to the second width. */
    const NARROW_SEARCH = 400;
    const WIDEST_SEARCH = 520;
    // A search that has its answer within this time says nothing in between.
    const LATE_AFTER_MS = 300;
    const SUGGEST_DEBOUNCE_MS = 200;
    const SUGGEST_LIMIT = 12;
    // Library facet endpoints. checkpoints/loras/prompts live at the ROOT
    // /api/{facet}/library (backend/routers/tags.py APIRouter prefix '/api',
    // routes get_{checkpoints,loras,prompts}_library) — NOT under /api/tags/.
    // They were shipped with a stray '/tags/' segment in search-v2 (@92fa8c2),
    // which 404'd and, because refreshSuggest() silently hides the dropdown on
    // !resp.ok, left checkpoint:/lora:/prompt: autocomplete invisibly dead.
    const LIBRARY_ENDPOINTS = {
        tags: '/api/tags/library',
        checkpoints: '/api/checkpoints/library',
        loras: '/api/loras/library',
        prompts: '/api/prompts/library',
    };

    let searchTimer = null;
    let armedTagIds = null;
    let runningPicked = 0; // of the run that goes on: how many chosen pictures, 0 for the library
    let cacheStats = { at: 0, text: '' };
    let queueStats = { at: 0, text: '', unsupported: false };
    let boxOwnedScalars = new Set();
    let boxOwnedNarrows = new Set();
    // List values (tag:/-tag:/lora:/…) THIS box added to FilterStore, per
    // field. Clearing the box (or deleting the token) removes exactly these;
    // values added via the filter modal / sidebar are never touched.
    let boxOwnedListValues = Object.create(null);
    let suggestTimer = null;
    let suggestAbort = null;
    let applyTurn = 0;
    // The text last applied, and the search text it left in the filters.
    let applied = { text: '', search: '' };
    // A search was entered and its words are being looked up; the filters follow.
    let isLookingUp = false;
    let lateTimer = null;
    let suggestState = { items: [], active: -1, ctx: null };

    function t(key, fallback) {
        const v = window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key) : null;
        return v && v !== key ? v : fallback;
    }

    function app() {
        return window.App || null;
    }

    // ------------------------------------------------------------------
    // Search box: parse the query language into filter fields.
    // Grammar + parsing live in modules/gallery-search-query.js; this side
    // owns applying the result onto FilterStore, the "understood as" chips,
    // the autocomplete dropdown, and the syntax-help modal.
    // ------------------------------------------------------------------

    function parseQuery(raw) {
        if (window.GallerySearchQuery) return window.GallerySearchQuery.parse(raw);
        // Legacy minimal fallback (tag/checkpoint/lora/seed only).
        const result = {
            tags: [], excludeTags: [], checkpoints: [], excludeCheckpoints: [],
            loras: [], excludeLoras: [], prompts: [], excludePrompts: [],
            generators: [], excludeGenerators: [], ratings: [], excludeRatings: [],
            excludeColors: [], scalars: {}, freeText: [], parts: [], warnings: [],
        };
        const tokens = String(raw || '').match(/(?:[^\s"]+|"[^"]*")+/g) || [];
        tokens.forEach((token) => {
            const sep = token.indexOf(':');
            if (sep > 0) {
                const key = KEY_ALIASES[token.slice(0, sep).toLowerCase()] || KEY_ALIASES[token.slice(0, sep)];
                const value = token.slice(sep + 1).replace(/^"|"$/g, '').trim();
                if (key && value) {
                    if (key === 'tag') { result.tags.push(value); return; }
                    if (key === 'checkpoint') { result.checkpoints.push(value); return; }
                    if (key === 'lora') { result.loras.push(value); return; }
                    if (key === 'seed') {
                        const seed = window.ExactJson.whole(value);
                        if (seed != null) { result.scalars.seed = seed; return; }
                    }
                }
            }
            result.freeText.push(token.replace(/^"|"$/g, ''));
        });
        return result;
    }

    /**
     * The words of an entered search are being looked up, or no longer. Right after
     * a start that takes seconds: then the page says so, and the pictures of before stand back.
     */
    function setLookingUp(isOn) {
        isLookingUp = isOn;
        clearTimeout(lateTimer);
        if (isOn) lateTimer = setTimeout(() => sayLate(true), LATE_AFTER_MS);
        else sayLate(false);
    }

    function sayLate(isLate) {
        document.getElementById('gallery-grid')?.classList.toggle('is-looking-up', isLate);
        const label = document.querySelector('#gallery-search-preview > .gsq-preview-label');
        if (!label) return;
        label.textContent = isLate ? t('searchPreview.searching', 'Searching…') : t('searchPreview.understood', 'Searched:');
        if (isLate) label.setAttribute('role', 'status');
        else label.removeAttribute('role');
    }

    function applySearch(raw) {
        const a = app();
        if (!a || typeof a.updateFilters !== 'function') return;
        const typed = parseQuery(raw);
        // A Chinese or Japanese word is looked up in the tag-name table first
        // (modules/gallery-search-words.js), then the same text is applied once.
        if (window.GallerySearchWords?.needsLookup(typed)) {
            const wordsTurn = ++applyTurn;
            setLookingUp(true);
            window.GallerySearchWords.resolve(typed).then(() => {
                if (wordsTurn === applyTurn) applySearch(raw);
            });
            return;
        }
        const parsed = window.GallerySearchWords ? window.GallerySearchWords.apply(typed) : typed;
        // A typed part of a LoRA or checkpoint name is looked up first, then
        // the same text is applied once with the names it stands for.
        const turn = ++applyTurn;
        setLookingUp(Boolean(window.GallerySearchPartial?.needsLookup(parsed)));
        if (isLookingUp) {
            // A newer search (or an emptied box) while the library answers wins.
            window.GallerySearchPartial.resolve(parsed).then(() => {
                if (turn === applyTurn) applySearch(raw);
            });
            return;
        }
        if (raw.trim()) window.GalleryPin?.leaveAnswer();
        const narrowsTouched = [];

        a.updateFilters((filters) => {
            // List tokens are box-owned declaratively: values THIS box added
            // follow the query text — dropping the token (or clearing the box)
            // removes them again. Values added via the filter modal / sidebar
            // chips are left alone, same as the scalar ownership below.
            const syncList = (values, field) => {
                // Filters restored from an older localStorage snapshot may
                // predate newer list fields (e.g. colorHues) — heal in place.
                if (!Array.isArray(filters[field])) filters[field] = [];
                const parsedValues = new Set(values || []);
                const owned = boxOwnedListValues[field] || (boxOwnedListValues[field] = new Set());
                owned.forEach((value) => {
                    if (parsedValues.has(value)) return;
                    owned.delete(value);
                    const index = filters[field].indexOf(value);
                    if (index !== -1) filters[field].splice(index, 1);
                });
                parsedValues.forEach((value) => {
                    if (!filters[field].includes(value)) {
                        filters[field].push(value);
                        owned.add(value);
                    }
                });
            };
            syncList(parsed.tags, 'tags');
            syncList(parsed.excludeTags, 'excludeTags');
            // A typed part of a name stands for every library name containing it
            // (modules/gallery-search-partial.js).
            syncList(partialNames('checkpoints', parsed.checkpoints), 'checkpoints');
            syncList(partialNames('excludeCheckpoints', parsed.excludeCheckpoints), 'excludeCheckpoints');
            syncList(partialNames('loras', parsed.loras), 'loras');
            syncList(partialNames('excludeLoras', parsed.excludeLoras), 'excludeLoras');
            syncList(parsed.prompts, 'prompts');
            syncList(parsed.excludePrompts, 'excludePrompts');
            syncList(parsed.excludeGenerators, 'excludeGenerators');
            syncList(parsed.excludeRatings, 'excludeRatings');
            syncList(parsed.excludeColors, 'excludeColors');
            syncList(parsed.colorHues, 'colorHues');
            syncList(parsed.excludeColorHues, 'excludeColorHues');

            // generator:/rating: NARROW their default-everything lists while the
            // token is present; removing the token restores the default set.
            const applyNarrow = (values, field) => {
                const unique = [...new Set(values || [])];
                if (unique.length) {
                    filters[field] = unique;
                    boxOwnedNarrows.add(field);
                    narrowsTouched.push(field);
                } else if (boxOwnedNarrows.has(field)) {
                    const defaults = typeof a.createDefaultFilterState === 'function'
                        ? a.createDefaultFilterState() : null;
                    if (defaults && Array.isArray(defaults[field])) {
                        filters[field] = defaults[field];
                    }
                    boxOwnedNarrows.delete(field);
                    narrowsTouched.push(field);
                }
            };
            applyNarrow(parsed.generators, 'generators');
            applyNarrow(parsed.ratings, 'ratings');

            // Scalars are box-owned: present → write; absent but previously
            // written by the box → reset to the not-filtered default.
            const nextOwned = new Set();
            Object.keys(SCALAR_DEFAULTS).forEach((field) => {
                if (Object.prototype.hasOwnProperty.call(parsed.scalars, field)) {
                    filters[field] = parsed.scalars[field];
                    nextOwned.add(field);
                } else if (boxOwnedScalars.has(field)) {
                    filters[field] = SCALAR_DEFAULTS[field];
                }
            });
            boxOwnedScalars = nextOwned;

            // Free text is declarative: the box owns it.
            // The generation terms travel in the search text (the server reads them out of it).
            filters.search = [...parsed.freeText, ...(parsed.searchTerms || [])].join(' ').trim();
            applied = { text: raw, search: filters.search };
        });

        if (narrowsTouched.includes('generators') && typeof a.syncGenTabsWithFilters === 'function') {
            a.syncGenTabsWithFilters();
        }
        if (typeof a.updateFilterSummary === 'function') a.updateFilterSummary();
        if (typeof a.loadImages === 'function') a.loadImages();
        syncFromFilters(a.AppState ? a.AppState.filters : null);
    }

    /**
     * The words the filters search for, without their key:value parts, and the
     * Gallery's filters as they would be without those words. For the closest
     * pictures (gallery-closest.js), which read the words in their own way.
     * null when no words are searched for. What stands half typed in the box
     * does not count, and words that came another way (the filter window, the
     * last visit) do.
     */
    function wordsAndOtherFilters() {
        const filters = app()?.AppState?.filters;
        if (!filters) return null;
        const searched = String(filters.search || '').trim();
        const typed = parseQuery(applied.text);
        // A tag this box added for a word (猫耳 -> cat_ears) belongs to the words;
        // one typed as tag:... or set in the filter window stays a filter.
        const asFilter = (typed.tags || []).map((tag) => window.GallerySearchWords?.asTag(tag) ?? tag);
        const fromWords = new Set([...(boxOwnedListValues.tags || [])].filter((tag) => !asFilter.includes(tag)));
        const isWhole = applied.search === searched && [...fromWords].every((tag) => (filters.tags || []).includes(tag));
        if (!isWhole) {
            // One of the words was taken out of the filters by hand: the rest is searched.
            const left = parseQuery(searched);
            const rest = (left.freeText || []).join(' ').trim();
            return rest ? { words: rest, filters: { ...filters, search: (left.searchTerms || []).join(' ') } } : null;
        }
        const words = (typed.freeText || []).join(' ').trim();
        if (!words) return null;
        return {
            words,
            filters: {
                ...filters,
                search: (typed.searchTerms || []).join(' '),
                tags: (filters.tags || []).filter((tag) => !fromWords.has(tag)),
            },
        };
    }

    function partialNames(field, values) {
        return window.GallerySearchPartial ? window.GallerySearchPartial.expand(field, values) : values;
    }

    // ------------------------------------------------------------------
    // "Understood as" preview chips (live while typing)
    // ------------------------------------------------------------------

    function keyLabel(key) {
        if (!key) return '';
        const negated = key.startsWith('-');
        const base = negated ? key.slice(1) : key;
        const label = t(`searchKey.${base}`, base);
        return negated ? `${t('searchPreview.exclude', 'exclude')} ${label}` : label;
    }

    /** What one typed term was read as, or why it was not. */
    function partText(part) {
        if (part.kind === 'warn') {
            const reason = t(part.reasonKey, 'unrecognized value');
            return `${part.value} — ${reason}${part.hint ? ` (${part.hint})` : ''}`;
        }
        return part.op
            ? `${keyLabel(part.key)} ${part.op} ${part.value}`
            : window.I18n.joinLabel(keyLabel(part.key), part.value);
    }

    /** A chip whose text is a part of its own: a long one ends in "…" and its remove button stays in sight. */
    function makeChip(className, text) {
        const chip = document.createElement('span');
        chip.className = className;
        const label = document.createElement('span');
        label.className = 'gsq-chip-text';
        label.textContent = text;
        label.title = text;
        chip.appendChild(label);
        return chip;
    }

    /** What the line under the search was last drawn for. */
    let previewOf = null;

    function renderSearchPreview(raw, typed) {
        previewOf = [raw, typed];
        const host = document.getElementById('gallery-search-preview');
        if (!host) return;
        // Words the tag-name table knows are shown as the tags they are read as;
        // one not asked about yet is asked now and the chips are drawn again.
        const words = window.GallerySearchWords;
        if (words?.needsLookup(typed)) {
            words.resolve(typed).then(() => {
                const input = document.getElementById('gallery-search-input');
                if (input && input.value === raw) renderSearchPreview(raw, typed);
            });
        }
        const parsed = words ? words.apply(typed) : typed;
        const hasQuery = String(raw || '').trim().length > 0;
        host.textContent = '';
        if (!hasQuery) {
            host.hidden = true;
            return;
        }

        const intro = document.createElement('span');
        intro.className = 'gsq-preview-label';
        intro.textContent = t('searchPreview.understood', 'Searched:');
        host.appendChild(intro);

        (parsed.parts || []).forEach((part) => {
            if (part.kind === 'free') return; // merged into one chip below
            const chip = makeChip(part.kind === 'warn' ? 'gsq-chip gsq-chip-warn' : 'gsq-chip', partText(part));
            addChipRemove(chip, parsed, [part]);
            host.appendChild(chip);
        });

        const free = (parsed.freeText || []).join(' ').trim();
        if (free) {
            const chip = makeChip('gsq-chip gsq-chip-free', window.I18n.joinLabel(t('searchPreview.free', 'words'), free));
            addChipRemove(chip, parsed, (parsed.parts || []).filter((part) => part.kind === 'free'));
            host.appendChild(chip);
            addMeaningSearch(host, free);
        }

        host.hidden = host.childElementCount <= 1;
    }

    /**
     * Beside the words that are searched as text: the same words as a
     * description of the picture (gallery-describe.js). It was only offered once
     * the text search had found nothing, so a search with a few chance hits
     * never showed it.
     */
    function addMeaningSearch(host, words) {
        if (!window.GalleryDescribe?.run || app()?.AppState?.filters?.collectionId != null) return;
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'gsq-meaning-link';
        link.id = 'gallery-search-by-meaning';
        link.textContent = t('describe.link', 'Search by meaning instead');
        link.title = t('describe.linkHint', 'Find the pictures that look like these words, whatever their prompt says');
        link.addEventListener('click', () => window.GalleryDescribe.runFrom(link, link, words));
        host.appendChild(link);
    }

    /**
     * A small remove button on a "read as" chip: takes that term's typed
     * token(s) out of the box and searches again. The terms could only be
     * removed by editing the text, or all at once. Of a token that holds
     * several words ("绿发，黄眼") only the chip's own words go.
     */
    function addChipRemove(chip, parsed, parts) {
        const going = parts.filter((part) => Number.isInteger(part.tokenIndex));
        if (!going.length || !Array.isArray(parsed.tokens)) return;
        const leftOf = (token, index) => {
            const here = going.filter((part) => part.tokenIndex === index);
            if (!here.length) return token;
            const names = here.flatMap((part) => part.names || []);
            return names.length ? window.GallerySearchWords.without(token, names) : '';
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'gsq-chip-remove';
        remove.setAttribute('aria-label', `${t('searchPreview.remove', 'Remove')} ${chip.textContent}`);
        remove.title = t('searchPreview.remove', 'Remove');
        if (window.UiIcon?.fill) window.UiIcon.fill(remove, 'i-close');
        remove.addEventListener('click', () => {
            const input = document.getElementById('gallery-search-input');
            if (!input) return;
            const next = parsed.tokens.map(leftOf).filter(Boolean).join(' ');
            input.value = next;
            syncBox(input, document.getElementById('gallery-search-clear'));
            renderSearchPreview(next, parseQuery(next));
            applySearch(next);
            input.focus();
        });
        chip.appendChild(remove);
    }

    /** The box after every change of its text or its size: the x, and the room a whole sentence needs. */
    function syncBox(input, clearBtn) {
        if (clearBtn) clearBtn.hidden = !input.value;
        const box = input.parentElement;
        // A Chinese character is as wide as two Latin letters.
        const letters = [...input.value].reduce((sum, letter) => sum + (letter > '\u2e7f' ? 2 : 1), 0);
        const reach = letters > LONG_SEARCH && box.offsetWidth < NARROW_SEARCH ? searchReach(box) : 0;
        box.classList.toggle('is-wider', reach > box.offsetWidth);
        box.style.setProperty('--search-reach', `${reach}px`);
    }

    /** How far the field may reach over its neighbours: to where one of them ends, so none is half covered. */
    function searchReach(box) {
        const field = box.getBoundingClientRect();
        // The page may be zoomed: rectangles come in screen pixels, styles do not.
        const zoom = field.width / box.offsetWidth || 1;
        const ends = [...document.querySelectorAll('#view-gallery :is(.gallery-header, .gallery-search-row) button')]
            .map((button) => button.getBoundingClientRect())
            .filter((side) => side.width && side.top < field.bottom && side.bottom > field.top)
            .map((side) => (side.right - field.left) / zoom)
            .filter((reach) => reach <= WIDEST_SEARCH);
        return Math.round(Math.max(0, ...ends));
    }

    // ------------------------------------------------------------------
    // Autocomplete: fuzzy value suggestions for the caret token.
    // tag/checkpoint/lora/prompt values come from the library endpoints
    // (?q= does normalized substring matching, Danbooru-search style, over
    // the user's OWN library, with usage counts); enum keys suggest locally.
    // ------------------------------------------------------------------

    function suggestHost() {
        return document.getElementById('gallery-search-suggest');
    }

    function hideSuggest() {
        const host = suggestHost();
        if (host) host.hidden = true;
        const input = document.getElementById('gallery-search-input');
        if (input) input.setAttribute('aria-expanded', 'false');
        suggestState = { items: [], active: -1, ctx: null };
        if (suggestAbort) { suggestAbort.abort(); suggestAbort = null; }
        if (suggestTimer) { clearTimeout(suggestTimer); suggestTimer = null; }
    }

    function isSuggestOpen() {
        const host = suggestHost();
        return !!host && !host.hidden && suggestState.items.length > 0;
    }

    function normalizeLibraryItems(data) {
        const array = data && (data.tags || data.checkpoints || data.loras || data.prompts || data.items);
        if (!Array.isArray(array)) return [];
        return array.map((item) => {
            if (typeof item === 'string') return { value: item, count: null };
            const value = item.tag ?? item.checkpoint ?? item.lora ?? item.prompt
                ?? item.token ?? item.name ?? item.value ?? null;
            const count = Number.isFinite(Number(item.count)) ? Number(item.count) : null;
            return value != null ? { value: String(value), count } : null;
        }).filter(Boolean);
    }

    function renderSuggest(items, ctx) {
        const host = suggestHost();
        const input = document.getElementById('gallery-search-input');
        if (!host || !input) return;
        host.textContent = '';
        // A typed part of a LoRA or checkpoint name is a search by itself (every
        // name containing it), so Enter must keep what was typed: nothing in
        // that list starts out picked. Down / Up, Tab or a click picks one name.
        const typedPartSearches = ctx?.endpointKey === 'loras' || ctx?.endpointKey === 'checkpoints';
        // A list drawn again while it is open (a late answer for the same text)
        // keeps the row the user had moved to.
        const pickedBefore = suggestState.items[suggestState.active]?.value;
        const keptIndex = pickedBefore == null ? -1 : items.findIndex((item) => item.value === pickedBefore);
        const startIndex = items.length && !typedPartSearches ? 0 : -1;
        suggestState = { items, active: keptIndex >= 0 ? keptIndex : startIndex, ctx };
        if (!items.length) {
            host.hidden = true;
            input.setAttribute('aria-expanded', 'false');
            return;
        }
        items.forEach((item, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'gsq-suggest-item' + (index === suggestState.active ? ' is-active' : '');
            btn.setAttribute('role', 'option');
            btn.dataset.value = item.value;
            const label = document.createElement('span');
            label.className = 'gsq-suggest-value';
            label.textContent = item.value;
            btn.appendChild(label);
            if (item.count != null) {
                const count = document.createElement('span');
                count.className = 'gsq-suggest-count';
                count.textContent = String(item.count);
                btn.appendChild(count);
            }
            // mousedown (not click): runs before the input loses focus.
            btn.addEventListener('mousedown', (event) => {
                event.preventDefault();
                acceptSuggestion(item.value);
            });
            host.appendChild(btn);
        });
        host.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    }

    function moveSuggestActive(delta) {
        if (!suggestState.items.length) return;
        const count = suggestState.items.length;
        // With nothing picked yet, Up goes to the last row and Down to the first.
        const from = suggestState.active < 0 && delta < 0 ? 0 : suggestState.active;
        suggestState.active = ((from + delta) % count + count) % count;
        const host = suggestHost();
        if (!host) return;
        Array.from(host.children).forEach((child, index) => {
            child.classList.toggle('is-active', index === suggestState.active);
        });
    }

    function acceptSuggestion(value) {
        const input = document.getElementById('gallery-search-input');
        const ctx = suggestState.ctx;
        if (!input || !ctx) return;
        const text = input.value;
        const needsQuotes = /\s/.test(value);
        const inserted = needsQuotes ? `"${value}"` : value;
        const next = text.slice(0, ctx.valueStart) + inserted + text.slice(ctx.tokenEnd);
        input.value = next + (next.endsWith(' ') ? '' : ' ');
        const caret = ctx.valueStart + inserted.length + 1;
        input.focus();
        try { input.setSelectionRange(caret, caret); } catch (e) { /* unsupported */ }
        hideSuggest();
        // Re-run the normal pipeline (preview + debounced apply + suggest).
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async function refreshSuggest() {
        const input = document.getElementById('gallery-search-input');
        if (!input || !window.GallerySearchQuery) return;
        if (document.activeElement !== input) { hideSuggest(); return; }
        const ctx = window.GallerySearchQuery.suggestionContext(input.value, input.selectionStart);
        if (!ctx) { hideSuggest(); return; }

        if (ctx.source === 'enum') {
            const prefix = ctx.prefix.toLowerCase();
            const items = ctx.values
                .filter((value) => !prefix || value.toLowerCase().startsWith(prefix))
                .slice(0, SUGGEST_LIMIT)
                .map((value) => ({ value, count: null }));
            renderSuggest(items, ctx);
            if (typedValueIsKnown(items, ctx)) scheduleApply(input.value);
            return;
        }

        const endpoint = LIBRARY_ENDPOINTS[ctx.endpointKey];
        if (!endpoint) { hideSuggest(); return; }
        if (suggestAbort) suggestAbort.abort();
        suggestAbort = new AbortController();
        try {
            const resp = await fetch(
                `${endpoint}?q=${encodeURIComponent(ctx.prefix)}&limit=${SUGGEST_LIMIT}`,
                { signal: suggestAbort.signal }
            );
            if (!resp.ok) { hideSuggest(); return; }
            const data = await resp.json();
            // The caret may have moved while the request was in flight.
            const fresh = window.GallerySearchQuery.suggestionContext(input.value, input.selectionStart);
            if (!fresh || fresh.prefix !== ctx.prefix || fresh.key !== ctx.key) return;
            const items = normalizeLibraryItems(data).slice(0, SUGGEST_LIMIT);
            renderSuggest(items, fresh);
            if (typedValueIsKnown(items, fresh)) scheduleApply(input.value);
        } catch (e) {
            if (e && e.name !== 'AbortError') hideSuggest();
        }
    }

    function scheduleApply(value) {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            searchTimer = null;
            applySearch(value);
        }, SEARCH_DEBOUNCE_MS);
    }

    /** The key:value token the caret is inside, when it takes suggestions. */
    function midTokenContext(input) {
        if (!window.GallerySearchQuery) return null;
        return window.GallerySearchQuery.suggestionContext(input.value, input.selectionStart);
    }

    /** Typed value equals a suggestion (case-insensitive) -> the token is complete. */
    function typedValueIsKnown(items, ctx) {
        const prefix = String(ctx && ctx.prefix || '').toLowerCase();
        return !!prefix && items.some((item) => String(item.value).toLowerCase() === prefix);
    }

    function scheduleSuggest() {
        if (suggestTimer) clearTimeout(suggestTimer);
        suggestTimer = setTimeout(() => {
            suggestTimer = null;
            refreshSuggest();
        }, SUGGEST_DEBOUNCE_MS);
    }

    // ------------------------------------------------------------------
    // Syntax help modal (rows rendered from the parser's own table)
    // ------------------------------------------------------------------

    let helpRendered = false;

    function renderSearchHelp() {
        if (helpRendered) return;
        const host = document.getElementById('search-help-rows');
        if (!host || !window.GallerySearchQuery) return;
        host.textContent = '';
        window.GallerySearchQuery.SYNTAX_ROWS.forEach((row) => {
            const line = document.createElement('div');
            line.className = 'search-help-row';
            const syntax = document.createElement('code');
            syntax.className = 'search-help-syntax';
            syntax.textContent = row.syntaxKey ? t(row.syntaxKey, row.syntaxKey) : row.syntax;
            const example = document.createElement('code');
            example.className = 'search-help-example';
            example.textContent = row.exampleKey ? t(row.exampleKey, row.exampleKey) : row.example;
            const desc = document.createElement('span');
            desc.className = 'search-help-desc';
            desc.textContent = t(row.descKey, row.descKey);
            line.append(syntax, example, desc);
            host.appendChild(line);
        });
        helpRendered = true;
    }

    function wireSearchSideButtons() {
        const helpBtn = document.getElementById('btn-search-help');
        if (helpBtn) {
            helpBtn.addEventListener('click', () => {
                const a = app();
                renderSearchHelp();
                if (a && typeof a.showModal === 'function') a.showModal('search-help-modal');
            });
        }
        const closeBtn = document.getElementById('btn-close-search-help');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                const a = app();
                if (a && typeof a.hideModal === 'function') a.hideModal('search-help-modal');
            });
        }
        // Language switch re-translates static labels but the help rows are
        // JS-rendered — drop the cache so the next open re-renders. i18n.js
        // dispatches "languageChanged" (camelCase) on document; the browser's
        // own window "languagechange" never fires for in-app switches.
        document.addEventListener('languageChanged', () => {
            helpRendered = false;
            if (previewOf) renderSearchPreview(...previewOf);
            // Re-render immediately if the modal is open right now.
            const modal = document.getElementById('search-help-modal');
            if (modal && modal.classList.contains('visible')) renderSearchHelp();
        });
        document.addEventListener('i18n:changed', () => { helpRendered = false; });

        const filterBtn = document.getElementById('btn-toolbar-filters');
        if (filterBtn) {
            filterBtn.addEventListener('click', () => {
                const a = app();
                if (a && typeof a.openFilterModal === 'function') a.openFilterModal();
            });
        }
    }

    function wireSearch() {
        const input = document.getElementById('gallery-search-input');
        const clearBtn = document.getElementById('gallery-search-clear');
        if (!input) return;

        input.addEventListener('keydown', (event) => {
            if (isSuggestOpen()) {
                if (event.key === 'ArrowDown') { event.preventDefault(); moveSuggestActive(1); return; }
                if (event.key === 'ArrowUp') { event.preventDefault(); moveSuggestActive(-1); return; }
                if (event.key === 'Tab' || (event.key === 'Enter' && suggestState.active >= 0)) {
                    event.preventDefault();
                    acceptSuggestion(suggestState.items[Math.max(0, suggestState.active)].value);
                    return;
                }
                if (event.key === 'Escape') {
                    // Only closes the dropdown — entry-page.js defers to us via
                    // its OVERLAY_SELECTOR check on #gallery-search-suggest.
                    event.preventDefault();
                    event.stopPropagation();
                    hideSuggest();
                    return;
                }
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
                hideSuggest();
                applySearch(input.value);
                // The sentence is written: the field steps back from what stands beside it.
                input.parentElement.classList.remove('is-wider');
            }
        });
        // A value the caret is still inside (tag:blu|) is not applied while it
        // is being typed: the exact tag "blu" matches nothing, so the gallery
        // emptied out and toasted "added tag:blu" mid-word. It applies once
        // the token is complete: a space, Enter, an accepted suggestion, or a
        // typed value that IS one of the suggestions (refreshSuggest).
        input.addEventListener('input', () => {
            syncBox(input, clearBtn);
            renderSearchPreview(input.value, parseQuery(input.value));
            scheduleSuggest();
            if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
            if (midTokenContext(input)) return;
            scheduleApply(input.value);
        });
        // Another window size, or a toolbar that went from two rows to one.
        new ResizeObserver(() => syncBox(input, clearBtn)).observe(input.parentElement);
        input.addEventListener('focus', () => window.GallerySearchWords?.prepare());
        // Caret moves without input (click / arrow keys) re-anchor suggestions.
        input.addEventListener('click', () => {
            syncBox(input, clearBtn);
            scheduleSuggest();
        });
        input.addEventListener('keyup', (event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') scheduleSuggest();
        });
        input.addEventListener('blur', () => {
            // mousedown-accept runs before blur; a plain blur just closes.
            setTimeout(() => hideSuggest(), 0);
        });
        // Clear-contract freeze (B1 / P2-1):
        // - #gallery-search-clear is the ONLY search clear control (input is
        //   type=text, so there is no native webkit search ✕).
        // - Clicking it runs applySearch('') which removes box-owned list
        //   values, box-owned scalars, and box-owned gen/rating narrows only.
        // - Modal/sidebar-owned filters (and #btn-clear-filters) are separate:
        //   full reset goes through resetAllFilters, not this button.
        if (clearBtn) {
            if (!clearBtn.getAttribute('aria-label')) {
                clearBtn.setAttribute('aria-label', t('gallerySearch.clear', 'Clear search'));
            }
            clearBtn.addEventListener('click', () => {
                input.value = '';
                syncBox(input, clearBtn);
                renderSearchPreview('', parseQuery(''));
                hideSuggest();
                applySearch('');
                input.focus();
            });
        }
    }

    // ------------------------------------------------------------------
    // Quick chips — thin toggles over FilterStore fields
    // ------------------------------------------------------------------

    const CHIPS = [
        {
            id: 'chip-has-metadata',
            isActive: (f) => f.hasMetadata === true,
            toggle: (f, on) => { f.hasMetadata = on ? true : null; },
        },
        {
            id: 'chip-aesthetic-7',
            isActive: (f) => Number(f.minAesthetic) >= 7 && f.aestheticUnscored !== true,
            toggle: (f, on) => {
                f.minAesthetic = on ? 7 : null;
                if (on) f.aestheticUnscored = null;
            },
        },
        {
            id: 'chip-no-caption',
            isActive: (f) => f.noCaption === true,
            toggle: (f, on) => { f.noCaption = on ? true : null; },
        },
        {
            id: 'chip-untagged',
            isActive: (f) => f.untagged === true,
            toggle: (f, on) => { f.untagged = on ? true : null; },
        },
    ];

    function wireChips() {
        CHIPS.forEach((chip) => {
            const btn = document.getElementById(chip.id);
            if (!btn) return;
            btn.addEventListener('click', () => {
                const a = app();
                if (!a || typeof a.updateFilters !== 'function') return;
                const currentlyActive = btn.getAttribute('aria-pressed') === 'true';
                a.updateFilters((filters) => chip.toggle(filters, !currentlyActive));
                if (typeof a.updateFilterSummary === 'function') a.updateFilterSummary();
                if (typeof a.loadImages === 'function') a.loadImages();
                syncFromFilters(a.AppState ? a.AppState.filters : null);
            });
        });
    }

    /**
     * The box shows the search that is on, whatever changed the filters. When
     * everything it put in is gone (a Quick view, Clear all), its text and the
     * "parsed as" line go too (walkthrough 2026-11-09: "rain" stayed after
     * 全部图片 and after Clear all); words that came another way (a saved preset)
     * are written into it. Never while the user is typing in it.
     */
    function syncBoxWithFilters(filters) {
        const input = document.getElementById('gallery-search-input');
        if (!input || document.activeElement === input || searchTimer || isLookingUp) return;
        const searched = String(filters.search || '').trim();
        if (searched !== applied.search && searched) {
            emptySearchBox(input);
            applied = { text: searched, search: searched };
            fillSearchBox(input);
            return;
        }
        if (!input.value.trim()) return;
        const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
        const defaults = typeof app()?.createDefaultFilterState === 'function' ? app().createDefaultFilterState() : {};
        const stillOn = Boolean(searched)
            || Object.keys(boxOwnedListValues).some((field) => [...boxOwnedListValues[field]]
                .some((value) => (filters[field] || []).includes(value)))
            || [...boxOwnedScalars].some((field) => !same(filters[field], SCALAR_DEFAULTS[field]))
            || [...boxOwnedNarrows].some((field) => !same(filters[field], defaults[field]));
        if (stillOn) return;
        emptySearchBox(input);
    }

    /** The text last applied, with its "parsed as" line. */
    function fillSearchBox(input) {
        input.value = applied.text;
        syncBox(input, document.getElementById('gallery-search-clear'));
        renderSearchPreview(input.value, parseQuery(input.value));
    }

    /** What the box holds and what it put into the filters: saved with them (saveFilterState), so it outlives a reload like they do. */
    function boxState() {
        return {
            ...applied,
            lists: Object.fromEntries(Object.entries(boxOwnedListValues).map(([field, values]) => [field, [...values]])),
            scalars: [...boxOwnedScalars],
            narrows: [...boxOwnedNarrows],
        };
    }

    /** The box as it was saved with the filters that are on now; with `keepText` what is written in it stays. */
    function restoreBox(saved, { keepText = false } = {}) {
        const list = (values) => (Array.isArray(values) ? values : []);
        applied = { text: String(saved?.text || ''), search: String(saved?.search || '') };
        boxOwnedListValues = Object.assign(Object.create(null), Object.fromEntries(
            Object.entries(saved?.lists || {}).map(([field, values]) => [field, new Set(list(values))])
        ));
        boxOwnedScalars = new Set(list(saved?.scalars));
        boxOwnedNarrows = new Set(list(saved?.narrows));
        applyTurn += 1;
        setLookingUp(false);
        const input = document.getElementById('gallery-search-input');
        if (input && !keepText) fillSearchBox(input);
    }

    function emptySearchBox(input) {
        input.value = '';
        applied = { text: '', search: '' };
        // A search whose words are still being looked up is given up too.
        applyTurn += 1;
        setLookingUp(false);
        boxOwnedScalars = new Set();
        boxOwnedNarrows = new Set();
        boxOwnedListValues = Object.create(null);
        syncBox(input, document.getElementById('gallery-search-clear'));
        renderSearchPreview('', parseQuery(''));
        hideSuggest();
    }

    // "Clear all filters" is the user's own word that the search goes too: the
    // box empties even while it still has focus (typed text, Enter, then the
    // button left "sampler:Euler" in the box over 147 unfiltered pictures).
    // Emptying the box by hand also drops the "read as" line under it.
    function wireSearchBoxClearing() {
        document.addEventListener('click', (event) => {
            if (!event.target.closest?.('#btn-clear-filters, #empty-state-clear-filters-btn')) return;
            const input = document.getElementById('gallery-search-input');
            if (input?.value.trim()) setTimeout(() => emptySearchBox(input), 0);
        });
        document.getElementById('gallery-search-input')?.addEventListener('input', (event) => {
            if (!event.target.value.trim()) renderSearchPreview('', parseQuery(''));
        });
    }

    function syncFromFilters(filters) {
        if (!filters) return;
        syncBoxWithFilters(filters);
        CHIPS.forEach((chip) => {
            const btn = document.getElementById(chip.id);
            if (!btn) return;
            const active = !!chip.isActive(filters);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            btn.classList.toggle('is-active', active);
        });
    }

    // ------------------------------------------------------------------
    // Bottom action bar
    // ------------------------------------------------------------------

    function closeMoreMenu() {
        const toggle = document.getElementById('btn-gallery-action-more');
        const menu = document.getElementById('gallery-action-more-menu');
        if (menu) menu.hidden = true;
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
    }

    function wireMoreMenu() {
        const toggle = document.getElementById('btn-gallery-action-more');
        const menu = document.getElementById('gallery-action-more-menu');
        if (!toggle || !menu) return;

        const close = closeMoreMenu;

        toggle.addEventListener('click', (event) => {
            event.stopPropagation();
            const isOpen = !menu.hidden;
            menu.hidden = isOpen;
            toggle.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
        });
        // Any action click closes the menu (the handlers themselves live in app.js).
        menu.addEventListener('click', () => close());
        document.addEventListener('click', (event) => {
            if (!menu.hidden && !menu.contains(event.target) && event.target !== toggle) close();
        });
        // Capture phase + stopPropagation: with the menu open, ESC closes ONLY
        // the menu — it must not fall through to app.js (which would also exit
        // selection mode) or entry-page.js (which would jump to the entry).
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !menu.hidden) {
                event.stopPropagation();
                event.preventDefault();
                close();
            }
        }, true);
    }

    function formatBytes(bytes) {
        const n = Number(bytes) || 0;
        if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)}G`;
        return `${Math.round(n / (1024 * 1024))}M`;
    }

    async function refreshBarStats() {
        const statsEl = document.getElementById('gallery-action-bar-stats');
        if (!statsEl) return;
        const now = Date.now();

        if (now - cacheStats.at > CACHE_STATS_TTL_MS) {
            cacheStats.at = now;
            try {
                const resp = await fetch('/api/thumbnail-cache/stats');
                if (resp.ok) {
                    const data = await resp.json();
                    const bytes = data.total_size_bytes ?? data.stats?.total_size_bytes;
                    if (bytes != null) {
                        cacheStats.text = `${t('actionBar.statsCache', 'Cache')} ${formatBytes(bytes)}`;
                    }
                }
            } catch (e) { /* stats are decorative — never block the bar */ }
        }

        if (!queueStats.unsupported && now - queueStats.at > QUEUE_STATS_TTL_MS) {
            queueStats.at = now;
            try {
                const resp = await fetch('/api/tags/pipeline-queue');
                if (resp.status === 404) {
                    queueStats.unsupported = true;
                } else if (resp.ok) {
                    const data = await resp.json();
                    const depth = Number(data.total_queued || 0);
                    queueStats.text = depth > 0 ? `${t('actionBar.statsQueue', 'Queue')} ${depth}` : '';
                }
            } catch (e) { /* ignore */ }
        }

        renderBarStats();
    }

    function renderBarStats() {
        const statsEl = document.getElementById('gallery-action-bar-stats');
        if (!statsEl) return;
        const parts = [];
        const st = app() && app().AppState;
        const selectedCount = statsEl.dataset.selectedCount || '';
        if (selectedCount) {
            parts.push(`${t('actionBar.statsSelected', 'Selected')} ${selectedCount}`);
        }
        const countEl = document.getElementById('image-count');
        if (countEl && countEl.textContent.trim()) parts.push(countEl.textContent.trim());
        if (cacheStats.text) parts.push(cacheStats.text);
        if (queueStats.text) parts.push(queueStats.text);
        statsEl.textContent = parts.join(' · ');
        void st; // (AppState reserved for future stats)
    }

    function syncActionBar(options) {
        const bar = document.getElementById('gallery-action-bar');
        if (!bar) return;
        const visible = !!(options && options.visible);
        bar.hidden = !visible;
        // Hiding the bar with the More menu open would otherwise leave the
        // menu pre-opened the next time a selection brings the bar back.
        if (!visible) {
            closeMoreMenu();
            return;
        }

        const statsEl = document.getElementById('gallery-action-bar-stats');
        if (statsEl) {
            statsEl.dataset.selectedCount = String(options.selectedCount ?? '');
        }

        const tagBtn = document.getElementById('btn-tag-selected');
        if (tagBtn) {
            tagBtn.disabled = false;
            tagBtn.title = t('actionBar.tagSelectedTooltip', 'AI-tag the selected images');
        }

        renderBarStats();
        refreshBarStats();
    }

    // ------------------------------------------------------------------
    // Selection-scoped tagging
    // ------------------------------------------------------------------

    // The note says what Start will tag: the armed selection, or (local tagger
    // tab) the whole library, untagged only unless "re-tag" is ticked. Other
    // tabs show their own scope.
    function refreshScopeNote() {
        setNothingToTag(false);
        scopeCountRequest += 1; // a count that is still on its way was for another tab or choice
        const note = document.getElementById('tag-scope-note');
        const text = document.getElementById('tag-scope-note-text');
        const clearBtn = document.getElementById('btn-tag-scope-clear');
        if (!note || !text) return;
        const activeTab = document.querySelector('#tag-modal .tagger-tab.active')?.dataset?.taggerTab;
        delete note.dataset.picked;
        if (activeTab === 'local' && document.getElementById('btn-start-tag')?.disabled) {
            // What the next run would do is not what happens now.
            if (runningPicked) note.dataset.picked = String(runningPicked);
            text.textContent = I18n.format(t('tagModal.scopeRunning', 'Now tagging the {count} selected images.'), { count: String(runningPicked) });
            if (clearBtn) clearBtn.hidden = true;
            note.hidden = !runningPicked;
            return;
        }
        if (Array.isArray(armedTagIds) && armedTagIds.length) {
            note.dataset.picked = String(armedTagIds.length);
            text.textContent = I18n.format(t('tagModal.scopeSelected', 'Tagging only the {count} selected images.'), {
                count: String(armedTagIds.length),
            });
            if (clearBtn) clearBtn.hidden = false;
            note.hidden = false;
            return;
        }
        if (activeTab !== 'local') {
            note.hidden = true;
            return;
        }
        const retagAll = Boolean(document.getElementById('tag-retag-all')?.checked);
        text.textContent = retagAll
            ? t('tagModal.scopeLibraryAll', 'This run re-tags every image in this library; AI tags are replaced, tags you added by hand stay.')
            : t('tagModal.scopeLibraryUntagged', 'This run tags the images in this library that have no AI tags yet.');
        if (clearBtn) clearBtn.hidden = true;
        note.hidden = false;
        void fillLibraryScopeCount(text, retagAll);
    }

    /** A run was accepted: for the chosen pictures, or for the library. The next one is for the library again. */
    function tagRunStarted(ids) {
        runningPicked = ids?.length || 0;
        if (runningPicked) disarmTagSelection();
    }

    // Not `disabled`: that one says that a run is going on (app/tagging-flow.js).
    let isNothingToTag = false;
    function setNothingToTag(isNothing) {
        isNothingToTag = isNothing;
        const start = document.getElementById('btn-start-tag');
        if (isNothing) start?.setAttribute('aria-disabled', 'true');
        else start?.removeAttribute('aria-disabled');
    }

    async function scopeCount(retagAll) {
        const response = await fetch(`/api/tag/scope-count?retag_all=${retagAll ? 'true' : 'false'}`, { cache: 'no-store' });
        return response.ok ? Number((await response.json())?.count) : NaN;
    }

    // A whole-library run says how many images it will process before Start.
    let scopeCountRequest = 0;
    async function fillLibraryScopeCount(text, retagAll) {
        const request = ++scopeCountRequest;
        let count;
        let all;
        try {
            count = await scopeCount(retagAll);
            all = count === 0 && !retagAll ? await scopeCount(true) : count;
        } catch (_e) {
            return; // the sentence without a number is still true
        }
        if (request !== scopeCountRequest || !Number.isFinite(count) || Array.isArray(armedTagIds)) return;
        if (count === 0) {
            text.textContent = all
                ? I18n.format(t('tagModal.scopeLibraryDone', 'Every image in this library has AI tags already. To tag them again, tick "{option}" under "{place}".'), {
                    option: t('modal.tagRetagAll', 'Re-tag images that already have tags'), place: t('tagger.advancedSummary', 'Advanced settings'),
                })
                : t('tagModal.scopeLibraryEmpty', 'There are no images in this library yet.');
            setNothingToTag(true);
            return;
        }
        const shown = count.toLocaleString();
        text.textContent = retagAll
            ? I18n.format(t('tagModal.scopeLibraryAllCount', 'This run re-tags every image in this library, {count} in all; AI tags are replaced, tags you added by hand stay.'), { count: shown })
            : I18n.format(t('tagModal.scopeLibraryUntaggedCount', 'This run tags the {count} images in this library that have no AI tags yet.'), { count: shown });
    }

    function disarmTagSelection() {
        armedTagIds = null;
        // After the modal has picked its tab.
        window.setTimeout(refreshScopeNote, 0);
    }

    function wireTagSelected() {
        const btn = document.getElementById('btn-tag-selected');
        if (btn) {
            btn.addEventListener('click', async () => {
                const a = app();
                const st = a && a.AppState;
                if (!a || !st) return;
                // "Select all matching" pages through its token to the full id
                // list, so the tagger runs on exactly the filtered images.
                let ids = Array.from(st.selectedIds || []);
                if (st.selectionToken && typeof window.expandGallerySelectionIds === 'function') {
                    ids = await window.expandGallerySelectionIds();
                }
                if (!ids.length) return;
                armedTagIds = ids;
                refreshScopeNote();
                if (typeof a.showModal === 'function') a.showModal('tag-modal');
                // Aurora Phase 3 (#25b): [打标] lands on the 智能一趟 (Smart Tag)
                // tab with this selection scope, regardless of the last-used tab.
                try { window.V321Integration?.setTaggerTab?.('smart'); } catch (_e) { /* tagger UI not ready */ }
            });
        }
        // The global AI Tag entry always means "whole library" — disarm.
        const globalTagBtn = document.getElementById('btn-tag');
        if (globalTagBtn) globalTagBtn.addEventListener('click', disarmTagSelection);
        const clearBtn = document.getElementById('btn-tag-scope-clear');
        if (clearBtn) clearBtn.addEventListener('click', disarmTagSelection);
        document.getElementById('tag-retag-all')?.addEventListener('change', refreshScopeNote);
        // Before the button's own listener (app/boot-listeners-shell.js): the keyboard reaches it too.
        document.getElementById('btn-start-tag')?.addEventListener('click', (event) => {
            if (isNothingToTag) event.stopImmediatePropagation();
        }, true);
        document.addEventListener('click', (event) => {
            if (event.target?.closest?.('#tag-modal .tagger-tab')) window.setTimeout(refreshScopeNote, 0);
        });
    }

    /** Called by app.js startTagging(): returns armed ids (or null). */
    function consumeTagSelectionIds() {
        return Array.isArray(armedTagIds) && armedTagIds.length ? [...armedTagIds] : null;
    }

    // ------------------------------------------------------------------

    function boot() {
        wireSearch();
        wireSearchSideButtons();
        wireChips();
        wireMoreMenu();
        wireSearchBoxClearing();
        wireTagSelected();
        const input = document.getElementById('gallery-search-input');
        if (input) fillSearchBox(input);
        const a = app();
        if (a && a.AppState) syncFromFilters(a.AppState.filters);
    }

    // Before anything saves the filters again, which would save an empty box with them.
    if (typeof loadSavedFilterState === 'function') restoreBox(loadSavedFilterState()?.box);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    /** Search the Gallery for `text`, as if it had been typed into the box and entered. */
    function search(text) {
        const input = document.getElementById('gallery-search-input');
        if (!input) return;
        input.value = String(text || '');
        syncBox(input, document.getElementById('gallery-search-clear'));
        renderSearchPreview(input.value, parseQuery(input.value));
        applySearch(input.value);
    }

    window.GalleryToolbar = {
        search,
        syncActionBar,
        syncFromFilters,
        consumeTagSelectionIds,
        disarmTagSelection,
        tagRunStarted,
        refreshScopeNote,
        parseQuery,
        wordsAndOtherFilters,
        boxState,
        restoreBox,
    };
})();
