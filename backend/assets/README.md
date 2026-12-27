# backend/assets — bundled data files

## danbooru_tags.csv (bundled)

Danbooru tag vocabulary used by `GET /api/tags/suggest` (tag autocomplete).

- Source: [DominikDoom/a1111-sd-webui-tagcomplete](https://github.com/DominikDoom/a1111-sd-webui-tagcomplete)
  (`tags/danbooru.csv`), MIT License.
- Shape: `tag,category_code,post_count,"alias1,alias2,..."` sorted by post
  count descending. Category codes: 0 general, 1 artist, 3 copyright,
  4 character, 5 meta.
- Loaded lazily by `services/tag_suggest_service.py`. If the file is
  missing the endpoint degrades to library-tags-only suggestions.
- Popular character tags missing from this dump are merged at load time
  from `danbooru_characters.csv` (StoryAura, MIT).

## danbooru_zh.csv (bundled, MIT)

Chinese / Japanese tag aliases enabling CJK fuzzy queries (typing 长发
suggests `long_hair`) and zh subtitles in suggestion dropdowns.

Derived by `scripts/build_danbooru_assets.py` from
[StoryAura/Danbooru-Dataset-csv](https://huggingface.co/datasets/StoryAura/Danbooru-Dataset-csv)
(MIT License; see `STORYAURA_LICENSE.txt`). Tags and wiki text originate
from [Danbooru](https://danbooru.donmai.us/); original images are not
included and remain copyright of their authors.

- Search order: `<DATA_DIR>/danbooru_zh.csv` (survives upgrades — preferred),
  then `backend/assets/danbooru_zh.csv`.
- Accepted shape: CSV where column 1 is the tag name and column 2 is a
  comma-joined list of CJK aliases. A header row is auto-detected.
- A personal `tags_enhanced.csv` drop-in from the DanbooruSearch HF space
  still works if the user prefers that file; it is GPL-3.0 so we do not
  ship it. The bundled StoryAura table is the default.

## everyday_tag_names.csv (bundled, written for this program)

The word somebody would actually type or expect to read, for the 12,678 most
used tags (about 9,100 ordinary ones and art styles, 3,500 series and characters): `umbrella` is 伞,
also 雨伞, 阳伞 and "parasol". `danbooru_zh.csv` covers far more tags, but its
first name is often a description or a mistranslation, so for these tags the
words here are shown and matched first. Where that table left a word in English
("watson十字"), the name is only searched and the tag itself is shown.

- Shape: `tag,zh,zh_more,ja,en_more,alone,if_here`. `zh` is the name shown on
  screen; `zh_more`, `ja` and `en_more` only help searching. A column may hold
  several names, divided by `|`.
- `alone` and `if_here` repeat names of series and characters that need care.
  `alone`: the name is also an ordinary word (日常, 花火, 夜) and counts only when
  it is typed by itself. `if_here`: the name reads like a description (龙与虎) and
  counts only when a picture of the library has the tag.
- Read by `services/everyday_names.py`; used by the tag suggestions, by
  Chinese words in the Gallery search and by the closest pictures under its
  results (`services/word_meanings.py`, `services/closest_search.py`).
- A personal `<DATA_DIR>/danbooru_zh.csv` wins over it.

## traditional_to_simplified.txt (bundled, Apache-2.0)

Traditional characters and their simplified ones, one pair a line, so that 雨傘
finds what 雨伞 finds. From [OpenCC](https://github.com/BYVoid/OpenCC)
(`data/dictionary/TSCharacters.txt`, Apache License 2.0; see
`OPENCC_LICENSE.txt`), the first simplified character of each line, plus 著 → 着.
Only the comparison uses it: what is shown on screen is never converted.

## danbooru_characters.csv / danbooru_character_names.txt (bundled, MIT)

Character metadata from the same StoryAura dump:

- `danbooru_characters.csv` — `tag,copyright,parent_tag,post_count` for
  `GET /api/tags/info` (series / parent) and for extra vocabulary rows.
- `danbooru_character_names.txt` — popular character names used by
  `tag_rules.categorize_tag` so Dataset Maker can color character tags
  before any WD14 model is downloaded.

Regenerate all StoryAura-derived files with:

```
python scripts/build_danbooru_assets.py --download --source tmp/storyaura
```

## danbooru_implications.csv (bundled) + danbooru_implications_ext.csv

Curated high-confidence core implication pairs, plus parent_tag edges
derived from StoryAura (MIT). A present child collapses its (transitive)
parents at export when the user enables the toggle. Extend or override by
dropping a CSV at `data/danbooru_implications.csv` (same 2-column format;
all three files are merged). Keep the graph acyclic.

## siglip2_check.npy (bundled)

The vector SigLIP 2 (`siglip2.py`, Apache-2.0) gives the picture that
`siglip2.check_picture()` draws, computed on the processor: 768 half-precision
numbers. A graphics card has to answer the same (cosine above 0.999) before
the program trusts it with the pictures. Make it again only when the pinned
model changes.
