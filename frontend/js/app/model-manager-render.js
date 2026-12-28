/**
 * Model Manager status and preparation card rendering.
 * Classic script sharing the app global lexical environment.
 */
const _MODEL_EXTERNAL_MESSAGE = /^models\.external\./;

/** What a model's card is called, in the language of the page. */
function modelCardName(model) {
    const name = model.name || model.label || model.id;
    return model.name_key ? appT(model.name_key, name) : name;
}

function _modelFileWentMissing(model) {
    return _MODEL_EXTERNAL_MESSAGE.test(String(model.message_key || ''));
}

/** The backend names the folder kind in English; the page says it in the UI language. */
function _modelMessageParams(model) {
    const params = Object.assign({}, model.message_params || {});
    if (_modelFileWentMissing(model) && params.kind && window.ModelSources) {
        params.source = window.ModelSources.kindLabel(params.kind);
    }
    return params;
}

/** "Source: ComfyUI · I:\...\model.onnx (size matches)" for a card served from a trusted folder. */
function _modelSourceLine(model) {
    const source = model.source;
    if (!source || !window.ModelSources) return '';
    const kind = window.ModelSources.kindLabel(source.kind);
    const variantSources = model.variant_sources && typeof model.variant_sources === 'object'
        ? Object.keys(model.variant_sources)
        : [];
    const network = source.is_network ? ` · ${appT('models.sourceNetwork', 'network drive')}` : '';
    const text = variantSources.length > 1
        ? appT('models.sourceLineVariants', 'Source: {kind} · {names}', { kind, names: variantSources.join(', ') })
        : appT('models.sourceLine', 'Source: {kind} · {path} ({verify})', {
            kind,
            path: window.ModelSources.shortPath(source.path),
            verify: window.ModelSources.verifyLabel(source.verify),
        });
    return `<div class="model-card-hint model-card-source" title="${escapeHtml(source.path)}">${escapeHtml(text + network)}</div>`;
}

