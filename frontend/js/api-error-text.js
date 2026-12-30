/**
 * SD Image Sorter - say an API error in the UI language.
 *
 * Endpoints answer errors as { code, message, params } (main.py turns an
 * HTTPException detail dict into that body, with `error` = `message`). The
 * page shows `apiError.<code>` from the language pack, filled with `params`,
 * when the pack has that key; else the message, in Chinese where
 * refusals-zh.js has the sentence.
 *
 * Loaded by index.html (formatApiError in app/gallery-filter-helpers.js uses
 * it for every API verb) and by quick-collect.html.
 */
(function () {
    'use strict';

    function englishText(body, fallback) {
        const candidates = [body.message, body.error, body.detail];
        const found = candidates.find((value) => typeof value === 'string' && value.trim());
        return found || fallback || '';
    }

    /** What the server wrote, word for word: for code that has to recognise a refusal. */
    function serverWords(error) {
        return englishText(error?.apiData || {}, error?.message || String(error || ''));
    }

    /**
     * @param {object} body  The error body ({ code, message, params } or { error } / { detail }).
     * @param {string} [fallback]  Text when the body says nothing usable.
     * @returns {string}
     */
    function apiErrorText(body, fallback) {
        const data = body && typeof body === 'object' ? body : {};
        const sent = englishText(data, fallback);
        const english = window.pickUiLanguageHalf?.(sent) ?? sent;
        if (typeof data.code !== 'string' || !data.code) return english;
        const key = `apiError.${data.code}`;
        const params = data.params && typeof data.params === 'object' ? data.params : {};
        const text = window.I18n?.t?.(key, params);
        return text && text !== key ? text : english;
    }

    /**
     * The error of an answer that was refused: `message` for people, `status` and `apiData` for the code.
     * @param {Response} response
     * @param {object|string} body  What came with it, read as JSON or as text.
     */
    function refusedAnswer(response, body) {
        let data = body;
        if (typeof body === 'string') {
            try {
                data = JSON.parse(body);
            } catch (_error) {
                data = {};
            }
        }
        const error = new Error(apiErrorText(data, `HTTP ${response.status}`));
        return Object.assign(error, { status: response.status, apiData: data });
    }

    window.apiErrorText = apiErrorText;
    window.refusedAnswer = refusedAnswer;
    window.serverWords = serverWords;
})();
