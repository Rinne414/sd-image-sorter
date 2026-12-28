/**
 * Model Manager opener and bulk download flows.
 * Classic script sharing the app global lexical environment.
 */

/** The button stands in the page from the start; it is wired once. */
function _wireBulkDownloadButton() {
    const button = $('#btn-bulk-download-models');
    if (!button || button.dataset.bulkBound) return;
    button.dataset.bulkBound = '1';
    button.addEventListener('click', () => {
        promptBulkDownloadModels().catch((err) => {
            console.error('Bulk download flow failed', err);
            showToast(formatUserError(err, appT('models.bulkFailed', 'Bulk download failed')), 'error');
        });
    });
}

async function openModelManager(initialTab) {
    // Remove first-run pulse indicator once user has found the button
    const setupBtn = $('#btn-open-model-manager');
    if (setupBtn && setupBtn.classList.contains('setup-pulse')) {
        setupBtn.classList.remove('setup-pulse');
        localStorage.setItem('sd-image-sorter-setup-clicked', '1');
    }
    const summaryEl = $('#model-manager-summary');
    const gridEl = $('#model-manager-grid');
    if (summaryEl) {
        summaryEl.innerHTML = `<div class="model-manager-stat"><strong>${escapeHtml(appT('models.loadingTitle', 'Checking'))}</strong><span>${escapeHtml(appT('models.loadingBody', 'Checking what is ready on this computer...'))}</span></div>`;
    }
    if (gridEl) gridEl.innerHTML = '';
    syncSettingsControls();
    showModal('model-manager-modal');
    // v3.5.0: the modal is tabbed (rule 6). Openers can land on a specific
    // section; the settings gear resets to the first tab.
    if (window.SettingsTabs && typeof window.SettingsTabs.activate === 'function') {
        window.SettingsTabs.activate(typeof initialTab === 'string' ? initialTab : 'general');
    }

    // Disk usage loads independently so a slow model probe doesn't block it.
    loadDiskUsage();

    // Lazily initialize Dataset Audit only when the user expands it. Its data
    // call is heavier than disk usage, so we do not want it to fire on every
    // Setup open.
    bindDatasetAuditLazyInit();

    // The folders models may be read from; the card and the one-time
    // "add the ComfyUI I found?" question load beside the status call.
    window.ModelSources?.open();
    window.NetworkProxy?.open();

    // Before the status is asked for: that takes seconds, and a press meanwhile must count.
    _wireBulkDownloadButton();

    try {
        await refreshModelCards();
        adoptRunningModelSetup();
    } catch (error) {
        if (summaryEl) {
            summaryEl.innerHTML = `<div class="model-manager-stat"><strong>${escapeHtml(appT('models.failedTitle', 'Load failed'))}</strong><span>${escapeHtml(error.message || appT('models.failedBody', 'Could not read local feature status right now.'))}</span></div>`;
        }
    }

    if (typeof maybeResumePrepareQueue === 'function') {
        maybeResumePrepareQueue();
    }
}

function _formatBulkBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(0)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function _parseModelPrepareStart(payload, requestedModelId) {
    if (typeof requestedModelId !== 'string' || !requestedModelId.trim()) {
        throw new TypeError('requestedModelId must be a non-empty string');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new TypeError(`Model prepare response for '${requestedModelId}' must be an object`);
    }
    const status = typeof payload.status === 'string' ? payload.status.trim() : '';
    const activeModelId = typeof payload.model_id === 'string' ? payload.model_id.trim() : '';
    if (!status || !activeModelId) {
        throw new TypeError(
            `Model prepare response for '${requestedModelId}' must include status and model_id`,
        );
    }
    return { status, activeModelId };
}

function _modelPrepareConflictMessage(requestedModelId, activeModelId) {
    return appT(
        'models.prepareConflict',
        '{active} is already being prepared. Wait for it to finish, then prepare {requested}.',
        { requested: requestedModelId, active: activeModelId },
    );
}

