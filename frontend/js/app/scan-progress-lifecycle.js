/**
 * app/scan-progress-lifecycle.js — scan-diagnostics.js decomposition (2/3).
 * Extracted VERBATIM (byte-identical) from frontend/js/app/scan-diagnostics.js
 * pre-cut lines 229-851 (of 1,023): scan identity consts + primitives
 * (readScanIdentity family), terminal acknowledgement, the manual scan
 * progress handler, and the progress consumer factories.
 * Classic script: shares ONE global lexical environment with app.js and
 * the other app/ parts; index.html loads every app/ file BEFORE app.js
 * (tag order = original line order; the mutable scan state these functions
 * close over is declared in the sibling tagging-flow.js). Do NOT wrap in an
 * IIFE/module and do NOT add a strict-mode directive — the top-level function
 * declarations must stay window globals and the consts global-lexical.
 * No behavior change intended.
 */

const SCAN_SOURCE_MANUAL = 'manual';
const SCAN_SOURCE_LIBRARY_AUTO_REFRESH = 'library_auto_refresh';
const SCAN_SOURCE_LIBRARY_RESCAN = 'library_rescan';
const LIBRARY_BACKGROUND_SCAN_SOURCES = new Set([
    SCAN_SOURCE_LIBRARY_AUTO_REFRESH,
    SCAN_SOURCE_LIBRARY_RESCAN,
]);
const SCAN_TERMINAL_STATUSES = new Set(['done', 'error', 'cancelled']);

function readScanIdentity(payload) {
    const runId = payload?.run_id;
    const source = typeof payload?.source === 'string' ? payload.source : '';
    if (typeof runId !== 'number' || !Number.isSafeInteger(runId) || runId <= 0) return null;
    if (source !== SCAN_SOURCE_MANUAL && !LIBRARY_BACKGROUND_SCAN_SOURCES.has(source)) return null;
    return Object.freeze({ runId, source });
}

// The top-level progress field is a 200-path preview; result.* holds every
// path, and "Move N into this library" must move all N.
function scanSkippedOtherLibraryPaths(progress) {
    const full = progress?.result?.skipped_other_library_paths;
    if (Array.isArray(full)) return full;
    const preview = progress?.skipped_other_library_paths;
    return Array.isArray(preview) ? preview : [];
}

// Chinese sentences stand without a space between them.
function _joinScanSentences(sentences) {
    return sentences.join(I18n.getLang() === 'zh-CN' ? '' : ' ');
}

function _scanDoneText(progress) {
    const newCount = I18n.format(appT('scan.msg.doneNew', 'Import complete. New images: {count}.'), {
        count: String(Number(progress.new ?? progress.result?.new ?? 0)),
    });
    return _joinScanSentences([newCount, ..._scanDoneDetails(progress)]);
}

/** Nothing new is an answer too: the folder was read, and its pictures are known or there are none. */
function _scanDoneTitle(progress, newCount, otherLibraryCount) {
    if (newCount > 0) {
        return I18n.format(appT('flow.scanDoneTitle', 'Imported {count} images. What next?'), { count: String(newCount) });
    }
    const known = Number(progress.total || 0) - otherLibraryCount;
    if (known > 0) {
        return I18n.format(appT('flow.scanDoneNothingNew', 'No new images. Already in this library: {count}.'), { count: String(known) });
    }
    return progress.total === 0
        ? appT('flow.scanDoneEmpty', 'No images were found in this folder.')
        : appT('flow.scanDoneTitleZero', 'Import complete. What next?');
}

