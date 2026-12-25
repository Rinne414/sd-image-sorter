/**
 * modules/utils/exact-json.js - seeds keep every digit.
 *
 * ComfyUI counts seeds up to 2**64 - 1, a JavaScript number is exact only up to
 * 2**53: 7243057331061027841 became 7243057331061028000, and whoever copied it
 * got another picture. Such a seed is read as text here; smaller ones stay numbers.
 *
 * Classic script: window.ExactJson.
 */
(function () {
    'use strict';

    // In a text inside the JSON the quotes stand behind a backslash, so this never matches there.
    const LONG_SEED = /("(?:noise_)?seed"\s*:\s*)(-?\d{16,})(?=\s*[,}])/g;

    /** @param {string} text */
    function parse(text) {
        return JSON.parse(String(text).replace(LONG_SEED, (all, name, digits) => (
            Number.isSafeInteger(Number(digits)) ? all : `${name}"${digits}"`
        )));
    }

    /** The JSON of an answer, like `response.json()`. */
    async function read(response) {
        return parse(await response.text());
    }

    /**
     * A whole number as typed or stored: a number, or its digits when a number
     * would lose some of them. null when it is none.
     */
    function whole(value) {
        const number = value === null || value === undefined || value === '' ? NaN : Number(value);
        if (!Number.isFinite(number)) return null;
        const digits = String(value).trim();
        if (!Number.isSafeInteger(Math.trunc(number)) && /^-?\d+$/.test(digits)) return digits;
        return Math.trunc(number);
    }

    window.ExactJson = Object.freeze({ parse, read, whole });
})();
