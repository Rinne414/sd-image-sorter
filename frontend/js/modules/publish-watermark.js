/**
 * modules/publish-watermark.js - what the watermark will look like: a picture of the set, marked as the export marks it.
 *
 * Classic script: window.PublishWatermark. The server draws the preview with
 * the same code as the export, so the font, the place and the size are real.
 */
(function () {
    'use strict';

    const show = window.DrawnPreview.on('pub-watermark-preview');

    async function load(asked, name) {
        const answer = await fetch('/api/publish/watermark-preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: asked,
        });
        if (!answer.ok) throw new Error(window.apiErrorText(await answer.json().catch(() => ({})), `HTTP ${answer.status}`));
        return { src: URL.createObjectURL(await answer.blob()), note: window.I18n.t('pub.watermarkPreview', { name }) };
    }

    window.PublishWatermark = {
        /** request: the body for the server, or null when there is nothing to show; name: the picture it shows. */
        draw(request, name) {
            const asked = request ? JSON.stringify(request) : '';
            show(asked, () => load(asked, name));
        },
        /** The settings cannot be used: the reason stands under the last picture. */
        refuse: show.refuse,
    };
})();
