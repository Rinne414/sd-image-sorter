/**
 * similar/search.js — similar.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/similar.js pre-cut
 * lines 348-353 + 360-367 + 763-1028 (of 1,517): beginSearchRequest,
 * renderSearchMessage, searchByImage (the '// ===== Search by Image ====='
 * section comment travels with it), _renderSearchStateNode, searchByText,
 * searchByUpload, setUploadDropzoneActive, handleUploadInputChange,
 * handleUploadDrop. beginSearchRequest and duplicates.js's
 * beginDuplicateRequest deliberately advance the SAME this.requestSequence
 * counter (one shared token space — a text search must supersede an
 * in-flight image search; pins 4 + 6 guard this). Classic non-strict
 * script: joins the ONE unsealed window.SimilarImages object declared in
 * similar/core.js, which loads FIRST; boot.js publishes initSimilar LAST.
 */
Object.assign(window.SimilarImages, {
    beginSearchRequest() {
        document.getElementById('similar-looking-note')?.remove();
        this.requestSequence += 1;
        this.activeSearchToken = this.requestSequence;
        return this.activeSearchToken;
    },

    /** key: a text that says the same as long as it stands there follows a change of language by itself. */
    renderSearchMessage(message, key = '') {
        const container = document.getElementById('similar-results');
        const loadMoreBtn = document.getElementById('btn-similar-load-more');
        if (!container) return;
        container.innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
        if (key) container.firstElementChild.dataset.i18n = key;
        if (loadMoreBtn) loadMoreBtn.style.display = 'none';
    },

    // ============== Search by Image ==============

    async searchByImage(imageId, { append = false } = {}) {
        const { showToast, API } = window.App;
        this.currentSearchId = imageId;

        const resultsContainer = document.getElementById('similar-results');
        if (!resultsContainer) return;

        if (this.isCheckingEmbeddingStatus) {
            await this.waitForEmbeddingStatusReady();
        }

        const requestToken = this.beginSearchRequest();
        document.getElementById('similar-language-note')?.remove();
        this.searchEmptyMessage = this._t(
            'similar.searchEmptyById',
            'No similar images found for this image at the current threshold.'
        );
        if (!append) {
            this.currentSearchOffset = 0;
            this.searchResults = [];
            this.searchHasMore = false;
            this.totalSearchCount = 0;
            resultsContainer.innerHTML = '<div class="spinner"></div>';
        }

        try {
            const thresholdEl = document.getElementById('similar-search-threshold');
            const threshold = thresholdEl ? parseFloat(thresholdEl.value) : 0.5;
            this.currentSearchId = imageId;
            this.currentSearchMode = 'id';
            this.currentSearchThreshold = threshold;
            const requestOffset = append ? this.currentSearchOffset : 0;
            const result = await API.get(
                `/api/similarity/search/${imageId}?limit=${this.searchPageSize}&offset=${requestOffset}&threshold=${threshold}${this.getScopeQuery()}`
            );
            if (requestToken !== this.activeSearchToken) return;
            const pageResults = Array.isArray(result.results) ? result.results : [];
            this.searchResults = append ? [...this.searchResults, ...pageResults] : pageResults;
            this.lastSearchCount = pageResults.length;
            this.currentSearchOffset = requestOffset + pageResults.length;
            this.searchHasMore = Boolean(result.has_more);
            this.totalSearchCount = Number(result.total || this.searchResults.length);
            this.renderSearchResults();
            this._renderStillLooking(Number(result.waiting) || 0);
        } catch (e) {
            if (requestToken !== this.activeSearchToken) return;
            const raw = String(e?.message || this._t('similar.searchFailed', 'Similarity search failed'));
            const isMissing = raw.includes('has no embedding yet');
            const message = isMissing
                ? this._t('similar.notIndexedYet', 'This picture is not in the similarity index yet. Press "Build Similarity Index" above, then search again.')
                : raw;
            if (isMissing || raw.includes('was not found')) {
                this.searchResults = [];
                this.searchEmptyMessage = message;
                this.renderSearchResults();
                showToast(message, 'warning');
                return;
            }
            resultsContainer.innerHTML = `<div class="empty-state">${escapeHtml(this._t('similar.searchFailedMessage', 'Search failed: {message}', { message }))}</div>`;
            showToast(this._t('similar.searchFailed', 'Similarity search failed'), 'error');
        }
    },

    /** Pictures the model has not looked at yet cannot be among the results: say how many. */
    _renderStillLooking(waiting) {
        document.getElementById('similar-looking-note')?.remove();
        const results = document.getElementById('similar-results');
        if (!results || !waiting) return;
        const note = document.createElement('p');
        note.id = 'similar-looking-note';
        note.className = 'similar-language-note';
        note.setAttribute('role', 'status');
        note.textContent = this._t('similar.stillLooking', '{n} pictures have not been looked at yet and can be missing here. The program goes on in the background; search again later.', { n: waiting });
        results.before(note);
    },

    // A description in Chinese (or another non-Latin script) read by the
    // English text model gives results that are not about it. Say so above
    // the results and offer the multilingual model, then search again.
    _renderLanguageNote(result, query) {
        const results = document.getElementById('similar-results');
        if (!results) return;
        let note = document.getElementById('similar-language-note');
        if (!result?.needs_multilingual) {
            note?.remove();
            return;
        }
        if (!note) {
            note = document.createElement('div');
            note.id = 'similar-language-note';
            note.className = 'similar-language-note';
            note.setAttribute('role', 'status');
            results.before(note);
        }
        const megabytes = Number(result.multilingual_download_mb || 0);
        const text = document.createElement('span');
        text.textContent = this._t(
            'similar.languageNote',
            'The installed text model reads English only, so these results are not about your description. The multilingual model reads Chinese and 50+ other languages against the same index.'
        );
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary btn-small';
        button.textContent = this._t('similar.languageNoteDownload', 'Download it (about {size} MB)', { size: megabytes });
        button.addEventListener('click', async () => {
            button.disabled = true;
            const outcome = await window.ensureFeatureModel?.('clip-multilingual', {
                label: this._t('similar.languageModelName', 'Multilingual text search'),
                sizeHint: `${megabytes} MB`,
            });
            button.disabled = false;
            if (outcome?.ok) this.searchByText(query);
        });
        note.replaceChildren(text, button);
    },

    _renderSearchStateNode(className, text) {
        const resultsContainer = document.getElementById('similar-results');
        if (!resultsContainer) return;
        resultsContainer.textContent = '';
        const node = document.createElement('div');
        node.className = className;
        if (text) node.textContent = text;
        resultsContainer.appendChild(node);
    },

    async searchByText(query, { append = false } = {}) {
        const { showToast } = window.App;
        const resultsContainer = document.getElementById('similar-results');
        if (!resultsContainer) return;
        const value = String(query || '').trim();
        if (!value) return;

        if (this.isCheckingEmbeddingStatus) {
            await this.waitForEmbeddingStatusReady();
        }
        const requestToken = this.beginSearchRequest();
        this.searchEmptyMessage = this._t(
            'similar.searchEmptyByText',
            'No pictures match this description. Try other words, or check that the search scope above has pictures.'
        );
        if (!append) {
            this.currentSearchOffset = 0;
            this.searchResults = [];
            this.searchHasMore = false;
            this.totalSearchCount = 0;
            this._renderSearchStateNode('spinner', '');
        }

        try {
            // Cross-modal CLIP cosine sits ~0.2-0.35 for matches, so the
            // image-search threshold slider does not apply here — text
            // search is pure top-k ranking (threshold 0).
            this.currentSearchMode = 'text';
            this.currentSearchText = value;
            const requestOffset = append ? this.currentSearchOffset : 0;
            const body = {
                query: value,
                limit: this.searchPageSize,
                offset: requestOffset,
                threshold: 0,
            };
            if (this.collectionId) body.collection_id = this.collectionId;
            body.scope = this.scope === 'current_session' ? 'current_session' : 'library';
            const response = await fetch('/api/similarity/search-text', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(window.apiErrorText(errorData, `API Error: ${response.status}`));
            }
            const result = await response.json();
            if (requestToken !== this.activeSearchToken) return;

            const pageResults = Array.isArray(result.results) ? result.results : [];
            this.searchResults = append ? [...this.searchResults, ...pageResults] : pageResults;
            this.lastSearchCount = pageResults.length;
            this.currentSearchOffset = requestOffset + pageResults.length;
            this.searchHasMore = Boolean(result.has_more);
            this.totalSearchCount = Number(result.total || this.searchResults.length);
            this.renderSearchResults();
            this._renderLanguageNote(result, value);
            this._renderStillLooking(Number(result.waiting) || 0);
        } catch (e) {
            if (requestToken !== this.activeSearchToken) return;
            const message = String(e?.message || this._t('similar.textSearchFailed', 'Search by meaning failed'));
            this._renderSearchStateNode(
                'empty-state',
                this._t('similar.textSearchFailedMessage', 'Search by meaning failed: {message}', { message })
            );
            showToast(this._t('similar.textSearchFailed', 'Search by meaning failed'), 'error');
        }
    },

    async searchByUpload(file, { append = false } = {}) {
        const { showToast, API } = window.App;

        const resultsContainer = document.getElementById('similar-results');
        if (!resultsContainer) return;

        if (this.isCheckingEmbeddingStatus) {
            await this.waitForEmbeddingStatusReady();
        }

        const requestToken = this.beginSearchRequest();
        this.searchEmptyMessage = this._t(
            'similar.searchEmptyByUpload',
            'No similar images found for the uploaded image at the current threshold.'
        );
        if (!append) {
            this.currentSearchOffset = 0;
            this.searchResults = [];
            this.searchHasMore = false;
            this.totalSearchCount = 0;
            resultsContainer.innerHTML = '<div class="spinner"></div>';
        }

        try {
            const formData = new FormData();
            formData.append('file', file);

            const thresholdEl = document.getElementById('similar-search-threshold');
            const searchThreshold = thresholdEl ? parseFloat(thresholdEl.value) : 0.5;
            this.currentSearchMode = 'upload';
            this.currentSearchFile = file;
            this.currentSearchThreshold = searchThreshold;
            const requestOffset = append ? this.currentSearchOffset : 0;
            const response = await fetch(
                `/api/similarity/search-upload?limit=${this.searchPageSize}&offset=${requestOffset}&threshold=${searchThreshold}${this.getScopeQuery()}`,
                {
                method: 'POST',
                body: formData,
                }
            );
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw Object.assign(new Error(window.apiErrorText(errorData, `API Error: ${response.status}`)), { apiData: errorData });
            }
            const result = await response.json();
            if (requestToken !== this.activeSearchToken) return;

            const pageResults = Array.isArray(result.results) ? result.results : [];
            this.searchResults = append ? [...this.searchResults, ...pageResults] : pageResults;
            this.lastSearchCount = pageResults.length;
            this.currentSearchOffset = requestOffset + pageResults.length;
            this.searchHasMore = Boolean(result.has_more);
            this.totalSearchCount = Number(result.total || this.searchResults.length);
            this.renderSearchResults();
        } catch (e) {
            if (requestToken !== this.activeSearchToken) return;
            const message = String(e?.message || this._t('similar.uploadSearchFailed', 'Upload search failed'));
            if (window.serverWords(e).includes('Invalid image file')) {
                this.searchResults = [];
                this.searchEmptyMessage = message;
                this.renderSearchResults();
                showToast(message, 'warning');
                return;
            }
            resultsContainer.innerHTML = `<div class="empty-state">${escapeHtml(this._t('similar.uploadSearchFailedMessage', 'Upload search failed: {message}', { message }))}</div>`;
            showToast(this._t('similar.uploadSearchFailed', 'Upload search failed'), 'error');
        }
    },

    setUploadDropzoneActive(isActive) {
        this.uploadDropzoneActive = Boolean(isActive);
        const dropzone = document.getElementById('similar-upload-dropzone');
        dropzone?.classList.toggle('is-active', this.uploadDropzoneActive);
    },

    handleUploadInputChange(event) {
        const input = event.target;
        const file = input?.files?.[0];
        if (file) {
            this.searchByUpload(file);
        }
        if (input) {
            input.value = '';
        }
    },

    handleUploadDrop(event) {
        event.preventDefault();
        this.setUploadDropzoneActive(false);

        // A picture dragged out of QQ or another chat app is its file location.
        const dropped = window.LocalPicture.take(event.dataTransfer, ([imageFile]) => this.searchByUpload(imageFile));
        if (!dropped.taken) {
            const message = dropped.reason === 'empty'
                ? this._t('similar.dropImageToSearch', 'Drop an image file to search')
                : window.LocalPicture.missingText(dropped.reason);
            window.App.showToast(message, 'warning');
        }
    },

});