/** What else an import did, a sentence each. */
function _scanDoneDetails(progress) {
    const num = (value) => Number(value || 0);
    const parts = [];
    const updated = num(progress.updated ?? progress.result?.updated);
    const removed = num(progress.removed ?? progress.result?.removed);
    const issues = num(progress.errors ?? progress.result?.errors);
    // Top-level since the progress response model drops `result`.
    const restored = num(progress.disguise_restored ?? progress.result?.disguise_restored);
    const restoreFailed = num(progress.disguise_restore_failed ?? progress.result?.disguise_restore_failed);
    if (updated) parts.push(I18n.format(appT('scan.msg.doneUpdated', 'Updated: {count}.'), { count: String(updated) }));
    if (removed) parts.push(I18n.format(appT('scan.msg.doneRemoved', 'Missing records removed: {count}.'), { count: String(removed) }));
    if (issues) parts.push(I18n.format(appT('scan.msg.doneIssues', 'Images with issues: {count}.'), { count: String(issues) }));
    if (restored) {
        parts.push(I18n.format(appT('scan.msg.doneRestored', 'Disguise images restored: {count}. Each real picture sits next to its original.'), {
            count: String(restored),
        }));
    }
    if (restoreFailed) {
        parts.push(I18n.format(appT('scan.msg.doneRestoreFailed', 'Disguise images that could not be restored: {count}.'), {
            count: String(restoreFailed),
        }));
    }
    if (progress.missing_text_notice) {
        parts.push(I18n.format(appT(
            'scan.msg.doneMissingText',
            '{missing} of {total} images have no prompt and no caption text. Run Recover Missing Text in Settings.',
        ), {
            missing: String(num(progress.metadata_missing_text)),
            total: String(num(progress.metadata_prompt_total)),
        }));
    }
    const names = (progress.recent_errors || progress.result?.recent_errors || [])
        .slice(-3).map((item) => item?.filename).filter(Boolean).join(', ');
    if (names) parts.push(I18n.format(appT('scan.msg.doneIssueItems', 'Images with issues: {names}.'), { names }));
    return parts;
}

// The backend still sends an English/Chinese `message` for API compatibility; the UI
// builds its own sentence from message_key + counts so it follows the language.
function scanStatusText(progress) {
    const fill = (key, fallback, values) => Object.entries(values).reduce(
        (text, [name, value]) => text.replace(`{${name}}`, () => String(value)),
        appT(key, fallback),
    );
    const current = Number(progress?.current ?? progress?.processed ?? 0);
    const total = Number(progress?.total || 0);
    const item = progress?.message_item || progress?.current_item || '';
    switch (progress?.message_key) {
        case 'syncing_index': return appT('scan.msg.syncingIndex', 'Syncing the folder index...');
        case 'counting_before': return appT('scan.msg.countingBefore', 'Counting images before import...');
        case 'scanning': return appT('scan.msg.scanning', 'Scanning files...');
        case 'processing': return fill('scan.msg.processing', 'Processing: {item}', { item });
        case 'counting': return fill('progress.countingImages', 'Counting images... {count} found', { count: current });
        case 'counted': return fill('progress.foundStarting', 'Found {total} images. Starting scan...', { total });
        case 'cleanup': return fill('scan.msg.cleanup', 'Folder sync complete. Missing records removed: {count}', { count: Number(progress.removed || 0) });
        case 'library_ready_metadata': return fill('scan.msg.libraryReadyMetadata', 'Library ready. Filling in image details: {done}/{total}', {
            done: Number(progress.metadata_processed || 0), total: Number(progress.metadata_total || 0),
        });
        case 'library_ready_import': return fill('scan.msg.libraryReadyImport', 'Library is browsable. Import continues: {done}/{total}', {
            done: current, total: total || '?',
        });
        case 'reading_details': return item
            ? fill('scan.msg.readingDetailsItem', 'Reading details: {item}', { item })
            : appT('scan.msg.readingDetails', 'Reading image details...');
        case 'importing_details': return total > 0
            ? fill('scan.msg.importingDetailsCount', 'Importing and reading details: {done}/{total}', { done: current, total })
            : appT('scan.msg.importingDetails', 'Importing and reading details...');
        case 'skipped_unreadable': return fill('scan.msg.skippedUnreadable', 'Skipped an unreadable image: {item}', { item });
        case 'cancelling': return progress.total_final && total > 0
            ? fill('scan.cancelling', 'Cancelling import... {current}/{total}', { current, total })
            : fill('scan.msg.cancellingScanned', 'Cancelling import... scanned: {count}', { count: current });
        case 'cancelled': return progress.total_final && total > 0
            ? fill('scan.msg.cancelledAt', 'Import cancelled at {current}/{total}.', { current, total })
            : fill('scan.cancelledAfterCount', 'Import cancelled after {count} scanned.', { count: current });
        case 'done': return _scanDoneText(progress);
        case 'error': {
            // The cause is one of our own sentences (built from a reason code, or the backend's
            // own text when it has no code), never a raw exception: show it directly, paths included.
            const failed = appT('scan.failedStatus', 'Import failed');
            const args = progress.message_detail_args || {};
            const code = progress.message_detail_code;
            const codedKey = `scan.error.${code}`;
            const coded = code
                ? appT(codedKey, '', { path: args.path || '', reason: args.reason || '' })
                : '';
            const cause = (coded && coded !== codedKey ? coded : '') || progress.message_detail || '';
            return cause ? window.I18n.joinLabel(failed, cause) : failed;
        }
        case 'aborted': return appT('scan.msg.aborted', 'Import ended unexpectedly');
        default: return '';
    }
}

