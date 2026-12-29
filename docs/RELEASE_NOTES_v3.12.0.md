## v3.12.0 — 修正丢资料 + 做一套图 + 日常搜索 / Data Safety + Make a Set + Search

修好多处会丢资料的问题，建议所有人更新。新增“做一套图”、用平常的话搜索、更准的打标和自动打码。

Fixes several ways to lose data. New: Make a Set, everyday-word search.

---

## Fixed / 修复

**Data safety / 资料安全**

- **Changing a picture's info keeps the rest of it / 改图片信息不再清掉其他内容**: the form in the large view showed seed, sampler, steps and CFG as empty although the file has them, and saving any change removed them from the file; a NovelAI picture lost its negative prompt. The form now shows what the file says, and what you did not change stays as it was.
  - 大图里的修改表单以前把种子、采样器、步数、CFG 显示成空白（文件里其实有），存任何一项改动都会把它们从文件里清掉；NovelAI 图还会丢掉负面提示词。现在表单显示文件里的内容，没改的部分原样保留。
- **Covers you approved stay on the picture / 审核通过的打码不会再消失**: since 3.5.0, "Approve & Next" in the censor editor put the cover on and the next picture took it off again, so the picture was saved uncovered. If you used that button, look at those pictures again. Covers that are not saved yet now also survive a reload, a crash or closing the program.
  - 从 3.5.0 起，打码编辑器的“通过并下一张”把遮盖放上去，切到下一张时又拿掉，存出来的图就像没打过码。用过这个按钮的话，请再检查一次那些图。还没存档的打码，现在刷新、崩溃或关掉程序也不会丢。
- **Favorites go along when a file moves / 移动文件不再丢收藏**: moving, sorting or renaming a picture, or renaming its folder, silently took its heart away.
  - 以前移动、分类、改名，或给文件夹改名，收藏会不声不响地消失。
- **Stars and hearts decide which duplicate stays / 打的星和收藏决定重复的图留哪张**: "Keep best everywhere" could send a picture you had rated or favorited to the Recycle Bin and keep another copy. A favorite is never picked for removal now.
  - “全部保留最佳”以前可能把你打过星或收藏过的图放进回收站，留下另一份。现在收藏的图不会替你勾上。
- **"Overwrite" never costs an original / 选“覆盖”不会再盖掉原图**: an export could write over a picture of the same name in the folder, also over an original of your library. Originals are left alone now, and other replaced files go to the Recycle Bin first.
  - 导出时选“覆盖”，以前会直接盖掉同名的图，连图库的原图也一样。现在原图不动，其他被换掉的文件先进回收站。
- **An action stays with the library and the picture it was started on / 在哪个图库、哪张图上按的，就只动那里**: after switching the library, or going on to the next picture, "Select all matching", "Keep best everywhere", Auto-Separate, tagging and late results could still land on the wrong ones.
  - 换了图库或切到下一张之后，“全选符合的图”、“全部保留最佳”、自动分类、打标和晚到的结果，以前可能落到别的图库或别的图上。
- **The desktop window asks before unsaved work is lost / 桌面窗口关闭前会先问**: Quit closed the page without a word, and a cover that was not saved was gone.
  - 以前按退出会直接关掉页面，没存的打码就没了。

**Security / 安全**

- **A crafted picture can no longer run code in the program or freeze it / 特制的图片不能再在程序里执行代码，也不能让它卡死**: names in a picture's data are only ever text now, and the browser is told to run the program's own files and nothing else. Starlette, filelock and Electron (44.13.3, Windows package) are updated for their published advisories.
  - 图片数据里的名字现在只会当成文字，浏览器也只执行程序自己的文件。Starlette、filelock 和 Electron（44.13.3，Windows 完整包）按已公布的安全公告更新。

**New / 新增**

