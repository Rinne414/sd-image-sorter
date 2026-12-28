/**
 * First-use model install: the core app starts without AI weights.
 * Clicking a feature downloads THAT model's files, with a blocking overlay
 * so the UI never looks frozen. Downloads of about 1 GB or more ask first.
 * Classic script; loads after api-features.js (API + showConfirm) and
 * before tagging-flow.js / similar / artist / smart-tag callers.
 */
'use strict';

// Downloads from this size up are confirmed first; setup that likely needs
// a restart or a particular GPU is confirmed at any size.
const FEATURE_INSTALL_CONFIRM_BYTES = 100 * 1024 * 1024;
const FEATURE_INSTALL_POLL_MS = 750;
const FEATURE_INSTALL_STALL_MS = 3 * 60 * 1000;

// Hardware a feature needs, said in its first-use confirm.
const FEATURE_GPU_NOTES = {
    toriigate: ['featureInstall.gpuToriigate',
        'It needs an NVIDIA GPU with at least 16 GB of VRAM, or 32 GB of RAM to run slowly on the CPU.'],
    sam3: ['featureInstall.gpuSam3', 'It needs an NVIDIA GPU (CUDA).'],
};

// The server's read-only preview of setup; a failed read just means the
// confirm cannot promise anything about packages or restarts.
async function _readSetupPlan(api, modelId) {
    try {
        return await api.get(`/api/models/plan?model_id=${encodeURIComponent(modelId)}`);
    } catch (_error) {
        return null;
    }
}

/** `here`: the taggers that are on this computer; one of them does the work without a download. */
function _setupConfirmMessage(modelId, sizeHint, plan, here = []) {
    const lines = [];
    if (sizeHint) {
        // The sentence already says "about"; "~9.6 GB" would say it twice.
        const size = String(sizeHint).replace(/^~\s*/, '');
        lines.push(featureInstallT('featureInstall.confirmSize',
            'It downloads about {size}, only the files this feature needs.', { size }));
    }
    const packageCount = Array.isArray(plan?.packages) ? plan.packages.length : 0;
    if (packageCount > 0) {
        lines.push(featureInstallT('featureInstall.confirmPackages',
            'It also installs {count} Python packages.', { count: packageCount }));
    }
    if (plan?.restart_likely === true) {
        lines.push(featureInstallT('featureInstall.confirmRestart',
            'After installing, the app needs one restart (about 20 seconds, one click) and then continues here.'));
    } else if (plan?.restart_likely === false) {
        // null = the backend cannot tell; say nothing rather than promise.
        lines.push(featureInstallT('featureInstall.confirmNoRestart', 'It is ready to use once downloaded; no restart.'));
    }
    const gpuNote = FEATURE_GPU_NOTES[modelId];
    if (gpuNote) lines.push(featureInstallT(gpuNote[0], gpuNote[1]));
    if (here.length) {
        lines.push(featureInstallT('featureInstall.confirmHere',
            'Already on this computer, no download when you pick it in the list: {names}.', { names: here.join(', ') }));
    }
    lines.push(featureInstallT('featureInstall.confirmQuestion', 'Download now?'));
    return lines.join('\n');
}

function featureInstallT(key, fallback, params) {
    const translated = window.I18n?.t?.(key, params);
    if (translated && translated !== key) return translated;
    return window.I18n.format(fallback, params);
}

function featureInstallConfirm(title, message) {
    return new Promise((resolve) => {
        showConfirm(title, message, () => resolve(true), () => resolve(false), { tone: 'primary', okKey: 'answer.download' });
    });
}

