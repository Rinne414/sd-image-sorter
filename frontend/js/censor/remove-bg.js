/**
 * censor/remove-bg.js - the window that cuts the background out of the open picture (tool "Remove BG", key R).
 *
 * Preview asks for the cut-out (POST /api/censor/remove-background, SAM 3);
 * Apply draws it into the picture as one step that can be undone.
 * Classic script: it shares CensorState and the helpers of censor/state.js.
 */
const REMOVE_BG_MODAL = 'remove-bg-modal';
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
            <img id="remove-bg-preview-img" alt="" hidden>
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

/** The cut-out as an image address; null when nothing stands out from the background. Throws what the program says. */
async function askForCutOut(imageId, fillMode, threshold) {
    const response = await (window.apiFetch || fetch)('/api/censor/remove-background', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_id: imageId, fill_mode: fillMode, edge_threshold: threshold }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || body.detail || window.I18n.t('censor.removeBgFailed'));
    return body.status === 'no_match' ? null : body.preview;
}

/** Draws the cut-out into the open picture: one step of undo, like a brush stroke. */
async function applyCutOut(address) {
    const canvas = document.getElementById(CensorState.activeCanvasId || 'censor-canvas');
    const image = new Image();
    image.src = address;
    await image.decode();
    pushUndo();
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    saveCurrentCanvasToState();
    renderQueue();
    window.App.showToast(window.I18n.t('censor.removeBgApplied'), 'success');
}

function showRemoveBackgroundPreview() {
    if (document.getElementById(REMOVE_BG_MODAL)) return;
    if (!getActiveCensorItem()) {
        window.App.showToast(window.I18n.t('censor.noImageLoaded'), 'error');
        return;
    }
    const modal = buildRemoveBgWindow();
    const part = (name) => modal.querySelector(`#remove-bg-${name}`);
    const imageId = CensorState.activeId;
    let cutOut = null;

    function close() {
        window.App.hideModal(REMOVE_BG_MODAL);
        modal.remove();
    }

    function say(text, tone = '') {
        part('status').textContent = text;
        part('status').dataset.tone = tone;
        part('status').hidden = !text;
    }

    /** What is shown fits what is chosen: another fill or threshold needs another preview. */
    function show(address) {
        cutOut = address;
        part('preview-img').hidden = !address;
        if (address) part('preview-img').src = address;
        part('apply').hidden = !address;
        part('preview').classList.toggle('btn-primary', !address);
        part('preview').classList.toggle('btn-secondary', Boolean(address));
    }

    async function preview() {
        const button = part('preview');
        button.disabled = true;
        button.textContent = window.I18n.t('censor.processing');
        show(null);
        say('');
        try {
            // SAM 3 does the cutout; it is set up on first use instead of failing.
            const model = await window.ensureFeatureModel('sam3', { label: 'SAM 3', sizeHint: '~3.3 GB', confirmBytes: 3.3 * 1024 * 1024 * 1024 });
            if (!model.ok) return;
            const address = await askForCutOut(imageId, part('fill-mode').value, Number(part('threshold').value));
            show(address);
            say(window.I18n.t(address ? 'censor.previewReady' : 'censor.noForegroundDetected'), address ? '' : 'warning');
        } catch (error) {
            console.error('Background removal error:', error);
            say(error.message || window.I18n.t('censor.removeBgFailed'), 'error');
        } finally {
            button.disabled = false;
            button.textContent = window.I18n.t('censor.preview');
        }
    }

    function changed() {
        part('threshold-value').textContent = part('threshold').value;
        if (!cutOut) return;
        show(null);
        say('');
    }

    part('threshold').addEventListener('input', changed);
    part('fill-mode').addEventListener('change', changed);
    part('preview').addEventListener('click', preview);
    part('apply').addEventListener('click', async () => {
        const address = cutOut;
        close();
        await applyCutOut(address);
    });
    [part('cancel'), part('close'), modal.querySelector('.modal-backdrop')].forEach((node) => node.addEventListener('click', close));
    window.App.showModal(REMOVE_BG_MODAL, { onEscape: close, initialFocus: part('preview') });
}