function scanIdentitiesMatch(left, right) {
    return Boolean(
        left
        && right
        && left.runId === right.runId
        && left.source === right.source
    );
}

function isCanonicalIdleScanProgress(payload) {
    return Boolean(
        payload
        && payload.status === 'idle'
        && payload.run_id === 0
        && payload.source === null
    );
}

function requireScanIdentity(payload, context) {
    const identity = readScanIdentity(payload);
    if (identity) return identity;
    const status = typeof payload?.status === 'string' ? payload.status : '<missing>';
    const runId = payload?.run_id ?? '<missing>';
    const source = payload?.source ?? '<missing>';
    throw new TypeError(
        `${context} returned an invalid scan identity (status=${status}, run_id=${runId}, source=${source})`
    );
}

function requireSupersedingScanProgress(error, requestedIdentity) {
    const currentProgress = error?.apiData?.current;
    if (isCanonicalIdleScanProgress(currentProgress)) return null;
    const currentIdentity = requireScanIdentity(
        currentProgress,
        'Scan acknowledgement conflict'
    );
    if (scanIdentitiesMatch(requestedIdentity, currentIdentity)) {
        throw new TypeError(
            `Scan acknowledgement conflict repeated identity ${scanIdentityKey(requestedIdentity)}`
        );
    }
    const status = currentProgress?.status;
    const supportedStatuses = new Set([
        'starting',
        'running',
        'cancelling',
        'done',
        'error',
        'cancelled',
    ]);
    if (!supportedStatuses.has(status)) {
        throw new TypeError(
            `Scan acknowledgement conflict returned unsupported status ${status ?? '<missing>'}`
        );
    }
    return Object.freeze({
        run_id: currentIdentity.runId,
        source: currentIdentity.source,
        status,
    });
}

async function acknowledgeManualScanTerminal(identity) {
    try {
        if (identity?.source !== SCAN_SOURCE_MANUAL) {
            throw new TypeError(`Cannot acknowledge non-manual scan source ${identity?.source ?? '<missing>'}`);
        }
        const result = await API.post('/api/scan/acknowledge', {
            run_id: identity.runId,
            source: identity.source,
        });
        if (result?.status !== 'acknowledged') {
            const detail = typeof result?.message === 'string' && result.message.trim()
                ? result.message.trim()
                : 'The scan acknowledgement response did not include a reason';
            throw new Error(
                `Scan acknowledgement returned status ${result?.status ?? '<missing>'}: ${detail}`
            );
        }
        const acknowledgedIdentity = requireScanIdentity(result, 'Manual scan acknowledgement');
        if (!scanIdentitiesMatch(identity, acknowledgedIdentity)) {
            throw new Error(
                `Manual scan acknowledgement changed identity from ${scanIdentityKey(identity)} `
                + `to ${scanIdentityKey(acknowledgedIdentity)}`
            );
        }
        return Object.freeze({ status: 'acknowledged', currentProgress: null });
    } catch (error) {
        if (error?.apiStatus === 409 && error?.apiData?.code === 'scan_identity_mismatch') {
            try {
                const currentProgress = requireSupersedingScanProgress(error, identity);
                Logger.warn('Manual scan terminal claim was already superseded', {
                    runId: identity?.runId,
                    source: identity?.source,
                    currentRunId: currentProgress?.run_id ?? 0,
                    currentSource: currentProgress?.source ?? null,
                    currentStatus: currentProgress?.status ?? 'idle',
                });
                return Object.freeze({ status: 'superseded', currentProgress });
            } catch (contractError) {
                error = contractError;
            }
        }
        const apiMessage = typeof error?.apiData?.message === 'string' && error.apiData.message.trim()
            ? error.apiData.message.trim()
            : '';
        const failure = new Error(
            apiMessage || (error instanceof Error ? error.message : String(error || 'Unknown acknowledgement error')),
            { cause: error }
        );
        failure.name = 'ScanAcknowledgementError';
        Logger.error('Manual scan completion acknowledgement failed', {
            error: failure,
            runId: identity?.runId,
            source: identity?.source,
        });
        throw failure;
    }
}

