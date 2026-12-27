/**
 * censor/remove-bg.js - the window that cuts the background out of the open picture (tool "Remove BG", key R).
 *
 * Preview asks for the cut-out (POST /api/censor/remove-background, BiRefNet) and
 * shows the open picture without its background, with the covers and strokes made
 * before. It follows the fill and the edge from then on.
 * Apply puts exactly that into the picture as one step that can be undone.
 * A large picture is edited by steps that the save repeats on the file, so there
 * the step (kind "cutout") keeps the mask.
 * Classic script: it shares CensorState and the helpers of censor/state.js.
 */
const REMOVE_BG_MODAL = 'remove-bg-modal';
const REMOVE_BG_GROUNDS = { white: '#fff', black: '#000' };
const REMOVE_BG_NOTHING = { no_match: 'censor.noForegroundDetected', all_subject: 'censor.removeBgAllSubject' };
const REMOVE_BG_FILLS = [['transparent', 'censor.fillTransparent'], ['white', 'censor.fillWhite'], ['black', 'censor.fillBlack']];

function buildRemoveBgWindow() {
    const say = (key) => window.I18n.t(key);
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = REMOVE_BG_MODAL;
    modal.innerHTML = `
        <div class="modal-backdrop"></div>
        <div class="modal-content remove-bg-content" role="dialog" aria-modal="true" aria-labelledby="remove-bg-title">
            <button type="button" class="modal-close" id="remove-bg-close" aria-label="${say('common.close')}">${window.UiIcon.html('i-close')}</button>
            <h3 id="remove-bg-title">${say('censor.removeBgTitle')}</h3>
            <p class="remove-bg-says">${say('censor.removeBgDesc')}</p>
            <label class="remove-bg-row" for="remove-bg-fill-mode"><span>${say('censor.fillMode')}</span>
                <select id="remove-bg-fill-mode" class="input-field">${REMOVE_BG_FILLS.map(([value, key]) => `<option value="${value}">${say(key)}</option>`).join('')}</select>
            </label>
            <label class="remove-bg-row" for="remove-bg-threshold"><span>${say('censor.edgeThreshold')} <b id="remove-bg-threshold-value">0.5</b></span>
                <input type="range" id="remove-bg-threshold" class="slider" min="0" max="1" step="0.05" value="0.5">
            </label>
            <p class="remove-bg-says">${say('censor.edgeThresholdHint')}</p>
            <canvas id="remove-bg-picture" hidden></canvas>
            <p id="remove-bg-status" role="status" hidden></p>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="remove-bg-cancel">${say('common.cancel')}</button>
                <button type="button" class="btn btn-primary" id="remove-bg-preview">${say('censor.preview')}</button>
                <button type="button" class="btn btn-primary" id="remove-bg-apply" hidden>${say('censor.apply')}</button>
            </div>
        </div>`;
    document.body.appendChild(modal);
    return modal;
}

/** What stands out: its address (cut out with clean edges, for a large picture its mask) or the words why there is none. Throws what the program says. */
async function askForCutOut(item, threshold) {
    const isLarge = isProxyEditActive();
    const response = await (window.apiFetch || fetch)('/api/censor/remove-background', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            image_id: item.id,
            fill_mode: 'transparent',
            edge_threshold: threshold,
            upright: censorDetectionUpright(item),
            mask_only: isLarge,
        }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(window.apiErrorText(body, window.I18n.t('censor.removeBgFailed')));
    if (REMOVE_BG_NOTHING[body.status]) return { words: window.I18n.t(REMOVE_BG_NOTHING[body.status]) };
    return { address: isLarge ? body.mask : body.preview };
}

/**
 * A new canvas: the picture as it is now, without what lies outside the cut-out.
 * With `original` (the untouched picture) the soft edges take the clean colours of
 * the cut-out wherever nothing was drawn; without it only the shape counts.
 */
function withoutBackground(canvas, cutOut, fill, original = null) {
    const { width, height } = canvas;
    const pixelsOf = (source) => {
        const context = createWorkingCanvas(width, height).getContext('2d', { willReadFrequently: true });
        context.drawImage(source, 0, 0, width, height);
        return context.getImageData(0, 0, width, height);
    };
    const picture = pixelsOf(canvas);
    const now = picture.data;
    const cut = pixelsOf(cutOut).data;
    const before = original ? pixelsOf(original).data : null;
    for (let at = 0; at < now.length; at += 4) {
        const share = cut[at + 3];
        if (share === 255) continue;
        if (before && share && now[at] === before[at] && now[at + 1] === before[at + 1] && now[at + 2] === before[at + 2]) {
            now[at] = cut[at];
            now[at + 1] = cut[at + 1];
            now[at + 2] = cut[at + 2];
        }
        now[at + 3] = Math.round((now[at + 3] * share) / 255);
    }
    const result = createWorkingCanvas(width, height);
    const context = result.getContext('2d');
    context.putImageData(picture, 0, 0);
    if (REMOVE_BG_GROUNDS[fill]) {
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = REMOVE_BG_GROUNDS[fill];
        context.fillRect(0, 0, width, height);
    }
    return result;
}

