/**
 * similar/status.js — similar.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/similar.js pre-cut
 * lines 126-266 + 314-347 + 503-631 (of 1,517): getEmbeddingStats,
 * dismissFirstUseCard, refreshFirstUseCard, refreshContentVisibility,
 * refreshWorkflowStatus, updateActionAvailability, showFirstUseGuide,
 * loadModelStatus and loadStats (the '// ===== Data Loading =====' section
 * comment travels with it) — the workflow-status card state machine +
 * action-availability gates. Classic non-strict script: joins the ONE
 * unsealed window.SimilarImages object declared in similar/core.js, which
 * loads FIRST; boot.js publishes initSimilar LAST.
 */
Object.assign(window.SimilarImages, {
    getEmbeddingStats() {
        const stats = this.stats || {};
        const total = Number(stats.total_images || 0);
        const embedded = Number(stats.embedded_count ?? stats.embedded_images ?? 0);
        const pending = Number(stats.pending_count ?? stats.pending ?? Math.max(0, total - embedded));
        const unreadable = Number(stats.unreadable_count || 0);
        return { total, embedded, pending, unreadable };
    },

    /**
     * True only while an embed job is actually in flight.
     * A 12/12 progress snapshot must not keep the duplicates panel on
     * "embeddings still running".
     */
    isSimilarityIndexRunning() {
        const progress = this.embedProgress || {};
        const total = Number(progress.total || 0);
        const processed = Number(progress.processed || progress.current || 0);
        if (total > 0 && processed >= total) {
            return false;
        }
        return Boolean(this.isEmbedding || this.isCheckingEmbeddingStatus || progress.running);
    },

    dismissFirstUseCard() {
        localStorage.setItem('similar-guide-seen', 'true');
        const card = document.getElementById('similar-start-card');
        if (card) card.hidden = true;
    },

    refreshFirstUseCard() {
        // B5: the multi-step "start here" card stacked with setup/index CTAs and
        // diluted the primary action. Prepare/ready phases own that guidance now.
        // Keep the node in the DOM for legacy dismiss storage, but always hide it.
        const card = document.getElementById('similar-start-card');
        const dismissBtn = document.getElementById('similar-start-dismiss');
        if (!card) return;
        if (dismissBtn && dismissBtn.dataset.bound !== 'true') {
            dismissBtn.addEventListener('click', () => this.dismissFirstUseCard());
            dismissBtn.dataset.bound = 'true';
        }
        card.hidden = true;
        localStorage.setItem('similar-guide-seen', 'true');
    },

    /**
     * B5 two-phase shell:
     *   prepare — empty library, or zero embeddings
     *   ready   — at least one embedding exists (search tools usable); what the
     *             index holds is compared without the model file
     * Prepare shows a single primary path; ready hides setup noise.
     */
    getSimilarPhase() {
        const { embedded } = this.getEmbeddingStats();
        return embedded > 0 || this._findsByLooking() ? 'ready' : 'prepare';
    },

    /** Whether pictures like one of the library's are found without the similarity index. */
    _findsByLooking() {
        return Boolean(this.stats?.finds_by_looking) && this.getEmbeddingStats().total > 0;
    },

    refreshContentVisibility() {
        const view = document.getElementById('view-similar');
        const { total, embedded, pending } = this.getEmbeddingStats();
        const progress = this.embedProgress || {};
        const running = this.isSimilarityIndexRunning();
        const modelReady = this.modelStatus ? this.modelStatus.available !== false : true;
        const phase = this.getSimilarPhase();
        const canUseSearch = phase === 'ready';
        const tabs = document.querySelector('#view-similar .similar-tabs');
        const body = document.querySelector('#view-similar .similar-body');
        const embedRow = document.querySelector('#view-similar .similar-embed-row');
        const workflowCard = document.getElementById('similar-workflow-status');
        const statsEl = document.getElementById('similar-stats');
        const healthBanner = document.getElementById('similar-model-health');

        if (view) view.dataset.similarPhase = phase;

        // Tools only when ready (partial index still counts as ready).
        if (tabs) tabs.hidden = !canUseSearch;
        if (body) body.hidden = !canUseSearch;

        // Prepare: one CTA path via workflow/health — hide the secondary embed row.
        // Ready: show embed row only when more images still need indexing.
        if (embedRow) {
            if (phase === 'prepare') {
                embedRow.hidden = true;
            } else {
                embedRow.hidden = !(modelReady && total > 0 && pending > 0);
            }
        }

        // Stats are noise while CLIP is missing or nothing is indexed yet.
        if (statsEl) {
            statsEl.hidden = phase === 'prepare' && !running;
        }

        // Health banner only while CLIP is not ready (single setup CTA).
        if (healthBanner) {
            // The card says already that nothing could be read, and its button asks for both.
            healthBanner.hidden = modelReady && !(this.hasModelCheckFailed && this.stats);
            healthBanner.classList.toggle('similar-health-primary', !modelReady);
        }

        // Workflow card is the prepare primary (index) or a compact ready strip
        // when partial/running. Fully ready + idle → hide the card entirely.
        if (workflowCard) {
            const fullyReady = phase === 'ready' && pending === 0 && !running;
            if (!modelReady) {
                // First-use: Start Indexing downloads CLIP with a progress overlay.
                workflowCard.hidden = false;
            } else if (fullyReady) {
                workflowCard.hidden = true;
            } else {
                workflowCard.hidden = false;
            }
            workflowCard.classList.toggle('similar-workflow-primary', phase === 'prepare' || running);
            workflowCard.classList.toggle('similar-workflow-compact', phase === 'ready' && !running);
        }

        // Before anything is indexed, building the index is the page's only
        // action, so its button looks like the main action.
        const indexCta = document.getElementById('btn-similar-status-embed');
        if (indexCta) {
            const isMainAction = phase === 'prepare';
            indexCta.classList.toggle('btn-primary', isMainAction);
            indexCta.classList.toggle('btn-secondary', !isMainAction);
            indexCta.classList.toggle('btn-small', !isMainAction);
        }
    },

    /** The numbers of the index are not known: they are being read, or could not be read. Nothing is said about the library then. */
    showUnknownStatus({ badge, meta, detail, cta, card }) {
        card.classList.remove('is-warning', 'is-synced');
        meta.textContent = '';
        detail.textContent = '';
        badge.textContent = this.hasStatsFailed
            ? this._t('similar.statsFailed', 'The state of the index could not be read')
            : this._t('common.loading', 'Loading...');
        cta.hidden = !this.hasStatsFailed;
        cta.disabled = false;
        cta.textContent = this._t('common.retry', 'Retry');
        this.refreshContentVisibility();
    },

    refreshWorkflowStatus() {
        const card = document.getElementById('similar-workflow-status');
        const badge = document.getElementById('similar-workflow-badge');
        const meta = document.getElementById('similar-workflow-meta');
        const detail = document.getElementById('similar-workflow-detail');
        const cta = document.getElementById('btn-similar-status-embed');
        if (!card || !badge || !meta || !detail || !cta) return;
        if (!this.stats && !this.isEmbedding && !this.embedProgress?.running) {
            this.showUnknownStatus({ card, badge, meta, detail, cta });
            return;
        }

        const { total, embedded, pending, unreadable } = this.getEmbeddingStats();
        const progress = this.embedProgress || {};
        const running = this.isSimilarityIndexRunning();
        const modelReady = this.modelStatus ? this.modelStatus.available !== false : true;
        const skipped = Number(progress.skipped || 0);
        const failed = Number(progress.failed || progress.errors || 0);
        const setupNeedsDetail = this._t(
            'similar.setupNeedsDetail',
            'CLIP is about 580 MB and shows progress while it downloads. You can also install it first in Model Center.'
        );
        const issueBreakdown = this._t(
            'similar.statusIssueBreakdown',
            'Skipped {skipped} • unreadable {unreadable} • failed {failed}',
            { skipped, unreadable: Number(progress.unreadable || unreadable || 0), failed }
        );

        meta.textContent = this._t(
            'similar.statusCoverage',
            '{embedded}/{total} embedded • {pending} pending • {unreadable} unreadable',
            { embedded, total, pending, unreadable }
        );

        card.classList.remove('is-warning', 'is-synced');
        cta.hidden = false;
        cta.disabled = false;
        cta.textContent = this._t('similar.startIndexing', 'Start Indexing');

        // Pictures are found without the index too, by the model that looks at them.
        const findsByLooking = !running && (embedded === 0 || !modelReady) && this._findsByLooking();
        const isOnlyAsking = this.isCheckingEmbeddingStatus && !this.isEmbedding && !progress.running;
        if (isOnlyAsking) {
            // Whether an index is being built is not known yet: do not say that one is.
            badge.textContent = this._t('common.loading', 'Loading...');
            meta.textContent = '';
            detail.textContent = '';
            cta.hidden = true;
        } else if (findsByLooking) {
            // One button for the index: the row below has it, unless the index model is missing.
            cta.hidden = modelReady;
            badge.textContent = this._t('similar.statusByLooking', 'Pictures can be searched already');
            detail.textContent = this._t('similar.statusByLookingDetail', 'Only finding duplicates still needs the similarity index.');
        } else if (!modelReady && embedded > 0 && !running) {
            badge.textContent = this._t('similar.statusModelGone', 'Works for the {embedded} indexed pictures', { embedded });
            detail.textContent = this._t('similar.statusModelGoneDetail', 'New pictures, a dropped picture and a description need the CLIP model again, about 580 MB.');
            cta.hidden = pending === 0;
        } else if (!modelReady) {
            badge.textContent = this._t('similar.statusModelMissing', 'CLIP will download on first index');
            detail.textContent = setupNeedsDetail;
            card.classList.add('is-warning');
            cta.hidden = false;
            cta.disabled = false;
            cta.textContent = this._t('similar.startIndexing', 'Start Indexing');
        } else if (!total && !running) {
            badge.textContent = this._t('similar.statusEmptyLibrary', 'No images in the library yet');
            detail.textContent = this._t('similar.statusEmptyLibraryDetail', 'Scan a folder first, then start indexing.');
            card.classList.add('is-warning');
            cta.hidden = true;
        } else if (running) {
            badge.textContent = this._t('similar.statusIndexing', 'Indexing is running');
            const indexingDetail = this._t('similar.statusIndexingDetail',
                'You can search already; results only cover the {embedded} images indexed so far.', { embedded });
            detail.textContent = skipped || failed || unreadable
                ? `${indexingDetail} ${issueBreakdown}`
                : indexingDetail;
            card.classList.add('is-warning');
            cta.disabled = true;
            cta.textContent = this._t('similar.indexingNow', 'Indexing...');
        } else if (embedded === 0) {
            badge.textContent = this._t('similar.statusNeedsIndex', 'Similarity search needs indexing first');
            detail.textContent = this._t(
                'similar.statusNeedsIndexDetail',
                'Start indexing to build the local similarity index before searching or finding duplicates.'
            );
            card.classList.add('is-warning');
        } else if (pending > 0) {
            badge.textContent = this._t('similar.statusPartial', 'Similarity index is only partially built');
            detail.textContent = this._t(
                'similar.statusPartialDetail',
                '{embedded} embedded, {pending} still pending. Search only covers indexed images until you finish indexing.',
                { embedded, pending }
            );
            card.classList.add('is-warning');
            // Single-CTA rule: in the partial state the embed-row primary
            // button ("Continue Indexing") is already visible and runs the
            // exact same startEmbedding() — showing a second button here
            // read as two different actions. The card stays informational;
            // its own CTA is reserved for the prepare phase (zero indexed).
            cta.hidden = true;
        } else {
            badge.textContent = this._t('similar.statusReady', 'Similarity index is ready');
            detail.textContent = this._t('similar.statusReadyDetail', 'Search and duplicate scan are ready to use.');
            card.classList.add('is-synced');
            cta.hidden = true;
        }

        // A "not ready" message is taken back once it is no longer true: it
        // stayed on screen over a complete index (written while the numbers
        // were still loading).
        if (this.searchResults.length === 0 && !this.currentSearchMode) {
            if (!findsByLooking && !modelReady && embedded > 0) {
                this.renderSearchMessage(this._t('similar.searchEmptyByLooking', 'Enter an image ID, or right-click a picture in the Gallery and choose "Find Similar".'));
                this._searchBlockedShown = true;
            } else if (!findsByLooking && !modelReady) {
                this.renderSearchMessage(setupNeedsDetail);
                this._searchBlockedShown = true;
            } else if (!findsByLooking && embedded === 0) {
                this.renderSearchMessage(this._t('similar.searchBlockedNeedsIndex', 'Similarity search is waiting for indexing. Start indexing first.'));
                this._searchBlockedShown = true;
            } else if (this._searchBlockedShown) {
                this.renderSearchMessage(this._t('similar.searchEmpty', 'Type a few words, enter an image ID, or drop a picture to find similar ones.'), 'similar.searchEmpty');
                this._searchBlockedShown = false;
            }
        }

        if (this.duplicateResults.length === 0) {
            if (!modelReady && embedded < 2) {
                this.renderDuplicateMessage(setupNeedsDetail);
                this._duplicateBlockedShown = true;
            } else if (embedded < 2) {
                this.renderDuplicateMessage(this._t('similar.duplicatesBlockedNeedsIndex', 'Duplicate search is waiting for more indexed images.'));
                this._duplicateBlockedShown = true;
            } else if (this._duplicateBlockedShown) {
                this.renderDuplicateMessage(this._t('similar.duplicatesEmpty', 'Click "Find Duplicates" to scan for duplicate images.'), 'similar.duplicatesEmpty');
                this._duplicateBlockedShown = false;
            }
        }

        // Stats usually land after the embed button's first render, so re-derive
        // its idle label here ("Continue Indexing" once a partial index exists).
        // Running-state labels are owned by the embedding flow — don't stomp them.
        if (!running && typeof this.syncEmbedButtonLabel === 'function') {
            this.syncEmbedButtonLabel(false);
        }

        this.refreshContentVisibility();
    },

    updateActionAvailability() {
        const { embedded } = this.getEmbeddingStats();
        const modelReady = this.modelStatus ? this.modelStatus.available !== false : true;
        const indexRunning = this.isSimilarityIndexRunning();
        // Indexing more images does not stop the ones already indexed from
        // being searched; the status card says the results are partial.
        const findsByLooking = this._findsByLooking();
        const disableSearchActions = (embedded === 0 || !modelReady) && !findsByLooking;
        // Both compare what the index holds: the model is only for a picture or words it has not seen.
        const disableDuplicateActions = embedded < 2;
        const disableById = embedded === 0 && !findsByLooking;
        const searchInput = document.getElementById('similar-search-id');
        const btnSearch = document.getElementById('btn-similar-search');
        const btnUpload = document.getElementById('btn-similar-upload');
        const btnDuplicates = document.getElementById('btn-similar-duplicates');
        const uploadInput = document.getElementById('similar-upload-input');
        const uploadDropzone = document.getElementById('similar-upload-dropzone');

        // Building the index can start while CLIP is missing: first use
        // downloads it with a progress overlay. Search stays gated.
        const btnEmbed = document.getElementById('btn-similar-embed');
        if (btnEmbed) btnEmbed.disabled = indexRunning;

        if (searchInput) searchInput.disabled = disableById;
        if (btnSearch) btnSearch.disabled = disableById;
        const semanticInput = document.getElementById('similar-search-text');
        const btnSemantic = document.getElementById('btn-similar-search-text');
        if (semanticInput) semanticInput.disabled = disableSearchActions;
        if (btnSemantic) btnSemantic.disabled = disableSearchActions;
        if (btnUpload) btnUpload.disabled = disableSearchActions;
        if (btnDuplicates) btnDuplicates.disabled = disableDuplicateActions;
        if (uploadInput) uploadInput.disabled = disableSearchActions;
        if (uploadDropzone) {
            uploadDropzone.classList.toggle('disabled', disableSearchActions);
            uploadDropzone.setAttribute('aria-disabled', String(disableSearchActions));
        }
        this.refreshContentVisibility();
    },

    showFirstUseGuide() {
        this.refreshFirstUseCard();
    },

    async loadModelStatus() {
        const banner = document.getElementById('similar-model-health');
        if (!banner) return;

        try {
            const result = await window.App.API.get('/api/similarity/model-status');
            this.modelStatus = result;
            this.hasModelCheckFailed = false;

            const classes = ['model-health-banner', 'is-visible'];
            if (!result.available) {
                classes.push('model-health-banner-warning');
            }

            banner.className = classes.join(' ');
            const title = result.available
                ? this._t('similar.setupReadyTitle', 'Similarity setup is ready')
                // The card above already says CLIP downloads with the first index;
                // this banner is the other way: install it ahead of time.
                : this._t('similar.setupInstallFirstTitle', 'Prefer to install CLIP first?');
            // When CLIP is missing, the status card above already says the size
            // and where to install it; do not repeat the sentence here.
            const description = result.available
                ? this._t('similar.setupReadyDetail', 'Build the index below to start searching; rebuild any time after adding images.')
                : '';
            const detailItems = [];
            if (result.message_key || result.message) {
                // Prefer the backend's message_key so the tech detail is
                // localized; raw message stays as the fallback (QA P3-7a).
                detailItems.push(result.message_key
                    ? this._t(result.message_key, result.message || '')
                    : result.message);
            }
            if (result.model_path) {
                detailItems.push(result.model_path);
            }
            const detailsHtml = detailItems.length
                ? `
                    <details class="model-health-details">
                        <summary class="fold-row">${escapeHtml(this._t('similar.setupDetails', 'Technical details'))}</summary>
                        <ul>${detailItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
                    </details>
                `
                : '';
            // Setup / Download remains available; first-use install now starts
            // from Generate Embeddings, so keep this button secondary.
            const setupBtnHtml = result.available ? '' : `
                <button type="button" class="btn btn-secondary btn-small model-health-setup-btn" data-action="open-model-guidance">
                    <svg class="icon" aria-hidden="true"><use href="#i-settings"/></svg> ${escapeHtml(this._t('models.openSetup', 'Open Model Center'))}
                </button>
            `;
            banner.innerHTML = `
                <div class="model-health-copy">
                    <span class="model-health-title">${escapeHtml(title)}</span>
                    ${description ? `<span>${escapeHtml(description)}</span>` : ''}
                    ${detailsHtml}
                    ${setupBtnHtml}
                </div>
            `;
            this.updateActionAvailability();
            this.refreshWorkflowStatus();
        } catch (e) {
            // Not known is not missing: what the index holds stays usable.
            this.modelStatus = null;
            this.hasModelCheckFailed = true;
            banner.className = 'model-health-banner is-visible model-health-banner-warning';
            banner.innerHTML = `
                <div class="model-health-copy">
                    <span class="model-health-title">${escapeHtml(this._t('similar.statusLoadFailed', 'Similarity setup could not be checked right now.'))}</span>
                    <button type="button" class="btn btn-secondary btn-small model-health-setup-btn model-health-retry">${escapeHtml(this._t('common.retry', 'Retry'))}</button>
                </div>
            `;
            banner.querySelector('.model-health-retry').addEventListener('click', () => this.loadModelStatus());
            this.updateActionAvailability();
            this.refreshWorkflowStatus();
        }
    },

    // ============== Data Loading ==============

    /** The button of the card while the numbers could not be read. */
    readAgain() {
        if (this.hasModelCheckFailed) this.loadModelStatus();
        return this.loadStats();
    },

    async loadStats() {
        const statsEl = document.getElementById('similar-stats');
        if (!statsEl) return;

        const question = window.LibraryWorkspace.ask('similar-stats');
        this.hasStatsFailed = false;
        if (!this.stats) this.refreshWorkflowStatus();
        try {
            const app = window.App;
            if (!app?.API?.get) {
                throw new Error('App API is not ready yet');
            }

            const result = await app.API.get('/api/similarity/stats');
            if (!question.isNews()) return;
            this.stats = result;
            statsEl.innerHTML = `
                <div class="stat-card">
                    <span class="stat-number">${result.total_images || 0}</span>
                    <span class="stat-label">${escapeHtml(this._t('similar.statsTotal', 'Total Images'))}</span>
                </div>
                <div class="stat-card">
                    <span class="stat-number">${result.embedded_count ?? result.embedded_images ?? 0}</span>
                    <span class="stat-label">${escapeHtml(this._t('similar.statsEmbedded', 'Embedded'))}</span>
                </div>
                <div class="stat-card">
                    <span class="stat-number">${result.pending_count ?? result.pending ?? 0}</span>
                    <span class="stat-label">${escapeHtml(this._t('similar.statsPending', 'Pending'))}</span>
                </div>
                <div class="stat-card">
                    <span class="stat-number">${result.unreadable_count || 0}</span>
                    <span class="stat-label">${escapeHtml(this._t('similar.statsUnreadable', 'Unreadable'))}</span>
                </div>
            `;
            this.updateActionAvailability();
            this.refreshWorkflowStatus();
        } catch (e) {
            if (e.message === 'App API is not ready yet') {
                setTimeout(() => this.loadStats(), 100);
                return;
            }
            // Numbers read before are still the best there are.
            if (this.stats || !question.isLast()) return;
            this.hasStatsFailed = true;
            statsEl.innerHTML = `<div class="stat-card"><span class="stat-label">${escapeHtml(this._t('similar.statusLoadFailed', 'Failed to load stats'))}</span></div>`;
            this.updateActionAvailability();
            this.refreshWorkflowStatus();
        }
    },

});