async function handleManualScanProgress(progress, retryCount, scheduleNext, identity) {
    const metrics = getScanProgressMetrics(progress);
    const scanFillEl = $('#scan-progress-fill');
    const scanIndeterminate = progress.status === 'running' && (
        metrics.isCounting || !metrics.percent || metrics.percent <= 0
    );
    if (scanFillEl) {
        scanFillEl.classList.toggle('is-indeterminate', scanIndeterminate);
        scanFillEl.style.width = scanIndeterminate ? '' : (metrics.percent + '%');
    }

    const errorCount = Number(progress.errors || 0);
    const newCount = Number(progress.new || 0);
    const updatedCount = Number(progress.updated || 0);
    const removedCount = Number(progress.removed || 0);
    const extraParts = [];
    if (metrics.isCounting) {
        extraParts.push(
            I18n.format(appT('progress.discoveredCount', '{count} found'), {
                count: String(metrics.counted || metrics.processed || 0),
            })
        );
    } else if (metrics.totalFinal && metrics.total > metrics.processed && !metrics.showingMetadata) {
        // "0 left" says nothing once every file is in.
        extraParts.push(
            I18n.format(appT('progress.left', '{count} left'), {
                count: String(metrics.total - metrics.processed),
            })
        );
    }
    if (metrics.metadataTotal > 0) {
        extraParts.push(
            I18n.format(appT('progress.metadataCount', '{current}/{total} metadata'), {
                current: String(metrics.metadataProcessed),
                total: String(metrics.metadataTotal),
            })
        );
        // While reading metadata the main line already says the total is still
        // being counted; saying it twice crowded the progress line.
        if (!metrics.metadataTotalFinal && metrics.importComplete && !metrics.showingMetadata) {
            extraParts.push(appT('progress.detailsStillCounting', 'details total still being checked'));
        }
    }
    if (newCount > 0) extraParts.push(I18n.format(appT('progress.newCount', '{count} new'), { count: newCount }));
    if (updatedCount > 0) extraParts.push(I18n.format(appT('progress.updatedCount', '{count} updated'), { count: updatedCount }));
    if (removedCount > 0) extraParts.push(I18n.format(appT('progress.removedCount', '{count} removed'), { count: removedCount }));
    if (errorCount > 0) extraParts.push(I18n.format(appT('progress.failedCount', '{count} failed'), { count: errorCount }));

    let scanDetail = progress.current_item || scanStatusText(progress) || appT('scan.backgroundImporting', 'Still importing images...');
    if (metrics.isCounting) {
        scanDetail = I18n.format(appT('progress.countingImages', 'Counting images... {count} found'), {
            count: String(metrics.counted || metrics.processed || 0),
        });
    } else if (metrics.totalFinal && metrics.processed === 0 && metrics.total > 0) {
        scanDetail = I18n.format(appT('progress.foundStarting', 'Found {total} images. Starting scan...'), {
            total: String(metrics.total),
        });
    } else if (metrics.showingMetadata && !metrics.metadataTotalFinal) {
        scanDetail = appT('progress.detailsStillCounting', 'details total still being checked');
    }

    $('#scan-progress-text').textContent = buildOperationProgressText({
        completed: metrics.completed,
        total: metrics.stableTotal,
        tracker: _scanProgressTracker,
        primaryLabel: appT('scan.progressLabel', 'Import'),
        extraParts,
        detail: scanDetail,
        defaultMessage: 'Importing images...',
        showEta: metrics.showEta,
        progressKey: metrics.progressKey,
    });

    _updateBgScanProgress(progress);
    updateScanDiagnosticsCard(progress);

    if (progress.library_ready && !_scanLibraryReadyHandled && progress.status === 'running') {
        _scanLibraryReadyHandled = true;
        hideModal('scan-modal');
        _refreshScanDrivenViews(true, {
            refreshGallery: true,
            pageSizeOverride: SCAN_PREVIEW_PAGE_SIZE,
        });
        if (Date.now() - _scanStartToastAt > 3000) {
            showToast(
                appT('scan.libraryReadyToast', 'Library is ready. Metadata is still loading in the background.'),
                'info'
            );
        }
    }

    if (progress.status === 'running' && progress.library_ready) {
        // Keep the gallery stable while import continues in the background.
        // Re-rendering the grid every few seconds made large scans feel like
        // the gallery was stuck loading again.
        if (AppState.currentView !== 'gallery') {
            AppState.galleryNeedsRefresh = true;
            AppState.gallerySuppressNextAutoLoadMore = true;
        }
        countLibraryDuringImport();
    }

    if (SCAN_TERMINAL_STATUSES.has(progress.status)) {
        const claimResult = await acknowledgeManualScanTerminal(identity);
        if (claimResult.status === 'superseded') {
            clearManualScanProgressAfterExternalClaim(identity);
            if (claimResult.currentProgress) {
                attachScanProgressForState(claimResult.currentProgress);
            }
            return;
        }
    }

    if (progress.status === 'done') {
        _scanStartToast?.remove();
        const libraryReadyWasHandled = _scanLibraryReadyHandled;
        const errorCount = Number(progress.errors || progress.result?.errors || 0);
        const completionMessage = libraryReadyWasHandled
            ? appT('scan.completedBackgroundToast', 'The remaining image details are ready now.')
            : (scanStatusText(progress) || appT('scan.completedToast', 'Import complete. Everything is ready now.'));
        // FLOW-05: replace the vanishing success toast with a persistent
        // next-step CTA. Warnings/errors still toast. Skip the banner when
        // auto-tag is on (the tag modal opens itself right after).
        const _scanNewCount = Number(progress.new ?? progress.result?.new ?? progress.processed ?? 0);
        const _scanSkippedOther = Number(
            progress.skipped_other_library
            ?? progress.result?.skipped_other_library
            ?? 0,
        );
        const _scanSkippedPaths = scanSkippedOtherLibraryPaths(progress);
        const _scanAutoTagOn = !!document.getElementById('scan-auto-tag')?.checked;
        if (_scanSkippedOther > 0) {
            showToast(
                I18n.format(appT(
                    'scan.skippedOtherLibrary',
                    '{count} images already belong to another library and were not reassigned.',
                ), {
                    count: String(_scanSkippedOther),
                }),
                'warning',
            );
        }
        if (errorCount > 0) {
            showToast(completionMessage, 'warning');
        } else if (_scanAutoTagOn) {
            showToast(completionMessage, 'success');
        } else {
            const _scanCtaActions = [
                { icon: '#i-tag', label: appT('flow.ctaTag', 'Tag with AI'), action: 'modal:tag-modal' },
                { icon: '#i-folders', label: appT('nav.sorting', 'Organize'), action: 'view:sorting' },
            ];
            // v3.4.3: one-click "collection per imported dataset" so scans
            // of separate datasets don't blur together in the gallery.
            if (_scanNewCount > 0 && _scanLastFolderPath) {
                const ctaFolder = _scanLastFolderPath;
                _scanCtaActions.push({
                    icon: '#i-folders',
                    label: appT('flow.ctaCreateCollection', 'Create collection'),
                    action: () => createCollectionFromScanFolder(ctaFolder),
                });
                // Folder watching is the way to keep an output folder current;
                // offer it where the user has just imported one.
                if (typeof window.FolderWatch?.watchFolder === 'function') {
                    _scanCtaActions.push({
                        icon: '#i-folders',
                        label: appT('flow.ctaWatchFolder', 'Watch this folder for new pictures'),
                        action: () => window.FolderWatch.watchFolder(ctaFolder),
                    });
                }
            }
            if (_scanSkippedOther > 0 && _scanSkippedPaths.length > 0) {
                const pathsToClaim = _scanSkippedPaths.slice();
                _scanCtaActions.push({
                    icon: '#i-move',
                    label: I18n.format(appT(
                        'scan.claimOtherLibraryCta',
                        'Move {count} into this library',
                    ), {
                        count: String(_scanSkippedOther),
                    }),
                    action: () => {
                        if (typeof window.LibraryWorkspace?.claimPaths === 'function') {
                            return window.LibraryWorkspace.claimPaths(pathsToClaim);
                        }
                    },
                });
            }
            const details = _scanDoneDetails(progress);
            if (details.length) showToast(_joinScanSentences(details), 'info', { duration: 8000 });
            showPipelineNextStep({
                icon: 'i-check',
                title: _scanDoneTitle(progress, _scanNewCount, _scanSkippedOther),
                actions: _scanCtaActions,
            });
        }
        hideModal('scan-modal');
        $('#scan-progress-container').style.display = 'none';
        $('#btn-start-scan').disabled = false;
        setScanCancelButtonState('idle');
        unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
        resetProgressTracker(_scanProgressTracker);
        _scanLibraryReadyHandled = false;
        _scanLastAutoRefreshAt = 0;
        _hideBgScanProgress();
        updateScanDiagnosticsCard(null);
        // Post-scan: prefer newest so the just-imported batch is on top.
        try {
            if (_scanNewCount > 0 && typeof updateAppFilters === 'function') {
                updateAppFilters((filters) => {
                    filters.sortBy = 'newest';
                    filters.scope = 'library';
                });
                const sortSelect = document.getElementById('sort-by');
                if (sortSelect) sortSelect.value = 'newest';
                if (typeof updateSortReverseButton === 'function') updateSortReverseButton();
            }
        } catch (_e) { /* boot order */ }
        _refreshScanDrivenViews(true, { refreshGallery: true });
        if (_scanNewCount > 0 && errorCount === 0 && !_scanAutoTagOn) {
            try {
                showToast(
                    appT(
                        'scan.sortedNewestHint',
                        'Gallery sorted by newest so the import is easy to find.',
                    ),
                    'info',
                );
            } catch (_e) { /* ignore */ }
        }
        // Auto-tag: if checkbox was on, trigger tagging with current settings
        const autoTagCheckbox = document.getElementById('scan-auto-tag');
        if (autoTagCheckbox && autoTagCheckbox.checked) {
            setTimeout(() => {
                // The whole library, not the pictures the window was last opened for.
                window.GalleryToolbar?.disarmTagSelection?.();
                showModal('tag-modal');
                // Small delay to let modal render, then trigger start
                setTimeout(() => {
                    const startBtn = document.getElementById('btn-start-tag');
                    if (startBtn && !startBtn.disabled) {
                        startBtn.click();
                    }
                }, 300);
            }, 500);
        }
    } else if (progress.status === 'cancelled') {
        const cancelCount = Number(progress.processed ?? progress.current ?? 0);
        const cancelMsg = cancelCount > 0
            ? I18n.format(appT('scan.cancelledAfterCount', 'Import cancelled after {count} scanned.'), { count: String(cancelCount) })
            : appT('scan.cancelled', 'Import cancelled');
        showToast(cancelMsg, 'info');
        $('#scan-progress-container').style.display = 'none';
        $('#btn-start-scan').disabled = false;
        setScanCancelButtonState('idle');
        unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
        resetProgressTracker(_scanProgressTracker);
        _scanLibraryReadyHandled = false;
        _scanLastAutoRefreshAt = 0;
        _hideBgScanProgress();
        updateScanDiagnosticsCard(null);
    } else if (progress.status === 'error') {
        showToast(scanStatusText(progress) || appT('scan.failedStatus', 'Import failed'), 'error');
        $('#scan-progress-container').style.display = 'none';
        $('#btn-start-scan').disabled = false;
        setScanCancelButtonState('idle');
        unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
        resetProgressTracker(_scanProgressTracker);
        _scanLibraryReadyHandled = false;
        _scanLastAutoRefreshAt = 0;
        _hideBgScanProgress();
        updateScanDiagnosticsCard(null);
    } else if (progress.status === 'running' || progress.status === 'starting') {
        // The backend sets status='starting' synchronously when the scan is
        // requested and only flips to 'running' once the BackgroundTask
        // actually executes. Treat it like 'running' so a first poll that
        // lands in that window keeps the loop alive instead of silently
        // dying with a frozen progress bar.
        setScanCancelButtonState('running');
        scheduleNext(0, 500);
    } else if (progress.status === 'cancelling') {
        setScanCancelButtonState('cancelling');
        scheduleNext(0, 250);
    } else if (progress.status === 'idle' && retryCount < 10) {
        // Allow a brief idle window when attaching to an in-flight background task.
        scheduleNext(retryCount + 1, 500);
    } else if (progress.status === 'idle') {
        showToast(
            appT(
                'scan.failedResume',
                'Couldn\'t restore the running import\'s progress. Reload the page; if it keeps happening, restart SD Image Sorter.'
            ),
            'error'
        );
        $('#scan-progress-container').style.display = 'none';
        $('#btn-start-scan').disabled = false;
        setScanCancelButtonState('idle');
        unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
        resetProgressTracker(_scanProgressTracker);
        _scanLibraryReadyHandled = false;
        _scanLastAutoRefreshAt = 0;
        _hideBgScanProgress();
        updateScanDiagnosticsCard(null);
    } else {
        const statusLabel = typeof progress?.status === 'string' && progress.status
            ? progress.status
            : '<missing>';
        showToast(
            I18n.format(appT(
                'scan.unknownStatus',
                'Import progress stopped (status: {status}). Reload the page; if it keeps happening, restart SD Image Sorter.'
            ), {
                status: statusLabel,
            }),
            'error'
        );
        $('#scan-progress-container').style.display = 'none';
        $('#btn-start-scan').disabled = false;
        setScanCancelButtonState('idle');
        unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
        resetProgressTracker(_scanProgressTracker);
        _scanLibraryReadyHandled = false;
        _scanLastAutoRefreshAt = 0;
        _hideBgScanProgress();
        updateScanDiagnosticsCard(null);
    }
}