function prepareSpecForTagger(modelName) {
    const name = String(modelName || '').trim() || 'wd-swinv2-tagger-v3';
    if (name === 'toriigate-0.5') {
        return {
            modelId: 'toriigate',
            label: 'ToriiGate 0.5',
            sizeHint: '~9.6 GB',
            confirmBytes: 9.6 * 1024 * 1024 * 1024,
        };
    }
    if (name === 'oppai-oracle-v1.1') {
        return {
            modelId: 'oppai-oracle',
            label: 'OppaiOracle V1.1',
            sizeHint: '~947 MB',
            confirmBytes: 947 * 1024 * 1024,
        };
    }
    if (name === 'cl-tagger-v2') {
        return {
            modelId: 'cl-tagger-v2',
            label: 'CL Tagger v2',
            sizeHint: '~2.7 GB',
            confirmBytes: 2.7 * 1024 * 1024 * 1024,
        };
    }
    // Download sizes of the WD14-card models that differ from the ~446 MB default.
    const wd14DownloadMb = {
        'wd-eva02-large-tagger-v3': 1.2 * 1024,
        'wd-vit-large-tagger-v3': 1.2 * 1024,
        'wd-convnext-tagger-v3': 377,
        'wd-vit-tagger-v3': 361,
        'camie-tagger-v2': 752,
        'pixai-tagger-v0.9': 1.2 * 1024,
        'pixai-tagger-v1.0-light': 947,
        'pixai-tagger-v1.0': 1.8 * 1024,
        'haruka-tagger': 796,
        'danbooru-tag-query-b16': 370,
        'danbooru-tag-query-l16': 1.2 * 1024,
    }[name] || 446;
    return {
        modelId: 'wd14',
        variant: name,
        label: name,
        sizeHint: wd14DownloadMb >= 1024 ? `~${Number((wd14DownloadMb / 1024).toFixed(1))} GB` : `~${wd14DownloadMb} MB`,
        confirmBytes: wd14DownloadMb * 1024 * 1024,
    };
}

function _featureCardIsReady(card, variant) {
    if (!card) return false;
    if (card.status === 'needs_restart') return false;
    if (variant && Array.isArray(card.installed_variants)) {
        return card.installed_variants.includes(variant);
    }
    return card.status === 'ready' || card.available === true;
}

// The cards of the Model Center, for the lists of taggers. Empty until the program has said what lies on the disk.
let _taggerModelCards = [];

/** Asks what lies on the disk. It takes a moment: a list stands first, its marks follow. False when nobody could say. */
async function readTaggersOnDisk() {
    try {
        const { models } = await window.App.API.getModelStatus();
        _taggerModelCards = Array.isArray(models) ? models : [];
        return true;
    } catch (error) {
        window.Logger?.warn?.('the models on the disk could not be read', { message: error.message });
        return false;
    }
}

/** "download first (~2 GB)" for a tagger of the program that is not here yet; empty when it is here, or not known. */
function taggerDownloadNote(name) {
    const { modelId, variant, sizeHint } = prepareSpecForTagger(name);
    const card = _taggerModelCards.find((one) => one?.id === modelId);
    const isKnown = Boolean(card) && (!variant || Boolean(card.variants?.includes(variant)));
    if (!isKnown || card.status === 'needs_restart' || _featureCardIsReady(card, variant)) return '';
    return window.I18n.t('tagger.toDownload', { size: sizeHint });
}

/**
 * The taggers in the order they are read: the recommended one, those on the disk, those to download.
 * Another file of the same tagger stands there only when it is on the disk, or chosen.
 */
function taggersInOrder(models, ...chosen) {
    const place = (model) => (model.recommended ? 0 : taggerDownloadNote(model.name) ? 2 : 1);
    return models
        .filter((model) => !model.same_tags_as || chosen.includes(model.name) || !taggerDownloadNote(model.name))
        .sort((one, other) => place(one) - place(other));
}

function _ensureInstallOverlay() {
    let overlay = document.getElementById('feature-model-install-overlay');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'feature-model-install-overlay';
    overlay.className = 'feature-model-install-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = (
        '<div class="feature-model-install-card">'
        + '<p class="feature-model-install-title"></p>'
        + '<p class="feature-model-install-status"></p>'
        + '<div class="feature-model-install-bar" aria-hidden="true">'
        + '<div class="feature-model-install-fill"></div>'
        + '</div>'
        + '<button type="button" class="btn btn-ghost btn-small feature-model-install-background" data-action="install-background"></button>'
        + '<div class="feature-model-install-actions" hidden>'
        + '<button type="button" class="btn btn-primary" data-action="restart-and-continue"></button>'
        + '<button type="button" class="btn btn-ghost" data-action="dismiss-install-overlay"></button>'
        + '</div>'
        + '</div>'
    );
    document.body.appendChild(overlay);
    return overlay;
}

