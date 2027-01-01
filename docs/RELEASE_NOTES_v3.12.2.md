## v3.12.2 — 硬盘接回来图就回来 / Pictures Return With Their Drive

硬盘拔掉再接上，图片会自己回来，标签和合集都在。图片正在显示时，撤销移动和保存也不再失败。

Pictures come back with their drive. Undo and saving no longer fail while one is shown.

---

## Fixed / 修复

- **Pictures come back when their drive is back / 硬盘接回来，图片也会自己回来**: after a drive had been unplugged for a while, its pictures stayed away, and the bar over the gallery said their files had been deleted and offered to clear the records, although every file was there again. Clearing took the tags, ratings and collections with it. The pictures now come back by themselves, with everything on them, and a record whose file is there is never cleared.
  - 以前硬盘拔掉一阵子再接上，那些图片不会回来，图库上方还会说文件已被删除、建议清掉记录，其实文件都在；一清，标签、评分和合集就跟着没了。现在图片会自己回来，文件还在的记录绝不会被清掉。
- **Undo of a move always finishes / 撤销移动不会再卡住**: when the page was just loading one of the moved pictures, Undo left that file in both folders and every further Undo was refused. It now waits for the picture; one that stays in use is left whole where it is, and Undo can be pressed again. A picture that was removed and imported again in between goes back too.
  - 页面正好在读某张图时，撤销以前会在两个文件夹里各留一份，之后再撤销都会被拒绝。现在会先等一下；一直被占用的图就留在原处，可以再按一次撤销。
- **Saving over a picture that is being shown works / 保存正在显示的图不会再失败**: edited information, a censored picture, a mask, or a training set exported into the same folder again failed with "the file is open in another program", and that program was this one.
  - 保存改过的信息、打码后的图、遮罩，或再次导出到同一个文件夹的训练集，以前会说“文件被另一个程序打开”，其实就是本程序自己在读。
- **What could not be read is no longer called empty / 读不到，不再说成“没有”**: when an answer was late or failed, people with a full library read "No folders yet" or "The library is empty". The program now says that it is loading or could not read it, with a button to try again.
  - 以前程序回得慢或出错时，图片明明都在，却会显示“还没有文件夹”“图库还是空的”。现在会说正在加载，或者说没能读到，并可以按“重试”。
- **What you chose is still chosen after a restart / 重新打开后，选过的东西都还在**: the order of the gallery and its reverse, the marked tab of a saved filter, and the size of the censor brush.
  - 图库的排序和反向、保存过的筛选所在的标签、打码画笔的大小。
- **Images can be taken out of a collection / 图片可以从合集拿出来了**: in the selection bar and the right-click menu while a collection is shown, with Undo; the images stay in the gallery.
  - 打开一个合集时，选择栏和右键菜单里都有“从合集拿出”，可以撤销，图片仍留在图库里。
- **The folder list stays the way you left it / 文件夹列表会记住**: open and closed folders are as they were after a restart, and "ComfyUI/output" is no longer listed as "output" alone.
  - 文件夹展开或收起，重新打开程序后还在；“ComfyUI/output” 也不再只写 “output”。
- **Every number follows when images leave / 图片拿走后，每个数字都会跟着变**: folders, collections, tabs and the duplicates window are counted again. Favorites that are imported again have their hearts at once.
  - 文件夹、合集、上方标签和清理重复图片的窗口都会重新计算；重新导入的收藏图马上有红心。
- **A second set into the same folder / 第二套图导出到同一个文件夹**: when the file names were taken, nothing went out. Now one press numbers it on after the files that are there.
  - 以前文件名撞上时，一张也不会导出。现在按一下就从已有的编号接着往下排。
- **The training set page says what is so / 训练集页面不再显示过时的内容**: clearing the set takes the last picture's tags and the trigger word with it (one press puts the word back), and a save you answered "No" to no longer says "Saving...".
  - 清空数据集后，上一张图的标签和旧的触发词不再留着（触发词按一下就能放回来）；保存前选了取消，也不再一直显示“保存中...”。
- **Nothing you typed is lost on the way / 刚写的字不会丢**: Esc in a note keeps your words, and OK in the Move and Copy window stays in its place while you type.
  - 写备注时按 Esc 会保存；在“移动”和“复制”窗口里输入路径时，“确定”不再跳位置。
- **Words that fit / 字看得全、说得对**: nothing is cut in wide letters, the names of folders many levels down can be read, messages call a button what it is called, and two quick presses on Back go one step at a time.
  - 字体较宽时不再切字，层数很多的文件夹也看得到名字，说明里的按钮名和画面一致，快速连按两次“返回”每次只退一步。

Everything in detail / 全部细节: [CHANGELOG](https://github.com/Rinne414/sd-image-sorter/blob/main/CHANGELOG.md)。

---

## Upgrading / 升级注意

- If the bar over your gallery offers to clear missing images of a drive that was unplugged: do not clear them before this update. / 如果图库上方建议清掉某个拔掉过的硬盘上的图片，更新之前先不要清。
- From 3.12.0 or older the update still runs the old way, because the updater of the version you have now does it. If the program does not open afterwards, unpack the full package over the folder: your library, settings and models stay. From 3.12.1 on, a failed update puts the old version back by itself. / 从 3.12.0 或更早的版本更新，用的还是旧的更新器。万一更新后程序打不开，把完整包解压到原来的文件夹覆盖即可，图库、设置和模型都会留着。从 3.12.1 起，更新失败会自动换回旧版。
- Your library, settings and pictures stay as they are, and the database format does not change. / 图库、设置和图片都不变，数据库格式也不变。

---

## Validation / 验证

The full test suites run on GitHub for this version (Linux with every browser test, Windows and macOS): see the [CI runs](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml).
  - 完整测试在 GitHub 上运行（Linux 含全部浏览器测试，另有 Windows 和 macOS），见 [CI 记录](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml)。

---

## ⬇️ Which file should I download? / 我该下载哪一个？

**Windows → `sd-image-sorter-v3.12.2-windows-portable.zip`** — extract, double-click `SD Image Sorter.exe` (desktop program) or `run-portable.bat` (browser mode).

**Linux portable x86_64 → `sd-image-sorter-v3.12.2-linux-portable-x86_64.tar.gz`** — extract, run `./run-portable.sh`.

**Linux portable aarch64 → `sd-image-sorter-v3.12.2-linux-portable-aarch64.tar.gz`** — for ARM Linux, Raspberry Pi 5, and Graviton.

**Linux source install → `sd-image-sorter-v3.12.2-linux.tar.gz`** — for systems with Python 3.12+.

**Do NOT download / 不要下载：**
- `sd-image-sorter-v3.12.2-app-patch.zip` — in-app updater only / 仅供更新器
- `sd-image-sorter-v3.12.2-release-manifest.json` — updater metadata / 更新器元数据

---

## Checksums

The checksums are on the [release page](https://github.com/Rinne414/sd-image-sorter/releases/tag/v3.12.2) and in the release manifest. / 校验和见发布页和 release manifest。