function _bulkModelGuidance(item, prepareResult) {
    if (!prepareResult || typeof prepareResult !== 'object' || Array.isArray(prepareResult)) {
        return null;
    }
    const manualSteps = Array.isArray(prepareResult.manual_steps)
        ? prepareResult.manual_steps.filter((step) => typeof step === 'string' && step.trim())
        : [];
    const resultUrl = typeof prepareResult.external_url === 'string'
        ? prepareResult.external_url.trim()
        : '';
    const itemUrl = typeof item?.auth_url === 'string' ? item.auth_url.trim() : '';
    const externalUrl = /^https:\/\//i.test(resultUrl)
        ? resultUrl
        : /^https:\/\//i.test(itemUrl)
            ? itemUrl
            : '';
    if (manualSteps.length === 0 && !externalUrl) {
        return null;
    }
    return {
        provider: typeof prepareResult.provider === 'string' ? prepareResult.provider : '',
        message: typeof prepareResult.message === 'string'
            ? prepareResult.message
            : appT('models.prepareFailed', 'Model setup failed'),
        target_dir: typeof prepareResult.target_dir === 'string' ? prepareResult.target_dir : '',
        external_url: externalUrl,
        manual_steps: manualSteps,
    };
}

function _bulkFailureSummary(failures) {
    return failures
        .map((failure) => `${failure.id}: ${failure.message}`)
        .join('; ');
}

/** The server looks at every model's files for the list (over a second); the button says so meanwhile. */
async function _bulkBundleWithBusyButton() {
    const button = $('#btn-bulk-download-models');
    const before = button?.innerHTML;
    if (button) {
        button.setAttribute('aria-busy', 'true');
        button.textContent = appT('models.bulkReading', 'Checking what is here…');
    }
    try {
        return await API.getModelBulkBundle();
    } finally {
        if (button) {
            button.removeAttribute('aria-busy');
            button.innerHTML = before;
        }
    }
}

async function promptBulkDownloadModels() {
    if ($('#btn-bulk-download-models')?.getAttribute('aria-busy') === 'true') return;
    let bundle;
    try {
        bundle = await _bulkBundleWithBusyButton();
    } catch (err) {
        showToast(formatUserError(err, appT('models.bulkFetchFailed', 'Could not load the bulk download list. Please restart the app and try again.')), 'error');
        return;
    }

    const rawItems = Array.isArray(bundle?.items) ? bundle.items : [];
    const items = rawItems
        .filter((item) => item && typeof item.id === 'string' && item.id.trim())
        .map((item) => ({ ...item, name: modelCardName(item) }));
    const pendingItems = items.filter((item) => item.status !== 'ready' && item.download_supported !== false);
    if (pendingItems.length === 0) {
        showToast(items.length
            ? appT('models.bulkAllReady', 'Every model on this list is already downloaded.')
            : appT('models.bulkEmpty', 'No models are configured for bulk download.'), 'success');
        return;
    }

    const chosen = await window.ModelPicker.ask(items, _formatBulkBytes);
    if (chosen?.length) await runBulkDownload(chosen);
}

