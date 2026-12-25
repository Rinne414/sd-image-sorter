/**
 * SD Image Sorter - Filter Summary Utilities
 * Shared functions for formatting and displaying filter summaries
 */

/**
 * Format a filter summary object for display.
 * Returns a formatted summary object with human-readable strings.
 *
 * @param {Object} filters - The filters object from AppState
 * @returns {Object} Formatted summary object with properties:
 *   - generators: string
 *   - ratings: string
 *   - tags: string
 *   - checkpoints: string
 *   - loras: string
 *   - prompts: string
 *   - search: string
 *   - dimensions: string
 *   - artist: string
 */
function formatFilterSummary(filters) {
    const f = filters || {};
    // Full generator vocabulary lives in FilterStore (14 entries incl. the
    // "Others" bundle) — a stale short list here made the default all-selected
    // state read "14 selected" instead of "All".
    const allGens = window.FilterStore?.DEFAULT_FILTER_GENERATORS
        || ['comfyui', 'nai', 'webui', 'forge', 'unknown'];
    const allRatings = ['general', 'sensitive', 'questionable', 'explicit'];
    const t = window.I18n?.t?.bind(window.I18n);
    const allLabel = t ? t('common.all') : 'All';
    const noneLabel = t ? t('common.none') : 'None';
    const selectedSuffix = t ? t('common.selected') : 'selected';
    const tagLabel = t ? t('modal.tags') : 'tags';
    const promptLabel = t ? t('library.prompts') : 'prompts';
    const containsLabel = t ? t('filter.promptMatchContains') : 'Contains';
    const anyLabel = t ? t('filter.any') : 'Any';
    const infinityLabel = '∞';
    const customLabel = t ? t('filter.custom') : 'Custom';
    const warmLabel = t ? t('filter.colorWarm') : 'Warm';
    const neutralLabel = t ? t('filter.colorNeutral') : 'Neutral';
    const coolLabel = t ? t('filter.colorCool') : 'Cool';
    const distributionLabels = {
        left_heavy: t ? t('filter.darkHeavy') : 'Dark-heavy',
        right_heavy: t ? t('filter.brightHeavy') : 'Bright-heavy',
        middle_heavy: t ? t('filter.midHeavy') : 'Mid-heavy',
        edge_heavy: t ? t('filter.edgeHeavy') : 'Edge-heavy',
        balanced: t ? t('filter.balanced') : 'Balanced',
    };
    const formatHue = (hue) => {
        const key = `filter.hue${String(hue).charAt(0).toUpperCase()}${String(hue).slice(1)}`;
        const translated = t ? t(key) : null;
        return translated && translated !== key ? translated : String(hue);
    };
    const formatGenerator = (generator) => {
        const normalized = String(generator || 'unknown').trim().toLowerCase();
        const key = `generator.${normalized}`;
        const translated = t ? t(key) : null;
        return translated && translated !== key ? translated : String(generator || 'unknown');
    };
    const formatRating = (rating) => {
        const normalized = String(rating || '').trim().toLowerCase();
        const key = `common.${normalized}`;
        const translated = t ? t(key) : null;
        return translated && translated !== key ? translated : String(rating || '');
    };

    // What is left out stands with a minus, as in the search field: "rain, -umbrella"; alone when nothing is asked for.
    function withLeftOut(base, left, nameOf = String) {
        const names = left || [];
        if (!names.length) return base;
        const out = names.length > 2 && t ? t('filter.leftOut', { count: names.length }) : names.map((name) => `-${nameOf(name)}`).join(', ');
        return base === allLabel || base === noneLabel ? out : `${base}, ${out}`;
    }

    return {
        generators: withLeftOut(
            !f.generators || f.generators.length === allGens.length ? allLabel :
                f.generators.length === 0 ? noneLabel :
                    f.generators.length > 2 ? `${f.generators.length} ${selectedSuffix}` : f.generators.map(formatGenerator).join(', '),
            f.excludeGenerators, formatGenerator),

        ratings: withLeftOut(
            !f.ratings || f.ratings.length === allRatings.length ? allLabel :
                f.ratings.length === 0 ? noneLabel :
                    f.ratings.length > 2 ? `${f.ratings.length} ${selectedSuffix}` : f.ratings.map(formatRating).join(', '),
            f.excludeRatings, formatRating),

        tags: withLeftOut(
            !f.tags || f.tags.length === 0 ? noneLabel :
                f.tags.length > 2 ? `${f.tags.length} ${tagLabel}` : f.tags.join(', '),
            f.excludeTags),

        checkpoints: withLeftOut(
            !f.checkpoints || f.checkpoints.length === 0 ? noneLabel :
                f.checkpoints.length > 2 ? `${f.checkpoints.length} ${selectedSuffix}` : f.checkpoints.join(', '),
            f.excludeCheckpoints),

        loras: withLeftOut(
            !f.loras || f.loras.length === 0 ? noneLabel :
                f.loras.length > 2 ? `${f.loras.length} ${selectedSuffix}` : f.loras.join(', '),
            f.excludeLoras),

        prompts:
            !f.prompts || f.prompts.length === 0 ? noneLabel :
                `${f.prompts.length > 2 ? `${f.prompts.length} ${promptLabel}` : f.prompts.join(', ')}${f.promptMatchMode === 'contains' ? ` (${containsLabel})` : ''}`,

        search:
            !f.search || !String(f.search).trim() ? noneLabel :
                String(f.search).trim().length > 40 ? `${String(f.search).trim().slice(0, 37)}...` : String(f.search).trim(),

        dimensions: formatDimensionsSummary(f, {
            anyLabel,
            infinityLabel,
            customLabel,
            widthLabel: t ? t('searchKey.width') : 'width',
            heightLabel: t ? t('searchKey.height') : 'height',
        }),

        colors: formatColorSummary(f, {
            anyLabel,
            brightnessLabel: t ? t('searchKey.brightness') : 'Brightness',
            saturationLabel: t ? t('searchKey.saturation') : 'Saturation',
            formatHue,
            warmLabel,
            neutralLabel,
            coolLabel,
            distributionLabels,
        }),

        artist: f.artist ? formatArtistName(f.artist) : null
    };
}