// Set by "Continue in background": progress updates stop reopening the
// overlay; the result still arrives as a toast (or the restart prompt).
let _installInBackground = false;

function _setInstallOverlay(label, statusText, percent) {
    const overlay = _ensureInstallOverlay();
    const backgroundBtn = overlay.querySelector('[data-action="install-background"]');
    if (backgroundBtn) {
        backgroundBtn.hidden = false;
        backgroundBtn.textContent = featureInstallT('featureInstall.runInBackground', 'Continue in background');
        backgroundBtn.onclick = () => {
            _installInBackground = true;
            overlay.hidden = true;
            const toast = window.App?.showToast || window.showToast;
            if (typeof toast === 'function') {
                toast(featureInstallT('featureInstall.backgroundToast',
                    '{name} keeps installing in the background. You will get a message when it is done.',
                    { name: label }), 'info');
            }
        };
    }
    if (_installInBackground) return;
    overlay.hidden = false;
    const titleEl = overlay.querySelector('.feature-model-install-title');
    const statusEl = overlay.querySelector('.feature-model-install-status');
    const fillEl = overlay.querySelector('.feature-model-install-fill');
    if (titleEl) {
        titleEl.textContent = featureInstallT(
            'featureInstall.title',
            'Installing {name}…',
            { name: label },
        );
    }
    if (statusEl) statusEl.textContent = statusText || '';
    const barEl = overlay.querySelector('.feature-model-install-bar');
    const actionsEl = overlay.querySelector('.feature-model-install-actions');
    if (barEl) barEl.hidden = false;
    if (actionsEl) actionsEl.hidden = true;
    if (fillEl) {
        // No percentage yet: a moving bar says "working", an empty one says "stuck".
        const known = Number.isFinite(percent);
        barEl?.classList.toggle('is-indeterminate', !known);
        fillEl.style.width = known ? `${Math.max(0, Math.min(100, percent))}%` : '';
    }
}

function _hideInstallOverlay() {
    _installInBackground = false;
    const overlay = document.getElementById('feature-model-install-overlay');
    if (overlay) overlay.hidden = true;
}

function _showInstallRestartPrompt(spec, result) {
    const overlay = _ensureInstallOverlay();
    // A needed restart is a decision, so it reopens the overlay even after
    // "Continue in background".
    _installInBackground = false;
    overlay.hidden = false;
    const backgroundBtn = overlay.querySelector('[data-action="install-background"]');
    if (backgroundBtn) backgroundBtn.hidden = true;
    const titleEl = overlay.querySelector('.feature-model-install-title');
    const statusEl = overlay.querySelector('.feature-model-install-status');
    const barEl = overlay.querySelector('.feature-model-install-bar');
    const actionsEl = overlay.querySelector('.feature-model-install-actions');
    const restartBtn = overlay.querySelector('[data-action="restart-and-continue"]');
    const dismissBtn = overlay.querySelector('[data-action="dismiss-install-overlay"]');
    const label = spec?.label || spec?.id || spec?.modelId || 'model';
    const packages = Array.isArray(result?.installed_packages)
        ? result.installed_packages.join(', ')
        : '';
    const reminder = packages
        ? featureInstallT(
            'models.restartAfterInstallWithPackages',
            'Installed Python packages: {packages}. Restart the app before using this feature.',
            { packages },
        )
        : featureInstallT(
            'models.restartAfterInstall',
            'Restart the app before using this feature.',
        );
    if (titleEl) {
        titleEl.textContent = featureInstallT('models.bulkNeedsRestart', 'Restart required');
    }
    if (statusEl) {
        statusEl.textContent = reminder;
    }
    if (barEl) barEl.hidden = true;
    if (actionsEl) actionsEl.hidden = false;
    if (restartBtn) {
        restartBtn.textContent = featureInstallT(
            'models.restartNowAndContinue',
            'Restart now and continue',
        );
        restartBtn.disabled = false;
        restartBtn.onclick = () => {
            restartBtn.disabled = true;
            if (dismissBtn) dismissBtn.disabled = true;
            const resumeItems = [{
                id: spec?.modelId || spec?.id,
                name: label,
                variant: spec?.variant || null,
            }];
            requestAppRestartAndContinue({
                reason: 'model_dependency_install',
                items: resumeItems,
            }).then((restartResult) => {
                if (restartResult?.status === 'scheduled') {
                    _hideInstallOverlay();
                    return;
                }
                restartBtn.disabled = false;
                if (dismissBtn) dismissBtn.disabled = false;
                // The user chose not to stop running work; nothing went wrong.
                if (restartResult?.status === 'declined') return;
                if (statusEl) {
                    statusEl.textContent = restartResult?.status === 'error'
                        ? featureInstallT(
                            'models.restartFailed',
                            'Could not restart the app automatically. Close the window and run the launcher again.',
                        )
                        : featureInstallT(
                            'models.restartUnsupported',
                            'The app wasn\'t started from the launcher, so it can\'t restart itself. Close the window and run run.bat / run.sh; the remaining downloads continue after that.',
                        );
                }
            });
        };
    }
    if (dismissBtn) {
        dismissBtn.textContent = featureInstallT('models.restartQueueDismiss', 'Not now');
        dismissBtn.onclick = () => {
            if (restartBtn?.disabled) return;
            if (typeof showPrepareRestartPrompt === 'function') {
                showPrepareRestartPrompt({
                    items: [{
                        id: spec?.modelId || spec?.id,
                        name: label,
                        variant: spec?.variant || null,
                    }],
                });
            }
            _hideInstallOverlay();
        };
    }
}

