/**
 * autosep/summary-chips.js - the conditions of "By rule": what each one says, its x, and the way to change it.
 *
 * Eight rows are always there; every other condition that is on gets a row
 * over them (modules/utils/filter-others.js), so nothing limits a move unseen.
 * The data-i18n of a value goes when it is written: a later applyToDOM would
 * put "All" back. Classic script: loads after autosep/state-constants.js (base).
 */
const _AUTOSEP_ROW_FILTERS = {
    generators: ['generators', 'excludeGenerators'],
    ratings: ['ratings', 'excludeRatings'],
    tags: ['tags', 'excludeTags'],
    checkpoints: ['checkpoints', 'excludeCheckpoints'],
    loras: ['loras', 'excludeLoras'],
    prompts: ['prompts'],
    search: ['search'],
    dimensions: ['minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'aspectRatio'],
};

function _clearAutoSepFilters(fields) {
    setAutoSepFilters(window.FilterOthers.dropped(getAutoSepFilters(), fields));
    markAutoSepScopeCustomized();
    updateAutoSepSummary();
    renderAutoSepConfigControls();
    clearTimeout(_autosepPreviewTimer);
    _autosepPreviewTimer = setTimeout(() => {
        invalidateAutoSepPreview();
    }, 350);
}

/** The x at the end of a row that is on. */
function _autoSepClearButton(label, fields) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'autosep-chip-btn autosep-filter-chip-clear';
    button.title = `${window.I18n.t('searchPreview.remove')} ${label}`;
    button.setAttribute('aria-label', button.title);
    button.textContent = '\u00d7';
    button.addEventListener('click', (event) => { event.stopPropagation(); _clearAutoSepFilters(fields); });
    return button;
}

function _openAutoSepFilterModalForField(focusField) {
    if (!window.App || !window.App.openFilterModal) return;
    window.App.openFilterModal({
        mode: 'auto-separate',
        titleText: tKey('autosep.filterTitle', 'Auto-Separate Filters', '自动分类筛选'),
        applyButtonText: tKey('autosep.applyFilters', 'Apply to Auto-Separate', '应用到自动分类'),
        resetButtonText: tKey('autosep.resetFilters', 'Reset Auto-Separate Filters', '重置自动分类筛选'),
        filterState: getAutoSepFilters(),
        focusField: focusField || null,
        onApply: (f) => {
            setAutoSepFilters(f);
            markAutoSepScopeCustomized();
            updateAutoSepSummary();
            invalidateAutoSepPreview();
            renderAutoSepConfigControls();
        },
        onReset: (f) => {
            setAutoSepFilters(f);
            markAutoSepScopeCustomized();
            updateAutoSepSummary();
            invalidateAutoSepPreview();
            renderAutoSepConfigControls();
        },
    });
}

function _applyAutoSepChip(el, field, active) {
    const parent = el.closest('.summary-item');
    if (!parent) return;

    // Remove old chip wrappers if any
    parent.querySelectorAll('.autosep-chip-btn').forEach(b => b.remove());

    if (active) {
        parent.classList.add('autosep-filter-chip-active');
        parent.classList.remove('autosep-filter-chip-add');
        parent.appendChild(_autoSepClearButton(parent.querySelector('strong')?.textContent.replace(/[:\uFF1A]\s*$/, '') || '', _AUTOSEP_ROW_FILTERS[field]));
        // Click label/value to open modal (focus that field)
        parent.style.cursor = 'pointer';
        parent.onclick = (e) => {
            if (!e.target.closest('.autosep-filter-chip-clear')) _openAutoSepFilterModalForField(field);
        };
    } else {
        parent.classList.remove('autosep-filter-chip-active');
        parent.classList.add('autosep-filter-chip-add');
        // Add '+' button
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'autosep-chip-btn autosep-filter-chip-add-icon';
        addBtn.title = (window.I18n?.t?.('autosep.addFilter') !== 'autosep.addFilter' && window.I18n?.t?.('autosep.addFilter')) || 'Add filter';
        addBtn.textContent = '+';
        addBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            _openAutoSepFilterModalForField(field);
        });
        parent.appendChild(addBtn);
        parent.style.cursor = '';
        parent.onclick = null;
    }
}

/** The conditions without a row of their own, over the eight. */
function _drawAutoSepOthers(filters) {
    const host = document.getElementById('autosep-filter-summary');
    if (!host) return;
    host.querySelectorAll('.is-other').forEach((row) => row.remove());
    host.prepend(...window.FilterOthers.parts(filters).map(({ fields, label, says }) => {
        const row = document.createElement('span');
        const name = document.createElement('strong');
        const value = document.createElement('span');
        row.className = 'summary-item is-other autosep-filter-chip-active';
        name.textContent = window.I18n.labelColon(label);
        value.textContent = says;
        value.title = says;
        row.append(name, ' ', value, _autoSepClearButton(says, fields));
        return row;
    }));
}

function updateAutoSepSummary() {
    const { $ } = window.App;
    const filters = getAutoSepFilters();
    if (!filters) return;

    const summary = window.formatFilterSummary(filters);
    const plain = window.formatFilterSummary(window.FilterStore.createDefaultFilterState());

    const fields = [
        { id: '#autosep-summary-generators', key: 'generators', field: 'generators' },
        { id: '#autosep-summary-tags', key: 'tags', field: 'tags' },
        { id: '#autosep-summary-ratings', key: 'ratings', field: 'ratings' },
        { id: '#autosep-summary-checkpoints', key: 'checkpoints', field: 'checkpoints' },
        { id: '#autosep-summary-loras', key: 'loras', field: 'loras' },
        { id: '#autosep-summary-prompts', key: 'prompts', field: 'prompts' },
        { id: '#autosep-summary-search', key: 'search', field: 'search' },
        { id: '#autosep-summary-dimensions', key: 'dimensions', field: 'dimensions' },
    ];

    for (const { id, key, field } of fields) {
        const el = $(id);
        if (!el) continue;
        // Strip the data-i18n default so a later I18n.applyToDOM (languageChanged)
        // cannot reset this JS-owned scope value back to "All"/"None". The value
        // is already localized by formatFilterSummary. Matches the gallery
        // sidebar / manual-sort summary writers.
        el.removeAttribute('data-i18n');
        el.textContent = summary[key];
        _applyAutoSepChip(el, field, summary[key] !== plain[key]);
    }
    _drawAutoSepOthers(filters);

    updateAutoSepScopeStatus();
}

// Export for use by app.js filter modal
window.updateAutoSepSummary = updateAutoSepSummary;
