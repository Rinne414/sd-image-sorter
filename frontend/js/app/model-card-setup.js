/**
 * Model Center: a model set up from its card.
 *
 * The cards are drawn anew whenever the list is read (the page opened again, a folder added), so what a setup is
 * doing lives here and is put on the card of that model, whichever one stands on the page. One setup runs at a time
 * in the program; it goes on when the page is closed.
 * Classic script; globals used: API, $, appT, showToast, hideModal, formatUserError, renderModelManager,
 * _parseModelPrepareStart, _modelPrepareConflictMessage, prepareResultNeedsRestart, showPrepareRestartPrompt,
 * showModelSetupGuide, featureInstallStageText.
 */
const MODEL_SETUP_POLL_MS = 800;
const MODEL_SETUP_SLOW_POLL_MS = 5000;
const MODEL_SETUP_LOST_AFTER = 8; // about 6 s without one answer
// A 5 GB model downloads for longer than any fixed limit: only bytes that stand still are worth a word.
const MODEL_SETUP_STALL_MS = 3 * 60 * 1000;

// Model id -> the setup this page follows.
const modelCardSetups = new Map();
let modelCardsAsked = 0;
let modelCardsShown = 0;

/** Reads what is ready and draws the cards. An answer older than the one on the page is dropped. */
async function refreshModelCards() {
    const asked = ++modelCardsAsked;
    const { models } = await API.getModelStatus();
    if (asked < modelCardsShown) return;
    modelCardsShown = asked;
    renderModelManager(models || []);
}

function modelCard(modelId) {
    return $('#model-manager-grid')?.querySelector(`.model-card[data-model-id="${CSS.escape(modelId)}"]`) || null;
}

function modelCardTitle(modelId) {
    return modelCard(modelId)?.querySelector('.model-card-title')?.textContent.trim() || modelId;
}

/** Puts a running setup on its card: what it does now, which variant, and the way to leave it alone. */
function showModelCardSetup(setup) {
    const card = modelCard(setup.modelId);
    const button = card?.querySelector('.btn-prepare-model');
    if (!button) return;
    button.dataset.idleLabel ??= button.textContent;
    button.disabled = true;
    button.textContent = setup.text;
    const variant = card.querySelector('.model-variant-select');
    if (variant) {
        if (setup.variant) variant.value = setup.variant;
        variant.disabled = true;
    }
    if (!setup.isStarted) return;
    let leave = card.querySelector('[data-action="background-model-prepare"]');
    if (!leave) {
        leave = document.createElement('button');
        leave.type = 'button';
        leave.className = 'btn btn-ghost btn-small';
        leave.dataset.action = 'background-model-prepare';
        leave.textContent = appT('models.continueInBackground', 'Run in background');
        leave.addEventListener('click', () => leaveModelCardSetup(setup));
        button.after(leave);
    }
}

/** The card as it was before. */
function releaseModelCard(setup) {
    modelCardSetups.delete(setup.modelId);
    const card = modelCard(setup.modelId);
    const button = card?.querySelector('.btn-prepare-model');
    if (!button) return;
    button.disabled = false;
    button.textContent = button.dataset.idleLabel ?? button.textContent;
    const variant = card.querySelector('.model-variant-select');
    if (variant) variant.disabled = false;
    card.querySelector('[data-action="background-model-prepare"]')?.remove();
}

function leaveModelCardSetup(setup) {
    setup.isInBackground = true;
    hideModal('model-manager-modal');
    showToast(appT(
        'models.continuingInBackground',
        'Model setup continues in background. You will be notified when it finishes.',
    ), 'info');
}

/** The cards were just drawn: the ones being set up say so, and every button works. */
function wireModelCardSetups(grid) {
    grid.querySelectorAll('.btn-prepare-model').forEach((button) => {
        button.addEventListener('click', () => startModelCardSetup(button.dataset.modelId));
    });
    modelCardSetups.forEach(showModelCardSetup);
}

async function startModelCardSetup(modelId) {
    if (modelCardSetups.has(modelId)) return;
    const card = modelCard(modelId);
    const source = card.querySelector('.model-source-select')?.value || null;
    const variant = card.querySelector('.model-variant-select')?.value || null;
    const setup = { modelId, variant, name: variant || modelCardTitle(modelId), text: appT('models.working', 'Working...') };
    modelCardSetups.set(modelId, setup);
    showModelCardSetup(setup);

    let answer;
    try {
        answer = await API.prepareModel(modelId, { source, variant });
    } catch (error) {
        showToast(formatUserError(error, appT('models.prepareFailed', 'Model setup failed')), 'error');
        releaseModelCard(setup);
        return;
    }
    const refusal = modelSetupRefusal(setup, answer);
    if (refusal) {
        showToast(...refusal);
        releaseModelCard(setup);
        return;
    }
    await followModelCardSetup(setup, answer.run_id);
}

/** Why the program did not start this setup, as [message, tone]; null when it runs. */
function modelSetupRefusal({ modelId, variant, name }, answer) {
    let activeModelId;
    try {
        ({ activeModelId } = _parseModelPrepareStart(answer, modelId));
    } catch (_error) {
        return [appT(
            'models.invalidPrepareResponse',
            'Model setup returned an unexpected response. Restart the app and try again.',
        ), 'error'];
    }
    if (activeModelId !== modelId) return [_modelPrepareConflictMessage(modelId, activeModelId), 'warning'];
    // Another window sets up a different variant of the same model.
    if (variant && answer.variant && answer.variant !== variant) return [_modelPrepareConflictMessage(name, answer.variant), 'warning'];
    return null;
}

