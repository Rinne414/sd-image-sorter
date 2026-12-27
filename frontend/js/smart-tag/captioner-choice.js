/**
 * smart-tag/captioner-choice.js — which model writes the descriptions, and
 * whether it can. The API / Ollama route needs an address (and often a key)
 * from VLM Settings: GET /api/vlm/settings answers with the same check
 * POST /api/smart-tag/start applies (captioner_ready). Without one, captioning
 * starts off and the section offers the two local models, which need no setup.
 * What the last run used is chosen again on the next visit.
 * Classic script; helpers come from smart-tag/state.js and form.js.
 */
'use strict';
    // null = not known: never guessed, the start route still checks on its own.
    let smartTagCaptionerReady = null;

    const SMART_TAG_CAPTIONER_KEY = 'sd-image-sorter-smart-tag-captioner';
    const SMART_TAG_CAPTIONERS = Object.freeze(['vlm', 'toriigate', 'florence2']);
    let isSmartTagCaptionerRecalled = false;

    async function readSmartTagCaptionerReady() {
        try {
            const settings = await getJson('/api/vlm/settings');
            smartTagCaptionerReady = settings?.captioner_ready === true;
        } catch (_err) {
            smartTagCaptionerReady = null;
        }
        return smartTagCaptionerReady;
    }

    function syncNaturalLanguageHint() {
        const hint = smartTag$('#smart-tag-nl-unconfigured');
        if (!hint) return;
        const nlMode = smartTag$('#smart-tag-nl-mode')?.value || 'vlm';
        hint.hidden = !(smartTagCaptionerReady === false && nlMode === 'vlm');
        hint.parentElement.classList.toggle('has-nl-hint', !hint.hidden);
    }

    async function refreshNaturalLanguageHint() {
        await readSmartTagCaptionerReady();
        syncNaturalLanguageHint();
    }

    // With no captioner set up, natural-language captioning starts off, so a
    // default run never downloads a tagger only to be refused at start. A
    // choice already made on the checkbox (by the user or another panel that
    // dispatched a change) is left alone.
    async function syncNaturalLanguageDefault() {
        const box = smartTag$('#smart-tag-enable-vlm');
        if (!box) return;
        const ready = await readSmartTagCaptionerReady();
        const nlMode = smartTag$('#smart-tag-nl-mode')?.value || 'vlm';
        if (ready !== null && nlMode === 'vlm' && box.dataset.userTouched !== 'true' && box.checked !== ready) {
            box.checked = ready;
            syncSmartTagVoteUi();
        }
        syncNaturalLanguageHint();
    }

    // Set like the user would: the change events tell every listener.
    function chooseSmartTagCaptioner(source, isOn) {
        const mode = smartTag$('#smart-tag-nl-mode');
        const box = smartTag$('#smart-tag-enable-vlm');
        if (!mode || !box || !SMART_TAG_CAPTIONERS.includes(source)) return;
        mode.value = source;
        mode.dispatchEvent(new Event('change', { bubbles: true }));
        box.checked = isOn;
        box.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function rememberSmartTagCaptioner(form) {
        try {
            localStorage.setItem(SMART_TAG_CAPTIONER_KEY, JSON.stringify({
                source: form.natural_language_mode,
                isOn: form.enable_vlm === true,
                length: form.toriigate_caption_length,
            }));
        } catch (_e) { /* storage blocked: the next visit starts with the defaults */ }
    }

    // Once per page: what is chosen after that stays as it is.
    function recallSmartTagCaptioner() {
        if (isSmartTagCaptionerRecalled) return;
        isSmartTagCaptionerRecalled = true;
        if (smartTag$('#smart-tag-enable-vlm')?.dataset.userTouched === 'true') return;
        let last = null;
        try {
            last = JSON.parse(localStorage.getItem(SMART_TAG_CAPTIONER_KEY) || 'null');
        } catch (_e) { /* unreadable: as if there was none */ }
        if (!last || typeof last !== 'object') return;
        const length = smartTag$('#smart-tag-torii-length');
        if (length && ['detailed', 'brief'].includes(last.length)) {
            length.value = last.length;
            length.dispatchEvent(new Event('change', { bubbles: true }));
        }
        chooseSmartTagCaptioner(last.source, last.isOn === true);
    }

    function openSmartTagVlmSettings() {
        if (typeof window.App?.openVlmSettings === 'function') {
            window.App.openVlmSettings();
        } else {
            document.getElementById('btn-vlm-settings')?.click();
        }
    }
