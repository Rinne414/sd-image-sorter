/**
 * smart-tag/taggers.js — smart-tag.js decomposition.
 * Extracted VERBATIM from frontend/js/smart-tag.js pre-split lines
 * 361-558 + 600-624: the tagger-select family (setSelectLoading,
 * appendTaggerOption, isBooruTaggerModel, getEnabledBooruTaggerModels,
 * getModelDefaultThresholds — hosts the `model?.default_threshold`
 * literal pinned by backend/tests/test_frontend_contract.py —
 * getModelDefaultMaxTags, toFiniteMaxTags, the touched-input guards,
 * getPayloadThresholdsForModel/getPayloadMaxTagsForModels,
 * applyMaxTagsDefault/applyThresholdDefaults, populateSmartTaggerSelects)
 * and loadSmartTaggerModels
 * (GET /api/tagger/models -> catalog). Classic script; family renames
 * applied. The list says which models must be downloaded first. It starts
 * at the taggers of the last run.
 */
'use strict';
    const SMART_TAG_TAGGERS_KEY = 'sd-image-sorter-smart-tag-taggers';

    function rememberSmartTaggers(form) {
        if (!form.enable_wd14) return;
        const names = form.taggers ? form.taggers.map((item) => item.model) : [form.tagger_model].filter(Boolean);
        try {
            localStorage.setItem(SMART_TAG_TAGGERS_KEY, JSON.stringify({
                names,
                merge: form.consensus_min === 2 ? 'and' : 'or',
            }));
        } catch (_e) { /* storage blocked: the next visit starts with the recommended one */ }
    }

    function lastSmartTaggers() {
        try {
            const last = JSON.parse(localStorage.getItem(SMART_TAG_TAGGERS_KEY) || 'null');
            if (Array.isArray(last?.names)) return last;
        } catch (_e) { /* unreadable: as if there was none */ }
        return { names: [], merge: '' };
    }

    function setSelectLoading(select, label) {
        if (!select) return;
        select.innerHTML = '';
        const option = document.createElement('option');
        option.value = '';
        option.textContent = label;
        select.appendChild(option);
    }

    function appendTaggerOption(select, model, selectedValue) {
        const option = document.createElement('option');
        const name = String(model?.name || model?.path || '').trim();
        option.value = name;
        // Surface the beginner-facing "best for" hint directly in the visible
        // option text (not just the title tooltip) so the Dataset Smart-Tag
        // dropdown is self-describing, matching the Gallery picker. The option
        // value stays the raw model name so selection logic is unaffected.
        const recommendedSuffix = model?.recommended
            ? ` (${smartTagT('smartTag.taggerRecommended', 'Recommended')})`
            : '';
        // The catalog's best_for is English; the Gallery picker's translated
        // copy of the same line is used when there is one.
        const bestFor = window.getTaggerModelMetaForV321?.(name)?.best_for || model?.best_for || '';
        const bestForSuffix = bestFor ? ` — ${bestFor}` : '';
        const note = taggerDownloadNote(name);
        option.textContent = name + recommendedSuffix + (note && ` · ${note}`) + bestForSuffix;
        if (bestFor) option.title = `${name} - ${bestFor}`;
        if (model?.disabled) {
            option.disabled = true;
            option.setAttribute('aria-disabled', 'true');
            option.textContent += ` (${smartTagT('smartTag.taggerUnavailable', 'Unavailable')})`;
            if (model?.disabled_reason) option.title = model.disabled_reason;
        }
        if (name === selectedValue) option.selected = true;
        select.appendChild(option);
    }

    function isBooruTaggerModel(model) {
        const backend = String(model?.runtime_backend || '').toLowerCase();
        const role = String(model?.smart_tag_role || '').toLowerCase();
        return Boolean(model?.name)
            && role !== 'natural_language'
            && backend !== 'toriigate'
            && model.name !== 'toriigate-0.5';
    }

    function getEnabledBooruTaggerModels() {
        return taggerModelCatalog.filter((model) => isBooruTaggerModel(model) && !model.disabled);
    }

    function getModelDefaultThresholds(modelName) {
        const model = taggerModelCatalog.find((item) => item?.name === modelName);
        const general = toFiniteThreshold(
            model?.default_threshold,
            toFiniteThreshold(smartTag$('#smart-tag-general-threshold')?.value, 0.35)
        );
        return {
            general_threshold: general,
            character_threshold: toFiniteThreshold(
                model?.default_character_threshold,
                toFiniteThreshold(smartTag$('#smart-tag-character-threshold')?.value, 0.85)
            ),
            copyright_threshold: toFiniteThreshold(
                model?.default_copyright_threshold,
                toFiniteThreshold(smartTag$('#smart-tag-copyright-threshold')?.value, general)
            ),
        };
    }

    function getModelDefaultMaxTags(modelName) {
        const model = taggerModelCatalog.find((item) => item?.name === modelName);
        const value = parseInt(model?.default_max_tags_per_image, 10);
        return Number.isFinite(value) && value > 0 ? value : 0;
    }

    function toFiniteMaxTags(value, fallback) {
        const num = parseInt(value, 10);
        if (!Number.isFinite(num)) return fallback;
        return Math.max(0, Math.min(2000, num));
    }

    function thresholdInputsWereTouched() {
        return ['#smart-tag-general-threshold', '#smart-tag-character-threshold', '#smart-tag-copyright-threshold']
            .some((selector) => smartTag$(selector)?.dataset.userTouched === 'true');
    }

    function maxTagsInputWasTouched() {
        return smartTag$('#smart-tag-max-tags')?.dataset.userTouched === 'true';
    }

    function getPayloadThresholdsForModel(modelName, sharedThresholds) {
        return thresholdInputsWereTouched()
            ? sharedThresholds
            : getModelDefaultThresholds(modelName);
    }

    function getPayloadMaxTagsForModels(modelNames) {
        const input = smartTag$('#smart-tag-max-tags');
        if (maxTagsInputWasTouched()) {
            return toFiniteMaxTags(input?.value, 0);
        }
        const values = modelNames
            .map((name) => getModelDefaultMaxTags(name))
            .filter((value) => value > 0);
        if (!values.length) return undefined;
        return Math.min(...values);
    }

    function applyMaxTagsDefault(modelNames, { force = false } = {}) {
        const input = smartTag$('#smart-tag-max-tags');
        if (!input || (!force && input.dataset.userTouched === 'true')) return;
        const value = getPayloadMaxTagsForModels(modelNames);
        input.value = String(Number.isFinite(value) ? value : 0);
    }

    function applyThresholdDefaults(modelName, { force = false } = {}) {
        const defaults = getModelDefaultThresholds(modelName);
        const pairs = [
            ['#smart-tag-general-threshold', defaults.general_threshold],
            ['#smart-tag-character-threshold', defaults.character_threshold],
            ['#smart-tag-copyright-threshold', defaults.copyright_threshold],
        ];
        for (const [selector, value] of pairs) {
            const input = smartTag$(selector);
            if (!input) continue;
            if (force || input.dataset.userTouched !== 'true') {
                input.value = Number(value).toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
            }
        }
    }

    function populateSmartTaggerSelects() {
        const select1 = smartTag$('#smart-tag-tagger-1');
        const select2 = smartTag$('#smart-tag-tagger-2');
        if (!select1 || !select2) return;

        const enabledModels = getEnabledBooruTaggerModels();
        const fallbackDefault = enabledModels[0]?.name || taggerModelDefault || '';
        // An empty first list has nothing chosen yet: the last run's choice stands there.
        const last = !select1.value && enabledModels.length ? lastSmartTaggers() : null;
        const isKnown = (name) => enabledModels.some((model) => model.name === name);
        const previous1 = select1.value || last?.names.find(isKnown) || taggerModelDefault || fallbackDefault;
        const previous2 = select2.value || last?.names.find((name) => isKnown(name) && name !== previous1) || '';
        const merge = smartTag$('#smart-tag-consensus-mode');
        if (merge && ['or', 'and'].includes(last?.merge)) merge.value = last.merge;
        const selected1 = enabledModels.some((model) => model.name === previous1) ? previous1 : fallbackDefault;
        const selected2 = enabledModels.some((model) => model.name === previous2) && previous2 !== selected1
            ? previous2
            : '';

        select1.innerHTML = '';
        select2.innerHTML = '';

        if (!taggerModelCatalog.length) {
            setSelectLoading(select1, smartTagT('smartTag.taggerLoadFailed', 'Failed to load taggers'));
            setSelectLoading(select2, smartTagT('smartTag.taggerDisabled', 'Off'));
            return;
        }

        const listed = taggersInOrder(taggerModelCatalog.filter(isBooruTaggerModel), selected1, selected2);
        for (const model of listed) {
            appendTaggerOption(select1, model, selected1);
        }

        const offOption = document.createElement('option');
        offOption.value = '';
        offOption.textContent = smartTagT('smartTag.taggerDisabled', 'Off');
        select2.appendChild(offOption);
        for (const model of listed) {
            appendTaggerOption(select2, model, selected2);
        }
        select2.value = selected2;
        applyThresholdDefaults(selected1, { force: false });
        applyMaxTagsDefault([selected1, selected2].filter(Boolean), { force: false });
        syncSmartTagVoteUi();
    }

    async function markTaggersToDownload() {
        if (await readTaggersOnDisk() && taggerModelCatalog.length) populateSmartTaggerSelects();
    }

    async function loadSmartTaggerModels() {
        const select1 = smartTag$('#smart-tag-tagger-1');
        const select2 = smartTag$('#smart-tag-tagger-2');
        if (!select1 || !select2) return;

        setSelectLoading(select1, smartTagT('smartTag.taggerLoading', 'Loading taggers...'));
        setSelectLoading(select2, smartTagT('smartTag.taggerLoading', 'Loading taggers...'));
        try {
            const data = await getJson('/api/tagger/models');
            taggerModelCatalog = Array.isArray(data.models) ? data.models : [];
            taggerModelDefault = String(data.default || '').trim();
            populateSmartTaggerSelects();
            void markTaggersToDownload();
        } catch (err) {
            taggerModelCatalog = [];
            taggerModelDefault = '';
            populateSmartTaggerSelects();
            if (typeof window.showToast === 'function') {
                window.showToast(
                    smartTagT('smartTag.taggerLoadFailedToast', 'Couldn\'t load the Smart Tag tagger list; the default model will be used.'),
                    'warning'
                );
            }
        }
    }

