/**
 * Chinese and Japanese words in the Gallery search, read as tags.
 *
 * Prompts, captions and file names are in English, so a typed "猫耳" found
 * nothing, although the program ships the table that knows 猫耳 is cat_ears.
 * A free-text word the table knows as a whole name becomes that tag when the
 * library has pictures with it; when it has none, the word is searched as the
 * tag's English words instead (the prompt may still say "cat ears"). The
 * "read as" chips show what happened, so nothing is swapped out of sight.
 * A comma belongs to the list and not to the word: "绿发, 黄眼" and "绿发，黄眼"
 * are the two words 绿发 and 黄眼.
 *
 * Same three steps as modules/gallery-search-partial.js: `needsLookup` says
 * whether a query has words not asked about yet, `resolve` asks, and `apply`
 * then answers from what is known.
 */
(function () {
    'use strict';

    const ENDPOINT = '/api/tags/words';
    // Hiragana, katakana and CJK ideographs: the scripts the name table is written in.
    const NAME_SCRIPT = /[぀-ヿ㐀-䶿一-鿿豈-﫿]/;
    const BETWEEN = /[,，、;；]+/;
    // The library changes with every tagging run: a new search asks again after this long.
    const KNOWN_FOR_MS = 60000;

    const known = new Map();
    let prepared = false;

    /**
     * Have the server load its word lists (some seconds after a start) while the
     * search is still being typed. Without an answer the first search loads them.
     */
    function prepare() {
        if (prepared) return;
        prepared = true;
        fetch(ENDPOINT).catch(() => { prepared = false; });
    }

    function fresh(word) {
        const entry = known.get(word);
        return entry && Date.now() - entry.at < KNOWN_FOR_MS ? entry : null;
    }

    /** The words of a typed piece without a space in it. */
    function namesIn(piece) {
        return /\s/.test(piece) ? [] : String(piece).split(BETWEEN).filter(Boolean);
    }

    function candidateWords(parsed) {
        return ['freeText', 'tags', 'excludeTags'].flatMap((list) => parsed?.[list] || [])
            .flatMap(namesIn).filter((word) => NAME_SCRIPT.test(word));
    }

    /** `tag:伞` and `-tag:伞`: the tag of that name, if the library has it. */
    function asTag(value) {
        const names = namesIn(value);
        const entry = names.length === 1 && NAME_SCRIPT.test(names[0]) ? known.get(names[0]) : null;
        return entry?.tag && entry.pictures > 0 ? entry.tag : value;
    }

    /** One typed piece as [{ tag, name }] and [text]: the words that are tags here, and what is still looked for as text. */
    function readPiece(piece) {
        const names = namesIn(piece);
        if (!names.some((name) => NAME_SCRIPT.test(name) && known.get(name)?.tag)) return { tags: [], texts: [piece] };
        const read = names.map((name) => ({ name, entry: NAME_SCRIPT.test(name) ? known.get(name) : null }));
        const isTag = ({ entry }) => Boolean(entry?.tag) && entry.pictures > 0;
        const rest = read.filter((one) => !isTag(one));
        return {
            tags: read.filter(isTag).map(({ name, entry }) => ({ tag: entry.tag, name })),
            texts: rest.map(({ name, entry }) => (entry?.tag ? entry.tag.replace(/_/g, ' ') : name)),
            restNames: rest.map(({ name }) => name),
        };
    }

    /** What is left of a typed piece when some of its words are taken out. */
    function without(piece, taken) {
        return namesIn(piece).filter((name) => !taken.includes(name)).join('，');
    }

    /** Whether the query has a Chinese or Japanese word the table was not asked about yet. */
    function needsLookup(parsed) {
        return candidateWords(parsed).some((word) => !fresh(word));
    }

    /** Ask about every word not known yet; afterwards `apply` knows them all. */
    async function resolve(parsed) {
        const words = [...new Set(candidateWords(parsed).filter((word) => !fresh(word)))];
        if (!words.length) return;
        let found = null;
        try {
            const query = words.map((word) => `q=${encodeURIComponent(word)}`).join('&');
            const response = await fetch(`${ENDPOINT}?${query}`);
            if (response.ok) found = (await response.json()).words || {};
        } catch (error) {
            window.Logger?.warn?.('The words of the search could not be looked up:', error);
        }
        const at = Date.now();
        // No answer: what a word was read as before still counts, a new one stays free text.
        const unanswered = (word) => known.get(word) || { tag: null, pictures: 0 };
        const answered = (word) => ({ tag: found[word]?.tag || null, pictures: Number(found[word]?.pictures || 0) });
        words.forEach((word) => known.set(word, { ...(found ? answered(word) : unanswered(word)), at }));
    }

    /**
     * The parsed query with its known words read as tags. Returns the same
     * object when nothing is known, a changed copy otherwise. The last answer
     * counts here however old it is: the filters of a search that stands hold
     * what its words were read as, and must still be recognised as theirs.
     */
    function apply(parsed) {
        const words = candidateWords(parsed).filter((word) => known.get(word)?.tag);
        if (!words.length) return parsed;
        const tags = [...new Set((parsed.tags || []).map(asTag))];
        const excludeTags = [...new Set((parsed.excludeTags || []).map(asTag))];
        const freeText = [];
        (parsed.freeText || []).forEach((piece) => {
            const read = readPiece(piece);
            read.tags.forEach(({ tag }) => { if (!tags.includes(tag)) tags.push(tag); });
            if (read.texts.length) freeText.push(read.texts.join(', '));
        });
        const parts = (parsed.parts || []).flatMap((part) => {
            if (part.key === 'tag' || part.key === '-tag') {
                const tag = asTag(part.value);
                return tag === part.value ? [part] : [{ ...part, value: `${tag} (${namesIn(part.value)[0]})` }];
            }
            if (part.kind !== 'free') return [part];
            const read = readPiece(part.value);
            return [
                ...read.tags.map(({ tag, name }) => ({ ...part, kind: 'filter', key: 'tag', op: '', value: `${tag} (${name})`, names: [name] })),
                ...(read.texts.length ? [{ ...part, value: read.texts.join(', '), names: read.restNames }] : []),
            ];
        });
        return { ...parsed, tags, excludeTags, freeText, parts };
    }

    window.GallerySearchWords = Object.freeze({ apply, asTag, needsLookup, prepare, resolve, without });
})();