/** What setup is doing between downloads (no byte counts exist here), or '' when nothing is reported. */
function featureInstallStageText(progress) {
    if (progress?.stage === 'resolving') {
        return featureInstallT('featureInstall.stageResolving', 'Working out which Python packages are needed…');
    }
    if (progress?.stage === 'installing') {
        const count = Number(progress.package_count || 0);
        return count > 0
            ? featureInstallT(
                'featureInstall.stageInstallingCount',
                'Unpacking {count} Python packages. This step has no percentage; large ones take a few minutes.',
                { count },
            )
            : featureInstallT(
                'featureInstall.stageInstalling',
                'Unpacking Python packages. This step has no percentage; large ones take a few minutes.',
            );
    }
    return '';
}

function _formatProgressStatus(label, progress, measure) {
    const downloaded = Number(progress?.downloaded || 0);
    const total = Number(progress?.total || 0);
    const filename = progress?.filename || label;
    const rate = Number(measure?.rate || 0);
    if (progress?.active && total > 0) {
        const percent = Math.min(100, Math.round((downloaded / total) * 100));
        const mb = (downloaded / 1048576).toFixed(0);
        const totalMb = (total / 1048576).toFixed(0);
        const bytesText = featureInstallT(
            'featureInstall.progressBytes',
            '{name}: {downloaded} / {total} MB ({percent}%)',
            { name: filename, downloaded: mb, total: totalMb, percent },
        );
        // The bytes arrive after the last step; the time left keeps counting down.
        const leftMs = rate > 0
            ? Math.max(FEATURE_INSTALL_MIN_LEFT_MS, ((total - downloaded) / rate) * 1000 - Number(measure?.sinceStepMs || 0))
            : 0;
        return {
            text: rate > 0
                ? featureInstallT('featureInstall.progressRate', '{progress}, {speed} MB/s, about {left} left', {
                    progress: bytesText,
                    speed: (rate / 1048576).toFixed(1),
                    // "5 min 46 s" moves to the next line whole, never split after "5 min".
                    left: _formatElapsed(leftMs).replace(/ /g, '\u00a0'),
                })
                : bytesText,
            percent,
        };
    }
    if (progress?.active) {
        const mb = (downloaded / 1048576).toFixed(0);
        return {
            text: featureInstallT(
                'featureInstall.progressBytesOnly',
                '{name}: {downloaded} MB…',
                { name: filename, downloaded: mb },
            ),
            percent: null,
        };
    }
    return {
        text: featureInstallStageText(progress)
            || featureInstallT('featureInstall.stagePreparing', 'Getting ready…'),
        percent: null,
    };
}