/** A setup started in another window, or before the page was loaded again, shows on its card as well. */
async function adoptRunningModelSetup() {
    if (modelCardSetups.size || $('#btn-bulk-download-models')?.disabled) return;
    const progress = await API.get('/api/models/download-progress').catch(() => null);
    const running = progress?.prepare_result;
    if (!running?.active || modelCardSetups.size || !modelCard(running.model_id)) return;
    const variant = running.variant || null;
    const setup = { modelId: running.model_id, variant, name: variant || modelCardTitle(running.model_id), text: modelSetupText(progress), isAdopted: true };
    modelCardSetups.set(setup.modelId, setup);
    await followModelCardSetup(setup, running.run_id);
}

function modelSetupText(progress) {
    const megabytes = (bytes) => (bytes / 1048576).toFixed(0);
    if (progress.active && progress.total > 0) {
        const percent = Math.round((progress.downloaded / progress.total) * 100);
        return `${progress.filename || 'Downloading'}: ${megabytes(progress.downloaded)}/${megabytes(progress.total)} MB (${percent}%)`;
    }
    if (progress.active) return `${progress.filename || 'Downloading'}: ${megabytes(progress.downloaded)} MB...`;
    return progress.stage ? window.featureInstallStageText(progress) : null;
}

/** How this setup ended, or null while it runs. Another setup may have begun by the time it is asked for. */
function endedModelSetup(progress, { modelId, runId }) {
    const finished = runId ? progress.finished_prepares?.[runId] : null;
    if (finished) return finished;
    const last = progress.prepare_result;
    return last && !last.active && last.model_id === modelId && last.status ? last : null;
}

/** Says once that the bytes stand still. The setup goes on: a slow mirror often picks up again. */
function noteModelSetupStall(setup, progress) {
    const signature = progress.active ? `${progress.filename || ''}:${progress.downloaded || 0}` : null;
    if (signature === null || signature !== setup.bytes?.signature) {
        setup.bytes = { signature, since: Date.now(), isSaid: false };
    } else if (!setup.bytes.isSaid && Date.now() - setup.bytes.since > MODEL_SETUP_STALL_MS) {
        setup.bytes.isSaid = true;
        showToast(appT('models.downloadStalled', 'Download may have stalled. Check your network connection and try again.'), 'warning');
    }
}

async function followModelCardSetup(setup, runId) {
    Object.assign(setup, { runId, isStarted: true, text: setup.text || appT('models.working', 'Working...') });
    showModelCardSetup(setup);
    let failures = 0;
    for (;;) {
        const progress = await API.get('/api/models/download-progress', { isAskedOnce: true }).catch(() => null);
        if (progress) {
            failures = 0;
            const result = endedModelSetup(progress, setup);
            if (result) {
                await finishModelCardSetup(setup, result);
                return;
            }
            noteModelSetupStall(setup, progress);
            setup.text = modelSetupText(progress) ?? setup.text;
            showModelCardSetup(setup);
        } else {
            failures += 1;
            if (failures >= MODEL_SETUP_LOST_AFTER && !setup.isInBackground) {
                showToast(appT('models.downloadStalled', 'Download may have stalled. Check your network connection and try again.'), 'warning');
                releaseModelCard(setup);
                return;
            }
            if (failures === MODEL_SETUP_LOST_AFTER) {
                showToast(appT(
                    'models.backgroundStatusUnavailable',
                    'Model setup is still running, but status checks are failing right now. The app keeps checking in the background.',
                ), 'warning');
            }
        }
        const wait = failures >= MODEL_SETUP_LOST_AFTER ? MODEL_SETUP_SLOW_POLL_MS : MODEL_SETUP_POLL_MS;
        await new Promise((resolve) => setTimeout(resolve, wait));
    }
}

function withRestartReminder(message, result) {
    if (!result.restart_recommended) return message;
    const packages = Array.isArray(result.installed_packages) ? result.installed_packages.join(', ') : '';
    const reminder = packages
        ? appT('models.restartAfterInstallWithPackages', 'Installed Python packages: {packages}. Restart the app before using this feature.', { packages })
        : appT('models.restartAfterInstall', 'Restart the app before using this feature.');
    return message ? `${message} ${reminder}` : reminder;
}

function sayModelSetupResult({ modelId, variant, name, isAdopted }, result) {
    if (prepareResultNeedsRestart(result)) {
        showToast(withRestartReminder('', result) || appT('models.restartAfterInstall', 'Restart the app before using this feature.'), 'warning');
        showPrepareRestartPrompt({ items: [{ id: modelId, name, variant }] });
    } else if (result.status === 'done') {
        // Whoever started it says so; here the card turns to "Ready".
        if (!isAdopted) showToast(appT('models.readyToast', '{model} is ready.', { model: name }), 'success');
    } else if (result.status === 'warning') {
        showToast(result.message || appT('models.needsRuntimeToast', 'The model files are there; the app is checking the packages they need.'), 'warning');
    } else if (Array.isArray(result.manual_steps) && result.manual_steps.length) {
        // A login wall or a damaged archive: the steps to go on, not only a line that goes away.
        showModelSetupGuide(result);
    } else {
        showToast(result.message || appT('models.prepareFailed', 'Model setup failed'), 'error');
    }
}

async function finishModelCardSetup(setup, result) {
    releaseModelCard(setup);
    sayModelSetupResult(setup, result);
    try {
        await refreshModelCards();
    } catch (error) {
        // The result was said; the card keeps its button and the next opening reads the list again.
        Logger.warn('The model list could not be read after a setup:', error);
    }
    if (result.status !== 'error') {
        document.dispatchEvent(new CustomEvent('model-status-changed', { detail: { modelId: setup.modelId } }));
    }
}