function handleManualScanPollError(error, retryCount, scheduleNext) {
    if (retryCount < 3) {
        Logger.warn('Manual scan progress operation failed; retrying', { error, retryCount });
        scheduleNext(retryCount + 1, 1000);
        return;
    }
    Logger.error('Manual scan progress operation failed', { error, retryCount });
    const fallback = error?.name === 'ScanAcknowledgementError'
        ? appT(
            'scan.completionAckFailed',
            'Import finished, but its completion state couldn\'t be cleared. Reload the page; if the gallery still won\'t auto-refresh, restart SD Image Sorter.'
        )
        : appT('scan.failedProgress', 'Could not update import progress');
    showToast(formatUserError(error, fallback), 'error');
    $('#scan-progress-container').style.display = 'none';
    $('#btn-start-scan').disabled = false;
    setScanCancelButtonState('idle');
    unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
    resetProgressTracker(_scanProgressTracker);
    _scanLibraryReadyHandled = false;
    _scanLastAutoRefreshAt = 0;
    _hideBgScanProgress();
    updateScanDiagnosticsCard(null);
}

function clearManualScanProgressAfterExternalClaim(identity) {
    Logger.info('Manual scan progress ended after another client claimed its terminal', {
        runId: identity.runId,
        source: identity.source,
    });
    hideModal('scan-modal');
    const progressContainer = $('#scan-progress-container');
    const startButton = $('#btn-start-scan');
    if (progressContainer) progressContainer.style.display = 'none';
    if (startButton) startButton.disabled = false;
    setScanCancelButtonState('idle');
    unlockLiveProgressText('#scan-progress-text', 'modal.scanStarting', 'Starting...');
    resetProgressTracker(_scanProgressTracker);
    _scanLibraryReadyHandled = false;
    _scanLastAutoRefreshAt = 0;
    _hideBgScanProgress();
    updateScanDiagnosticsCard(null);
}

