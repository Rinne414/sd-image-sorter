// Prints every name in quotation marks that no label of the program carries: [{ where, name }].
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const js = path.resolve(__dirname, '../../frontend/js');
const read = (name) => fs.readFileSync(path.join(js, name), 'utf8');
const box = {};
box.window = box;
vm.createContext(box);
['lang/en.js', 'lang/zh-CN.js'].forEach((name) => vm.runInContext(read(name), box));
const packs = { en: box.I18nLang_en, 'zh-CN': box.I18nLang_zhCN };

function sources(folder) {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) return ['lang', 'vendor'].includes(entry.name) ? [] : sources(full);
        return entry.name.endsWith('.js') ? [fs.readFileSync(full, 'utf8')] : [];
    });
}
const page = fs.readFileSync(path.resolve(js, '../index.html'), 'utf8');
// Texts nobody shows any more are not looked at.
const used = new Set([page, ...sources(js)].flatMap((text) => text.match(/[\w-]+(?:\.[\w-]+)+/g) || []));

// The name may be the beginning of a label: "Common tags" for "Common tags (in every caption)".
const LONGER = 24;
const plain = (text) => String(text).replace(/<[^>]+>/g, '').replace(/[\s….:：]+$/, '').trim().toLowerCase();
const labels = [...new Set(Object.values(packs).flatMap((pack) => Object.values(pack)).map(plain))];
const isLabel = (name) => labels.some((label) => label.includes(name) && label.length <= name.length + LONGER);

const QUOTED = /[“「『"]([^”」』"“「]{1,40})[”」』"]/g;
const lost = [];
function look(where, text) {
    for (const [, name] of String(text).matchAll(QUOTED)) {
        const wanted = plain(name);
        if (wanted && !wanted.includes('{') && !isLabel(wanted)) lost.push({ where, name });
    }
}
Object.entries(packs).forEach(([lang, pack]) => Object.entries(pack).forEach(([key, text]) => {
    if (used.has(key)) look(`${lang} ${key}`, text);
}));
read('guide/copy.js').split('\n').forEach((line, at) => {
    const text = line.match(/^\s*'(.*)',?\s*$/);
    if (text) look(`guide/copy.js:${at + 1}`, text[1]);
});
process.stdout.write(JSON.stringify(lost));
