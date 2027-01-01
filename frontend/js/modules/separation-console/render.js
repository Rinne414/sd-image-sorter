/**
 * separation-console/render.js — separation-console.js decomposition
 * (verbatim Object.assign mixin). Method bodies moved BYTE-IDENTICAL from
 * frontend/js/modules/separation-console.js pre-cut lines 84-129 + 189-332
 * (of 1,155): estimateTokens + _updateTokenCounter (QW-1 caption token
 * budget), computeStats, refresh (stats line, leak rescan, sort/search,
 * the AS-IS 800-row render cap + overflow notice), _buildRow (category
 * dot, intrinsic-trait badge, the five row actions) and _actionBtn.
 * Strict per-file (the original IIFE was strict). Joins the ONE unsealed
 * object declared in separation-console/core.js, which loads FIRST;
 * separation-console/boot.js publishes window.SeparationConsole LAST.
 * Family renames applied (sepconT/sepconFold/SEPCON_* — see core.js).
 */
'use strict';
Object.assign(SeparationConsole, {

        // ---- QW-1: caption token budget -----------------------------------
        // CLIP reads only the first 75 tokens of a caption; SD1.5/SDXL text
        // encoders silently drop the rest. Exact BPE needs the full vocab
        // table, so this is an honest ESTIMATE (≈4 chars/token English
        // average, separators counted) — labeled as such.
        estimateTokens(text) {
            const folded = String(text || '').replace(/_/g, ' ').trim();
            if (!folded) return 0;
            let tokens = 0;
            for (const word of folded.split(/[\s,]+/)) {
                if (!word) continue;
                tokens += Math.max(1, Math.ceil(word.length / 4));
            }
            tokens += (folded.match(/,/g) || []).length;
            return tokens;
        },

        _updateTokenCounter() {
            const box = document.getElementById('dataset-editor-textarea');
            const id = this.dm?.activeId;
            let counter = document.getElementById('dataset-token-counter');
            if (!box || id == null) {
                for (const part of [counter, document.getElementById('dataset-token-counter-note')]) if (part) part.hidden = true;
                return;
            }
            if (!counter) {
                counter = document.createElement('div');
                counter.id = 'dataset-token-counter';
                counter.className = 'dataset-token-counter';
                box.insertAdjacentElement('afterend', counter);
            }
            counter.hidden = false;
            // The trainer reads tags and sentence as one text, so both count.
            const type = this.dm._captionTypeFor?.(id) || 'booru';
            const tags = type === 'nl' ? '' : box.value || '';
            const sentence = type === 'booru' ? '' : (document.getElementById('dataset-editor-nl')?.value || '').trim();
            const text = window.CaptionCore?.compose?.(tags, sentence, type) ?? tags;
            const tagCount = tags.split(',').map(s => s.trim()).filter(Boolean).length;
            const parts = [
                type !== 'nl' && I18n.format(sepconT('{tagCount} tags', '{tagCount} 个标签'), { tagCount }),
                sentence && sepconT('sentence', '句子'),
            ].filter(Boolean).join(' + ');
            // The base model's tokenizers downloaded: its exact counts, asked for
            // in the background; until they arrive, the labelled estimate.
            const tok = this.dm?._captionTokens;
            const exact = tok?.exactFor?.(text) || null;
            const tokens = exact ? exact.tokens : this.estimateTokens(text);
            // Budget follows the LoRA-setup target model when one is chosen
            // (CLIP 75 / T5+Qwen-VL 512); unset targets keep the historical
            // CLIP default because it is the strictest common case.
            const budget = window.TargetModel?.tokenBudget?.() || 75;
            counter.textContent = [parts, `${exact ? tok.describe(exact) : `≈${tokens}`} tokens`].filter(Boolean).join(' · ');
            this._appendExactCountsPrompt(counter);
            const over = tokens > budget;
            counter.classList.toggle('dataset-token-counter-over', over);
            // Red alone said nothing: say why and what to do, right under it.
            let note = document.getElementById('dataset-token-counter-note');
            if (!note) {
                note = document.createElement('p');
                note.id = 'dataset-token-counter-note';
                note.className = 'dataset-token-counter-note';
                counter.insertAdjacentElement('afterend', note);
            }
            const [adviceKey, adviceFallback] = budget <= SEPCON_CLIP_TOKEN_CHUNK
                ? ['dataset.tokenOverClip', 'Over {budget} tokens: CLIP reads a caption in 75-token chunks and the trainer cuts everything past its limit. Remove tags that add little, or set max_token_length to 150 or 225 in kohya.']
                : ['dataset.tokenOverLong', 'Over {budget} tokens: the text encoder cuts off the rest. Shorten the caption.'];
            const advice = this.dm?._t
                ? this.dm._t(adviceKey, adviceFallback, { budget })
                : adviceFallback.replace('{budget}', String(budget));
            note.hidden = !over;
            note.textContent = over ? advice : '';
            counter.title = over
                ? advice
                : exact
                    ? I18n.format(sepconT(
                        'Exact token counts with {tokenizers}, as the {model} text encoder reads captions (budget {budget}).',
                        '用 {tokenizers} 得到的精确 token 数，这是 {model} 读取标注用的分词器（预算 {budget}）。',
                    ), { tokenizers: tok.tokenizerLabels().join(' + '), model: tok.modelLabel(), budget })
                    : sepconT(`Estimated tokens (budget ~${budget} for the chosen target model; CLIP default when unset).`,
                        `估算 token 数（当前目标模型预算约 ${budget}；未选择时按 CLIP 预算）。`);
        },

        // The base model's tokenizers not downloaded yet: say the count is an
        // estimate and offer the one-time download right where it is shown.
        _appendExactCountsPrompt(counter) {
            const tok = this.dm?._captionTokens;
            if (!tok || !tok.status || tok.status.available) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-ghost btn-small dataset-token-counter-get';
            button.dataset.testid = 'token-counter-get-exact';
            button.disabled = tok.preparing;
            button.textContent = tok.preparing
                ? sepconT('Downloading…', '下载中…')
                : I18n.format(sepconT('Exact counts ({mb} MB, once)', '精确计数（{mb} MB，只下载一次）'), { mb: tok.sizeMb() });
            button.addEventListener('click', () => void tok.prepare());
            counter.append(' ', button);
        },

        // ---- stats -------------------------------------------------------
        computeStats() {
            const ids = this._queueIds();
            const counts = new Map(); // folded -> {count, spellings:Set, ids:[]}
            for (const id of ids) {
                const seenHere = new Set();
                for (const raw of this._effectiveCaption(id).split(',')) {
                    const spelled = raw.trim();
                    const key = sepconFold(spelled);
                    if (!key || seenHere.has(key)) continue;
                    seenHere.add(key);
                    let entry = counts.get(key);
                    if (!entry) { entry = { count: 0, spellings: new Set(), ids: [] }; counts.set(key, entry); }
                    entry.count += 1;
                    entry.spellings.add(spelled);
                    entry.ids.push(id);
                }
            }
            return { total: ids.length, counts };
        },

        // ---- render -------------------------------------------------------
        refresh() {
            const body = document.getElementById('sepcon-rows');
            if (!body) return;
            const dm = this.dm;
            const { total, counts } = this.computeStats();
            const statsEl = document.getElementById('sepcon-stats');
            const seen = this._loadSeen();
            const seenCount = this._queueIds().filter(id => seen[id]).length;
            if (statsEl) {
                statsEl.textContent = I18n.format(sepconT(
                    `{total} images · {size} tags · reviewed {seenCount}/{total}`,
                    `{total} 张图 · {size} 个标签 · 已过目 {seenCount}/{total}`,
                ), { total, size: counts.size, seenCount });
            }
            this._renderLeaks();

            const query = sepconFold(document.getElementById('sepcon-search')?.value || '');
            const sort = document.getElementById('sepcon-sort')?.value || 'freq';
            const blacklistFolded = new Set(this._blacklistEntries().map(sepconFold));

            let rows = [...counts.entries()].map(([key, entry]) => {
                const spelling = [...entry.spellings][0];
                const category = dm?._classifyTagCategory?.(spelling) || 'unknown';
                const ratio = total > 0 ? entry.count / total : 0;
                return {
                    key,
                    spelling,
                    count: entry.count,
                    ids: entry.ids,
                    category,
                    pruned: blacklistFolded.has(key),
                    intrinsic: ratio >= SEPCON_INTRINSIC_MIN_RATIO && SEPCON_INTRINSIC_RE.test(key.replace(/ /g, '_')),
                };
            });
            const zhNames = this._zhNames([...counts.values()].map((entry) => [...entry.spellings][0]));
            if (query) rows = rows.filter((row) => row.key.includes(query) || (zhNames.get(row.spelling) || '').includes(query));
            if (sort === 'alpha') rows.sort((a, b) => a.key.localeCompare(b.key));
            else if (sort === 'category') rows.sort((a, b) => a.category.localeCompare(b.category) || b.count - a.count);
            else rows.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

            body.textContent = '';
            const frag = document.createDocumentFragment();
            for (const row of rows.slice(0, 800)) {
                frag.appendChild(this._buildRow(row, total));
            }
            body.appendChild(frag);
            const overflow = document.getElementById('sepcon-overflow');
            if (overflow) {
                const isNothingFound = Boolean(query) && !rows.length && !this._zhNamesAsked;
                overflow.hidden = rows.length <= 800 && !isNothingFound;
                if (isNothingFound) overflow.textContent = sepconT('No tag in this list fits.', '清单里没有这样的标签。');
                if (rows.length > 800) {
                    overflow.textContent = I18n.format(sepconT(
                        `Showing 800 of {lengthCount} tags — narrow with search.`,
                        `仅显示 800/{lengthCount} 个标签 — 请用搜索缩小范围。`,
                    ), { lengthCount: rows.length });
                }
            }
        },

        /** Chinese names of the tags (empty in English); the list is drawn again once new ones are known. */
        _zhNames(tags) {
            this._knownZhNames ??= new Map();
            const unknown = I18n.getLang() === 'zh-CN' ? tags.filter((tag) => !this._knownZhNames.has(tag)) : [];
            if (unknown.length) {
                unknown.forEach((tag) => this._knownZhNames.set(tag, ''));
                this._zhNamesAsked = (this._zhNamesAsked || 0) + 1;
                window.App.API.post('/api/tags/zh-names', { tags: unknown }).then(({ names }) => {
                    Object.entries(names).forEach(([tag, name]) => this._knownZhNames.set(tag, name));
                }).catch((error) => {
                    window.Logger?.warn?.('the Chinese tag names could not be read', { message: error.message });
                }).finally(() => {
                    this._zhNamesAsked -= 1;
                    this._scheduleRefresh(0);
                });
            }
            return this._knownZhNames;
        },

        _buildRow(row, total) {
            const div = document.createElement('div');
            div.className = 'sepcon-row' + (row.pruned ? ' sepcon-row-pruned' : '');

            const dot = document.createElement('span');
            dot.className = `cap-ac-dot cap-ac-dot-${row.category}`;
            div.appendChild(dot);

            const name = document.createElement('span');
            name.className = 'sepcon-tag sepcon-tag-clickable';
            name.textContent = row.spelling;
            const zhName = this._knownZhNames?.get(row.spelling);
            name.title = (zhName ? `${zhName} · ` : '') + sepconT('Click for tag info: category, aliases, implications, counts',
                '点击查看标签资料：分类、别名、蕴含关系、数量');
            name.addEventListener('click', (e) => { e.stopPropagation(); this.showTagInfo(row); });
            div.appendChild(name);

            if (row.intrinsic) {
                const badge = document.createElement('span');
                badge.className = 'sepcon-intrinsic';
                badge.textContent = sepconT('trait', '内在');
                badge.title = sepconT(
                    'High-frequency innate trait — consider pruning so the trigger word absorbs it.',
                    '高频内在特征 — 建议剪掉，让触发词吸收它。');
                div.appendChild(badge);
            }

            const count = document.createElement('span');
            count.className = 'sepcon-count';
            count.textContent = `${row.count}/${total}`;
            div.appendChild(count);

            const actions = document.createElement('span');
            actions.className = 'sepcon-actions';
            actions.appendChild(this._actionBtn(
                row.pruned ? 'i-undo' : 'i-scissors',
                row.pruned
                    ? sepconT('Un-prune (remove from blacklist)', '取消剪除（移出黑名单）')
                    : sepconT('Prune: blacklist at export so the trigger absorbs it', '剪除：加入导出黑名单，让触发词吸收'),
                () => this.togglePrune(row.key)));
            actions.appendChild(this._actionBtn('i-trash',
                sepconT('Remove this tag from every caption (session edit, Ctrl+Z-able per image)', '从所有标注中移除此标签（会话级编辑）'),
                () => this.removeEverywhere(row)));
            actions.appendChild(this._actionBtn('i-pin',
                sepconT('Jump to the next image carrying this tag', '跳到下一张含此标签的图'),
                () => this.locateNext(row)));
            actions.appendChild(this._actionBtn('i-search',
                sepconT('Find missed images: tagger scores just under the threshold without this tag',
                  '找漏打：分数卡在门槛下、该有却没有此标签的图'),
                () => this.findGaps(row)));
            actions.appendChild(this._actionBtn('i-flask',
                sepconT('Model audit: which tagger scored this tag, at what confidence',
                  '模型视角：这个标签是谁打的、信心多高'),
                () => this.auditTag(row)));
            div.appendChild(actions);
            return div;
        },

        _actionBtn(label, title, onClick) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sepcon-btn';
            // A sprite name draws a line icon; other labels stay text (UiIcon).
            if (window.UiIcon && window.UiIcon.isSpriteName(label)) {
                window.UiIcon.fill(btn, label);
                btn.setAttribute('aria-label', title);
            } else {
                btn.textContent = label;
            }
            btn.title = title;
            btn.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
            return btn;
        },

});