- **Make a set / 做一套图**: from new pictures to a finished set on one page. Pictures of the same prompt stand side by side, so you keep the best of a roll with a click or a number key; then the program covers what it finds, you fix the rest, put them in order and export into a new folder without prompts or settings. No file is deleted.
  - 从新图片到能发布的一套，都在一页里做完：同一组提示词的图排在一起，点一下或按数字键留下最好的；程序先打码，漏掉的自己补，排好顺序，再导出到新文件夹，提示词和参数都会去掉。不会删除任何文件。
- **Search with everyday words / 用平常的话搜索**: "girl reading under a tree" or 下雨天撑伞的女孩 now finds pictures: exact results first, then the closest ones, in Chinese, Japanese or English, with "without glasses", series names (原神) and small typing slips. "Yesterday", "landscape" or "made with NovelAI" set the filters. No model and no download.
  - 搜“下雨天撑伞的女孩”现在找得到了：完全符合的排最前，后面接最接近的；中文、日文、英文都可以，“没戴帽子”、作品名（原神）、打错一个字母也看得懂。“昨天的”“横图”“用 NovelAI 生成的”会直接变成筛选条件。不需要模型，也不用下载。
- **Search by what pictures show, optional / 按画面内容搜索（可选）**: with one more model (658 MB) the search also looks at the pictures themselves. In a test with 620 searches the right picture came first 73 times in 100, before 56.
  - 多装一个模型（658 MB）后，搜索也会看画面本身。620 次测试搜索里，正确的那张排第一的比例从 56% 升到 73%。

**Better / 改进**

- **One tagger that knows the characters / 认得角色的打标模型**: Haruka-Tagger (about 800 MB, downloaded on first use) is now the preselected tagger. On 500 pictures of a real library it named 85% of the characters; SwinV2 named 39%. A tagger you chose yourself stays.
  - 现在预选 Haruka-Tagger（约 800 MB，第一次使用时下载）。在一个真实图库的 500 张图里认出 85% 的角色，SwinV2 是 39%。你自己选过的模型不变。
- **Automatic covers miss far less in anime pictures / 二次元图片的自动打码漏得少多了**: two detectors look together (one download of about 106 MB). On 1,075 generated pictures they found 84 to 96% of the parts to cover, depending on the part; the detector a new installation had until now found 5 to 70%. They still miss some, so look the pictures through before you post them.
  - 两个专门的模型一起找（下载一次，约 106 MB）。在 1,075 张生成的图片上，各部位找到 84% 到 96%；以前新装好时只有 5% 到 70%。还是会有漏的，发布前请自己看一遍。
- **Remove background works / “去除背景”真的能用了**: with a before and after view and clean hair edges (BiRefNet, 467 MB).
  - 有去除前后的对比，头发边缘干净（BiRefNet，467 MB）。
- **AI descriptions / AI 描述**: ToriiGate stops where its text ends (it ran on for 2 to 4 times the time), Cancel stops it, and a run survives a reload.
  - ToriiGate 写完就停（以前会多跑 2 到 4 倍的时间），按取消会真的停下，刷新页面后也会接着跑。
- **Graphics card and processor / 显卡和处理器**: models that are no longer used make room for the next one, and on a PC without a usable NVIDIA card finding what to cover takes about half as long.
  - 用完的模型会让出显存给下一个；没有可用 NVIDIA 显卡的电脑，找要打码的地方只要大约一半的时间。
- **Chinese / 中文**: 8,800 tags and 3,500 series and characters have the names people really use, and the program's messages follow the interface language.
  - 8,800 个标签、3,500 个作品和角色改用大家真正在用的叫法；程序的提示也跟着界面语言走。

