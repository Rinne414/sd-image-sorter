/**
 * make-set/dom.js - small helpers the "Make a set" steps share: elements, words, pictures.
 * Classic script: window.MakeSetDom.
 */
(function () {
    'use strict';

    const THUMB_SIZE = 768;

    const t = (key, fallback, params) => window.appT(`makeSet.${key}`, fallback, params);
    const thumb = (id) => `/api/image-thumbnail/${id}?size=${THUMB_SIZE}`;
    const full = (id) => `/api/image-file/${id}`;

    /** An element: `on*` are handlers, `class` and data/aria names are attributes, the rest properties. */
    function el(tag, props = {}, ...children) {
        const node = document.createElement(tag);
        Object.entries(props).forEach(([name, value]) => {
            if (name in node && name !== 'style') node[name] = value;
            else node.setAttribute(name === 'class' ? 'class' : name, value);
        });
        node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
        return node;
    }

    const button = (label, onclick, { kind = 'secondary', key = '', ...rest } = {}) => el(
        'button',
        { type: 'button', class: `btn btn-${kind}`, onclick, ...rest },
        el('span', {}, label),
        key ? el('kbd', {}, key) : null,
    );

    /** A thumbnail whose place is known before it loads, so nothing jumps. */
    function picture(item, alt = '') {
        const image = el('img', { src: thumb(item.id), alt, loading: 'lazy', draggable: false });
        if (item.width && item.height) image.style.aspectRatio = `${item.width} / ${item.height}`;
        return image;
    }

    window.MakeSetDom = Object.freeze({ el, button, picture, t, thumb, full });
})();
