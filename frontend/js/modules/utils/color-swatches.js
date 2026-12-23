/**
 * A picture's main colours as small buttons; pressing one copies its code.
 *
 * Shown in the large view, on the Read Image page and on the censor page.
 * Classic script; exposes window.showColorSwatches(host, colours, options) for
 * what window.hsvPalette returns.
 */
(function () {
    'use strict';

    function swatch({ hex, pct }, { className, shareClass }) {
        const label = window.I18n?.t?.('color.copyCode', { code: hex }) || `Copy ${hex}`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.title = label;
        button.setAttribute('aria-label', label);
        const dot = document.createElement('span');
        dot.className = 'swatch-dot';
        dot.style.background = hex;
        const code = document.createElement('span');
        code.textContent = hex;
        button.append(dot, code);
        if (shareClass) {
            const share = document.createElement('span');
            share.className = shareClass;
            share.textContent = `${pct.toFixed(1)}%`;
            button.append(share);
        }
        button.addEventListener('click', () => {
            window.App.copyTextToClipboard(hex, window.I18n?.t?.('common.copied') || 'Copied to clipboard!');
        });
        return button;
    }

    function showColorSwatches(host, colours, options = {}) {
        const { className = 'modal-color-swatch', shareClass = '' } = options;
        host.replaceChildren(...colours.map((colour) => swatch(colour, { className, shareClass })));
    }

    window.showColorSwatches = showColorSwatches;
})();