async function runBulkDownload(items) {
    const button = $('#btn-bulk-download-models');
    const originalLabel = button ? button.innerHTML : '';
    if (button) {
        button.disabled = true;
    }

    const total = items.length;
    let completed = 0;
    const failures = [];
    let needsRestart = false;

    // Pulse the Setup button so user knows something is running even if modal is closed
    const setupBtn = $('#btn-open-model-manager');
    if (setupBtn) setupBtn.classList.add('setup-pulse');

    // Show a persistent progress banner inside the model manager modal
    const gridEl = $('#model-manager-grid');
    let banner = document.getElementById('bulk-download-progress-banner');
    if (!banner && gridEl && gridEl.parentElement) {
        banner = document.createElement('div');
        banner.id = 'bulk-download-progress-banner';
        banner.style.cssText = 'padding:12px 16px;margin-bottom:12px;border-radius:8px;background:var(--bg-elevated);border:1px solid var(--accent-primary);font-size:13px;';
        gridEl.parentElement.insertBefore(banner, gridEl);
    }
    const updateBanner = (text) => { if (banner) banner.textContent = text; };

    for (const [itemIndex, item] of items.entries()) {
        updateBanner(appT('models.bulkProgress', 'Downloading {index}/{total}: {name}', { index: completed + 1, total, name: item.name || item.id }));
        if (button) {
            button.innerHTML = `<span aria-hidden="true">${window.UiIcon ? window.UiIcon.html('i-clock') : ''}</span> <span>${escapeHtml(appT(
                'models.bulkProgress',
                'Downloading {index}/{total}: {name}',
                { index: completed + 1, total, name: item.name || item.id }
            ))}</span>`;
        }

        let prepareStart;
        try {
            const prepareResponse = await API.prepareModel(item.id, {
                variant: item.variant || null,
            });
            prepareStart = _parseModelPrepareStart(prepareResponse, item.id);
        } catch (err) {
            failures.push({ id: item.id, message: err?.message || String(err) });
            completed += 1;
            continue;
        }
        if (prepareStart.activeModelId !== item.id) {
            const message = _modelPrepareConflictMessage(item.id, prepareStart.activeModelId);
            const blockedItems = items.slice(itemIndex);
            failures.push(...blockedItems.map((blockedItem) => ({
                id: blockedItem.id,
                message,
            })));
            completed += blockedItems.length;
            break;
        }

        // Poll progress until this model finishes (or another one starts).
        // Re-uses the existing /api/models/download-progress endpoint that
        // the per-card prepare buttons drive.
        let finished = false;
        let safetyTicks = 0;
        let pollErrorStreak = 0;
        const maxPollErrorStreak = 3;
        while (!finished) {
            await new Promise(r => setTimeout(r, 1500));
            safetyTicks += 1;
            // Hard guard: 1 hour absolute cap per model so the loop can
            // never deadlock if the backend never reports `prepare_result`.
            if (safetyTicks > 2400) {
                failures.push({
                    id: item.id,
                    message: appT('models.bulkPrepareTimeout', 'Timed out waiting for the setup result'),
                });
                break;
            }
            try {
                const p = await API.get('/api/models/download-progress', { isAskedOnce: true });
                pollErrorStreak = 0;
                const pr = p?.prepare_result;
                if (pr && !pr.active && pr.model_id === item.id && pr.status) {
                    finished = true;
                    if (typeof prepareResultNeedsRestart === 'function'
                        ? prepareResultNeedsRestart(pr)
                        : (pr.restart_recommended || pr.status === 'needs_restart')) {
                        needsRestart = true;
                        break;
                    }
                    if (pr.status !== 'done' && pr.status !== 'ready' && pr.status !== 'warning') {
                        failures.push({
                            id: item.id,
                            message: pr.message || pr.error || pr.status,
                            guidance: _bulkModelGuidance(item, pr),
                        });
                    }
                    break;
                }
                if (button && p?.active && p.total > 0) {
                    const pct = Math.round((p.downloaded / p.total) * 100);
                    const detail = appT('models.bulkProgressDetail', '{index}/{total}: {name} {pct}%', { index: completed + 1, total, name: item.name || item.id, pct });
                    updateBanner(detail);
                    button.innerHTML = `<span aria-hidden="true">${window.UiIcon ? window.UiIcon.html('i-clock') : ''}</span> <span>${escapeHtml(detail)}</span>`;
                } else if (!p?.active && p?.stage) {
                    updateBanner(appT('models.bulkStageDetail', '{index}/{total}: {name}: {stage}', {
                        index: completed + 1,
                        total,
                        name: item.name || item.id,
                        stage: window.featureInstallStageText(p),
                    }));
                }
            } catch (err) {
                pollErrorStreak += 1;
                if (pollErrorStreak < maxPollErrorStreak) {
                    updateBanner(appT(
                        'models.bulkPollRetry',
                        'Status check failed for {name}; retrying ({attempt}/{limit})...',
                        {
                            name: item.name || item.id,
                            attempt: pollErrorStreak,
                            limit: maxPollErrorStreak,
                        },
                    ));
                    continue;
                }
                const message = appT(
                    'models.bulkPollFailed',
                    'Status checks failed {count} times for {name}. Check the launcher console, then reopen Model Center to resume.',
                    {
                        count: pollErrorStreak,
                        name: item.name || item.id,
                    },
                );
                failures.push({ id: item.id, message, guidance: null });
                finished = true;
                showToast(message, 'error');
            }
        }
        completed += 1;
        if (needsRestart) {
            const remaining = items.slice(itemIndex);
            if (typeof showPrepareRestartPrompt === 'function') {
                showPrepareRestartPrompt({ items: remaining });
            }
            showToast(appT('models.bulkNeedsRestart', 'Restart required. Click Restart now and continue, or close and reopen the app.'), 'warning');
            break;
        }
        // Notify per-model completion so user knows progress even if modal is closed
        if (failures.length === 0 || failures[failures.length - 1]?.id !== item.id) {
            document.dispatchEvent(new CustomEvent('model-status-changed', { detail: { modelId: item.id } }));
            showToast(appT('models.bulkItemDone', '✓ {name} ({index}/{total})', { name: item.name || item.id, index: completed, total }), 'success');
        }
    }

    // Stop the pulse indicator
    if (setupBtn) setupBtn.classList.remove('setup-pulse');

    // Refresh model status to reflect the new "ready" rows.
    try {
        await refreshModelCards();
    } catch (err) {
        // Non-fatal — the user can re-open the modal.
    }

    if (button) {
        button.disabled = false;
        button.innerHTML = originalLabel
            || `<svg class="icon" aria-hidden="true"><use href="#i-download"/></svg> <span>${escapeHtml(appT('models.bulkDownload', 'Choose models to download'))}</span>`;
    }

    const actionableFailure = failures.find((failure) => failure.guidance);
    if (actionableFailure) {
        showModelSetupGuide(actionableFailure.guidance);
    }

    const failureSummary = _bulkFailureSummary(failures);

    // Update banner with final result
    if (banner) {
        if (needsRestart) {
            banner.remove();
        } else if (failures.length === 0) {
            banner.style.borderColor = 'var(--color-success, #4A9D69)';
            banner.style.background = 'rgba(34, 197, 94, 0.1)';
            banner.textContent = appT('models.bulkDoneAll', 'All {count} models downloaded successfully.', { count: total });
            setTimeout(() => { if (banner.parentNode) banner.remove(); }, 10000);
        } else {
            banner.style.borderColor = 'var(--color-danger, var(--danger))';
            banner.textContent = appT('models.bulkDoneMixed', 'Downloaded {ok}/{total}. Failed: {failed}.', { ok: total - failures.length, total, failed: failureSummary });
        }
    }

    if (!needsRestart && typeof clearPrepareResumeQueue === 'function') {
        clearPrepareResumeQueue();
        if (typeof hidePrepareRestartBanner === 'function' && failures.length === 0) {
            hidePrepareRestartBanner();
        }
    }

    if (failures.length === 0 && !needsRestart) {
        showToast(appT('models.bulkDoneAll', 'All {count} models downloaded successfully.', { count: total }), 'success');
    } else if (!needsRestart) {
        const okCount = total - failures.length;
        showToast(appT(
            'models.bulkDoneMixed',
            'Downloaded {ok}/{total}. Failed: {failed}. Open each model card to retry the failed ones.',
            { ok: okCount, total, failed: failureSummary }
        ), 'warning');
    }
}

window.addEventListener('sd-image-sorter-ready', () => {
    const resume = (typeof readPrepareResumeQueue === 'function')
        ? readPrepareResumeQueue()
        : null;
    if (!resume?.items?.length) return;
    if (typeof openModelManager === 'function') {
        Promise.resolve(openModelManager('models')).then(() => {
            if (typeof maybeResumePrepareQueue === 'function') {
                maybeResumePrepareQueue({ resumeNow: true });
            }
        });
    }
});