function drawInstead(canvas, picture) {
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0);
}

/** The step of a large picture, drawn again on its smaller canvas (censor/ops-engine.js). */
async function applyCutOutOperationToCanvas(canvas, operation) {
    drawInstead(canvas, withoutBackground(canvas, await loadImage(operation.mask_data), operation.fill));
}

/** Puts the previewed picture into the editor: one step of undo, like a brush stroke. */
async function applyCutOut(item, picture, operation) {
    if (isProxyEditActive()) {
        item.editOperations = [...(item.editOperations || []), operation];
        item.isModified = true;
        CensorState.operationRedoStack = [];
        CensorState.lastHistorySource = 'operation';
        await loadCanvasImage(item.id);
    } else {
        drawInstead(document.getElementById(CensorState.activeCanvasId || 'censor-canvas'), picture);
        saveCurrentCanvasToState(pushUndoState());
    }
    item.isProcessed = true;
    renderQueue();
    window.App.showToast(window.I18n.t('censor.removeBgApplied'), 'success');
}

function showRemoveBackgroundPreview() {
    if (document.getElementById(REMOVE_BG_MODAL)) return;
    const item = getActiveCensorItem();
    if (!item) {
        window.App.showToast(window.I18n.t('censor.noImageLoaded'), 'error');
        return;
    }
    const modal = buildRemoveBgWindow();
    const part = (name) => modal.querySelector(`#remove-bg-${name}`);
    let cutOut = null; // { address, image }
    let picture = null;
    let asked = 0;
    let waiting = 0;

    function close() {
        asked += 1;
        clearTimeout(waiting);
        window.App.hideModal(REMOVE_BG_MODAL);
        modal.remove();
    }

    function say(text, tone = '') {
        part('status').textContent = text;
        part('status').dataset.tone = tone;
        part('status').hidden = !text;
    }

    function draw() {
        const canvas = document.getElementById(CensorState.activeCanvasId || 'censor-canvas');
        picture = withoutBackground(canvas, cutOut.image, part('fill-mode').value, isProxyEditActive() ? null : CensorState.originalImage);
        Object.assign(part('picture'), { width: picture.width, height: picture.height });
        drawInstead(part('picture'), picture);
    }

    function show(found) {
        cutOut = found;
        if (found) draw();
        part('picture').hidden = !found;
        part('apply').hidden = !found;
        part('preview').hidden = Boolean(found);
    }

    /** The picture shown is out of date or fits again; it stays in its place, so the window does not jump. */
    function outOfDate(isOld) {
        part('picture').classList.toggle('is-old', isOld);
        part('apply').disabled = isOld;
    }

    async function preview() {
        const button = part('preview');
        const mine = ++asked;
        let edge = part('threshold').value;
        button.disabled = true;
        button.textContent = window.I18n.t('censor.processing');
        if (cutOut) outOfDate(true);
        say(cutOut ? window.I18n.t('censor.processing') : '');
        try {
            // The model that cuts out is set up on first use instead of failing.
            const model = await window.ensureFeatureModel('birefnet', { label: 'BiRefNet', sizeHint: '~467 MB', confirmBytes: 467 * 1024 * 1024 });
            if (!model.ok || mine !== asked) return;
            edge = part('threshold').value;
            const { address, words } = await askForCutOut(item, Number(edge));
            const image = address ? await loadImage(address) : null;
            if (mine !== asked) return;
            show(image && { address, image });
            say(words || window.I18n.t('censor.previewReady'), words ? 'warning' : '');
        } catch (error) {
            if (mine !== asked) return;
            console.error('Background removal error:', error);
            show(null);
            say(error.message || window.I18n.t('censor.removeBgFailed'), 'error');
        } finally {
            if (mine === asked) {
                outOfDate(false);
                button.disabled = false;
                button.textContent = window.I18n.t('censor.preview');
                // The slider was moved while the program was cutting.
                if (edge !== part('threshold').value) changeEdge();
            }
        }
    }

    function changeEdge() {
        part('threshold-value').textContent = part('threshold').value;
        if (!cutOut) return;
        outOfDate(true);
        clearTimeout(waiting);
        waiting = setTimeout(preview, 250);
    }

    part('threshold').addEventListener('input', changeEdge);
    part('fill-mode').addEventListener('change', () => { if (cutOut) draw(); });
    part('preview').addEventListener('click', preview);
    part('apply').addEventListener('click', async () => {
        const operation = { kind: 'cutout', mask_data: cutOut.address, fill: part('fill-mode').value };
        close();
        await applyCutOut(item, picture, operation);
    });
    [part('cancel'), part('close'), modal.querySelector('.modal-backdrop')].forEach((node) => node.addEventListener('click', close));
    window.App.showModal(REMOVE_BG_MODAL, { onEscape: close, initialFocus: part('preview') });
}