function renderModelManager(models = []) {
    const summaryEl = $('#model-manager-summary');
    const gridEl = $('#model-manager-grid');
    if (!summaryEl || !gridEl) return;

    const readyCount = models.filter(model => model.status === 'ready').length;
    const missingCount = models.filter(model => model.status === 'missing').length;

    summaryEl.innerHTML = `
        <div class="model-manager-stat">
            <strong>${readyCount}</strong>
            <span>${escapeHtml(appT('models.ready', 'Ready now'))}</span>
        </div>
        <div class="model-manager-stat">
            <strong>${missingCount}</strong>
            <span>${escapeHtml(appT('models.missing', 'Need attention'))}</span>
        </div>
        <div class="model-manager-stat">
            <strong>${models.length}</strong>
            <span>${escapeHtml(appT('models.total', 'Tracked runtimes'))}</span>
        </div>
    `;

    renderFeatureAvailabilityNotice();

    API.getMirror().then((mirrorData) => {
        const current = mirrorData?.mirror || 'auto';
        // Labels are i18n-driven so the dropdown is not English-only in the
        // zh-CN UI. The ModelScope label is deliberately honest: only the
        // Artist/Kaloscope and SAM3 downloaders actually reach modelscope.cn;
        // every other model (WD14, ToriiGate, OppaiOracle, CLIP, Aesthetic)
        // is HuggingFace-only and uses hf-mirror under this setting.
        const labels = {
            auto: appT('models.mirror.auto', 'Auto (HuggingFace, hf-mirror as fallback)'),
            'hf-mirror': appT('models.mirror.hfMirror', 'hf-mirror.com (HF mirror)'),
            modelscope: appT('models.mirror.modelscope', 'ModelScope (Artist & SAM3 only; others use hf-mirror)'),
        };
        let mirrorRow = document.getElementById('model-mirror-row');
        if (!mirrorRow) {
            mirrorRow = document.createElement('div');
            mirrorRow.id = 'model-mirror-row';
            mirrorRow.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:10px 14px;margin-bottom:12px;background:rgba(255,255,255,0.03);border:1px solid var(--border-subtle);border-radius:12px;';
            // Download source, then the folders models may be read from (both inside the
            // folded download settings), then the cards.
            const anchor = document.getElementById('model-sources-section');
            (anchor ? anchor.parentElement : gridEl.parentElement).insertBefore(mirrorRow, anchor || gridEl);
        }
        const opts = (mirrorData?.options || ['auto', 'hf-mirror', 'modelscope']).map(
            o => `<option value="${escapeHtml(o)}"${o === current ? ' selected' : ''}>${escapeHtml(labels[o] || o)}</option>`
        ).join('');
        const mirrorHint = appT(
            'models.mirror.hint',
            'ModelScope (modelscope.cn) is only used for Artist / Kaloscope and SAM 3. Other models always download from HuggingFace or its hf-mirror.'
        );
        mirrorRow.innerHTML = `
            <label style="font-size:13px;font-weight:600;color:var(--text-secondary);white-space:nowrap;">${escapeHtml(appT('models.mirrorLabel', 'Download Source'))}</label>
            <select class="input-field" id="model-mirror-select" style="flex:1;min-width:220px;font-size:12px;padding:6px 8px;">${opts}</select>
            <div style="flex-basis:100%;font-size:11px;line-height:1.5;color:var(--text-tertiary,#989898);">${escapeHtml(mirrorHint)}</div>
        `;
        window.ModelNetworkSettings?.set('mirror', { value: current });
        document.getElementById('model-mirror-select')?.addEventListener('change', async (e) => {
            try {
                await API.setMirror(e.target.value);
                window.ModelNetworkSettings?.set('mirror', { value: e.target.value });
                showToast(I18n.format(appT('models.mirrorSaved', 'Download source saved: {mirror}'), { mirror: labels[e.target.value] || e.target.value }), 'success');
            } catch (err) {
                showToast(formatUserError(err, 'Failed to save'), 'error');
            }
        });
    }).catch(() => {});

    const renderModelCard = (model) => {
        const safeId = escapeHtml(model.id);
        const status = model.status || (model.available ? 'ready' : 'missing');
        const statusClass = status === 'ready'
            ? 'is-ready'
            : (status === 'needs_restart' ? 'is-needs-restart' : 'is-missing');
        const statusLabel = status === 'ready'
            ? appT('models.readyBadge', 'Ready')
            : (status === 'needs_restart'
                ? appT('models.restartRequiredBadge', 'Restart required')
                : appT('models.missingBadge', 'Missing'));
        const sourceOptions = Array.isArray(model.sources) ? model.sources.map((source) => `
            <option value="${escapeHtml(source)}">${escapeHtml(source === 'auto' ? appT('models.sourceAuto', 'Automatic') : source)}</option>
        `).join('') : '';
        // Pre-select the backend-recommended default variant (this computer's tagger)
        // so the card's Prepare downloads the recommended model, not whichever
        // variant happens to be first in the list (eva02-large is heavy/opt-in).
        const defaultVariant = model.default_variant || '';
        const variantOptions = Array.isArray(model.variants) ? model.variants.map((variant) => `
            <option value="${escapeHtml(variant)}"${variant === defaultVariant ? ' selected' : ''}>${escapeHtml(variant)}</option>
        `).join('') : '';
        // Full paths wrapped to three lines on every card and pushed the card's
        // action below the fold; they are rarely needed, so they fold away.
        const locationLines = [
            model.path ? [appT('models.path', 'Current path'), model.path] : null,
            model.runtime_path ? [appT('models.runtimePath', 'Runtime files'), model.runtime_path] : null,
        ].filter(Boolean);
        const locationBlock = locationLines.length ? `
                <details class="model-card-location">
                    <summary class="fold-row" title="${escapeHtml(locationLines.map(([, value]) => value).join('\n'))}">${escapeHtml(appT('models.location', 'File location'))}</summary>
                    ${locationLines.map(([label, value]) => `<div class="model-card-path">${escapeHtml(window.I18n.labelColon(label))}<code>${escapeHtml(value)}</code></div>`).join('')}
                </details>
            ` : '';
        // MS1c: a model used from a trusted folder (ComfyUI, an HF cache) says so;
        // the full path sits in the location fold above.
        const sourceLine = _modelSourceLine(model);
        const installedVariants = Array.isArray(model.installed_variants) && model.installed_variants.length
            ? `<div class="model-card-hint">${escapeHtml(window.I18n.joinLabel(appT('models.installedVariants', 'Installed variants'), model.installed_variants.join(', ')))}</div>`
            : '';
        const externalLinks = Array.isArray(model.external_links) ? model.external_links.map((link) => {
            // Defense in depth: only allow http(s) URLs in the model registry. Block javascript:, data:,
            // file:, vbscript: and other surprising schemes even though the registry is backend-controlled.
            const rawUrl = String(link.url || '');
            const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '#';
            return `
            <a class="btn btn-ghost btn-small" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || appT('models.openSource', 'Open source'))}</a>
        `;
        }).join('') : '';

        return `
            <article class="model-card ${statusClass}${model.recommended ? ' is-recommended' : ''}" data-model-id="${safeId}">
                <div class="model-card-header">
                    <div>
                        <div class="model-card-group">${escapeHtml(model.group_key ? appT(model.group_key, model.group || appT('models.groupFallback', 'Feature')) : (model.group || appT('models.groupFallback', 'Feature')))}${model.recommended ? ` <span class="model-card-badge" title="${escapeHtml(appT('models.recommendedTooltip', 'Included in “Download all recommended models”'))}">${escapeHtml(appT('models.recommended', 'Recommended'))}</span>` : ''}</div>
                        <div class="model-card-title">${escapeHtml(modelCardName(model))}</div>
                    </div>
                    <span class="model-card-status ${statusClass}">${escapeHtml(statusLabel)}</span>
                </div>
                <div class="model-card-message">${escapeHtml(model.message_key ? appT(model.message_key, model.message || '', _modelMessageParams(model)) : (model.message || ''))}</div>
                ${sourceLine}
                ${locationBlock}
                ${installedVariants}
                ${sourceOptions ? `
                    <label class="model-card-hint">
                        ${escapeHtml(appT('models.source', 'Source'))}
                        <select class="input-field model-source-select" data-model-id="${safeId}">${sourceOptions}</select>
                    </label>
                ` : ''}
                ${variantOptions ? `
                    <label class="model-card-hint">
                        ${escapeHtml(appT('models.variant', 'Variant'))}
                        <select class="input-field model-variant-select" data-model-id="${safeId}">${variantOptions}</select>
                    </label>
                ` : ''}
                ${Array.isArray(model.setup_steps) && model.setup_steps.length && status !== 'ready' ? `
                    <details class="model-card-setup-steps">
                        <summary class="fold-row">${escapeHtml(appT('models.setupSteps', 'Manual setup steps'))}</summary>
                        <div class="model-card-hint">${model.setup_steps.map((s, i) => `<div>${i + 1}. <code>${escapeHtml(s)}</code></div>`).join('')}</div>
                    </details>
                ` : ''}
                <div class="model-card-actions">
                    ${status === 'needs_restart'
                        ? `<button class="btn btn-primary btn-restart-model" data-model-id="${safeId}" data-model-name="${escapeHtml(modelCardName(model))}">${escapeHtml(appT('models.restartNowAndContinue', 'Restart now and continue'))}</button>`
                        : (model.download_supported ? `<button class="btn btn-primary btn-prepare-model" data-model-id="${safeId}">${escapeHtml(status === 'ready' ? appT('models.repair', 'Recheck / Repair') : (_modelFileWentMissing(model) ? appT('models.downloadToProgramFolder', 'Download to the program folder') : appT('models.prepare', 'Prepare / Download')))}</button>` : '')}
                    ${!model.download_supported && status !== 'ready' ? `<span class="model-card-hint">${escapeHtml(appT('models.noAutoDownload', 'Can\'t download automatically. Follow the manual steps above'))}</span>` : ''}
                    ${externalLinks}
                </div>
            </article>
        `;
    };

    // MODELS-07: essentials-first. Recommended models render in a leading
    // "Essentials" section; optional/advanced ones (ToriiGate, OppaiOracle,
    // Wenaka Privacy YOLO) drop into an "Additional" section so a new user is
    // not faced with a flat, undifferentiated wall of model cards.
    const sectionHeading = (key, fallback) =>
        `<div class="model-manager-section" role="presentation">${escapeHtml(appT(key, fallback))}</div>`;
    const recommendedModels = models.filter((model) => model.recommended);
    const optionalModels = models.filter((model) => !model.recommended);
    gridEl.innerHTML = [
        recommendedModels.length
            ? sectionHeading('models.essentials', 'Essentials · recommended for everyone') + recommendedModels.map(renderModelCard).join('')
            : '',
        optionalModels.length
            ? sectionHeading('models.optionalSection', 'Additional & advanced models') + optionalModels.map(renderModelCard).join('')
            : '',
    ].join('');

    // A card waiting on a restart has one useful action left; after the
    // restart the resume queue re-runs this model's setup (weights etc.).
    gridEl.querySelectorAll('.btn-restart-model').forEach((button) => {
        button.addEventListener('click', () => {
            button.disabled = true;
            requestAppRestartAndContinue({
                reason: 'model_dependency_install',
                items: [{ id: button.dataset.modelId, name: button.dataset.modelName }],
            }).then((result) => {
                if (result?.status !== 'scheduled') button.disabled = false;
            });
        });
    });

    wireModelCardSetups(gridEl);
}