// Speed of the current file: the bytes it gained since it was first seen,
// over the time until its latest step. Hugging Face's Xet transfer reports a
// file in large steps (about 64 MB, 40 s apart at 1.5 MB/s): a speed read over
// the last few seconds was 0 between steps, so the speed and the time left
// vanished on exactly the slow connections that need them. 0 until measured.
const FEATURE_INSTALL_RATE_MIN_SPAN_MS = 3000;
const FEATURE_INSTALL_MIN_LEFT_MS = 1000;
// "May have stalled" waits at least this many of the longest step gaps seen.
const FEATURE_INSTALL_STALL_GAPS = 3;

/** Returns measure(progress, now) -> { rate (bytes/s), sinceStepMs, longestGapMs }. */
function _createRateMeter() {
    let file = null;
    return (progress, now = Date.now()) => {
        const downloaded = Number(progress?.downloaded || 0);
        const name = progress?.filename || '';
        if (!progress?.active) {
            file = null;
            return { rate: 0, sinceStepMs: 0, longestGapMs: 0 };
        }
        if (!file || file.name !== name || downloaded < file.lastBytes) {
            file = { name, startBytes: downloaded, startAt: now, lastBytes: downloaded, lastStepAt: now, longestGapMs: 0 };
        } else if (downloaded > file.lastBytes) {
            file.longestGapMs = Math.max(file.longestGapMs, now - file.lastStepAt);
            file.lastBytes = downloaded;
            file.lastStepAt = now;
        }
        const gained = file.lastBytes - file.startBytes;
        const span = file.lastStepAt - file.startAt;
        return {
            rate: gained > 0 && span >= FEATURE_INSTALL_RATE_MIN_SPAN_MS ? (gained / span) * 1000 : 0,
            sinceStepMs: now - file.lastStepAt,
            longestGapMs: file.longestGapMs,
        };
    };
}

function _formatElapsed(ms) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    const minutes = Math.floor(seconds / 60);
    return minutes > 0
        ? featureInstallT('featureInstall.elapsedMinutes', '{m} min {s} s', { m: minutes, s: seconds % 60 })
        : featureInstallT('featureInstall.elapsedSeconds', '{s} s', { s: seconds });
}

async function _pollPrepareUntilSettled(modelId, label) {
    const api = window.App?.API || window.API;
    const startedAt = Date.now();
    let lastSignature = null;
    let lastProgressAt = Date.now();
    let stallWarned = false;
    let pollErrorStreak = 0;
    const measureRate = _createRateMeter();

    while (true) {
        let payload;
        try {
            payload = await api.get('/api/models/download-progress', { isAskedOnce: true });
            pollErrorStreak = 0;
        } catch (error) {
            pollErrorStreak += 1;
            if (pollErrorStreak >= 8) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, FEATURE_INSTALL_POLL_MS));
            continue;
        }

        // Only a byte download can stall visibly. Package installs and
        // downloads that report no bytes show the elapsed time instead of a
        // false "stalled" warning.
        const measure = measureRate(payload);
        const signature = payload?.active
            ? `${payload.filename || ''}:${payload.downloaded || 0}`
            : null;
        // A download that arrives in large steps is not stalled between them.
        const stallMs = Math.max(FEATURE_INSTALL_STALL_MS, FEATURE_INSTALL_STALL_GAPS * measure.longestGapMs);
        if (signature !== lastSignature) {
            lastSignature = signature;
            lastProgressAt = Date.now();
            stallWarned = false;
        } else if (signature !== null && !stallWarned && Date.now() - lastProgressAt > stallMs) {
            stallWarned = true;
            const toast = window.App?.showToast || window.showToast;
            if (typeof toast === 'function') {
                toast(featureInstallT(
                    'models.downloadStalled',
                    'Download may have stalled. Check your network connection and try again.',
                ), 'warning');
            }
        }

        const formatted = _formatProgressStatus(label, payload, measure);
        // Until a speed is known (a slow first step can take a minute), the
        // running time shows the install is alive.
        const statusText = payload?.active && measure.rate > 0
            ? formatted.text
            : featureInstallT('featureInstall.stillWorking', '{status} ({elapsed} so far)', {
                status: formatted.text,
                elapsed: _formatElapsed(Date.now() - startedAt),
            });
        _setInstallOverlay(label, statusText, formatted.percent);

        const result = payload?.prepare_result;
        if (result && result.active === false && result.model_id === modelId && result.status) {
            return result;
        }

        await new Promise((resolve) => setTimeout(resolve, FEATURE_INSTALL_POLL_MS));
    }
}

