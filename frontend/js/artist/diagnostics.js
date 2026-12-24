/**
 * artist/diagnostics.js — artist-ident.js decomposition (verbatim Object.assign mixin).
 * Method bodies moved BYTE-IDENTICAL from frontend/js/artist-ident.js
 * pre-cut lines 362-495 (of 1,171): syncSelectionActionState,
 * refreshAvailabilityState and loadDiagnostics (the runtime-health
 * banner + availability gating for the identify buttons). Classic
 * non-strict script: joins the ONE unsealed window.ArtistIdent object
 * declared in artist/core.js, which loads FIRST; artist/boot.js runs
 * the DOMContentLoaded tail LAST.
 */
Object.assign(window.ArtistIdent, {
    syncSelectionActionState() {
        const identifySelectedBtn = document.getElementById('btn-identify-selected');
        if (!identifySelectedBtn) return;

        const hasSelection = this._getExplicitGallerySelectionIds().length > 0;
        const disabled = this.isIdentifying || !hasSelection;

        identifySelectedBtn.disabled = disabled;
        identifySelectedBtn.setAttribute('aria-disabled', String(disabled));

        if (this.isIdentifying) {
            identifySelectedBtn.dataset.dynamicTitle = 'true';
            identifySelectedBtn.title = this.tText(
                'Artist identification is already running',
                '画师识别已经在运行中'
            );
        } else if (!hasSelection) {
            identifySelectedBtn.dataset.dynamicTitle = 'true';
            identifySelectedBtn.title = this.tText(
                'Select images in Gallery first',
                '请先在图库里选中图片'
            );
        } else {
            delete identifySelectedBtn.dataset.dynamicTitle;
            identifySelectedBtn.removeAttribute('title');
        }
    },

    refreshAvailabilityState() {
        const identifyAllBtn = document.getElementById('btn-identify-all');
        const clearDataBtn = document.getElementById('btn-clear-artist-data');
        const controls = document.querySelector('#view-artist .artist-controls');

        controls?.classList.remove('is-disabled');

        if (identifyAllBtn) {
            const disabled = this.isIdentifying;
            identifyAllBtn.disabled = disabled;
            identifyAllBtn.setAttribute('aria-disabled', String(disabled));
            if (!this.isIdentifying) {
                delete identifyAllBtn.dataset.dynamicTitle;
                identifyAllBtn.removeAttribute('title');
            }
        }

        if (clearDataBtn) {
            clearDataBtn.disabled = this.isIdentifying;
            clearDataBtn.setAttribute('aria-disabled', String(this.isIdentifying));
            if (this.isIdentifying) {
                clearDataBtn.dataset.dynamicTitle = 'true';
                clearDataBtn.title = this.tText(
                    'Wait for identification to finish before clearing predictions.',
                    '请等待识别任务结束，再清空预测结果。'
                );
            } else if (clearDataBtn.dataset.dynamicTitle === 'true') {
                delete clearDataBtn.dataset.dynamicTitle;
                clearDataBtn.removeAttribute('title');
            }
        }

        this.syncSelectionActionState();
    },

    async loadDiagnostics() {
        const banner = document.getElementById('artist-model-health');
        if (!banner) return;

        try {
            const result = await window.App.API.get('/api/artists/diagnostics');
            this.diagnostics = result;

            const classes = ['model-health-banner', 'is-visible'];
            if (!result.available) {
                classes.push('model-health-banner-warning');
            }

            // With results in the library the card says so: it kept inviting a
            // first run ("you can start identification now") after one was done.
            const identified = Number(this.stats?.identified_images || 0);
            const title = result.available
                ? this.tText('Style Finder is ready', '画风识别已就绪')
                : this.tText('Style Finder is not prepared', '画师识别尚未准备');
            const summary = result.available
                ? (identified > 0
                    ? this.tText(
                        `${identified.toLocaleString()} pictures of this library are identified. Pick an artist below to see the pictures; run Identify all again after importing new ones.`,
                        `这个图库已经识别过 ${identified.toLocaleString()} 张图。点下面的画师看对应的图片；导入新图后再点一次「识别全部」。`
                    )
                    : this.tText(
                        'You can start identification now, then review the strongest matches in the center panel.',
                        '现在可以开始识别，然后在中间结果区查看最强匹配。'
                    ))
                : this.tText(
                    'Click Identify to download it (~2.8 GB, with progress), or prepare it in Model Center first.',
                    '点「识别」会下载它（约 2.8 GB，显示进度），也可以先到模型中心准备。'
                );
            const detailItems = [];
            if (result.message) detailItems.push(this.localizeDiagnosticsMessage(result.message));
            if (result.missing_dependencies?.length) {
                detailItems.push(window.I18n.joinLabel(this.tText('Missing dependencies', '缺少依赖'), result.missing_dependencies.join(', ')));
            }
            if (result.runtime_note) detailItems.push(this.localizeDiagnosticsMessage(result.runtime_note));
            if (result.runtime_path) detailItems.push(window.I18n.joinLabel(this.tText('Runtime path', '运行时路径'), result.runtime_path));
            if (result.checkpoint_path) detailItems.push(window.I18n.joinLabel(this.tText('Checkpoint path', '检查点路径'), result.checkpoint_path));
            banner.className = classes.join(' ');
            // ENTRY-06: shared "needs setup -> open Model Manager" affordance,
            // reusing the global data-action="open-model-guidance" handler.
            const setupBtnHtml = result.available ? '' : `
                <button type="button" class="btn btn-secondary btn-small model-health-setup-btn" data-action="open-model-guidance">
                    <svg class="icon" aria-hidden="true"><use href="#i-settings"/></svg> ${this._escapeHtml(this.tText('Open Model Center', '打开模型中心'))}
                </button>
            `;
            banner.innerHTML = `
                <div class="model-health-copy">
                    <span class="model-health-title">${this._escapeHtml(title)}</span>
                    <span>${this._escapeHtml(summary)}</span>
                    ${detailItems.length ? `
                        <details class="model-health-details">
                            <summary class="fold-row">${this._escapeHtml(this.tText('Technical details', '技术细节'))}</summary>
                            <ul>${detailItems.map((item) => `<li>${this._escapeHtml(item)}</li>`).join('')}</ul>
                        </details>
                    ` : ''}
                    ${setupBtnHtml}
                </div>
            `;
            this.refreshAvailabilityState();
        } catch (e) {
            banner.className = 'model-health-banner is-visible model-health-banner-warning';
            banner.innerHTML = `
                <div class="model-health-copy">
                    <span class="model-health-title">${this._escapeHtml(this.tText('Style Finder is not prepared', '画师识别尚未准备'))}</span>
                    <span>${this._escapeHtml(this.tText('Artist runtime status could not be loaded.', '画师识别运行状态无法加载。'))}</span>
                    <button type="button" class="btn btn-secondary btn-small model-health-setup-btn" data-action="open-model-guidance">
                        <svg class="icon" aria-hidden="true"><use href="#i-settings"/></svg> ${this._escapeHtml(this.tText('Open Model Center', '打开模型中心'))}
                    </button>
                </div>
            `;
            this.diagnostics = { available: false };
            this.refreshAvailabilityState();
        }
    },

});
