/**
 * Masked-training mask editor (Phase 4).
 *
 * LoRA trainers support masked loss: a grayscale sidecar per image where
 * white = train, black = ignore. This modal edits that mask on a canvas:
 * the stored mask (or a fresh all-white one) renders as a red overlay on
 * the EXCLUDED regions, include/exclude brushes paint white/black, and
 * "auto subject" asks the selected engine (BiRefNet first) for a starting
 * mask. Nothing persists until Save (PUT /api/masks/{id}); painting that is
 * not saved waits in this page when the window closes with Escape.
 *
 * Entry point: the 🎭 button in the Dataset Maker editor pane, shown for
 * gallery images only (local imports have no stored masks). Wired through
 * DM._activeChangedHooks (FE-1 2b registry) — no monkey-patching.
 */
(function () {
    'use strict';

    function t(en, zh) {
        try {
            const lang = window.I18n?.getLang?.() || document.documentElement.lang || '';
            return String(lang).toLowerCase().startsWith('zh') ? zh : en;
        } catch (_) { return en; }
    }

    function selectedAutoMethod() {
        const select = document.getElementById('mask-auto-method');
        const method = String(select?.value || '').trim().toLowerCase();
        if (!Object.hasOwn(AUTO_MASK_ENGINE_SETUP, method)) {
            throw new Error(`Unsupported auto-mask engine: ${method || '(empty)'}`);
        }
        return method;
    }

    // Consecutive failed status polls (400 ms apart) before the auto-mask-all
    // wait gives up with an error instead of polling a dead server forever.
    const AUTO_MASK_MAX_FAILED_POLLS = 25;

    // The picture on the screen is drawn no larger than this; the mask keeps the size of the file.
    const SHOWN_EDGE = 2048;
    // How strongly the part that is left out turns red.
    const TINT = 0.45;
    const HISTORY_BYTES = 200_000_000;
    // Browsers show no larger cursor.
    const LARGEST_CURSOR = 126;

    const maskFormat = () => document.getElementById('dataset-mask-export');
    // Said once for a training set, not after every picture.
    let toldSet = null;

    /** Brings the choice of the export into sight: a mask only goes out in the format of a trainer. */
    function showMaskFormat() {
        window.DatasetMaker?._setPipelineTab?.('export');
        const select = maskFormat();
        for (let at = select.parentElement; at; at = at.parentElement) if (at.tagName === 'DETAILS') at.open = true;
        // The export's part of the page is there with the next picture of the screen.
        window.requestAnimationFrame(() => {
            const field = select.closest('label');
            field.scrollIntoView({ block: 'center' });
            field.querySelector('button, select')?.focus({ preventScroll: true });
        });
    }

    /** Saved; and when the export leaves masks behind, that and the way to change it. */
    function sayMasksSaved(words, type) {
        const set = window.DatasetMaker?._activeProject?.id ?? 0;
        if (maskFormat()?.value !== 'none' || toldSet === set) {
            window.App?.showToast?.(words, type);
            return;
        }
        toldSet = set;
        window.App?.showToast?.(
            words + t('. Exports leave masks out until you choose a mask format.', '。导出时默认不带遮罩，要带上就先选一种格式。'),
            type, { duration: 10000, actionLabel: t('Choose', '去选'), onAction: () => MaskEditor.showFormat() },
        );
    }

    function blankCanvas(width, height) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas;
    }

    function copyOf(canvas) {
        const copy = blankCanvas(canvas.width, canvas.height);
        copy.getContext('2d').drawImage(canvas, 0, 0);
        return copy;
    }

    // First use of an engine sets it up (confirm, download, progress) instead
    // of failing with "model files are missing".
    const AUTO_MASK_ENGINE_SETUP = {
        birefnet: { modelId: 'birefnet', label: 'BiRefNet', sizeHint: '~467 MB', confirmBytes: 467 * 1024 * 1024 },
        rembg: { modelId: 'rembg', label: 'rembg (U2Net)', sizeHint: '~170 MB', confirmBytes: 170 * 1024 * 1024 },
        lucida: { modelId: 'lucida', label: 'Lucida', sizeHint: '~885 MB', confirmBytes: 885 * 1024 * 1024 },
    };

    async function ensureAutoMaskEngine(method) {
        const spec = AUTO_MASK_ENGINE_SETUP[method];
        if (!spec || typeof window.ensureFeatureModel !== 'function') return true;
        const ensured = await window.ensureFeatureModel(spec.modelId, spec);
        return ensured.ok === true;
    }

    function syncLucidaLicense() {
        const license = document.getElementById('mask-lucida-license');
        if (!license) return;
        license.hidden = document.getElementById('mask-auto-method')?.value !== 'lucida';
    }

    const MaskEditor = {
        _hooked: false,
        _imageId: null,
        _opening: null,        // this one time the window is open: a late answer knows whether it still is
        _image: null,          // HTMLImageElement (full-res source)
        _maskCanvas: null,     // offscreen, natural size, grayscale content
        _tool: 'include',
        _brushSize: 40,
        _drawing: false,
        _lastPoint: null,
        _saved: null,          // the mask as it lies on the disk (a step like the others)
        _hasStoredMask: false,
        _undone: [],           // masks for Redo
        _history: [],          // masks before each step, for Undo
        _drafts: new Map(),    // picture id -> painting that is not saved yet

        get dm() { return window.DatasetMaker || null; },

        init() {
            const modal = document.getElementById('mask-editor-modal');
            if (!modal) return;
            document.getElementById('btn-dataset-mask-edit')?.addEventListener('click', () => {
                const id = Number(this.dm?.activeId);
                if (Number.isFinite(id) && id > 0) this.open(id);
            });
            document.getElementById('mask-editor-cancel')?.addEventListener('click', () => this._cancel());
            modal.querySelector('.dataset-modal-backdrop')?.addEventListener('click', () => this._putAside());
            document.addEventListener('keydown', (event) => this._onKey(event), true);
            window.addEventListener('resize', () => this._syncCursor());
            document.getElementById('mask-tool-undo')?.addEventListener('click', () => this._step(this._history, this._undone));
            document.getElementById('mask-tool-redo')?.addEventListener('click', () => this._step(this._undone, this._history));
            document.getElementById('mask-tool-view')?.addEventListener('click', () => this._setActualSize(!this._isActualSize));
            document.getElementById('mask-editor-save')?.addEventListener('click', () => this.save());
            document.getElementById('mask-editor-delete')?.addEventListener('click', () => this.deleteMask());
            document.getElementById('mask-tool-include')?.addEventListener('click', () => this._setTool('include'));
            document.getElementById('mask-tool-exclude')?.addEventListener('click', () => this._setTool('exclude'));
            document.getElementById('mask-tool-invert')?.addEventListener('click', () => this._invert());
            document.getElementById('mask-tool-fill')?.addEventListener('click', () => this._fillWhite());
            document.getElementById('mask-tool-auto')?.addEventListener('click', () => this._autoMask());
            document.getElementById('btn-dataset-mask-auto-all')?.addEventListener('click', () => this._autoMaskAll());
            document.getElementById('mask-auto-method')?.addEventListener('change', syncLucidaLicense);
            syncLucidaLicense();
            const size = document.getElementById('mask-brush-size');
            size?.addEventListener('input', () => {
                this._brushSize = Number(size.value) || 40;
                const label = document.getElementById('mask-brush-size-value');
                if (label) label.textContent = String(this._brushSize);
                this._syncCursor();
            });
            this._bindCanvas();

            // Painting that is saved nowhere goes with the page: the browser and the desktop window ask first.
            window.addEventListener('beforeunload', (event) => {
                if (!this._drafts.size && !this._isChanged()) return;
                event.preventDefault();
                event.returnValue = '';
            });

            window.addEventListener('dataset:changed', () => this._ensureHook());
            // DM's parts load dynamically AFTER this static module, so the
            // hook registry may not exist yet — poll briefly until it does
            // (cleared on success), so the entry works even when state is
            // seeded without a dataset:changed event.
            this._hookPoll = setInterval(() => this._ensureHook(), 500);
            this._ensureHook();
        },

        // ---- DM integration (visibility + has-mask indicator) --------------
        _ensureHook() {
            const dm = this.dm;
            if (this._hooked || !dm || !Array.isArray(dm._activeChangedHooks)) return;
            this._hooked = true;
            if (this._hookPoll) {
                clearInterval(this._hookPoll);
                this._hookPoll = null;
            }
            dm._activeChangedHooks.push((id) => this._refreshEntry(Number(id)));
            // Catch up for an activation that happened before registration.
            if (dm.activeId != null) this._refreshEntry(Number(dm.activeId));
        },

        async _refreshEntry(id) {
            const controls = document.getElementById('dataset-mask-controls');
            if (!controls) return;
            const isGallery = Number.isFinite(id) && id > 0;
            controls.hidden = !isGallery;
            if (!isGallery) return;
            const state = document.getElementById('dataset-mask-state');
            if (!state) return;
            state.textContent = '';
            try {
                const response = await fetch('/api/masks/status', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ image_ids: [id] }),
                });
                if (!response.ok) return;
                const body = await response.json();
                if (Number(this.dm?.activeId) !== id) return; // stale
                const has = !!body.masks?.[String(id)];
                state.textContent = has ? t('mask saved', '已有遮罩') : '';
                state.classList.toggle('has-mask', has);
            } catch (_) { /* indicator only */ }
        },

        // ---- lifecycle ------------------------------------------------------
        async open(imageId) {
            const modal = document.getElementById('mask-editor-modal');
            if (!modal) return;
            this._imageId = imageId;
            this._opening = {};
            this._image = null;
            this._maskCanvas = null;
            this._saved = null;
            this._forgetSteps();
            this._setActualSize(false);
            syncLucidaLicense();
            modal.hidden = false;
            // The brush in use: a focus ring on the other one read as a second choice.
            document.getElementById(`mask-tool-${this._tool}`)?.focus();
            this._status(t('Loading image…', '加载图片中…'));
            let image;
            try {
                image = await this._loadImage(`/api/image-file/${imageId}`);
            } catch (e) {
                if (this._imageId === imageId) {
                    this._status(t('Could not load the image: ', '图片加载失败：') + String(e.message || e));
                }
                return;
            }
            const mask = blankCanvas(image.naturalWidth, image.naturalHeight);
            const ctx = mask.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, mask.width, mask.height);
            let isStored = false;
            try {
                const stored = await this._loadImage(`/api/masks/${imageId}?t=${Date.now()}`);
                ctx.drawImage(stored, 0, 0, mask.width, mask.height);
                isStored = true;
            } catch (_) { /* 404 = no mask yet: stay all-white */ }
            // Closed, or another picture opened, while this one was loading.
            if (this._imageId !== imageId) return;
            this._image = image;
            this._maskCanvas = mask;
            this._saved = mask;
            this._hasStoredMask = isStored;
            const draft = this._drafts.get(imageId);
            if (draft) {
                this._history = [mask];
                this._maskCanvas = draft;
                this._syncSteps();
            }
            const display = document.getElementById('mask-editor-canvas');
            const scale = Math.min(1, SHOWN_EDGE / Math.max(mask.width, mask.height));
            display.width = Math.max(1, Math.round(mask.width * scale));
            display.height = Math.max(1, Math.round(mask.height * scale));
            this._setActualSize(false);
            this._render();
            if (draft) {
                this._status(t('Your last painting is still here. It is not saved yet.', '上次涂的还在，还没有保存。'));
            } else {
                this._status(isStored
                    ? t('Loaded the stored mask. Paint, then Save.', '已加载已存遮罩。可继续涂抹后保存。')
                    : t('No mask yet — everything is trained. Paint exclusions or use Auto subject.',
                        '尚无遮罩 — 整张都会参与训练。可涂抹排除区域，或用「自动主体」起手。'));
            }
        },

        /** Escape or a click beside the window: what is painted waits for the next time this picture is opened. */
        _putAside() {
            if (this._isChanged()) {
                this._drafts.set(this._imageId, this._maskCanvas);
                window.App?.showToast?.(t('Not saved yet. Your painting is kept until the program is closed: open this picture’s mask again to go on.',
                    '还没有保存。关掉程序之前，再打开这张图的遮罩就能接着涂。'), 'info', { duration: 6000 });
                this._hide();
            } else {
                this.close();
            }
        },

        /** Cancel throws the painting away, and says so with a way back. */
        _cancel() {
            const imageId = this._imageId;
            const painting = this._isChanged() ? this._maskCanvas : null;
            this.close();
            if (!painting) return;
            window.App?.showToast?.(t('What you painted was not saved.', '涂过的没有保存。'), 'info', {
                actionLabel: t('Bring it back', '找回来'),
                duration: 8000,
                onAction: () => {
                    this._drafts.set(imageId, painting);
                    this.open(imageId);
                },
            });
        },

        /** Cancel, or after saving: nothing is left over. */
        close() {
            this._drafts.delete(this._imageId);
            this._hide();
        },

        _hide() {
            const modal = document.getElementById('mask-editor-modal');
            if (modal) modal.hidden = true;
            this._imageId = null;
            this._opening = null;
            this._image = null;
            this._maskCanvas = null;
            this._saved = null;
            this._drawing = false;
            this._forgetSteps();
            document.getElementById('btn-dataset-mask-edit')?.focus();
        },

        _onKey(event) {
            const modal = document.getElementById('mask-editor-modal');
            if (!modal || modal.hidden || document.querySelector('.modal.visible')) return;
            const key = event.key.toLowerCase();
            const isCommand = event.ctrlKey || event.metaKey;
            if (key === 'escape') this._putAside();
            else if (isCommand && key === 'z' && !event.shiftKey) this._step(this._history, this._undone);
            else if (isCommand && (key === 'y' || key === 'z')) this._step(this._undone, this._history);
            else if (!isCommand && (key === '[' || key === ']')) this._changeBrush(key === ']' ? 8 : -8);
            else return;
            event.preventDefault();
            event.stopPropagation();
        },

        _changeBrush(by) {
            const size = document.getElementById('mask-brush-size');
            if (!size) return;
            size.value = String(this._brushSize + by);
            size.dispatchEvent(new Event('input'));
        },

        // ---- undo / redo ------------------------------------------------------
        _forgetSteps() {
            this._history = [];
            this._undone = [];
            this._syncSteps();
        },

        /** Whether the mask on the screen is another one than the mask on the disk. */
        _isChanged() {
            return this._maskCanvas !== this._saved;
        },

        /** Before every change: the mask so far becomes a step, a copy of it is changed. Large pictures keep fewer steps. */
        _remember() {
            const mask = this._maskCanvas;
            const most = Math.min(30, Math.max(3, Math.floor(HISTORY_BYTES / (mask.width * mask.height * 4))));
            this._history = [...this._history, mask].slice(-most);
            this._maskCanvas = copyOf(mask);
            this._undone = [];
            this._syncSteps();
            this._sayWhetherSaved();
        },

        _sayWhetherSaved() {
            this._status(this._isChanged() ? t('Changed, not saved yet.', '已改动，还没有保存。') : '');
        },

        _step(from, to) {
            if (!this._maskCanvas || !from.length || this._drawing) return;
            to.push(this._maskCanvas);
            this._maskCanvas = from.pop();
            this._syncSteps();
            this._sayWhetherSaved();
            this._render();
        },

        _syncSteps() {
            const undo = document.getElementById('mask-tool-undo');
            const redo = document.getElementById('mask-tool-redo');
            if (undo) undo.disabled = !this._history.length;
            if (redo) redo.disabled = !this._undone.length;
        },

        _loadImage(src) {
            return new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = () => reject(new Error(`load failed: ${src}`));
                image.src = src;
            });
        },

        // ---- rendering --------------------------------------------------------
        _render() {
            if (this._isDrawPlanned) return;
            this._isDrawPlanned = true;
            requestAnimationFrame(() => {
                this._isDrawPlanned = false;
                this._draw();
            });
        },

        /** The picture, turned red as far as the mask is dark: picture x (1 - k) + red x k, k = TINT x (1 - mask). */
        _draw() {
            const display = document.getElementById('mask-editor-canvas');
            if (!display || !this._image || !this._maskCanvas) return;
            const { width, height } = display;
            const layer = blankCanvas(width, height);
            const lctx = layer.getContext('2d');
            const ctx = display.getContext('2d');
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(this._image, 0, 0, width, height);

            // How much of the picture stays: 1 - k.
            const kept = Math.round((1 - TINT) * 255);
            lctx.fillStyle = `rgb(${kept}, ${kept}, ${kept})`;
            lctx.fillRect(0, 0, width, height);
            lctx.globalCompositeOperation = 'lighter';
            lctx.globalAlpha = TINT;
            lctx.drawImage(this._maskCanvas, 0, 0, width, height);
            ctx.globalCompositeOperation = 'multiply';
            ctx.drawImage(layer, 0, 0);

            // The red of the part that is left out.
            lctx.globalAlpha = 1;
            lctx.globalCompositeOperation = 'source-over';
            lctx.fillStyle = '#ffffff';
            lctx.fillRect(0, 0, width, height);
            lctx.globalCompositeOperation = 'difference';
            lctx.drawImage(this._maskCanvas, 0, 0, width, height);
            lctx.globalCompositeOperation = 'multiply';
            lctx.fillStyle = '#e5484d';
            lctx.fillRect(0, 0, width, height);
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = TINT;
            ctx.drawImage(layer, 0, 0);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
        },

        /** The whole picture in the window, or every pixel of it for fine edges. */
        _setActualSize(isActual) {
            this._isActualSize = isActual;
            const display = document.getElementById('mask-editor-canvas');
            const button = document.getElementById('mask-tool-view');
            if (display) display.style.width = isActual && this._maskCanvas ? `${this._maskCanvas.width}px` : '';
            document.getElementById('mask-editor-canvas-wrap')?.classList.toggle('is-actual-size', isActual);
            if (button) {
                button.textContent = isActual ? t('Fit to window', '缩到窗口大小') : t('Actual size', '原始大小');
            }
            this._syncCursor();
        },

        /** A ring as large as the brush. */
        _syncCursor() {
            const display = document.getElementById('mask-editor-canvas');
            if (!display || !this._maskCanvas) return;
            const size = Math.round(this._brushSize * (display.getBoundingClientRect().width / this._maskCanvas.width));
            if (size < 4 || size > LARGEST_CURSOR) {
                display.style.cursor = '';
                return;
            }
            const middle = Math.round(size / 2) + 1;
            const ring = (colour, width) => `<circle cx="${middle}" cy="${middle}" r="${size / 2 - 0.5}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size + 2}" height="${size + 2}">${ring('black', 3)}${ring('white', 1)}</svg>`;
            display.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${middle} ${middle}, crosshair`;
        },

        // ---- painting -----------------------------------------------------------
        _bindCanvas() {
            const display = document.getElementById('mask-editor-canvas');
            if (!display) return;
            const point = (event) => {
                const rect = display.getBoundingClientRect();
                return {
                    x: (event.clientX - rect.left) * (this._maskCanvas.width / rect.width),
                    y: (event.clientY - rect.top) * (this._maskCanvas.height / rect.height),
                };
            };
            display.addEventListener('pointerdown', (event) => {
                if (!this._maskCanvas || event.button !== 0) return;
                display.setPointerCapture(event.pointerId);
                this._remember();
                this._drawing = true;
                this._lastPoint = point(event);
                this._stroke(this._lastPoint, this._lastPoint);
                event.preventDefault();
            });
            display.addEventListener('pointermove', (event) => {
                if (!this._drawing || !this._maskCanvas) return;
                const next = point(event);
                this._stroke(this._lastPoint, next);
                this._lastPoint = next;
            });
            const stop = () => { this._drawing = false; this._lastPoint = null; };
            display.addEventListener('pointerup', stop);
            display.addEventListener('pointercancel', stop);
        },

        _stroke(from, to) {
            const ctx = this._maskCanvas.getContext('2d');
            ctx.strokeStyle = this._tool === 'include' ? '#ffffff' : '#000000';
            ctx.lineWidth = this._brushSize;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
            this._render();
        },

        _setTool(tool) {
            this._tool = tool;
            document.getElementById('mask-tool-include')?.classList.toggle('is-active', tool === 'include');
            document.getElementById('mask-tool-exclude')?.classList.toggle('is-active', tool === 'exclude');
        },

        _invert() {
            if (!this._maskCanvas) return;
            this._remember();
            const ctx = this._maskCanvas.getContext('2d');
            ctx.globalCompositeOperation = 'difference';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, this._maskCanvas.width, this._maskCanvas.height);
            ctx.globalCompositeOperation = 'source-over';
            this._render();
        },

        _fillWhite() {
            if (!this._maskCanvas) return;
            this._remember();
            const ctx = this._maskCanvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, this._maskCanvas.width, this._maskCanvas.height);
            this._render();
        },

        async _autoMask() {
            const imageId = this._imageId;
            if (!imageId) return;
            let method;
            try {
                method = selectedAutoMethod();
            } catch (e) {
                this._status(String(e.message || e));
                return;
            }
            if (!(await ensureAutoMaskEngine(method))) return;
            const button = document.getElementById('mask-tool-auto');
            if (button) button.disabled = true;
            const engine = AUTO_MASK_ENGINE_SETUP[method].label;
            this._status(t(`Generating subject mask with ${engine}…`, `正在使用 ${engine} 生成主体遮罩…`));
            try {
                const response = await fetch(`/api/masks/${imageId}/auto`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ method }),
                });
                const body = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(window.apiErrorText(body, `HTTP ${response.status}`));
                const generated = await this._loadImage(body.data_url);
                if (this._imageId !== imageId || !this._maskCanvas) return;
                this._remember();
                const ctx = this._maskCanvas.getContext('2d');
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, this._maskCanvas.width, this._maskCanvas.height);
                ctx.drawImage(generated, 0, 0, this._maskCanvas.width, this._maskCanvas.height);
                this._render();
                this._status({
                    none: t('No subject found, so the whole picture is left out. Paint what should be trained.',
                        '没有找到主体，现在整张图都不参与训练。请用画笔涂出要训练的部分。'),
                    all: t('The whole picture counts as the subject. Paint what should be left out.',
                        '整张图都被当成主体。不想训练的部分请用画笔涂掉。'),
                }[body.subject] || t('Auto mask ready — refine with the brushes, then Save.',
                    '自动遮罩完成 — 可用画笔修整后保存。'));
            } catch (e) {
                if (this._imageId === imageId) this._status(String(e.message || e));
            } finally {
                if (button) button.disabled = false;
            }
        },

        async _autoMaskAll() {
            const ids = (this.dm?.imageIds || []).filter((id) => Number.isSafeInteger(id) && id > 0);
            if (!ids.length) {
                window.App?.showToast?.(t('Add gallery images first', '请先加入图库图片'), 'warning');
                return;
            }
            let method;
            try {
                method = selectedAutoMethod();
            } catch (e) {
                window.App?.showToast?.(String(e.message || e), 'error');
                return;
            }
            if (!(await ensureAutoMaskEngine(method))) return;
            const button = document.getElementById('btn-dataset-mask-auto-all');
            const state = document.getElementById('dataset-mask-state');
            if (button) button.disabled = true;
            try {
                const started = await fetch('/api/masks/auto-batch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ image_ids: ids, method, overwrite: false }),
                });
                const startBody = await started.json().catch(() => ({}));
                if (started.status === 409) {
                    throw new Error(t(
                        'An auto-mask batch is already running',
                        '已有批量遮罩任务在跑',
                    ));
                }
                if (!started.ok) {
                    throw new Error(window.apiErrorText(startBody, `HTTP ${started.status}`));
                }
                const jobId = startBody.job_id || startBody.id;
                let body = startBody;
                // Poll until the job ends: a large set can take far longer
                // than any fixed number of polls. Only a server that keeps
                // failing (~10 s of errors in a row) ends the wait early.
                let failedPolls = 0;
                for (;;) {
                    const polled = await fetch(`/api/bulk-jobs/${jobId}`).catch(() => null);
                    body = polled ? await polled.json().catch(() => ({})) : {};
                    if (state && body.message) state.textContent = window.pickUiLanguageHalf(body.message);
                    if (['done', 'error', 'cancelled'].includes(String(body.status || ''))) break;
                    if (polled?.status === 404) break;
                    failedPolls = polled?.ok && body.status ? 0 : failedPolls + 1;
                    if (failedPolls >= AUTO_MASK_MAX_FAILED_POLLS) {
                        throw new Error(t(
                            'Lost contact with the auto-mask job. Check the launcher window, then try again.',
                            '和批量遮罩任务失去联系。请看一下启动器窗口，再试一次。',
                        ));
                    }
                    await new Promise((resolve) => setTimeout(resolve, 400));
                }
                if (body.status !== 'done') {
                    throw new Error(body.message || body.status || 'Auto-mask batch failed');
                }
                const result = body.result || {};
                const bare = result.without_subject?.length || 0;
                const summary = t(
                    `Auto-mask done: saved ${result.saved || 0}`
                        + (result.skipped ? `, ${result.skipped} had a mask already and keep it` : '')
                        + (result.error_count ? `, ${result.error_count} failed` : '')
                        + (bare ? `. No subject found in ${bare}, so no mask was saved for them and they are trained whole.` : ''),
                    `自动遮罩完成：新做 ${result.saved || 0} 张`
                        + (result.skipped ? `，${result.skipped} 张本来就有遮罩，没有动` : '')
                        + (result.error_count ? `，${result.error_count} 张失败` : '')
                        + (bare ? `。有 ${bare} 张没找到主体，没有存遮罩，会整张训练。` : ''),
                );
                const kind = result.error_count || bare ? 'warning' : 'success';
                if (result.saved) sayMasksSaved(summary.replace(/[.。]$/, ''), kind);
                else window.App?.showToast?.(summary, kind);
                if (this.dm?.activeId != null) await this._refreshEntry(Number(this.dm.activeId));
                if (state) state.textContent = summary;
            } catch (e) {
                window.App?.showToast?.(String(e.message || e), 'error');
            } finally {
                if (button) button.disabled = false;
            }
        },

        /** How many of these pictures have a saved mask. */
        async countSaved(imageIds) {
            const ids = imageIds.filter((id) => id > 0);
            if (!ids.length) return 0;
            const { masks = {} } = await window.App.API.post('/api/masks/status', { image_ids: ids });
            return Object.values(masks).filter(Boolean).length;
        },

        showFormat: showMaskFormat,

        // ---- persistence ---------------------------------------------------------
        async save() {
            const { _imageId: imageId, _maskCanvas: painting, _opening: opening } = this;
            if (!imageId || !painting) return;
            const button = document.getElementById('mask-editor-save');
            if (button) button.disabled = true;
            try {
                const response = await fetch(`/api/masks/${imageId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ data_url: painting.toDataURL('image/png') }),
                });
                const body = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(window.apiErrorText(body, `HTTP ${response.status}`));
                sayMasksSaved(t('Training mask saved', '训练遮罩已保存'), 'success');
                this._refreshEntry(imageId);
                if (this._opening === opening) this.close();
                else if (this._drafts.get(imageId) === painting) this._drafts.delete(imageId);
            } catch (e) {
                this._sayFailed(opening, t('Save failed: ', '保存失败：') + String(e.message || e));
            } finally {
                if (button) button.disabled = false;
            }
        },

        async deleteMask() {
            const { _imageId: imageId, _opening: opening } = this;
            if (!imageId) return;
            try {
                const response = await fetch(`/api/masks/${imageId}`, { method: 'DELETE' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                if (this._opening === opening) {
                    this._fillWhite();
                    this._saved = this._maskCanvas;
                    this._sayWhetherSaved();
                    this._hasStoredMask = false;
                }
                window.App?.showToast?.(t('Mask removed — the whole image is trained again',
                    '遮罩已移除 — 整张图恢复参与训练'), 'success');
                this._refreshEntry(imageId);
            } catch (e) {
                this._sayFailed(opening, t('Remove failed: ', '移除失败：') + String(e.message || e));
            }
        },

        /** In the window it happened in; closed by now, as a message. */
        _sayFailed(opening, words) {
            if (this._opening === opening) this._status(words);
            else window.App?.showToast?.(words, 'error');
        },

        _status(message) {
            const el = document.getElementById('mask-editor-status');
            if (el) el.textContent = message || '';
        },
    };

    window.MaskEditor = MaskEditor;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => MaskEditor.init());
    } else {
        MaskEditor.init();
    }
})();