/**
 * Format dimensions filter as a human-readable string.
 *
 * @param {Object} filters - The filters object
 * @returns {string} Formatted dimensions string
 */
function formatDimensionsSummary(filters, labels = {}) {
    const f = filters || {};
    const hasDimFilter = f.minWidth || f.maxWidth || f.minHeight || f.maxHeight || f.aspectRatio;

    if (!hasDimFilter) {
        return labels.anyLabel || 'Any';
    }

    const parts = [];
    if (f.minWidth || f.maxWidth) {
        parts.push(`${labels.widthLabel || 'width'} ${f.minWidth || 0}-${f.maxWidth || labels.infinityLabel || 'infinity'}`);
    }
    if (f.minHeight || f.maxHeight) {
        parts.push(`${labels.heightLabel || 'height'} ${f.minHeight || 0}-${f.maxHeight || labels.infinityLabel || 'infinity'}`);
    }
    if (f.aspectRatio) {
        parts.push(f.aspectRatio);
    }

    return parts.join(', ') || labels.customLabel || 'Custom';
}

function formatColorSummary(filters, labels = {}) {
    const f = filters || {};
    const hasHues = (f.colorHues || []).length > 0 || (f.excludeColorHues || []).length > 0;
    const hasSaturation = f.minSaturation != null || f.maxSaturation != null;
    const hasColorFilter = f.brightnessMin || f.brightnessMax || hasSaturation || f.colorTemperature || f.brightnessDistribution || hasHues;
    if (!hasColorFilter) {
        return labels.anyLabel || 'Any';
    }

    const parts = [];
    if (f.brightnessMin || f.brightnessMax) {
        parts.push(`${labels.brightnessLabel || 'Brightness'} ${f.brightnessMin || 0}-${f.brightnessMax || 255}`);
    }
    if (hasSaturation) {
        parts.push(`${labels.saturationLabel || 'Saturation'} ${f.minSaturation ?? 0}-${f.maxSaturation ?? 255}`);
    }
    const formatHue = labels.formatHue || String;
    const temperatureLabels = {
        warm: labels.warmLabel || 'Warm',
        neutral: labels.neutralLabel || 'Neutral',
        cool: labels.coolLabel || 'Cool',
    };
    if (f.colorTemperature) {
        parts.push(temperatureLabels[f.colorTemperature] || f.colorTemperature);
    }
    if ((f.colorHues || []).length) {
        parts.push(f.colorHues.map((hue) => formatHue(hue)).join('/'));
    }
    if ((f.excludeColorHues || []).length) {
        parts.push(f.excludeColorHues.map((hue) => `-${formatHue(hue)}`).join('/'));
    }
    if (f.brightnessDistribution) {
        parts.push(labels.distributionLabels?.[f.brightnessDistribution] || f.brightnessDistribution);
    }
    return parts.join(', ');
}

/**
 * Format an artist name for display.
 * Replaces underscores with spaces and capitalizes words.
 *
 * @param {string} artist - The artist identifier
 * @returns {string} Formatted artist name
 */
function formatArtistName(artist) {
    if (!artist) return '';
    return artist.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Export for ES modules (future use)
// export { formatFilterSummary, formatDimensionsSummary, formatArtistName };

// Export to global namespace for current use (backward compatibility)
window.formatFilterSummary = formatFilterSummary;
window.formatDimensionsSummary = formatDimensionsSummary;
window.formatColorSummary = formatColorSummary;
window.formatArtistName = formatArtistName;