function createManualScanProgressConsumer() {
    return Object.freeze({
        onProgress: handleManualScanProgress,
        onPollError: handleManualScanPollError,
        onIdentityConsumed: clearManualScanProgressAfterExternalClaim,
    });
}

function createAutoRefreshBackgroundScanMessages() {
    return Object.freeze({
        source: SCAN_SOURCE_LIBRARY_AUTO_REFRESH,
        recoveryHint: appT(
            'libraryRoots.autoRefreshRecoveryHint',
            'Open Library Folders and run Rescan.'
        ),
        didNotStart: appT(
            'libraryRoots.autoRefreshDidNotStart',
            'Idle library refresh did not start.'
        ),
        completedWithErrors: appT(
            'libraryRoots.autoRefreshCompletedWithErrors',
            'Idle library refresh finished with {count} scan issues.'
        ),
        cancelled: appT(
            'libraryRoots.autoRefreshCancelled',
            'Idle library refresh was cancelled.'
        ),
        failed: appT(
            'libraryRoots.autoRefreshFailed',
            'Idle library refresh failed.'
        ),
        unknownStatus: appT(
            'libraryRoots.autoRefreshUnknownStatus',
            'Idle library refresh stopped because the server returned status "{status}".'
        ),
        progressFailed: appT(
            'libraryRoots.autoRefreshProgressFailed',
            'Could not track idle library refresh'
        ),
    });
}