About 250 smaller changes are in [CHANGELOG.md](https://github.com/Rinne414/sd-image-sorter/blob/main/CHANGELOG.md). / 另外约 250 项较小的改动见 CHANGELOG.md。

---

## Upgrading / 升级注意

- Your library, settings and pictures stay as they are, and the database format is the same as in 3.11.0. The information of every picture is read once more: for folders that take in new pictures by themselves right at the first start, for the others at their next import or rescan. That one time takes longer; you can go on working.
  - 图库、设置和图片都不变，数据库格式和 3.11.0 相同。每张图片的信息会重读一次：会自动收新图的文件夹在第一次启动时就读，其他文件夹等下次导入或重新扫描时读。只有那一次比较久，期间可以照常使用。
- After "Check Update" the program opens again by itself; give it about half a minute. (Started with `run-portable.bat`, earlier versions closed for an update and stayed closed.)
  - 按“检查更新”后，程序会自己重新打开，大约要半分钟。（以前用 `run-portable.bat` 启动时，更新后关掉就没再打开。）
- "Check Update" brings everything except the new desktop window. For Electron 44.13.3, download the Windows package.
  - “检查更新”会带来除了桌面窗口以外的全部内容。想要新的 Electron 44.13.3，请下载 Windows 完整包。
- Not tried on real hardware: AMD and Intel graphics cards, and an NVIDIA card with 8 GB.
  - 没有在真实硬件上试过：AMD 和 Intel 显卡，以及 8 GB 的 NVIDIA 显卡。

---

## Validation / 验证

The full test suites run on GitHub for this version (Linux with every browser test, Windows and macOS): see the [CI runs](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml). By hand, on Windows with an NVIDIA RTX 3090: a 3.11.0 library was updated by the program's own updater and kept every picture, star, favorite and prompt; a fresh install was opened page by page, empty and with pictures.

Not tried by hand: AMD and Intel cards, NVIDIA cards with 8 GB, and a complete training run with an exported set.
  - 完整测试在 GitHub 上运行（Linux 含全部浏览器测试，另有 Windows 和 macOS），见 [CI 记录](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml)。在 Windows 和 NVIDIA RTX 3090 上亲手试过：用程序自己的更新功能把 3.11.0 的图库升级上来，图片、星级、收藏和提示词都在；全新安装后，空图库和有图片时每一页都打开过。
  - 没有亲手试过：AMD 和 Intel 显卡、8 GB 的 NVIDIA 显卡，以及用导出的训练集跑完一次训练。

---

## ⬇️ Which file should I download? / 我该下载哪一个？

**Windows → `sd-image-sorter-v3.12.0-windows-portable.zip`** — extract, double-click `SD Image Sorter.exe` (desktop program) or `run-portable.bat` (browser mode).

**Linux portable x86_64 → `sd-image-sorter-v3.12.0-linux-portable-x86_64.tar.gz`** — extract, run `./run-portable.sh`.

**Linux portable aarch64 → `sd-image-sorter-v3.12.0-linux-portable-aarch64.tar.gz`** — for ARM Linux, Raspberry Pi 5, and Graviton.

**Linux source install → `sd-image-sorter-v3.12.0-linux.tar.gz`** — for systems with Python 3.12+.

**Do NOT download / 不要下载：**
- `sd-image-sorter-v3.12.0-app-patch.zip` — in-app updater only / 仅供更新器
- `sd-image-sorter-v3.12.0-release-manifest.json` — updater metadata / 更新器元数据

---

## Checksums

| File | SHA-256 |
| --- | --- |
| `sd-image-sorter-v3.12.0-windows-portable.zip` | `b7e47b5406c8a52798114184199f08473ef0d074b78ce87765fffeea20ead202` |
| `sd-image-sorter-v3.12.0-linux-portable-x86_64.tar.gz` | `58db6c2e56dec6bdca1e0fc65c8948052f6bca1bd8a8faefe643e887523f341c` |
| `sd-image-sorter-v3.12.0-linux-portable-aarch64.tar.gz` | `abc4284ae53122b5c0b7fb317b41aced3014a0322b6679d2a14db7eb69c716de` |
| `sd-image-sorter-v3.12.0-linux.tar.gz` | `bf47e947dbacc980f82e67010555e280070aaf03dd1ecd72a5a9496ff43df503` |
| `sd-image-sorter-v3.12.0-app-patch.zip` | `9c134099c3b22c801e46de50666c4175785c2181ec62e1824388c55ed20983cf` |
| `sd-image-sorter-v3.12.0-release-manifest.json` | `abece88b8575fdf17402f5ab7707b8384165f67b6129544c5e35f7741f040297` |