/**
 * Fetches a model that is missing, after asking. ok: it can be used now.
 * forLibrary: what waits for it works through the open library. The wait can take minutes; whoever opened
 * another library meanwhile is told, and nothing starts there.
 */
async function ensureFeatureModel(modelId, options = {}) {
    const asked = window.LibraryWorkspace.getCurrentLibraryId();
    const answer = await bringFeatureModel(modelId, options);
    if (!answer.ok || !options?.forLibrary || window.LibraryWorkspace.isStillIn(asked)) return answer;
    return { ok: false, movedOn: true };
}

async function bringFeatureModel(modelId, options) {
    const spec = options || {};
    const variant = spec.variant || null;
    const label = spec.label || modelId;
    const sizeHint = spec.sizeHint || '';
    const confirmBytes = Number(spec.confirmBytes || 0);
    const toast = window.App?.showToast || window.showToast;
    const api = window.App?.API || window.API;
    const showToast = (message, level) => {
        if (typeof toast === 'function') toast(message, level);
    };

    if (!api || typeof api.get !== 'function' || typeof api.prepareModel !== 'function') {
        return { ok: false, error: 'api-unavailable' };
    }

    let taggersHere = [];
    try {
        const status = await api.getModelStatus();
        const card = (status?.models || []).find((item) => item?.id === modelId);
        if (_featureCardIsReady(card, variant)) {
            return { ok: true, alreadyReady: true };
        }
        if (modelId === 'wd14') taggersHere = card?.installed_variants || [];
        // Installed packages only load after a restart. Preparing again would
        // report "done" and let the feature run in this old process, so the
        // restart prompt is the only way forward.
        if (card?.status === 'needs_restart') {
            _showInstallRestartPrompt({ ...spec, label, modelId }, {});
            return { ok: false, needsRestart: true };
        }
    } catch (_statusErr) {
        // Unknown is not ready: fall through and prepare.
    }

    try {
        const live = await api.get('/api/models/download-progress');
        const activeId = live?.prepare_result?.active
            ? live.prepare_result.model_id
            : (live?.active ? (live.prepare_result?.model_id || live.model_id) : '');
        if (live?.prepare_result?.active && activeId && activeId !== modelId) {
            showToast(featureInstallT(
                'featureInstall.conflict',
                'Can\'t install {requested} while {active} is installing.',
                { requested: label, active: activeId },
            ), 'warning');
            return { ok: false, conflict: true };
        }
        if (live?.prepare_result?.active && activeId === modelId) {
            _setInstallOverlay(label, featureInstallT('featureInstall.stagePreparing', 'Getting ready…'), null);
            const attached = await _pollPrepareUntilSettled(modelId, label);
            return _finishPrepareResult(attached, { modelId, label, variant }, showToast);
        }
    } catch (_progressErr) {
        // Continue; prepare itself will report a conflict if needed.
    }

    // Say up front what setup costs: the download, any Python packages,
    // whether a restart follows, and the hardware it needs.
    const plan = await _readSetupPlan(api, modelId);
    if (confirmBytes >= FEATURE_INSTALL_CONFIRM_BYTES || plan?.restart_likely === true || FEATURE_GPU_NOTES[modelId]) {
        const confirmed = await featureInstallConfirm(
            featureInstallT('featureInstall.confirmTitle', 'Download {name}?', { name: label }),
            _setupConfirmMessage(modelId, sizeHint, plan, taggersHere),
        );
        if (!confirmed) {
            showToast(featureInstallT('featureInstall.cancelled', 'Download cancelled'), 'info');
            return { ok: false, cancelled: true };
        }
    }

    _installInBackground = false;
    _setInstallOverlay(label, featureInstallT('featureInstall.stagePreparing', 'Getting ready…'), null);

    let prepareResponse;
    try {
        prepareResponse = await api.prepareModel(modelId, { variant, source: spec.source || null });
    } catch (error) {
        _hideInstallOverlay();
        const message = (typeof window.formatUserError === 'function')
            ? window.formatUserError(error, featureInstallT(
                'featureInstall.failed',
                'Could not install {name}',
                { name: label },
            ))
            : String(error?.message || error);
        showToast(message, 'error');
        return { ok: false, error: message };
    }

    const activeModelId = typeof prepareResponse?.model_id === 'string'
        ? prepareResponse.model_id.trim()
        : '';
    if (activeModelId && activeModelId !== modelId) {
        _hideInstallOverlay();
        showToast(featureInstallT(
            'featureInstall.conflict',
            'Can\'t install {requested} while {active} is installing.',
            { requested: label, active: activeModelId },
        ), 'warning');
        return { ok: false, conflict: true };
    }

    try {
        const result = await _pollPrepareUntilSettled(modelId, label);
        return _finishPrepareResult(result, { modelId, label, variant }, showToast);
    } catch (error) {
        _hideInstallOverlay();
        const message = (typeof window.formatUserError === 'function')
            ? window.formatUserError(error, featureInstallT(
                'featureInstall.failed',
                'Could not install {name}',
                { name: label },
            ))
            : String(error?.message || error);
        showToast(message, 'error');
        return { ok: false, error: message };
    }
}

