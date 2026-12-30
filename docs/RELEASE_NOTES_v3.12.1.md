## v3.12.1 — 更新更可靠 / Safer Updates

更新失败或中途被打断时，会换回原来的版本、重新打开并说明原因，不再剩下一半新一半旧。建议所有人更新。

A failed update now brings your old version back and says why. Recommended for everyone.

---

## Fixed / 修复

- **An update is all or nothing / 更新不会再停在一半**: when one file could not be written (a virus scanner held it, the disk was full), the update stopped half way: some files new, some old, the program stayed closed and nothing said why. Now a file in use is tried again for 15 seconds. When that does not help, every file goes back to the version you had, the program opens again, and the page says which file it was and offers another try.
  - 以前只要有一个文件写不进去（被杀毒软件占用、硬盘满了），就会剩下一半新一半旧，程序不再打开，也不说原因。现在被占用的文件会等 15 秒再试；还是不行，就把所有文件换回原来的版本、重新打开程序，并在页面上说明是哪个文件，也可以再试一次。
- **An update that is cut off is undone / 更新被打断会自动换回**: when the power goes off or somebody ends the updater in the middle, the next start puts the old files back first, also after the folder was renamed or copied. When their copies are gone, nothing is taken away and the page says that the full package is needed.
  - 更新途中停电或更新器被关掉，下次打开程序时会先把旧文件换回来，文件夹改了名或复制到别处也一样。如果旧文件的备份已经不在，就什么都不删，并说明需要下载完整包。
- **The page that installed the update loads the new version / 按更新的页面会自己换成新版本**: in a browser it kept showing "Applying update and restarting..." although the new version was already running. If the program does not come back within ten minutes, the page says so.
  - 在浏览器里，那个页面以前会一直停在“正在应用更新并重启…”，其实新版本早就开好了。十分钟还没回来，页面会告诉你。
- **The old window after an update closes / 更新后留下的旧窗口会正常关闭**: a key pressed in it could run lines of the new launcher file, up to a window that never came to an end.
  - 以前按任意键后，可能会接着执行新启动文件里的内容，甚至一直停不下来。
- **Linux: the program opens again after an update / Linux 更新后能再打开**: an update inside the program took `run-portable.sh` away, so the portable program closed and could not be started any more, and `./run.sh` was refused because it had lost its permission to run. Started with `run.sh`, the program said right after an update that its port was in use, and stayed closed.
  - 以前在程序里更新会把 `run-portable.sh` 删掉，便携版关掉后就再也打不开；`./run.sh` 也会因为少了执行权限而被拒绝；用 `run.sh` 打开的，更新后还会说端口被占用而打不开。

What 3.12.0 brought (data safety, Make a set, search with everyday words) is on [its page](https://github.com/Rinne414/sd-image-sorter/releases/tag/v3.12.0). / 3.12.0 的内容（资料安全、做一套图、用平常的话搜索）见[它的页面](https://github.com/Rinne414/sd-image-sorter/releases/tag/v3.12.0)。

---

## Upgrading / 升级注意

- An update is done by the updater of the version you have now. So the step to 3.12.1 still runs the old way, and every update after it is protected. If the program does not open after this step, unpack the full package of 3.12.1 over the folder: your library, settings and models stay.
  - 更新是由你现在这个版本的更新器来做的。所以升级到 3.12.1 的这一次还是旧的做法，从下一次更新开始才有保护。万一这次更新后程序打不开，把 3.12.1 的完整包解压到原来的文件夹覆盖即可，图库、设置和模型都会留着。
- Linux portable: if `run-portable.sh` is already gone after an earlier update, do the same: unpack the full package over the folder.
  - Linux 便携版：如果之前更新后 `run-portable.sh` 已经不见了，同样把完整包解压到原来的文件夹覆盖。
- Your library, settings and pictures stay as they are, and the database format is the same as in 3.12.0.
  - 图库、设置和图片都不变，数据库格式和 3.12.0 相同。

---

## Validation / 验证

The full test suites run on GitHub for this version (Linux with every browser test, Windows and macOS): see the [CI runs](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml).

By hand, with the real packages: the desktop program and `run-portable.bat` on Windows, and both Linux packages on Ubuntu, were updated from 3.12.0 to this version and from this version to a later test version. An update was ended in the middle, and a file was kept from being written: each time the old version came back whole, opened again, and the page said why.

Not tried by hand: a real power cut, and an update on ARM Linux.
  - 完整测试在 GitHub 上运行（Linux 含全部浏览器测试，另有 Windows 和 macOS），见 [CI 记录](https://github.com/Rinne414/sd-image-sorter/actions/workflows/ci.yml)。用真正的安装包亲手试过：Windows 的桌面程序和 `run-portable.bat`，以及 Ubuntu 上的两种 Linux 包，都从 3.12.0 更新到这个版本，再从这个版本更新到之后的测试版本。更新到一半强制关掉、让一个文件写不进去，每次都完整换回旧版本、重新打开，页面也说明了原因。
  - 没有亲手试过：真的停电，以及在 ARM Linux 上更新。

---

## ⬇️ Which file should I download? / 我该下载哪一个？

**Windows → `sd-image-sorter-v3.12.1-windows-portable.zip`** — extract, double-click `SD Image Sorter.exe` (desktop program) or `run-portable.bat` (browser mode).

**Linux portable x86_64 → `sd-image-sorter-v3.12.1-linux-portable-x86_64.tar.gz`** — extract, run `./run-portable.sh`.

**Linux portable aarch64 → `sd-image-sorter-v3.12.1-linux-portable-aarch64.tar.gz`** — for ARM Linux, Raspberry Pi 5, and Graviton.

**Linux source install → `sd-image-sorter-v3.12.1-linux.tar.gz`** — for systems with Python 3.12+.

**Do NOT download / 不要下载：**
- `sd-image-sorter-v3.12.1-app-patch.zip` — in-app updater only / 仅供更新器
- `sd-image-sorter-v3.12.1-release-manifest.json` — updater metadata / 更新器元数据

---

## Checksums

| File | SHA-256 |
|---|---|
| `sd-image-sorter-v3.12.1-app-patch.zip` | `5df7d3f35a236e0c316f275394859450a232ffc8dc6d568717f8f534fa358766` |
| `sd-image-sorter-v3.12.1-linux-portable-aarch64.tar.gz` | `ad1932a2a58de173d9d8d32835748cebc1fa9642035141cbabe47ff47eaebe37` |
| `sd-image-sorter-v3.12.1-linux-portable-x86_64.tar.gz` | `7e846ae8912542d406a16e0afc8580f2ada674a058144c0ee9fa0358b1ca9cb4` |
| `sd-image-sorter-v3.12.1-linux.tar.gz` | `e95124c1221fbaa1915f3eaad3a710d984656be3e06bc093159d2d8572aa3792` |
| `sd-image-sorter-v3.12.1-release-manifest.json` | `310bb9b246854fc27114fca9d27e07c41e3e8e3d15dbe6827eef30e886879024` |
| `sd-image-sorter-v3.12.1-windows-portable.zip` | `2126d28d192546aca445840c0193f57da46140835679aa8e7c7d6d6d7dc50970` |
