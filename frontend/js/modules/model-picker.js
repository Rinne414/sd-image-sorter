/**
 * modules/model-picker.js - "Choose models to download": one list of what can
 * be fetched in one go, each named by what it is for.
 *
 * It was the first thing a new user met and it did not look finished: three
 * buttons under one another, the names of what was already there struck through,
 * three of fourteen rows in sight, and the program's own ids at the end.
 *
 * Classic script: window.ModelPicker.ask(items, sizeText) opens the shared
 * confirm dialog and answers with the chosen items, or null for "Cancel".
 */
(function () {
    'use strict';

    const t = (key, fallback, params) => (typeof window.appT === 'function' ? window.appT(key, fallback, params) : fallback);

    /** What a model does for the user. One without a line here shows its own name. */
    const purposes = () => ({
        wd14: t('models.pick.wd14', 'Tags your pictures'),
        'censor-nudenet': t('models.pick.nudenet', 'Finds the parts to censor'),
        'censor-anime': t('models.pick.censorAnime', 'Finds the parts to censor in anime pictures, and keeps faces clear'),
        clip: t('models.pick.clip', 'Finds similar pictures'),
        'clip-multilingual': t('models.pick.clipMultilingual', 'Finds pictures you describe in Chinese or 50 other languages'),
        siglip2: t('models.pick.siglip2', 'Lets the search look at the pictures, not only at tags and prompts'),
        aesthetic: t('models.pick.aesthetic', 'Rates how good a picture looks'),
        'aesthetic-waifu': t('models.pick.aestheticWaifu', 'Rates anime pictures (1.7 GB more if the rating model is missing)'),
        'aesthetic-anime': t('models.pick.aestheticAnime', 'Grades anime pictures (1.7 GB more if the rating model is missing)'),
        artist: t('models.pick.artist', 'Recognizes artist styles'),
        csd: t('models.pick.csd', 'Another way to arrange the style map'),
        sam3: t('models.pick.sam3', 'Outlines whatever you name, for censoring'),
        florence2: t('models.pick.florence2', 'Describes pictures in sentences'),
        birefnet: t('models.pick.birefnet', 'Removes backgrounds and makes training masks'),
        lucida: t('models.pick.lucida', 'Another model for training masks'),
        rembg: t('models.pick.rembg', 'A small, quick model for training masks'),
        'cl-tagger-v2': t('models.pick.clTagger', 'Another model that tags pictures'),
    });

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    /** Its own name; the list says itself which ones are optional. */
    const nameOf = (item) => String(item.name || item.label || item.id).replace(/\s*\(optional\)$/i, '');

    /** An older server knows no default_selected: then everything it recommends is ticked. */
    function isRecommended(item) {
        if (item.default_selected != null) return item.default_selected === true;
        return item.recommended !== false && !item.gated_download && !item.requires_auth;
    }

    /** The maker wants its terms accepted on Hugging Face before it hands the model out. */
    function termsLine(item) {
        if (!item.gated_download && !item.requires_auth) return null;
        const line = make('span', 'model-pick-terms', t('models.pick.terms', 'Accept its terms on Hugging Face first.'));
        if (/^https:\/\//i.test(item.auth_url || '')) {
            const link = make('a', '', t('models.pick.openTerms', 'Open the page'));
            link.href = item.auth_url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            line.append(' ', link);
        }
        return line;
    }

    function row(item, purpose, sizeText) {
        const line = make('label', 'model-pick-row');
        const box = make('input');
        box.type = 'checkbox';
        box.checked = isRecommended(item);
        box.dataset.modelId = item.id;
        box.dataset.testid = `bulk-download-select-${item.id}`;
        const words = make('span', 'model-pick-words');
        words.append(make('span', 'model-pick-purpose', purpose || nameOf(item)));
        if (purpose) words.append(make('span', 'model-pick-name', nameOf(item)));
        const terms = termsLine(item);
        if (terms) words.append(terms);
        line.append(box, words, make('span', 'model-pick-size', sizeText(item.size_bytes)));
        return { item, box, line };
    }

    function group(title, rows) {
        if (!rows.length) return [];
        return [make('h4', 'model-pick-group', title), ...rows.map((one) => one.line)];
    }

    function toolbar(rows, onChange) {
        const bar = make('div', 'model-pick-tools');
        const button = (text, isTicked) => {
            const node = make('button', 'btn btn-secondary btn-small', text);
            node.type = 'button';
            node.addEventListener('click', () => {
                rows.forEach((one) => { one.box.checked = isTicked(one.item); });
                onChange();
            });
            return node;
        };
        bar.append(
            button(t('models.bulkSelectRecommended', 'Only the recommended ones'), isRecommended),
            button(t('models.bulkSelectAll', 'Select all'), () => true),
            button(t('models.bulkClearSelection', 'Select none'), () => false),
        );
        return bar;
    }

    function noteText(items) {
        const here = items.filter((item) => item.status === 'ready').map(nameOf);
        return [
            here.length ? t('models.pick.here', 'From this list you already have: {names}.', { names: here.join(t('models.pick.comma', ', ')) }) : '',
            t('models.bulkConfirmNote', 'Sizes are estimates. The models come one after another; if one needs a restart, the rest continues after it. Models that are not listed are downloaded from their own cards.'),
        ].filter(Boolean).join('\n');
    }

    function ask(items, sizeText) {
        const names = purposes();
        const rows = items
            .filter((item) => item.status !== 'ready' && item.download_supported !== false)
            .map((item) => row(item, names[item.id], sizeText));
        const chosen = () => rows.filter((one) => one.box.checked).map((one) => one.item);
        const okText = () => {
            const picked = chosen();
            const bytes = picked.reduce((sum, item) => sum + (Number(item.size_bytes) || 0), 0);
            return picked.length
                ? t('models.bulkConfirmOk', 'Download {count} models (about {size})', { count: picked.length, size: sizeText(bytes) })
                : t('models.pick.none', 'Nothing selected');
        };
        const update = () => {
            const okButton = document.getElementById('btn-confirm-ok');
            okButton.disabled = chosen().length === 0;
            okButton.textContent = okText();
        };

        const list = make('div', 'model-pick-list');
        list.append(
            ...group(t('models.recommended', 'Recommended'), rows.filter((one) => isRecommended(one.item))),
            ...group(t('models.pick.optional', 'Optional'), rows.filter((one) => !isRecommended(one.item))),
        );
        list.addEventListener('change', update);
        const body = make('div', 'model-pick');
        body.append(toolbar(rows, update), list);

        return new Promise((resolve) => {
            window.showConfirm(
                t('models.bulkConfirmTitle', 'Choose models to download'),
                t('models.bulkConfirmIntro', 'The recommended ones are ticked: with them every main feature works.'),
                () => resolve(chosen()),
                () => resolve(null),
                { tone: 'primary', okLabel: okText(), body, note: noteText(items) },
            );
            update();
        });
    }

    window.ModelPicker = { ask };
})();