function _finishPrepareResult(result, spec, showToast) {
    const label = (spec && typeof spec === 'object') ? (spec.label || spec.modelId || '') : spec;
    const status = String(result?.status || '');
    const message = result?.message || '';
    if (status === 'error') {
        _hideInstallOverlay();
        // Steps the user has to take (accept a gated model's terms, sign in)
        // get the same guide dialog as the model card, not a passing toast.
        const hasGuidance = Array.isArray(result?.manual_steps) && result.manual_steps.length > 0;
        if (hasGuidance && typeof showModelSetupGuide === 'function') {
            showModelSetupGuide(result);
            return { ok: false, error: message || status, needsAction: true };
        }
        showToast(message || featureInstallT(
            'featureInstall.failed',
            'Could not install {name}',
            { name: label },
        ), 'error');
        return { ok: false, error: message || status };
    }
    if (typeof prepareResultNeedsRestart === 'function'
        ? prepareResultNeedsRestart(result)
        : Boolean(result?.restart_recommended) || status === 'needs_restart') {
        const packages = Array.isArray(result.installed_packages)
            ? result.installed_packages.join(', ')
            : '';
        const reminder = packages
            ? featureInstallT(
                'models.restartAfterInstallWithPackages',
                'Installed Python packages: {packages}. Restart the app before using this feature.',
                { packages },
            )
            : featureInstallT(
                'models.restartAfterInstall',
                'Restart the app before using this feature.',
            );
        showToast(reminder, 'warning');
        _showInstallRestartPrompt(
            (spec && typeof spec === 'object') ? spec : { label, modelId: label },
            result,
        );
        return { ok: false, needsRestart: true };
    }
    _hideInstallOverlay();
    if (status === 'done' || status === 'ok' || status === 'warning') {
        // The backend's sentence is English; only a warning says more than "it is here".
        const said = status === 'warning' && message;
        showToast(said || featureInstallT('featureInstall.readyToast', '{name} is installed.', { name: label }), said ? 'warning' : 'success');
        // One download can bring what another place on the page still calls missing.
        document.dispatchEvent(new CustomEvent('model-status-changed', { detail: { modelId: spec?.modelId || null } }));
        return { ok: true, status };
    }
    showToast(message || featureInstallT(
        'featureInstall.failed',
        'Could not install {name}',
        { name: label },
    ), 'error');
    return { ok: false, error: status || 'unknown' };
}

window.ensureFeatureModel = ensureFeatureModel;
window.featureInstallStageText = featureInstallStageText;
window.prepareSpecForTagger = prepareSpecForTagger;
window.FEATURE_INSTALL_CONFIRM_BYTES = FEATURE_INSTALL_CONFIRM_BYTES;
// The overlay's speed and time-left line, for tests that feed it a timeline.
window.FeatureInstallProgress = { createRateMeter: _createRateMeter, formatStatus: _formatProgressStatus };