function createLibraryRescanBackgroundScanMessages() {
    return Object.freeze({
        source: SCAN_SOURCE_LIBRARY_RESCAN,
        recoveryHint: appT(
            'libraryRoots.rescanRecoveryHint',
            'Check Library Folders and run Library Rescan again.'
        ),
        didNotStart: appT(
            'libraryRoots.rescanDidNotStart',
            'Library Rescan did not start.'
        ),
        completedWithErrors: appT(
            'libraryRoots.rescanCompletedWithErrors',
            'Library Rescan finished with {count} scan issues.'
        ),
        cancelled: appT(
            'libraryRoots.rescanCancelled',
            'Library Rescan was cancelled.'
        ),
        failed: appT(
            'libraryRoots.rescanScanFailed',
            'Library Rescan failed.'
        ),
        unknownStatus: appT(
            'libraryRoots.rescanUnknownStatus',
            'Library Rescan stopped because the server returned status "{status}".'
        ),
        progressFailed: appT(
            'libraryRoots.rescanProgressFailed',
            'Could not track Library Rescan progress'
        ),
    });
}

function createBackgroundScanProgressConsumer(messages) {
    let libraryReadyHandled = false;

    return Object.freeze({
        onProgress(progress, retryCount, scheduleNext) {
            const status = typeof progress?.status === 'string' ? progress.status : '';
            if (
                !libraryReadyHandled
                && progress?.library_ready === true
                && (status === 'starting' || status === 'running')
            ) {
                libraryReadyHandled = true;
                _refreshScanDrivenViews(true, { refreshGallery: true });
            }

            if (status === 'starting' || status === 'running') {
                scheduleNext(0, 500);
                return;
            }
            if (status === 'cancelling') {
                scheduleNext(0, 250);
                return;
            }
            if (status === 'idle' && retryCount < 10) {
                scheduleNext(retryCount + 1, 500);
                return;
            }
            if (status === 'idle') {
                Logger.error('Background scan stayed idle after start', {
                    retryCount,
                    source: messages.source,
                });
                showToast(
                    `${messages.didNotStart} ${messages.recoveryHint}`,
                    'error'
                );
                return;
            }
            if (status === 'done') {
                _refreshScanDrivenViews(true, { refreshGallery: true });
                const terminalErrorCount = Number(progress.errors || progress.result?.errors || 0);
                if (terminalErrorCount > 0) {
                    showToast(
                        `${I18n.format(messages.completedWithErrors, { count: String(terminalErrorCount) })} ${messages.recoveryHint}`,
                        'warning'
                    );
                }
                return;
            }
            if (status === 'cancelled') {
                const processedCount = Number(progress.processed ?? progress.current ?? 0);
                if (progress.library_ready === true || processedCount > 0) {
                    _refreshScanDrivenViews(true, { refreshGallery: true });
                }
                showToast(messages.cancelled, 'info');
                return;
            }
            if (status === 'error') {
                const errorDetail = scanStatusText(progress) || messages.failed;
                Logger.error('Background scan failed', {
                    error: errorDetail,
                    source: messages.source,
                });
                showToast(`${errorDetail} ${messages.recoveryHint}`, 'error');
                return;
            }

            const statusLabel = status || '<missing>';
            Logger.error('Background scan returned an unsupported status', {
                source: messages.source,
                status: statusLabel,
            });
            showToast(
                `${I18n.format(messages.unknownStatus, { status: statusLabel })} ${messages.recoveryHint}`,
                'error'
            );
        },

        onPollError(error, retryCount, scheduleNext) {
            Logger.warn('Background scan progress poll failed', {
                error,
                retryCount,
                source: messages.source,
            });
            if (retryCount < 3) {
                scheduleNext(retryCount + 1, 1000);
                return;
            }
            const message = formatUserError(error, messages.progressFailed);
            showToast(`${message} ${messages.recoveryHint}`, 'error');
        },

        onIdentityConsumed(identity) {
            Logger.info('Background scan progress ended after its identity was consumed', {
                runId: identity.runId,
                source: identity.source,
            });
        },
    });
}

function createAutoRefreshScanProgressConsumer() {
    return createBackgroundScanProgressConsumer(createAutoRefreshBackgroundScanMessages());
}

function createLibraryRescanScanProgressConsumer() {
    return createBackgroundScanProgressConsumer(createLibraryRescanBackgroundScanMessages());
}

function consumerForScanIdentity(identity) {
    if (identity.source === SCAN_SOURCE_MANUAL) return createManualScanProgressConsumer();
    if (identity.source === SCAN_SOURCE_LIBRARY_AUTO_REFRESH) return createAutoRefreshScanProgressConsumer();
    if (identity.source === SCAN_SOURCE_LIBRARY_RESCAN) return createLibraryRescanScanProgressConsumer();
    throw new TypeError(`Unsupported scan source: ${identity.source}`);
}
