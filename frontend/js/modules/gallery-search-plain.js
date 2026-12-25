/**
 * When, which shape and from which program, said in plain words in the Gallery search.
 *
 * "昨天的女孩" is a day and a word, "last week cat" too. The filters for these
 * have keys of their own (date:, aspect:, generator:, no:tags), which nobody
 * types who is only looking for a picture. `read` cuts a typed text into
 * pieces: a piece with `as` is such a saying and holds the key:value term it
 * stands for, the others are searched as before. What stands in quotes or in a
 * key:value term is left alone.
 *
 * Classic script with no dependencies: window.GallerySearchPlain.
 */
(function () {
    'use strict';

    const HAN = '\\p{Script=Han}';
    const COUNTS = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 几: 7, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, few: 7 };
    const DAYS_IN = { 天: 1, 日: 1, day: 1, 周: 7, 星期: 7, 礼拜: 7, week: 7, 月: 30, month: 30, 年: 365, year: 365 };
    const WEEKDAYS = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6 };
    const DAYS_AGO = { 今: 0, 昨: 1, 前: 2, 大前: 3 };

    /* ---- Days ---- */

    const day = (year, month, date) => new Date(year, month, date);
    const shift = (from, days) => day(from.getFullYear(), from.getMonth(), from.getDate() + days);
    const iso = (at) => [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const monday = (at) => shift(at, -((at.getDay() + 6) % 7));
    const wholeMonth = (year, month) => [day(year, month, 1), day(year, month + 1, 0)];
    const wholeYear = (year) => [day(year, 0, 1), day(year, 11, 31)];

    /** `back` weeks, months or years before the one of `now`. */
    function whole(unit, back, now) {
        if (unit === 'week') return [shift(monday(now), -7 * back), shift(monday(now), 6 - 7 * back)];
        if (unit === 'month') return wholeMonth(now.getFullYear(), now.getMonth() - back);
        return wholeYear(now.getFullYear() - back);
    }

    /** A day or a month without its year is the last one there was. */
    function calendar(year, month, date, now) {
        const of = (y) => (date ? [day(y, month - 1, date), day(y, month - 1, date)] : wholeMonth(y, month - 1));
        if (month < 1 || month > 12 || date > 31) return null;
        if (year) return of(Number(year));
        return of(now.getFullYear())[0] > now ? of(now.getFullYear() - 1) : of(now.getFullYear());
    }

    const lastDays = (count, unit, now) => [shift(now, 1 - count * DAYS_IN[unit]), now];
    const UNITS = { 周: 'week', 星期: 'week', 礼拜: 'week', 月: 'month', 年: 'year' };

    /** Every way to name a time, and the days from and to that it means. */
    const TIMES = [
        ['(?<ago>大前|[今昨前])(?:天|日|晚|夜)(?!使|空|堂|狗)', ({ ago }, now) => [shift(now, -DAYS_AGO[ago]), shift(now, -DAYS_AGO[ago])]],
        ['(?<week>上(?:个|一)?|这个?|本)(?:周|星期|礼拜)(?:(?<weekday>[一二三四五六日天])|(?<weekend>末))?', ({ week, weekday, weekend }, now) => {
            const [from, to] = whole('week', week.startsWith('上') ? 1 : 0, now);
            if (weekend) return [shift(from, 5), to];
            return weekday ? [shift(from, WEEKDAYS[weekday]), shift(from, WEEKDAYS[weekday])] : [from, to];
        }],
        ['(?:(?<monthBack>上(?:个|一)?)|这个?|本)月(?!亮|光|球|饼)', ({ monthBack }, now) => whole('month', monthBack ? 1 : 0, now)],
        ['(?<yearAgo>[今去前])年', ({ yearAgo }, now) => whole('year', { 今: 0, 去: 1, 前: 2 }[yearAgo], now)],
        ['(?:最近|近|过去)(?<half>半)个?(?<halfOf>月|年)', ({ halfOf }, now) => [shift(now, 1 - Math.ceil(DAYS_IN[halfOf] / 2)), now]],
        ['(?:最近|近|过去)(?:的)?\\s*(?<count>\\d{1,4}|[一两二三四五六七八九十几])\\s*个?(?<unit>天|日|周|星期|礼拜|月|年)(?:以来|之内|内|里)?', ({ count, unit }, now) => lastDays(COUNTS[count] ?? Number(count), unit, now)],
        ['最近(?=的|$|[\\s,，])', (_, now) => lastDays(7, '天', now)],
        ['(?:(?<year>\\d{4})\\s*年\\s*)?(?<![\\d.])(?<month>\\d{1,2})\\s*月\\s*(?:份|(?<date>\\d{1,2})\\s*[日号](?:\\s*(?:到|至|~|-|—)\\s*(?:(?<month2>\\d{1,2})\\s*月\\s*)?(?<date2>\\d{1,2})\\s*[日号])?)?', ({ year, month, date, month2, date2 }, now) => {
            const first = calendar(year, Number(month), Number(date || 0), now);
            if (!first || !date2) return first;
            const last = calendar(year || first[0].getFullYear(), Number(month2 || month), Number(date2), now);
            return last && [first[0], last[1]];
        }],
        ['(?<onlyYear>20\\d{2})\\s*年', ({ onlyYear }) => wholeYear(Number(onlyYear))],
        ["\\b(?<word>today|yesterday)\\b(?!['’])", ({ word }, now) => (word.toLowerCase() === 'today' ? [now, now] : [shift(now, -1), shift(now, -1)])],
        ["\\b(?<which>this|last|past)\\s+(?<period>week|month|year)\\b(?!['’])", ({ which, period }, now) => whole(period.toLowerCase(), which.toLowerCase() === 'this' ? 0 : 1, now)],
        ['\\b(?:the\\s+)?(?:last|past)\\s+(?<some>\\d{1,4}|one|two|three|four|five|six|seven|ten|few)\\s+(?<units>day|week|month|year)s?\\b', ({ some, units }, now) => lastDays(COUNTS[some.toLowerCase()] ?? Number(some), units.toLowerCase(), now)],
    ];

    /* ---- Around a saying ---- */

    // "不是昨天的" and "not yesterday" ask for the others, which no filter can say: these stay words.
    const NOT_BEFORE = '(?<!不是|不要|除了|除|非|没|\\b(?:not|except|without)\\s)';
    // 昨天[生成的]图, 昨天[画的]女孩.
    const MADE = '(?:生成|制作|下载|导入|保存|添加|(?:做|画|跑|出|存|拍)(?=的|了|过|出|好|完|$|[\\s,，]))(?:出来|出|好|完)?(?:了|过)?';
    const MADE_EN = '(?:made|created|generated|drawn|saved|downloaded|added)';
    const SINCE = '(?<until>以前|之前)|(?<since>以来|以后|之后|开始|至今|到现在)';
    const PROGRAMS = { novelai: 'nai', nai: 'nai', comfyui: 'comfyui', comfy: 'comfyui', webui: 'webui', a1111: 'webui', forge: 'forge', fooocus: 'fooocus', invokeai: 'invokeai', swarmui: 'swarmui' };
    const PROGRAM = `(?<program>${Object.keys(PROGRAMS).join('|')})`;

    /** What a time with "before" or "since" stands for, as a term of the search language. */
    function dateTerm([from, end], { until, since, relation = '' }, now) {
        const to = end > now ? now : end;
        const word = relation.toLowerCase();
        if (until || word === 'before') return `date<${iso(from)}`;
        if (since || word === 'since') return `date>=${iso(from)}`;
        if (word === 'after') return `date>${iso(to)}`;
        if (word === 'until') return `date<=${iso(to)}`;
        return iso(from) === iso(to) ? `date:${iso(from)}` : `date:${iso(from)}..${iso(to)}`;
    }

    const rule = (pattern, term) => ({ pattern: new RegExp(pattern, 'giu'), term });
    const RULES = [
        ...TIMES.map(([time, days]) => rule(
            `${NOT_BEFORE}(?:我?[在从]?|(?:\\b${MADE_EN}\\s+)?(?:\\b(?<relation>from|on|in|since|before|after|until)\\s+)?)(?<said>${time}(?:${SINCE})?)(?:${MADE})?的?`,
            (groups, now) => { const found = days(groups, now); return found && dateTerm(found, groups, now); },
        )),
        rule(`${NOT_BEFORE}(?<said>横(?:图|版|屏|构图)|(?<tall>竖(?:图|版|屏|构图))|(?<even>方图|正方形(?=的?图|$)))的?`, ({ tall, even }) => `aspect:${tall ? 'portrait' : even ? 'square' : 'landscape'}`),
        rule(`${NOT_BEFORE}\\b(?<said>(?<shape>landscape|portrait|square)\\s+(?:orientation|format|aspect(?:\\s+ratio)?))\\b`, ({ shape }) => `aspect:${shape.toLowerCase()}`),
        rule(`${NOT_BEFORE}(?<said>[用由]\\s*${PROGRAM}\\s*(?:${MADE})?|(?<![\\w])${PROGRAM.replace('program', 'maker')}\\s*(?:${MADE}))的?`, ({ program, maker }) => `generator:${PROGRAMS[(program || maker).toLowerCase()]}`),
        rule(`${NOT_BEFORE}\\b(?<said>${MADE_EN}\\s+(?:with|by|in|using)\\s+${PROGRAM})\\b`, ({ program }) => `generator:${PROGRAMS[program.toLowerCase()]}`),
        rule('(?<said>(?:还没有?|没有?|未)(?:打过?)?标签)的?', () => 'no:tags'),
        rule('\\b(?<said>untagged)\\b', () => 'no:tags'),
    ];

    /* ---- Reading ---- */

    // One typed token; in a quoted one and in key:value the words are their own.
    const TOKENS = /(?:[^\s"]|"[^"]*")+|"/gu;
    const IS_CLOSED = /[":=<>]/;
    // Beside such a saying these say nothing: 昨天的[图], [pictures from] last week [with a] cat.
    const LITTLE = `(?:[\\s,，、]|(?:图片|图像|照片|作品|图|所有的?|全部的?|的)(?!${HAN})|\\b(?:pictures?|images?|photos?|pics?|all|the|my|an?|of|with|from|and|that|were|was)\\b(?!['’]))+`;
    const LITTLE_FIRST = new RegExp(`^${LITTLE}`, 'iu');
    const LITTLE_LAST = new RegExp(`${LITTLE}$`, 'iu');
    // How far back such words are looked for.
    const LITTLE_REACH = 60;

    /** The first saying in `text` at or behind `from`. */
    function nextSaying(text, from, now) {
        let first = null;
        RULES.forEach(({ pattern, term }) => {
            pattern.lastIndex = from;
            for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
                const isFirst = !first || match.index < first.from || (match.index === first.from && match[0].length > first.to - first.from);
                if (!isFirst) return;
                const as = term(match.groups, now);
                if (!as) continue;
                first = { from: match.index, to: match.index + match[0].length, as, said: match.groups.said.trim() };
                return;
            }
        });
        return first;
    }

    function readOpen(text, now) {
        const pieces = [];
        let at = 0;
        for (let saying = nextSaying(text, 0, now); saying; saying = nextSaying(text, at, now)) {
            pieces.push({ text: text.slice(at, saying.from) }, { text: text.slice(saying.from, saying.to).trim(), as: saying.as, said: saying.said });
            at = saying.to;
        }
        return [...pieces, { text: text.slice(at) }];
    }

    /**
     * @param {string} raw the typed text
     * @param {Date} [now]
     * @returns {Array<{ text: string, as?: string, said?: string }>} in the order typed
     */
    function read(raw, now = new Date()) {
        const text = String(raw || '');
        const today = day(now.getFullYear(), now.getMonth(), now.getDate());
        const pieces = [];
        let at = 0;
        for (const closed of text.matchAll(TOKENS)) {
            if (!IS_CLOSED.test(closed[0])) continue;
            pieces.push(...readOpen(text.slice(at, closed.index), today), { text: closed[0] });
            at = closed.index + closed[0].length;
        }
        pieces.push(...readOpen(text.slice(at), today));
        if (!pieces.some((piece) => piece.as)) return [{ text }];
        return pieces.map((piece, index) => {
            if (piece.as) return piece;
            const behind = pieces[index - 1]?.as ? piece.text.replace(LITTLE_FIRST, '') : piece.text;
            if (!pieces[index + 1]?.as) return { text: behind };
            return { text: behind.slice(0, -LITTLE_REACH) + behind.slice(-LITTLE_REACH).replace(LITTLE_LAST, '') };
        }).filter((piece) => piece.text.trim());
    }

    window.GallerySearchPlain = Object.freeze({ read });
})();
