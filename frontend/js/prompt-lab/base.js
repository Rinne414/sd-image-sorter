/**
 * prompt-lab/base.js - prompt-lab.js decomposition (family base; MUST LOAD FIRST).
 * Moved BYTE-IDENTICAL from frontend/js/prompt-lab.js pre-cut lines 1-55 (file
 * header + escapeHtml fallback + `const PromptLab = {` + the shared data props),
 * 156-179 (_escapeValue/_safeDataValue/_decodeDataValue/_t/_renderStatsEmpty),
 * 2473 (the object-literal `};` closer) and 2484 (the window.PromptLab publish)
 * of 2,485. Declares the ONE unsealed object every other prompt-lab/*.js file
 * Object.assign()s onto - this file must load before the rest of the family;
 * prompt-lab/boot.js declares the initPromptLab boot LAST.
 */
/**
 * SD Image Sorter - Prompt Lab Module
 * Interactive prompt builder with category browser, tag sets, exclusion rules,
 * and weighted random generation.
 */

// escapeHtml fallback — main definition is in app.js
if (typeof escapeHtml === 'undefined') {
    var escapeHtml = function(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    };
}

const PromptLab = {
    categories: {},
    tagSets: [],
    exclusionRules: [],
    presets: [],
    generatedPrompt: '',
    generatedPromptCore: '',
    isReady: false,
    eventsBound: false,
    randomizeExcludedCategories: new Set(['unknown', 'rating', 'meta']),
    imagePickerTarget: '',
    imageCatalog: [],
    imageCatalogLoaded: false,
    imageCatalogPromise: null,
    statsVisibleCounts: {
        topTags: 20,
        highTags: 20,
        checkpoints: 12,
        bestCheckpoints: 8,
        scoredImages: 8,
        recipes: 8,
    },
    categoryBoardState: null,
    categoryBoardOriginal: null,
    categoryBoardActiveTag: '',
    buildCategoryState: null,

    // User-controlled fixed tags for generated prompts.
    prependTags: '',
    appendTags: '',

    // Current builder state (slot-based)
    slots: {},       // { category: [selected tags] }
    weights: {},     // { category: weight 0-100 }
    locked: {},      // { category: bool } - locked slots survive randomize

    // What was set up last, and the page it was on: there again after a restart.
    DRAFT_KEY: 'sd-image-sorter-promptlab-draft',
    MODE_KEY: 'sd-image-sorter-promptlab-mode',
    isDraftRead: false,

    _keepDraft() {
        if (!this.isDraftRead) return;
        const { slots, weights, locked, prependTags, appendTags } = this;
        try {
            localStorage.setItem(this.DRAFT_KEY, JSON.stringify({ slots, weights, locked, prependTags, appendTags }));
        } catch (err) { /* a full browser store: it is only not remembered */ }
    },

    /** Once, before the first drawing. */
    _recallDraft() {
        if (this.isDraftRead) return;
        this.isDraftRead = true;
        let kept = null;
        try {
            kept = JSON.parse(localStorage.getItem(this.DRAFT_KEY));
        } catch (err) { /* not ours any more: begin empty */ }
        if (!kept || typeof kept !== 'object') return;
        const isMap = (value) => value && typeof value === 'object' && !Array.isArray(value);
        if (isMap(kept.slots)) this.slots = Object.fromEntries(Object.entries(kept.slots).filter(([, tags]) => Array.isArray(tags)).map(([name, tags]) => [name, tags.map(String)]));
        if (isMap(kept.weights)) this.weights = Object.fromEntries(Object.entries(kept.weights).filter(([, weight]) => Number.isFinite(weight)));
        if (isMap(kept.locked)) this.locked = Object.fromEntries(Object.entries(kept.locked).map(([name, isLocked]) => [name, isLocked === true]));
        this.prependTags = typeof kept.prependTags === 'string' ? kept.prependTags : '';
        this.appendTags = typeof kept.appendTags === 'string' ? kept.appendTags : '';
        this._syncAffixInputs();
    },

    _escapeValue(value) {
        return escapeHtml(value);
    },

    _safeDataValue(value) {
        return encodeURIComponent(String(value ?? ''));
    },

    _decodeDataValue(value) {
        try {
            return decodeURIComponent(String(value ?? ''));
        } catch (e) {
            return String(value ?? '');
        }
    },

    _t(key, fallback, params) {
    const value = window.I18n.t(key, params);
    return value && value !== key ? value : window.I18n.format(fallback || key, params);
},

    _renderStatsEmpty(message) {
        return `<div class="promptlab-empty-note">${escapeHtml(message)}</div>`;
    },

};
window.PromptLab = PromptLab;
