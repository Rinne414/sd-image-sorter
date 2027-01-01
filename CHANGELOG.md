# Changelog

All notable changes to SD Image Sorter will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.12.2] - 2027-01-02

### Fixed / 修复

- **Pictures come back when their drive is back**: after a drive had been unplugged for a while, its pictures stayed away, and the bar over the gallery said their files had been deleted and offered to clear the records, although every file was there again. Clearing took the tags, ratings and collections with it. The pictures now come back by themselves, with everything on them, and a record whose file is there is never cleared.
  - **硬盘接回来，图片也会自己回来**：硬盘拔掉一阵子再接上，以前那些图片不会回来，图库上方还会说文件已被删除、建议清掉记录，其实文件都在。一清，标签、评分和合集就跟着没了。现在图片会自己回来，标签、评分和合集都在；文件还在的记录，绝不会被清掉。
- **Undo of a move waits until the picture is free**: when the page was just loading one of the moved pictures, Undo left that file in both folders and every further Undo was refused, because "another file with that name is already there". It now waits for the picture, and a file that stays in use is left whole where it is, so Undo can be pressed again. An export that moves pictures waits in the same way.
  - **撤销移动会等图片空出来**：页面正好在读某张图时，撤销以前会在两个文件夹里各留一份，之后再撤销都会说“已经有另一个同名文件”。现在会先等一下；一直被占用的图就留在原处，可以再按一次撤销。用“移动”方式导出训练集也一样会等。
- **The folder list stays the way you left it**: which folders are open and which are closed is there again after the program was closed. A folder like "ComfyUI/output" is no longer listed as "output" alone.
  - **文件夹列表会记住**：哪些文件夹展开、哪些收起，关掉程序再打开还在。“ComfyUI/output” 这样的文件夹也不再只写 “output”。
- **Undo of a move also finds a picture that was removed from the library and imported again**: that file used to stay in the new folder, "no longer in the library".
  - **撤销移动认得重新导入的图**：移动之后从图库移除又导入回来的图，以前会留在新文件夹，说“已经不在图库里”。
- **A folder path typed into the import window replaces the last one**: it was written behind it, and the folder was not found.
  - **导入窗口里直接打新路径就行**：以前新打的字会接在上次的路径后面，结果找不到文件夹。
- **Settings say what "30 minutes" is**: in the pro look the row "Background" showed the time alone; it now says "Unload unused AI models after", the same word as the button beside it.
  - **设置里写清楚 “30 分钟” 是什么**：pro 外观的“后台”那一行以前只有时间，现在写着“闲置的 AI 模型多久后释放”。
- **The list of shortcuts says what Esc does when nothing is open**: it goes to the entry page.
  - **快捷键列表写清楚 Esc**：没有弹窗时按 Esc 会回到入口页。
- **The line under the color chart names what the buttons do**: it spoke of "Split" and "Luma", and no button has those names.
  - **颜色分布下面那句话说的就是那几个按钮**：以前写的名字跟按钮对不上。
- **Saving over a picture that is being shown works**: when the page was still loading the picture, a save of edited information, a censored picture, a mask or a training set exported into the same folder again failed at once with "the file is open in another program", and that program was this one. The save now waits for it, about two seconds at most.
  - **保存正在显示的图不会再失败**：页面还在读那张图时，保存改过的信息、打码后的图、遮罩，或再次导出到同一个文件夹的训练集会马上失败，说“文件被另一个程序打开”，其实就是本程序自己在读。现在会先等它读完，最多约两秒。
- **Favorites come back with their files**: a favorite that was removed from the library and imported again had no heart until the program was opened the next time. The number over the gallery also follows at once when pictures leave or enter the collection that is shown.
  - **重新导入的图，收藏马上认得**：从图库移除又重新导入的收藏图，以前要重开程序才有红心。正在看的合集里拿出或加入图片后，上方的数字也会马上更新。
- **An exported list keeps the name of its library**: with a Chinese name the file was called "library-export-_.json".
  - **导出的清单用图库的名字**：图库取中文名时，导出的文件以前叫 “library-export-_.json”。
- **The training set page says what is so**: after clearing the set, the tags of its last picture stayed on the page; and when you answered "No" to the question that comes before saving, the page went on saying "Saving...".
  - **训练集页面不再显示过时的内容**：清空数据集后，上一张图的标签还留在页面上；保存前的询问选了取消，页面却一直显示 “保存中...”。
- **The picture you send to Censor is the one you see**: with others still waiting in the queue, the page went on showing an older one.
  - **送去打码的图就是打开的那张**：队列里还有没做完的图时，页面以前会停在旧的那张。
- **Sorting keys without a folder say so**: S read "Delete" and D "Best" although no folder was set, and a press only said that the key is not configured.
  - **没选文件夹的分类键会直说**：没设置文件夹时，S 键以前写着 “Delete”、D 键写着 “Best”，按下去却只提示没有设置。
- **The order of the gallery is kept**: the order chosen in the sort menu, and its reverse, is there again the next time the program opens. It used to go back to the newest first unless a filter had been changed after it.
  - **图库的排序会记住**：在排序菜单里选的顺序，以及有没有反过来，下次打开程序还在。以前只换排序、没有再动筛选的话，重开后会变回最新的在前。
- **The tabs over the gallery no longer say "undefined"**: with a big library the first pictures are there before the library has been counted. The tabs show "…" until then.
  - **图库上方的标签不再显示 “undefined”**：图库很大时，图片会比统计数字先出来，在数完之前标签显示“…”。
- **What could not be read is no longer called empty**: when an answer was late or failed, the program said "No folders yet", "No collections yet", "No images in the library yet" or "The library is empty" to people with a full library. It now says that it is loading, or that it could not be read, with a button to try again. A failed check of the similar search no longer says that its model is missing.
  - **读不到，不再说成“没有”**：以前程序回得慢或出错时，图片明明都在，却会显示“还没有文件夹”“还没有合集”“图库里还没有图片”“图库还是空的”。现在会说正在加载，或者说没能读到，并可以按“重试”。相似搜索的检查失败时，也不会再说缺少模型。
- **An unplugged drive is no longer "no folders yet"**: when none of the original files could be found, the folder list told people to scan a folder first. It now says that the folders of these images cannot be found, and why.
  - **硬盘没接上，不再说成“还没有文件夹”**：原文件一个都找不到时，文件夹栏会叫你先去扫描。现在会说这些图的文件夹找不到了，以及可能的原因。
- **Two quick presses on Back no longer leave the program**: when the computer was busy and Back closed a window, a second press right after it could skip the page before and leave the program. It now goes one step at a time.
  - **快速连按两次“返回”，不会再离开程序**：电脑忙的时候，第一次“返回”刚关掉一个窗口，紧接着再按一次，以前可能跳过前一页、直接离开程序。现在每按一次只退一步。
- **Folders many levels down can be read**: each level moved the names further in, until only a letter or two was left in a narrow window. Many levels now share the room, and where a row also shows the folders before the name, those give way first. The line about missing originals above the gallery takes a second line instead of ending in "…".
  - **层数很多的文件夹也看得到名字**：以前每深一层，名字就往右缩一点，窗口较窄时最后只剩一两个字。现在层数多时缩进会变窄；一行里还写着上层文件夹时，先缩短的是上层文件夹。图库上方「找不到原文件」那行字放不下时会换行，不再被截断。
- **Nothing is cut in wide letters**: on computers with wider letters, as on many Linux systems, the colour shares beside the large picture stood out of their frames and a sentence of the style map lost its end.
  - **字体较宽时也不再切字**：在字体较宽的电脑上（很多 Linux 都是），大图旁边的颜色占比会超出方框，画风地图上的一句说明会少掉后半段。
- **A text file written right after its picture is found**: when the program had just read a picture and its caption file (`.txt`, `.json`, `.xmp`) appeared in the same few milliseconds, the caption stayed unseen until something else changed in the folder.
  - **图片刚读完就写进来的说明文件，不再被漏掉**：程序刚读过一张图，它的说明文件（`.txt`、`.json`、`.xmp`）在几毫秒内才出现时，以前会一直读不到，要等文件夹里又有别的变动才会读。
- **A style file that got lost no longer restarts the page**: when the computer had no connection to spare while the page opened, the page loaded itself again a moment later, also when somebody had already begun something. A lost style file is now put back where it belongs and nothing starts again; only a lost program file still makes the page open again, once.
  - **丢了样式文件，不再让整页重来**：打开页面时电脑一时连不上，页面过一会儿会自己重新加载，哪怕你已经开始做事。现在丢的是样式文件就原地补上，不会重来；只有丢了程序文件才会重新打开一次。
- **Messages call a button what it is called**: many told you to press "Prepare / Download" while the button said "Set Up Now", and some help texts named buttons that do not exist. They now use the name you see.
  - **说明里的按钮名和画面上一致**：很多提示叫你点“准备 / 下载”，按钮却写着“立即准备”；有些说明还提到了没有的按钮。现在说的就是画面上看到的名字。
- **A second set into the same folder**: when a published set found its file names taken, nothing went out. Now one press numbers it on after the files that are there.
  - **第二套图导出到同一个文件夹**：以前文件名撞上时，一张也不会导出。现在按一下就从已有的编号接着往下排，再导出。
- **What you chose is shown as chosen after a restart**: with a saved filter on NovelAI images, the gallery showed only those while "All" was marked. The censor brush keeps its size as well. The aesthetic scoring card says whether files or runtime packages are missing.
  - **重新打开后，选过的东西显示得对**：保存过“只看 NovelAI”的筛选后重开程序，图库只显示 NovelAI 的图，标记却停在“全部”，现在会标在对的地方。打码的画笔大小也会记住。美学评分的卡片会说清楚缺的是模型文件还是运行包。
- **Images can be taken out of a collection**: there was only a way in, and "Remove from Gallery" next to it took them out of the whole library. While a collection is shown, the selection bar and the right-click menu have "Take out of the collection", with Undo; the images stay in the gallery.
  - **图片可以从合集拿出来了**：以前只能放进去，旁边的“从图库移除”却会把图片从整个图库拿掉。现在打开一个合集时，选择栏和右键菜单里都有“从合集拿出”，可以撤销，图片仍留在图库里。
- **Every number follows when images leave**: after images were thrown away, removed, moved to another library or cleaned up as duplicates, the list was right but the folders, collections and tabs still showed the old numbers, and the duplicates window still promised the same space. They are all counted again now.
  - **图片拿走后，每个数字都会跟着变**：删除、移除、移到别的图库或清理重复图片以后，以前图片列表是对的，文件夹、合集和上方标签却还是旧数字，清理重复图片的窗口也还写着同样的“可释放”大小。现在全部会重新计算。
- **Clearing the dataset clears its trigger word**: the old one stayed and ended up in the captions of the next character. A message says so, and one press on it puts the word back.
  - **清空数据集时，触发词也一起清空**：以前旧的触发词会留着，接着写进下一个角色的标注里。现在会有提示，按一下就能放回去。
- **Esc in a note keeps your words**: it threw them away without a word. It now leaves the field and saves, like a click elsewhere.
  - **写备注时按 Esc，不再丢字**：以前会直接把刚写的字扔掉。现在和点别处一样，离开输入框并保存。
- **OK stays in its place**: in the Move and Copy window the folder list shrank while you typed, OK jumped up, and a click on its old place closed the window without copying anything.
  - **“确定”不再跳位置**：在“移动”和“复制”窗口里输入路径时，文件夹列表会变短，“确定”往上跳，点在原来的位置就关掉了窗口，什么也没复制。
- **Ticks go when a selection ends**: after sending the selected images on, those in the second part of a search kept their tick.
  - **选择结束后，勾也会消失**：把选中的图片送去别的功能后，搜索结果第二部分的图片以前还留着勾。
- **Errors of the training editor in words**: when the training set could not be loaded, the message showed web addresses and raw data, partly in English on the Chinese page. It now says what did not work and why.
  - **训练集出错时说人话**：以前读不到训练集时，提示里是网址和一串原始数据，中文界面也夹着英文。现在只说哪件事没成、为什么。

## [3.12.1] - 2026-12-31

### Fixed / 修复

- **Linux: the program opens again after an update**: an update inside the program took `run-portable.sh` away, so the portable program closed and could not be started any more, and `./run.sh` was refused because the file was no longer marked as one that may be run. Started with `run.sh`, the program said right after an update that another process used its port, and stayed closed. If this happened to you, unpack the full package over the folder: your library, settings and models stay.
  - Linux：在程序里更新会把 `run-portable.sh` 删掉，便携版关掉后就再也打不开；`./run.sh` 也会因为少了执行权限而被拒绝；用 `run.sh` 打开的，更新后还会说端口被别的程序占用而打不开。现在都不会了。已经遇到的话，把完整包解压到原来的文件夹覆盖即可，图库、设置和模型都会留着。
- **Updating in a browser**: the page that installed the update kept showing "Applying update and restarting..." although the new version was already running. It now loads the new version by itself, and while the files are replaced nothing asks you to open the program by hand. If the program does not come back within ten minutes, the page says so.
  - 在浏览器里更新：按了更新的那个页面会一直停在“正在应用更新并重启…”，其实新版本早就开好了。现在它会自己换成新版本；更新途中也不会再叫你手动打开程序。十分钟还没回来，页面会告诉你。
- **An update is all or nothing**: when one file could not be written (a virus scanner held it, the disk was full), the update stopped half way: some files new, some old, the program stayed closed and nothing said why. Now a file in use is tried again for 15 seconds; when that does not help, every file goes back to the version you had, the program opens again, and the page says which file it was and offers another try. When the power goes off or somebody ends the updater in the middle, the next start puts the old files back, also after the folder was renamed or copied; when their copies are gone, nothing is taken away and the page says that the full package is needed.
  - 更新不会再停在一半：以前只要有一个文件写不进去（被杀毒软件占用、硬盘满了），就会剩下一半新一半旧，程序也不会再打开，更不说原因。现在被占用的文件会等 15 秒再试；还是不行，就把所有文件换回原来的版本、重新打开程序，并在页面上说明是哪个文件，也可以再试一次。更新途中停电或更新器被关掉，下次打开程序时会先把旧文件换回来，文件夹改了名或复制到别处也一样；如果旧文件的备份已经不在，就什么都不删，并在页面上说明需要下载完整包。
- **The old window after an update**: a key pressed in the window that stayed open from before the update could run lines of the new launcher file, up to a window that never came to an end. It now closes as it should.
  - 更新后留在桌面上的旧窗口，按任意键后可能会接着执行新启动文件里的内容，甚至一直停不下来。现在按一下就会正常关闭。
- **Updating from a folder with an unusual name**: with "&" or "^" in the name of the folder the program updated but did not open again, and on a Windows without Unicode as its default a folder with Chinese, Japanese or Korean letters could stop every update.
  - 程序所在的文件夹名字里有“&”或“^”时，更新完不会自己打开；有些 Windows 上，文件夹名含中文、日文或韩文会让每次更新都失败。两个问题都修好了。

## [3.12.0] - 2026-12-29

### Added / 新增

- **Make a set**: from new pictures to a finished set on one page. Pictures of the same prompt are shown side by side as one batch, so you keep the best of a roll with a click or a number key and go on with Enter; the large view flips between them in place. Then the program covers what it finds and you fix what it missed, drag the order, and export into a new dated folder without prompts or settings. It continues where you stopped, and pictures you did not keep are only left out: no file is deleted. On Home, in the More menu and in the function catalog.
  - **做一套图**：从新图片到能发布的一套，都在一页里做完。同一组提示词生成的图排在一起成一批，点一下或按数字键留下最好的，按回车看下一批；看大图时可以在同一位置来回切换对比。接着程序先打码，漏掉的自己补，拖动排好顺序，再导出到当天日期的新文件夹，提示词和参数都会去掉。中途离开会从停下的地方继续；没留的图只是不放进这套，不会删除文件。入口在首页、“更多”菜单和功能目录。

- **Search with everyday words**: the search box only found what stands in a prompt word for word, so "girl reading under a tree" or 下雨天撑伞的女孩 found nothing. The exact results still come first; after the last one the Gallery now shows the pictures that come closest. Every word is looked for by itself in the tags and in the prompts, in Chinese (simplified or traditional), Japanese or English: first the pictures that have all of them, then those that have some. "Without glasses" and 没戴帽子 are understood too. The name of a series finds its characters: 原神 or "genshin impact" brings up everyone from it, although the pictures are only tagged with the character. It says how each word was read and which one no picture has. A slip of the keys still finds the word (umbrela), and when the library only has something more general than what you typed, it says so instead of calling it a match. Pictures that match every word count as results: the numbers and "select all" take them in, sorting, the tag editor and the captions work on them, and they can be opened as one set. No model and no download; in a library of 10,540 pictures an answer usually takes 0.1 to 0.2 seconds. A colour belongs to what stands behind it: 红色衣服 or "red clothes" finds red dresses, jackets and shirts, and 粉色双马尾 or "pink twintails" pink hair in twintails, not anything red or pink on a picture with clothes or twintails.
  - **用平常的话搜索**：以前搜索框只找提示词里一字不差的内容，“girl reading under a tree”或“下雨天撑伞的女孩”什么也找不到。现在完全符合的结果照样排在最前，后面接着显示最接近的图片：每个词分别到标签和提示词里找，简体、繁体中文、日文、英文都可以，先列每个词都有的，再列有其中一些词的；“没戴帽子”“without glasses”也看得懂。打作品名会找出里面的角色：图片只标了角色，搜“原神”或“genshin impact”照样都找得到。会说明每个词被当成哪个标签、哪个词没有任何图片。打错一个字母（umbrela）也找得到；图库里只有更笼统的标签时会直接说明，不会当成完全符合。每个词都符合的图片算进结果：张数和“全选”都包含它们，分类、批量改标签和写描述也会用到它们，还可以当成一组打开。不需要模型，也不用下载；在一万张图的图库里通常 0.1 到 0.2 秒。颜色只说它后面的东西：“红色衣服”找的是红裙、红外套、红衬衫，“粉色双马尾”找的是粉色头发加双马尾，不会因为眼睛是红的就算数。
- **Say when, which shape or from where**: "last week cat", "since yesterday", "landscape orientation" or "made with NovelAI" in the search box now sets the date, shape and source filters, in English and in Chinese (昨天的女孩, 上周三, 12月1日到5日, 横图, 没打标签的). The line under the box shows what it was read as, and its x takes one of them away. In quotes the words are searched as they stand.
  - **时间、形状和来源可以直接说**：在搜索框里打“昨天的女孩”“上周三”“12月1日到5日”“横图”“用 NovelAI 生成的”“没打标签的”，会直接换成对应的筛选条件，中文、英文都可以。搜索框下面会写出它被当成什么，按叉就能单独去掉一项。想按字面搜索，就加上引号。
- **Auto-Separate says what a split makes before it runs**: with "Split into subfolders" the page names the folders that will come of it and how many pictures go into each, and the question before the run lists them together with the conditions that are on. Until now it named only the target folder. When there are many, "and 16 more" unfolds the rest, and the question lists every one of them.
  - **自动分类先说会分成哪些文件夹**：选了“拆分子文件夹”，页面会列出将要建立的文件夹和各放几张；执行前的确认窗口也会写出这些文件夹和正在用的条件。以前只写目标文件夹。文件夹很多时，点“还有 16 个”就全部展开，运行前的提问也会一个不漏地列出来。
- **Search by what pictures show (optional)**: with one more model (658 MB, from the Model Center or the line under a search) the everyday-word search also looks at the pictures themselves, so it finds pictures nobody tagged or described. In a test with 620 searches over 2,863 pictures the right one came first 73 times in 100, before 56. The program looks at every picture once in the background, about 10 ms each on an NVIDIA card and a third of a second on the processor; it stands back while you scan, tag or export, and can be paused. Without the model the search works as described above.
  - **按画面内容搜索（可选）**：多装一个模型（658 MB，在模型中心，或搜索结果下面的那一行）后，用平常的话搜索时也会看画面本身，没打过标签、没有提示词的图也找得到。用 2863 张图做 620 次搜索，正确的那张排第一的比例从 56% 升到 73%。程序会在后台把每张图看一遍，NVIDIA 显卡每张约 0.01 秒，用处理器约 0.3 秒；扫描、打标、导出时它会让路，也可以暂停。不装模型时，搜索和上面说的一样。
- **Better Chinese names for tags**: the 8,800 most used tags and 3,500 series and characters now have the word people really say (umbrella is 伞, not a description of one), with other common words, Japanese and everyday English beside it. The tag suggestions show and find them, whole names first, the tags your library has before the others, and traditional characters find what simplified ones find; `tag:伞` in the Gallery search and the search in the tag library know them too. A hundred everyday places are among them: a search for 机场 (airport) looked for desks and one for 停车场 (car park) for cars. Your own `danbooru_zh.csv` still comes before all of them.
  - **标签的中文名更自然**：最常用的约 8800 个标签和 3500 个作品、角色换成大家平常说的词（umbrella 就是“伞”，不再是一句解释），并附上其他常见说法、日文和口语英文。标签联想会显示这些词，也能用它们找到标签：整个词相同的排在前面，你图库里有的排在其他标签前面，输入繁体字也能找到简体的名称；图库搜索里的 `tag:伞` 和标签库的搜索也认得。里面补上了一百个日常地点：以前搜“机场”会去找桌子，搜“停车场”会去找汽车。你自己的 `danbooru_zh.csv` 仍然优先。

### Changed / 变更

- **One tagger for every computer, and it knows the characters**: Haruka-Tagger (~800 MB) is now the preselected tagger. On 500 pictures of a real library it named 85% of the characters in the prompts and 199 of 233 series; SwinV2, until now the choice without a 12 GB NVIDIA card, named 39% and no series. On a graphics card it is as fast as SwinV2 (0.03 s per picture on an RTX 3090, about 1.4 GB of video memory), on the processor it takes about twice as long. If you have PixAI v1.0, which is as accurate but seven times slower, it stays in use and nothing is downloaded; a tagger you chose yourself stays too.
  - **所有电脑都用同一个打标模型，而且认得角色**：现在预选 Haruka-Tagger（约 800 MB）。在一个真实图库的 500 张图里，它认出提示词中 85% 的角色和 233 个作品中的 199 个；以前没有 12 GB NVIDIA 显卡时用的 SwinV2 只认出 39%，作品一个也没有。在显卡上和 SwinV2 一样快（RTX 3090 每张 0.03 秒，显存约 1.4 GB），用处理器时间约两倍。已经有 PixAI v1.0 的会继续用（一样准，但慢约 7 倍），不会重新下载；你自己选过的模型也不变。
- **Smart Tag keeps your taggers**: it starts with the taggers and the merge mode of the last run instead of the recommended one each time, and the question before a download names the taggers that are already on the computer.
  - **智能打标记得你用的模型**：打开时是上次用的打标模型和合并方式，不再每次回到推荐的那个；下载前的确认会写出电脑里已经有哪些打标模型。
- **PixAI v1.0 at half the size**: `pixai-tagger-v1.0-light` (~950 MB) gives the same tags as the full file (on 200 pictures every character and series tag was identical) in less than half the time, with about 1.6 GB of video memory instead of 11 GB.
  - **PixAI v1.0 有了一半大小的文件**：`pixai-tagger-v1.0-light`（约 950 MB）和完整文件标签一样（200 张图里角色和作品标签完全相同），时间不到一半，显存从约 11 GB 降到约 1.6 GB。
- **The Model Center prepares the tagger you are going to use**: "Download recommended models" fetched SwinV2 while the tagging window then asked for another tagger. Both now mean the same one, and one tagger of any kind counts as ready.
  - **模型中心准备的就是你要用的打标模型**：以前“下载推荐模型”下载的是 SwinV2，打标窗口却要求另一个。现在两边是同一个；已经有任何一个打标模型就算就绪。
- **Finished downloads speak your language**: "WD14 model … is ready." appeared in English in the Chinese interface. The summary after tagging no longer lists the picture's rating ("general") among the most frequent tags.
  - **下载完成的提示跟着界面语言**：中文界面里以前会出现英文的 “WD14 model … is ready.”。打标完成后的统计也不再把图片分级（“general”）算进最常见的标签。
- **Remove background works**: the button in the censor editor did nothing that could be seen, and behind it SAM 3 was asked for a "foreground subject", which it does not find in drawings. The window now shows the picture before and after with BiRefNet (467 MB, from the window or the Model Center; about a third of a second on an NVIDIA card, 40 seconds on the processor), with clean hair and soft edges. Covers painted before stay, taking it away is one step of undo, pictures of any size work, and the empty part of a saved PNG or WebP holds nothing of the old background. When the whole picture counts as the subject, it says so.
  - **“去除背景”真的能用了**：以前在打码编辑器里按这个按钮什么也看不到，背后是叫 SAM 3 去找“前景主体”，而它在插画里根本找不到。现在窗口会显示去除前后的样子，用的是 BiRefNet（467 MB，在这个窗口或模型中心下载；NVIDIA 显卡约 0.3 秒，用处理器约 40 秒），头发和柔和的边缘都干净。之前画的打码会留着，撤销一次就能还原，多大的图都可以；保存的 PNG 或 WebP，透明的部分不会留下原来背景的任何颜色。整张图都被当成主体时会直接说明。
- **Training masks fit the subject better**: "Auto mask" uses BiRefNet first. In a blind comparison of five methods on nine pictures it came first or tied first every time; rembg and Lucida can still be chosen.
  - **训练遮罩更贴合主体**：“自动遮罩”默认改用 BiRefNet。用 9 张图盲比 5 种方法，它每次都是第一或并列第一；rembg 和 Lucida 仍然可以选。
- **AI descriptions with ToriiGate work at full speed, and Cancel stops them**: the program did not know the mark this model ends with, so every description ran on to the length limit (2 to 4 times the time) and was reported as cut off. On a card with less than 3 GB free it also switched off a memory that costs only 36 MB, and wrote one word a second: a picture took ten minutes. Next to a running ComfyUI three pictures now take about a minute and a half on an RTX 3090. Cancel used to wait for the whole picture; it now stops within half a second and saves nothing half written. It also fits a card with 10 GB free instead of 11.
  - **用 ToriiGate 写 AI 描述恢复正常速度，取消也会立刻停**：以前程序不认得这个模型写完时的记号，每条描述都硬写到长度上限（慢 2 到 4 倍），还被误报成“描述不完整”。显存剩不到 3 GB 时，又会关掉一个只占 36 MB 的缓存，结果一秒只写一个词，一张图要十分钟。现在 RTX 3090 一边开着 ComfyUI，三张图大约一分半钟。以前按取消要等整张写完；现在半秒内停下，写到一半的不会保存。所需的空闲显存也从 11 GB 降到 10 GB。
- **The program makes room on the graphics card for itself**: a model it had finished with stayed in the card's memory, and the next one went to the slow processor "because another program is using the card". Models nobody is using are now let go first. ToriiGate went onto a card that was already full, where Windows moves part of it to system memory, and took twice as long; it now makes room as well.
  - **程序会先给自己腾出显存**：以前用完的模型还占着显存，下一个就被赶去用很慢的处理器，还说是“别的程序占用了显卡”。现在会先放掉自己没在用的模型。ToriiGate 以前会硬挤上已经满的显卡，Windows 就把一部分搬到内存，慢一倍；现在它也会先腾出位置。
- **A run that only writes descriptions no longer speaks of tags**: it said "Phase 1: booru tags", and when the model could not start, "booru tags were saved", although there were none.
  - **只写描述时，不再说到标签**：以前会显示“第 1 阶段：booru 标签”，模型启动不了时还说“booru 标签已保存”，其实根本没有。
- **The mask editor shows what is left out**: its red layer lay over the whole picture, so nobody could see what the mask covers. Now only the part left out of training is red. The picture has far more room, there is undo and redo (Ctrl+Z, Ctrl+Y), the brush shows its size, and Esc or a click beside the window keeps unsaved painting for the next time it is opened. Cancel says that the painting is not saved, with a button that brings it back.
  - **遮罩编辑器看得出遮到哪里了**：以前红色盖住整张图，根本看不出遮罩盖了什么。现在只有不参与训练的部分是红色。图片的空间大了很多，可以撤销和重做（Ctrl+Z、Ctrl+Y），画笔会显示大小；按 Esc 或点窗口外面，没保存的涂画会留到下次打开；按“取消”会说明没有保存，也能一键找回来。
- **Training masks fit photos that a camera saved lying on its side**: the mask was painted over the upright photo and stored that way, so the export refused it, and "Auto mask" searched a picture lying on its side. Masks already painted are shown where they were painted; save them once and the export takes them.
  - **相机横着存的照片，训练遮罩也对得上了**：以前遮罩照着转正后的照片画、也照那样存，导出时就被拒绝；“自动遮罩”看到的还是躺着的图。以前画好的遮罩会照原样显示，再保存一次就能导出。
- **No black training mask without a subject**: "Auto mask" saved a completely black mask when it found nobody, which tells the trainer to ignore the picture, and said "done". It now saves nothing for such a picture and says which ones they are.
  - **没有主体的图，不会再得到全黑的训练遮罩**：以前“自动遮罩”找不到主体时会存下一张全黑的遮罩，等于叫训练忽略这张图，却显示“完成”。现在这样的图不会保存遮罩，并会列出是哪几张。
- **Segment by text finds big things, and all of them**: "person" found nothing when the person filled more than a third of the picture, and of two hands only one was covered. It also takes far less of the card: 4.4 instead of 13.9 GB for a picture of 2048 x 2048, in 0.7 instead of 4.2 seconds, and 4096 x 4096, which did not fit a card with 24 GB, needs 7 GB.
  - **“按文字分割”能找到大的东西，也不会只找一个**：以前人物占画面三分之一以上时，搜“person”会说没找到；有两只手时只会遮住一只。占用的显存也少了很多：2048 x 2048 的图从 13.9 GB 降到 4.4 GB，时间从 4.2 秒降到 0.7 秒；以前 24 GB 显存也放不下的 4096 x 4096，现在只要 7 GB。
- **Name what to cover in your own words**: SAM 3 only understands English, so 头发 or 手 found nothing. Chinese and Japanese words are now put into English for it, several words in one line are looked for one by one, and the answer names which of them were found and which were not.
  - **想遮什么，用中文说就行**：SAM 3 只懂英文，以前输入“头发”“手”什么也找不到。现在会先换成它懂的词，中文、日文都可以；一行写几个词就逐个去找，结果会说明哪些找到了、哪些没有。
- **The AI description window does what it says**: with pictures selected in the training set a run took the whole set anyway; it now takes the selected ones, with "all" one click away. When it is done, it names the pictures whose own text it left alone, and one button shows the new text or brings the old one back. Both texts stay until you close the tab, also after another run or a reload. Closing the window no longer loses the texts of a run that goes on, and when you open another training set meanwhile, they wait and go into their own when you open it again. While it works it says what it is doing, for how long, and about how much longer. Without a cloud service the two models that run on this computer are offered right there, and the one used last is chosen next time.
  - **AI 描述窗口说到做到**：以前在数据集里选了几张，运行时还是整个数据集都跑；现在只跑选中的，想跑全部点一下就行。跑完会说明哪几张有你自己写的文字、没有动，按一下换成新写的，再按一下换回来。两份文字都会留到你关掉分页为止，再跑一次或刷新页面也还在。运行途中关掉窗口，写好的描述也不会丢；这时打开了别的数据集，新文字会先等着，等你再打开原来那个才放进去。运行时会写出正在做什么、用了多久、大约还要多久。没设置云端服务时，直接给出两个在这台电脑上跑的模型；上次用的模型下次会自动选好。
- **A full browser no longer brings back an older draft**: when the browser had no room for the newest draft of a training set, it went into the storage of that window, and after a reload the older one was read instead: the last captions were gone. The newest one is read now, and the message says that it stays only until the window is closed.
  - **浏览器空间满了，也不会拿回旧的草稿**：训练集的最新草稿存不下时会改存在这个窗口里，可是刷新后读到的是旧的那一份，刚写的描述就不见了。现在读的是最新的，并且会说明它只留到关掉窗口。
- **A saved training set exports the sentences too**: for pictures you had not corrected yourself, the exported text held only the tags, or nothing but the trigger word, although the page showed the sentence the AI had written and counted it as a description. Tags and sentence are now written as shown.
  - **已保存的训练集，导出时不再漏掉整句描述**：没有亲手改过的图，导出的文字里以前只有标签，甚至只剩触发词，可是页面上明明显示着 AI 写的句子，还算作一份描述。现在页面上看到什么，就写出什么。
- **Changing training sets asks nothing any more**: it warned that the pictures and texts you had not saved would be replaced, although the browser keeps them. It now says so and opens the other set; when you come back they are there. Only a browser with no room left still asks.
  - **换数据集时不再多问**：以前会警告没保存的图片和文字会被覆盖，其实浏览器一直留着。现在直接打开另一个数据集，并说明没存的留在哪里，回来就看得到。只有浏览器没有空间时才会问。
- **An AI description run survives a reload, and a restart is said**: after a reload nobody took the new texts over until the window was opened, and a reload at the wrong moment lost them. When the program had been started again meanwhile, the run was called "finished: 0 ok, 0 failed". Pressing Run twice no longer starts two runs.
  - **刷新页面不会丢掉正在写的 AI 描述，程序重启过也会说清楚**：以前刷新之后要打开窗口，新写的文字才会放进去；刷新得不巧就整批不见。程序中途重启过时，还会显示“完成：成功 0，失败 0”。连按两次“运行”也不会再跑两次。
- **A text watermark in Chinese is written, not drawn as empty boxes**: the built-in font knows plain English letters only, so 阿测 came out as □□ on every exported copy, and the window still said "exported". Chinese, Japanese, Korean, Thai, accented letters and symbols like ★ now use a font of your computer. Characters that cannot be written (Arabic and Indic letters among them) are named before anything is saved. The text cover of a disguise does the same: it used one font for everything and drew boxes for the rest.
  - **中文文字水印不再印成空方框**：自带的字体只认得英文字母，所以“阿测”在每张导出的图上都变成 □□，窗口却照样显示导出成功。现在中文、日文、韩文、泰文、带重音的字母和 ★ 这类符号都会用电脑里的字体写出来；写不进图片的字（包括阿拉伯文和印度系文字）会在导出之前告诉你是哪几个。聊天伪装图的文字封面也一样：以前整张只用一种字体，其余的字都画成方框。
- **"Revert" and "Undo" of a caption also work on the sentence**: both only knew the tags, so a changed sentence could not be taken back, and a reverted text was gone for good. Now they step back through both, and Undo brings a reverted text back. A text you leave and come back to later steps back in two, and after "Save version" Undo still leads to the words before.
  - **“恢复原文”和“撤销”对整句描述也有效**：以前两个按钮只管标签，改过的句子退不回来，恢复原文之后自己写的也找不回来。现在标签和句子都能一步一步退回，恢复原文后还能撤销。分两次写的文字会分两步退回；存过一个版本之后，撤销也能回到之前的文字。
- **What was found by words covers the picture you asked for**: when you went on to the next picture in the censor editor while SAM 3 was still looking, the cover landed on that next picture and the first one stayed open. It now goes where it belongs, and the message names the picture.
  - **按词打码遮的是你问的那张图**：在打码编辑器里，SAM 3 还在找的时候切到下一张，遮盖会落到下一张上，原来那张反而没遮。现在会遮在该遮的那张，提示里也写明是哪张图。
- **The last words of a caption are not lost**: going to another picture within a moment of the last key dropped the end of a sentence when you kept typing there, and on pictures from a folder the end of the tags as well.
  - **描述的最后几个字不再丢失**：打完字马上换到另一张图接着打，前一张句子的结尾以前会丢；从文件夹加进来的图，连标签的结尾也会丢。
- **Photos the camera turned are covered and saved the right way up**: a JPEG that carries a rotation mark could not be covered by words ("Invalid inline mask crop dimensions"). A very large one was squeezed in the censor editor, with covers on the wrong spot, and lay on its side when saved. Copies for posting without generation info, watermarked copies, chat disguises and protected files of such photos lay on their side too.
  - **手机或相机转过方向的照片，打码和保存都是正的**：带旋转标记的 JPEG 以前不能按词打码（报错 “Invalid inline mask crop dimensions”）；特别大的那种在打码编辑器里会被压扁，遮盖落在错的位置，存出来还是躺着的。这种照片清除生成信息后导出、加水印、做聊天伪装图或混淆，以前也都会躺着，现在都是正的。
- **"Auto" mosaic size fits every picture of a batch**: with "detect all" the cell size was taken from the picture that happened to be open, so a large picture next to a small one got a mosaic far too fine to hide anything. Every picture now gets the size that belongs to it.
  - **批量打码时，“自动”马赛克按每张图的大小来算**：以前“检测全部”用的是当时打开的那张图的格子大小，小图开着时，大图上的马赛克细得几乎遮不住。现在每张图都用自己该有的大小。
- **Text files saved by Chinese Notepad are read**: a .txt beside a picture that was saved as "ANSI" or "Unicode" showed garbled words in the Gallery, and an export refused it. Both read it now, in simplified and traditional Chinese and in Japanese on a Japanese Windows.
  - **看得懂记事本存的中文文本**：图片旁边的 .txt 如果存成“ANSI”或“Unicode”，图库里显示的是乱码，导出时还会被拒绝。现在两边都能正常读，简体、繁体都可以，日文 Windows 上的日文也可以。
- **Covers you approved stay on the picture**: "Approve & Next" in the censor editor's review put the cover on, and going on to the next picture took it off again, so the picture was saved as if nothing had been covered. This was so since 3.5.0. A cover now stays, also after a stroke of your own and on very large pictures, and only looking at a picture no longer marks it as changed.
  - **审核通过的打码不会再消失**：在打码编辑器的审核里按“通过并下一张”，遮盖先放上去，切到下一张时又被拿掉，存出来的图就像没打过码。从 3.5.0 起一直这样。现在遮盖会留着，自己先画过几笔、图特别大也一样；只是看过一张图，也不再算“改过”。
- **An answer that comes late stays with its picture**: when you go on while tags, a description or a mask is still being saved, or while Reverse Prompt is still reading a picture, the result no longer shows up on the picture that is open by then.
  - **迟到的结果不会跑到别的图上**：标签、描述、遮罩还在保存，或者“反推提示词”还在读图时切到别的图，结果以前会显示在当时打开的那张上。现在一定留在原来那张。
- **The watermark shows what it will look like**: the window for exporting a set draws the first picture with your mark, in its place and size, while you type. A text too long for the picture is written smaller instead of being cut off, and a new watermark starts at 5 % of the picture instead of 8 %.
  - **水印先看得到效果**：在导出一套图的窗口里，一边打字就会用第一张图画出水印的位置和大小。文字太长放不下时会自动缩小，不再被切掉；第一次使用时的大小从图片的 8% 改成 5%。
- **The cover of a chat disguise is seen before it is made**: a text card or a blurred picture is drawn for the first picture while you choose its text and colours.
  - **聊天伪装的封面，做之前就看得到**：选文字卡片或模糊图时，会马上用第一张图画出封面，文字和颜色一改就跟着变。
- **The censor editor says what it is still looking for**: when another picture was opened during a search by words, the sign that it was working disappeared, and a second search could be started on top. It stays now and names the picture, and the buttons wait until the search is done.
  - **打码编辑器会说清楚还在找什么**：按词找的时候切到别的图，“正在找”的提示以前会消失，还能再按一次叠着跑。现在提示会留着并写明是哪张图，找完之前按钮不能再按。
- **A graphics card that cannot calculate a model no longer means "no tags"**: some cards answer half-precision models with nothing and no error, and the picture was stored as done without a tag. The processor takes over now.
  - **显卡算不出结果时，不再当成“没有标签”**：有些显卡跑半精度模型时什么都算不出来，也不报错，图片就这样没有标签地算作完成。现在会改用 CPU 重新算。
- **Short sentences are sentences**: a description such as "A girl smiles. Blue sky." was taken for a list of tags and could be cut up like one.
  - **短句子也算句子**：像 “A girl smiles. Blue sky.” 这样的描述，以前会被当成标签列表，可能被拆开处理。
- **The caption length counts the sentence too**: the number under the box and its warning only counted the tags, although the trainer reads both as one text.
  - **描述长度会把句子算进去**：以前方框下面的数字和超长提醒只算标签，可是训练时标签和句子是连在一起读的。
- **Mask painting that is not saved is not lost with the window**: closing the program or reloading the page asks first.
  - **还没保存的遮罩不会跟着窗口消失**：关掉程序或刷新页面之前会先问。
- **Training masks do not stay behind unnoticed**: exports leave them out until you choose a mask format, and nothing said so. Saving a mask now says it once and leads to the choice, and the question before an export names how many pictures have one.
  - **训练遮罩不会再悄悄漏掉**：导出时默认不带遮罩，要先选一种格式，可是以前哪里都没有说。现在保存遮罩时会提醒一次，按一下就到选择的地方；导出前的确认窗口也会写出有几张图有遮罩。
- **The lists of taggers mark the ones that must be downloaded first**, with their size: in the Gallery's tagging window and in the AI description window.
  - **标签模型的列表会标出哪些要先下载**，以及有多大：图库的打标签窗口和 AI 描述窗口都有。
- **Closing the AI description window no longer hides the run**: the sign at the top says how many of the pictures are done, also between two pictures and with a cloud service, and a click on it opens the window again, where the run can be stopped.
  - **关掉 AI 描述窗口后，也看得到写到第几张**：顶部的标记会显示做到第几张、一共几张，用云端服务时也一样；点一下就能再打开窗口，在里面停止。
- **Descriptions keep their accents**: ToriiGate writes "Pokmon" and "caf" because its training texts had lost the letter; they are now saved as Pokémon and café.
  - **描述里的字母不再缺一个**：ToriiGate 会把 Pokémon、café 写成 “Pokmon”“caf”，现在存下来的是完整的词。
- **SAM 3 says when it failed**: an error of the model was shown as "nothing found", so a part could stay uncovered without a word. It now gives the reason, and "Refine all" marks those pictures as failed.
  - **SAM 3 出错时会直说**：以前模型出错也显示“没有找到”，该遮的地方可能就这样漏掉。现在会写出原因，“精修全部”也会把那些图标成失败。
- **One AI function no longer breaks another**: after the search by what pictures show, the aesthetic score or the CL tagger had used the graphics card, SAM 3, ToriiGate and the artist finder failed until the program was started again.
  - **用过一个 AI 功能，不会再弄坏另一个**：以前在显卡上用过按画面内容搜索、美学评分或 CL 标签模型之后，SAM 3、ToriiGate 和画师识别会一直失败，要重开程序才恢复。
- **Covers that are not saved yet survive closing the program**: a reload, a crash or a power cut threw away everything painted or detected in the censor editor since the last save. It is now kept in the browser a moment after every change and comes back with the queue, so closing no longer asks. Pictures already saved do not come back, a cover never lands on another library's picture, and when something cannot be kept or brought back the program says so.
  - **还没存档的打码，关掉程序也不会丢**：以前刷新、崩溃或断电，会丢掉打码编辑器里上次存档之后画的和检测到的一切。现在每次改动后马上留在浏览器里，下次和队列一起回来，所以关闭时也不再询问。已经存好的图不再列出；打码绝不会跑到另一个图库的图上；留不住或找不回来时会明说。
- **Save only the covered pictures you want**: the save window of the censor editor always wrote the whole queue. It now asks which pictures: all of them, the one that is open, or the selected ones. The others keep their covers and stay in the queue. Ctrl+S opens this window.
  - **可以只保存想要的打码图**：以前打码编辑器的保存窗口一律写出整个队列。现在可以选全部、当前打开的这张，或选中的几张；其余的图保留打码，留在队列里。按 Ctrl+S 就能打开这个窗口。
- **The hearts belong to the open library**: after switching to another library the pictures and the number of favorites were still those of the last one, and back in the first library every heart was gone until the program was opened again. Nothing was lost; they are now read again with every switch.
  - **爱心跟着当前图库走**：以前切换图库后，爱心和收藏数还是上一个图库的；切回来又一颗都不见，要重开程序才回来。收藏其实没有丢，现在每次切换都会重新读取。
- **A colour in the search is a colour**: 蓝色 was read as the tag blue_male_underwear, because the name list calls that tag simply "blue". A colour typed alone now finds what has that colour, and those tags have full names.
  - **搜颜色就是找颜色**：以前搜“蓝色”会被当成标签 blue_male_underwear（名称表里它就叫“蓝色”）。现在单独输入颜色会找有这个颜色的图，那些标签也有了完整的名称。
- **Importing a folder again says that nothing is new**: it ended with "Import complete" as if pictures had been added. It now says that all of them were in the library already, or that the folder has none. "Updated" counts only pictures that did change; it counted every picture the library knew.
  - **重复导入同一个文件夹会说明没有新图**：以前一样显示“导入完成”，像是加了图。现在会写明这些图都已经在图库里，或者文件夹里没有图片。“已更新”也只算真的变过的图，以前会把图库里原有的图全算进去。
- **A move that was taken back in part says so**: when some files had to stay, "Recent moves" went on showing the whole run as if nothing had been undone. The row now has a line with how many are back where they were.
  - **只撤销了一部分的移动会写出来**：有些文件不能放回去时，“最近的移动”以前仍像没撤销过。现在那一行会写明其中几个已经放回原处。
- **A/B Showdown compares the prompts too**: it named different settings but not a different prompt. It now names the words only A or only B has; when there are many it says how many, and the tip lists them. A long line of differences no longer pushes the two pictures apart.
  - **A/B 擂台也比较提示词**：以前只列出参数的不同，提示词完全不一样也不说。现在会写出 A、B 各多了哪些词；多的时候写几个，鼠标停上去能看到全部。差异很多时，两张图也不会再被撑开。
- **Export again into the same folder without two sets in it**: the question before a dataset export only said that an earlier export lies there. It now has a button that moves that one to the Recycle Bin: only files the export wrote itself, never what you added. Texts you changed there since are named in the question and go as well, so the next export is whole and has the same names.
  - **再次导出到同一个文件夹，不再混成两套**：导出前的确认窗口以前只提醒里面有一次之前的导出。现在可以在那里把它移到回收站：只移走导出时自己写的文件，你后来放进去的都会留着。在那里改过的标注会先写出名字，也一起移走，这样下一次导出是完整的一套，名字也不变。
- **A double click on Save paints nothing**: when the first click closed the window, the second one drew a dot on the picture behind it in the Censor Editor.
  - **连按两下“保存”不会再多涂一点**：第一下关掉窗口后，第二下以前会落在打码编辑器里后面的图上。
- **The question before a dataset export says what is wrong in plain words**: it showed the check's own English sentence with a quoted path. It now shows the picture's name and the same words as the page.
  - **数据集导出前的确认窗口，用看得懂的话说明问题**：以前是一句带完整路径的英文，现在写图片的名字和页面上同样的说明。
- **Pictures with the same name no longer stop a dataset export, or replace each other**: `same.png` beside `same.jpg`, or a caption you kept in the folder, blocked the whole export. The picture and its caption now take the next number together. With "Replace", of two names that differ only in capital letters the second picture replaced the first; both are exported now, and exporting again replaces the numbered files too instead of adding more.
  - **同名的图片不会再卡住数据集导出，也不会互相覆盖**：以前 `same.png` 和 `same.jpg` 一起导出，或文件夹里留着你自己的标注，整次导出都会被挡住。现在图片和标注会一起用下一个编号。选“覆盖”时，名字只差大小写的两张图，以前后一张会盖掉前一张，现在两张都会导出；再次导出也会替换带编号的文件，不会越积越多。
- **Tags typed with Chinese commas are separate tags**: with a Chinese keyboard, a list such as "smile，blush" was written into the captions as one tag, and a list of tags to leave out left out nothing. Every field that takes several tags now takes "，" and "、" too, and suggestions follow the last word.
  - **用中文逗号输入的标签会正确分开**：以前用中文输入法打“smile，blush”，会当成一个标签写进标注；要排除的标签这样写也不会生效。现在所有可以一次填多个标签的输入框都认“，”和“、”，输入建议也会跟着最后一个词。
- **Redo in Manual Sort goes where the picture was**: after an undo and a new folder for the key, Redo put the picture into the new folder. It now goes back to the folder it was in, and the message names it.
  - **手动排序的“重做”会放回原来的文件夹**：撤销后如果给按键换了文件夹，以前重做会把图放进新的那个。现在会放回它原来在的文件夹，提示里也写出名字。
- **Back to a search, back to the same place**: when a search showed only the closest pictures, coming back from another page started again at its top.
  - **回到搜索结果时停在原来的位置**：搜索只显示最接近的图片时，以前从别的页面回来会跳回最上面。
- **Saving covered pictures says what happens to the originals**: the message after saving says that they are unchanged, and the window warns that "Replace the old file" in the folder of the originals replaces them too.
  - **保存打码图时会说明原图怎样**：保存后的提示会写明原图没有改动；窗口里也会提醒：选“覆盖旧文件”又存到原图所在的文件夹，原图也会被覆盖。
- **Cards of the large view say what they know**: every card said "No prompt info yet", also for pictures with a prompt, and its last line was cut in half. A card now shows how the prompt begins, and says that there is none only when that is so.
  - **大图视图的卡片写的是真的**：以前每张卡片都写“还没读到提示词”，有提示词的图也一样，最后一行还会被切掉一半。现在会显示提示词的开头，真的没有时才说没有。
- **Every condition is named**: Auto-Separate and Manual Sort left out some of the filters they were using, so fewer pictures were sorted than the summary explained. Each one has its name there now, and a click takes it away.
  - **用到的条件都会写出来**：自动分类和手动排序以前有些筛选条件在用却没写出来，图片变少了也不知道为什么。现在每个条件都有名称，点一下就能去掉。
- **Search by meaning says that it is running**: the first search can take a while, and nothing showed it. Typing a new search while such a result is open now searches the library again instead of staying inside it.
  - **含义搜索会显示正在找**：第一次搜索要等一会儿，以前看不出来有没有在跑。结果开着时再输入新的搜索，也会重新搜整个图库，不会困在上一次的结果里。
- **The size of the pictures changes with every press**: `[`, `]`, - and + often changed nothing, because the pictures fill their row and 20 pixels more or less did not move them. A press now goes on until they really change, and says so when they are as large or as small as they get. After W, L or G the keys stay on the same picture.
  - **每按一次，图片大小都会真的变**：图片会自动填满一行，差 20 像素常常看不出变化，按 `[`、`]`、- 和 + 就像没反应。现在每按一次都会调到看得出变化为止；已经最大或最小时会说明。按 W、L、G 换排列方式后，按键仍停在同一张图上。
- **Tagging says when there is nothing to do**: with every picture tagged, "Start tagging" ran, did nothing and said it was done. The window now says that all of them have tags and which box tags them again. Tagging right after an import takes the whole library, not the pictures the window was last opened for.
  - **没有图要打标时会直接说明**：全部图片都有标签时，以前按“开始打标”会空跑一次再说完成。现在窗口里会写明都打过了，也写出勾哪一项可以重新打。导入后自动打标处理的是整个图库，不再沿用上一次选中的那几张。
- **The language is in the Settings too**: it could only be changed with the globe at the top. It is now the first row of Settings, General, written in both languages.
  - **设置里也能换语言**：以前只能点顶部的地球图标。现在是“设置 › 常规”的第一行，用两种语言写着。
- **What changed since the last try**: the large view compared a picture with the one just before it, even when that had nothing to do with it, and listed two whole prompts as a change. It now takes the nearest earlier picture with a similar prompt, and "Side by side" shows both pictures at once. A word that only got another weight is listed with both weights, and another order of the words is said; both used to count as "Same prompt and settings". The buttons over the color chart say Separate and Brightness. Both seeds are written out, and two long seeds that follow each other are no longer called the same.
  - **比上一次改了什么**：大图里以前拿紧挨着的前一张来比，哪怕两张毫不相干，结果列出两整段提示词。现在找最近一张提示词相近的图来比，点“并排看”可以同时看两张。只改了权重的词现在会列出前后两个权重，词换了顺序也会说；以前这两种都写“提示词和设置都相同”。颜色分布上方的按钮改成“分开”和“明暗”。两边的种子都写出来；只差 1 的长种子不再说成相同。
- **Send to generator puts the picture's own generator first**: for a picture made in ComfyUI, "Run again" stands at the top. What cannot be done is said in a line instead of a grey button, and letters typed over the window no longer change the Gallery behind it.
  - **送回生成器先显示图片自己的生成器**：ComfyUI 出的图，“再跑一次”排在最上面。做不到的事写成一句说明，不再是一个灰色按钮；窗口开着时按字母键，也不会再改动后面的图库。
- **AI on a PC without a usable NVIDIA card is faster**: the full Windows version always brings the graphics card support, and when no card starts (none in the PC, a driver that does not fit), the models went on with the processor but kept the two threads meant for a card. Finding what to cover now takes about half as long, and same character, anime grading and tagging use the processor as intended.
  - **没有可用的 NVIDIA 显卡时，AI 更快**：Windows 完整版一律带显卡支持；显卡用不了（没装显卡，或驱动对不上）时，模型会改用处理器，但一直只用给显卡准备的两个线程。现在找要打码的地方只要大约一半的时间，同角色、动漫评分和打标也会正常使用处理器。
- **The busy sign speaks plainly**: while the AI worked, the sign at the top and the message of a refused job named it like the log does ("clip-text-inference is using the AI runtime"). It says what is being done now ("The AI is busy: Searching by words"). The short check of the model files at the start no longer looks like work.
  - **忙碌提示说人话**：AI 在忙时，顶部的提示和“现在不能跑”的消息以前写的是日志里的代号（“clip-text-inference 正在占用 AI 运行时”），现在写清楚在做什么（“AI 正忙：按文字找图”）。刚打开程序时检查模型文件的那一下，不再显示成有任务在跑。
- **Messages without the insides of the program**: where a model or LoRA was found, what tagging adjusts while it runs and why a model cannot be used read like log lines ("Active subgraph fallback", "Adaptive runtime is active"). They say it in plain words now. In Chinese the program has one name everywhere.
  - **提示里不再有程序内部的话**：模型和 LoRA 是在哪里找到的、打标时自动调整了什么、模型为什么用不了，以前像日志（“活动子图回退”“自适应运行时”），现在都写成普通的话。中文里程序自己也只有一个叫法。
- **Recent folders are folders again**: while a target folder was typed in Auto-Separate, the list of recent ones filled with every piece of the path (D:\\s, D:\\so, D:\\sor). A folder is remembered when it was picked or used, and pieces already in the list go away.
  - **“最近使用”里只有真正的文件夹**：在自动分类里输入目标文件夹时，打到一半的路径（D:\\s、D:\\so、D:\\sor）以前会一个个塞进“最近使用”。现在选过或用过的文件夹才会记下来，已经混进去的半截路径也会清掉。
- **The pages answer sooner right after the start**: to list the models the program loaded every privacy detector each time it was asked (about 2 seconds, twice at the start, and everything else waited). It now reads only the names in the file (0.05 seconds), also while an AI job is running.
  - **刚打开程序时，页面反应更快**：以前每次查询有哪些模型，都会把每个打码检测模型整个载入一遍（约 2 秒，启动时两次，其他请求都要等）。现在只读文件里的名称（0.05 秒），AI 正在工作时也不用等。
- **Manual Sort offers the collections of the library that is open**: after switching to another library it went on listing those of the last one, and choosing one ended in an error.
  - **手动排序只列出当前图库的合集**：切换图库后，以前还会列着上一个图库的合集，选了就报错。
- **A double click on a thumbnail opens the picture**: it opened it and closed it again, because the second click landed beside the window that had just appeared.
  - **双击缩略图能打开大图了**：以前会打开又马上关掉，因为第二下正好点在刚出现的窗口旁边。
- **The page of the favorites counts right**: after a heart was taken back, the number over the pictures, the source tabs and the sidebar said three different things, and the daily line counted one more favorite. Every number follows now, and the picture stays there faded until the page is read again, so one more click brings it back. A favorite has a full heart on the thumbnail too.
  - **收藏页的数字对得上了**：取消一颗爱心后，图片上方、来源标签和侧栏的数字以前各说各的，“今日收藏”还会多算一张。现在每个数字都跟着变；那张图会变淡留在原处，再点一下就回来。缩略图上收藏过的爱心也是实心的。
- **The numbers of the library follow an import**: during a long import the header, the folders and the line about pictures still to be read stayed at their first values until everything was done.
  - **导入时图库的数字会跟着变**：以前导入很多图时，图库总数、文件夹和“待读取”那一行会停在最开始的数字，直到全部结束。
- **Batch tag editor shows what will change**: the preview was raw data. It is a sentence now ("10 of 613 images would change") with the first five pictures beside it, the old tag struck out and the new one in green. The window says whether it works on the whole library, on what is filtered now or on the selected pictures, with their number, and a run that would change nothing cannot be applied.
  - **批量改标签先看得到会改什么**：以前预览是一段原始数据。现在是一句话（“613 张图里会改 10 张”），下面列出前五张图，旧标签划掉、新标签用绿色显示。窗口会写明是对整个图库、现在筛出来的图还是选中的图，以及一共几张；没有东西要改时不能按应用。
- **Comparing two pictures, large**: "Compare these two" shows both as large as the window allows. A click or the wheel enlarges both at the same place, also with the keyboard, and each picture can be kept or opened from there. Long lists of differences are cut to the first ones, with a button for the rest.
  - **大图比较两张图**：“比较这两张”会把两张图尽量放大。点一下或滚动滚轮，两张会同时放大到同一个位置，用键盘也可以；还能直接收藏或打开其中一张。不同之处很多时先列出前几项，按一下看全部。
- **Choose which models to download**: "Download recommended models" named a dozen files in one sentence and took all of them or none. It is a list now: what each model is for, how big it is, a tick box for each, and the total of what is ticked.
  - **下载前先挑模型**：“下载推荐模型”以前把十几个文件写在一句话里，只能全要或全不要。现在是一张清单：每个模型做什么用、多大，逐个勾选，下面写出已勾选的总大小。
- **A selection survives more**: another sort order keeps it, also for pictures further down than what is loaded; after "select all", a click takes out one picture instead of dropping all the others; and other results only drop the pictures that are no longer in them. "Select all" also works in random order, and the question that came up above 10,000 pictures is gone.
  - **选中的图片不会轻易丢掉**：换排序方式后仍然选中，还没载入的图也一样；“全选”之后点一张，只会去掉那一张，不会把其他的都取消；搜索结果变了，也只去掉已经不在结果里的图。随机排序时也能“全选”，超过一万张时不再跳出询问。
- **The search stays in the box**: after a reload, or the next day, the box shows the search that is still active, instead of being empty over a filtered Gallery.
  - **搜索内容会留在搜索框里**：重新载入或第二天再打开时，框里会显示仍在生效的搜索，不会出现框是空的、图库却只显示一部分图片的情况。
- **The filter window shows more filters at once**: the names at its top are buttons that jump to their part and say what is set there, dates, stars and typed words included, which it used to pass over. The filters have 530 of the window's 720 pixels on a small laptop instead of 380.
  - **筛选窗口一次看到更多**：最上面一排名称可以点，直接跳到那一段，也写着那一段设了什么；日期、星级和输入的文字以前没算进去，会写成“没有限制”。在小笔记本上，窗口 720 像素里有 530 像素用来放筛选条件，以前只有 380。
- **The detection settings are easier to read**: each detector says in a line or two what it finds and what it is good for, the sliders say their range, and the boxes for what to cover stand in even columns.
  - **检测设置更好懂**：每个检测模型用一两句话说明能找出什么、适合什么图，滑杆写出范围，要遮的部位排成整齐的几列。
- **Automatic covers miss far less in anime pictures**: two detectors made for them now look together (one download of about 106 MB, offered once where a detection starts, or "Anime Censor + Face Guard" in the Model Center). On 1,075 generated anime pictures, 575 with something to cover, they found 96% of the breasts, 88% of the vulvas and 84% of the penises. The detector a new installation had until now (NudeNet) found 70%, 20% and 5%, Wenaka and NudeNet together 91%, 53% and 66%. On the pictures without anything to cover they marked something in 7%, as Wenaka did. Wherever one of the models knows the outline, the cover follows it; the rest are boxes.
  - **二次元图片的自动打码漏得少多了**：现在由两个专门的模型一起找（下载一次，约 106 MB；第一次开始检测时会问一次，也可以在模型中心下载“二次元打码 + 脸部保护”）。在 1,075 张生成的二次元图片上（其中 575 张有要打码的地方），找到了 96% 的胸部、88% 的阴部、84% 的阴茎。以前新装好时用的 NudeNet 只找到 70%、20%、5%；Wenaka 加 NudeNet 是 91%、53%、66%。没有要打码的图里，误盖的有 7%，和 Wenaka 一样多。只要有一个模型知道轮廓，就沿轮廓打码，其余用方框。
- **The middle of the confidence slider is the best place for every detector**: the detectors count differently, so one number was too strict for some and too loose for others, and half of what a careful one had found was thrown away. Lower now also finds more with NudeNet, which used to drop everything under its own limit.
  - **置信度滑块的中间，对每个检测模型都是效果最好的位置**：每个模型打分的尺度不一样，同一个数字对有的太严、对有的太松，谨慎的那个找到的东西有一半被丢掉。现在用 NudeNet 时调低也真的会找到更多；以前它自己就把低分的全扔了。
- **Ctrl+A in the Gallery works without select mode**: it marked the words of the page. It now selects everything in the current filter.
  - **图库里不进选择模式，按 Ctrl+A 也有用了**：以前会把整页的文字选起来，现在选中当前筛选的全部图片。

### Fixed / 修复

- **Replacing files never costs an original**: a training export or a set export with "overwrite" wrote over any picture of the same name in the folder, also over an original of your library, for good. A training export now gives the new picture a number and leaves the original alone, and a set export refuses to replace a picture of the set itself. Any other file that is replaced, such as a description you edited, goes to the Recycle Bin first. A `caption.txt` of your own is no longer replaced without "overwrite".
  - **覆盖文件不会再丢原图**：训练集导出和套图导出选了“覆盖”时，会把文件夹里同名的图直接盖掉，连图库的原图也一样，找不回来。现在训练集导出会给新图加编号，原图不动；套图导出不会覆盖这一组自己的原图。其他被换掉的文件（比如你改过的描述）会先放进回收站。没有选“覆盖”时，你自己写的 `caption.txt` 不会再被换掉。
- **Training masks go beside the originals too**: with "beside the originals" and a mask layout chosen, every picture was reported as failed and no mask was written.
  - **训练遮罩也能放到原图旁边**：选“放到原图旁边”又选了遮罩格式时，以前每张图都报失败，遮罩一张也没写出来。
- **Exporting a moved training set again leaves the pictures where they are**: with "move" a second export into the same folder renamed every picture (`name_2`, then `name_2_2`), and with "overwrite" it was refused. The pictures now stay and only their texts are written anew. That also holds when you switch back to "copy": it put every picture there twice. A text you edited in the folder is named before the export and goes to the Recycle Bin. The gallery's folders and their numbers follow a move without a reload.
  - **移走过的训练集再导出一次，图片留在原处**：选“移动”时，第二次导出到同一个文件夹会把每张图都改名（`name_2`、`name_2_2`），选“覆盖”则根本不能导出。现在图片不动，只更新文字；之后改回“复制”也一样，以前会让每张图在那里变成两份。你在那个文件夹里改过的标注，导出前会写出名字，旧的放进回收站。移动之后，图库的文件夹和张数会马上更新，不用刷新页面。
- **A filter that finds nothing no longer says the library is empty**: a seed, "untagged", "no caption", "unscored", a saturation range or anything excluded that matched no picture showed "No images yet. Import an image folder", and the search field went away with the toolbar. It now says that nothing matches and offers to clear the filters, for every filter there is.
  - **筛选没有结果时，不再说图库是空的**：按种子、“没打标签”“没有描述”“未评分”、饱和度范围或任何排除条件筛选，一张也没有时，以前会显示“还没有图片，导入一个文件夹”，搜索框也跟着工具栏一起消失。现在会说没有符合的图，并可以一键清除筛选。
- **"No humans" finds pictures without people**: the search listed every picture whose prompt did not say so, most of them with a girl on it. It now goes by the tags, then by what the picture shows, and by the prompt last. In a check with 737 tagged pictures it kept 97 of 100 empty ones and let 4 of 1,000 others through.
  - **搜“没有人”真的会找到没有人的图**：以前只要提示词没写到人就列出来，结果大多是有女孩的图。现在先看标签，再看画面，最后才看提示词。用 737 张打过标签的图检查：没有人的图留下 97%，有人的只混进 0.4%。
- **A message no longer swallows a click**: for three seconds a note like "Saved" lay over the buttons under it and took the click meant for them.
  - **提示消息不再挡住点击**：以前“已保存”之类的消息会盖住下面的按钮三秒钟，点下去只会关掉消息。
- **The small picture in the censor queue follows undo**: after undo and redo it still showed the covers from before.
  - **打码队列里的小图会跟着撤销更新**：以前撤销、重做之后，小图还是显示之前的打码。
- **The × of the statistics window closes it**: it did nothing; only Esc or a click beside the window did. The window and the button that opens it now share one name, and names cut short in its lists are shown in full when you point at them.
  - **“全部统计”窗口右上角的 × 能关了**：以前按了没有反应，只能按 Esc 或点窗口外面。窗口和打开它的按钮现在同名；列表里写不下的名字，鼠标停上去能看到全名。

- **Stars and hearts decide which duplicate stays**: the list of duplicates remembered the stars of the moment it was made, and knew nothing of your favorites. A picture you rated or favorited could be suggested for removal while another copy stayed, and "Keep best everywhere" threw it away with the rest. Both count at once now, and a favorite is never checked for you.
  - **打的星和收藏决定重复的图留下哪张**：重复图列表以前只记住查找那一刻的评分，也不看收藏。你打过星或收藏过的图可能被建议移走，反而留下另一份；按“全部保留最佳”时，收藏的图也会一起进回收站。现在两样都马上算数，收藏的图不会替你勾上。
- **A folder you just made is in view**: after moving pictures into a new folder, the Gallery's folder list stayed where it was scrolled, and the new folder could lie out of sight. The list now scrolls to it, and stays where it is when you open another library; coming back no longer unfolds every folder. Two folders of the same name show the folder before it too ("Forge/txt2img", "WebUI/txt2img"). The "More" menu also closes when you pick something in it.
  - **刚建的文件夹直接看得到**：把图片移到新文件夹后，图库左边的文件夹列表停在原处，新文件夹可能在看不见的地方。现在列表会滚到它那里；换到别的图库时，列表不会自己乱跳，换回来也不会把所有文件夹都展开。同名的两个文件夹会带上前一层（“Forge/txt2img”“WebUI/txt2img”），分得出来。“更多”菜单里点了一项之后，菜单也会收起来。

- **Covering painted after a save is no longer lost without a word**: once a picture was saved, everything painted on it afterwards counted as saved too, so closing the window or taking the picture out of the queue threw it away without asking. It asks again now, and the queue no longer calls such a picture saved.
  - **存过之后再画的打码不会悄悄丢掉**：图片存过一次之后，再画上去的内容以前也算“已保存”，关掉窗口或把图移出队列时不会询问，直接丢掉。现在会先问，队列也不再把这样的图标成已保存。
- **Restoring a picture that was never scrambled says so**: it was mixed up by the restoring and then told you to check the password.
  - **“还原”没打乱过的图时会说清楚**：以前会把好好的图弄乱，再叫你检查密码。现在会写明这张图不是在这里打乱的。
- **The large view asks before a model is needed**: "Score" and "Artist" only showed a message for a few seconds when the model was missing. They offer to prepare it now, with its size, like the pages do.
  - **大图里也会先问要不要准备模型**：以前缺模型时，“评分”和“画师”只跳出几秒的提示。现在和功能页一样，会写出大小，问你要不要准备。
- **The numbers beside the colours of the style map add up**: near-identical pictures share one dot and were counted once, so the numbers were smaller than the pictures on the map. Each picture is now counted under its own source, folder or artist, the same as in the gallery.
  - **画风地图上各颜色的数量对得上了**：几乎一样的图共用一个点，以前只算一张，所以加起来比地图上的图片少。现在每张图都算在自己的来源、文件夹或画师下面，和图库里的数字一样。
- **The tagging window names one number of pictures at a time**: it could recommend 9 and work with 8.
  - **打标签窗口里的批次大小只有一个数字**：以前可能写着推荐 9 张，实际却是每次 8 张。
- **Keep or reject counts like the other two ways of sorting**: the number says how many are answered, no longer which one is open.
  - **留汰的进度和另外两种排序一样算**：数字现在是已经选过几张，不再是正看着第几张。
- **A caption that was not read is no longer taken for an empty one**: in the batch export, changing an option while a picture below the 50th was open showed its caption empty, and a word added there was exported as the whole caption. The open picture is always read again now, and one that cannot be read says why, with a button to try again.
  - **没读到的描述不再当成空白**：批量导出时，正开着第 50 张以后的图片改一个选项，它的描述会变成空白；这时加一个词，导出的描述就只剩这个词。现在开着的那张一定会重新读取，读不到时会说明原因，并可以重试。
- **A note that could not be saved is not lost**: when saving failed after the large view was closed or showed the next picture, nothing said so. The words stay in a message now, with a button to try again.
  - **没存成功的备注不会丢**：关掉大图或翻到下一张之后才存失败，以前完全没有提示。现在会留下一条写着原文的提示，并可以重试。
- **Auto-Separate says when it could not read the pictures**: when the library did not answer, the preview said "0 images" and nothing else. It names the reason now, with a button to try again.
  - **自动分类读不到图片时会说清楚**：以前图库没有回应时，预览只写“0 张图片”。现在会写明原因，并可以直接重试。
- **Half a folder path is refused**: a target like "abc" without a drive was taken, and the pictures were moved into a folder inside the program's own folder. It says now that a full path is needed, and Manual Sort only remembers a folder the program has accepted. Escape in the field brings back the folder it had.
  - **目标文件夹必须是完整路径**：以前填“abc”这种没有盘符的路径也会照收，图片会被移到程序自己的文件夹里。现在会说明要填完整路径；手动排序也只记住真正能用的文件夹。在输入框里按 Esc，会变回原来的文件夹。
- **Random prompts fit together**: "Randomize" drew loose tags of each kind, so hair colours, character names and two outfits ended up in one prompt. It draws a real character of your library, one whole outfit and one pose now, keeps what is locked and leaves out what would contradict it.
  - **随机提示词不再互相矛盾**：以前“随机”是从每一类里零散抽标签，一条提示词里会同时出现几种发色、好几个角色名和两套衣服。现在会抽图库里真有的角色、一整套衣服和一个姿势；锁定的内容会保留，和它矛盾的不会出现。
- **A picture whose file is on its way comes by itself**: when a file was just being moved, its thumbnail said "Not found" until the page was reloaded. It is asked for again a few times now, and only then the card says that there is no preview.
  - **刚移动的图片，缩略图会自己出来**：以前文件正在移动时，缩略图会写“找不到”，要重新载入才会好。现在会自动再试几次，还是没有才写“没有预览图”。
- **A deleted collection can be brought back**: deleting one could not be undone. The message has an Undo button now and stays until it is closed, and the collection comes back with its pictures, their order, its place and the collections that were inside it, so the question before deleting is gone. A line under the list brings back the last 20 later, too.
  - **删掉的合集可以恢复**：以前删了合集就找不回来。现在提示上有“撤销”，关掉它之前都不会消失；图片、顺序、位置和里面的合集都会原样回来，所以删除前也不再多问一次。之后也可以从清单下面找回，最近 20 个都在。
- **A collection on show takes in what was added elsewhere**: with a collection open in the Gallery, pictures added to it from another page were missing until the page was opened anew.
  - **在别的页面加进合集的图，回来就看得到**：图库正开着某个合集时，从别的页面加进去的图以前要重新打开才会出现。
- **Undo after adding to a collection**: the message has an Undo button that takes out exactly the pictures that were new in it, and says so when all of them were there before.
  - **加进合集后可以撤销**：提示上多了“撤销”，只会拿掉这次新加的图；如果本来就都在里面，也会直接说明。
- **A stopped move says what is left**: "cancelled" did not say how many pictures had moved and how many had not. Both numbers stand there now, with Undo for what did go through.
  - **中途停下移动时，会写清楚还剩多少**：以前只说“已取消”。现在会写移动了几张、还有几张没动，已经移动的也可以撤销。
- **Scrambled pictures say that they are not saved yet**: the list in Privacy Tools said "done", although the result is only in the window until it is downloaded.
  - **保护图片后会提醒还没下载**：隐私处理的列表以前只写“完成”，其实结果在下载之前只留在窗口里。现在没下载的会写明。
- **A double click on a button that opens another page is one press**: the second click pressed whatever stood there on the new page.
  - **双击会换页的按钮只算按一次**：以前第二下会按到新页面上同一位置的东西。
- **Long seeds keep every digit**: ComfyUI seeds longer than 15 digits were rounded when shown, copied or written back by the picture info editor in the Reader, so the copied seed made another picture. Searching for the right number found nothing, and one above 9223372036854775807 ended in a server error. "Copy workflow" keeps them too.
  - **很长的种子不会再被改掉**：超过 15 位的 ComfyUI 种子，以前在显示、复制，或在读图页改图片信息再保存时，后几位会被四舍五入，拿去重跑会得到另一张图。用正确的种子搜索也找不到，超过 9223372036854775807 还会出现服务器错误。现在每一位都保留，“复制工作流”也一样。
- **Favorites stay with a file that moves**: a favorite belonged to the place of the file. Moving, sorting or renaming a picture, or renaming its folder, silently took its heart away. It goes along now.
  - **移动文件后收藏还在**：收藏以前记的是文件的位置，移动、分类、改名，或改了文件夹的名字，爱心就会不声不响地消失。现在会跟着文件走。
- **The desktop window asks before unsaved work is lost**: Quit, or ten minutes in the tray, closed the page without a word, and a cover that was painted but not saved was gone. Quit asks now, and a window in the tray keeps such a page open.
  - **桌面窗口关掉前会先问**：点“退出”，或收在托盘十分钟后，页面会直接关掉，画好还没保存的打码就没了。现在退出前会问一句；收在托盘时，有没保存的内容就不关。
- **A manual sort can be taken back after it ended**: its own undo goes back key by key and ended with the sort; "Recent moves and copies" did not know it, so files sorted into the wrong folders had to be put back by hand. An ended sort (finished, discarded, or replaced by a new one) is one entry there now, with all its folders, and the "What next?" message has "Undo this move".
  - **手动排序结束后也能整批撤回**：它自己的撤销是一张一张退，排序一结束就没了，「最近的移动和复制」里也查不到，分错文件夹只能手动搬回来。现在结束的排序（做完、丢弃，或被新的取代）会在那里列成一条，写出分到哪些文件夹；完成时的提示上也有“撤销这次移动”。
- **Undoing a copy works when the copies are already in the library**: with a watched folder the copies are imported within seconds, and Undo then left every one of them. It removes them now, unless you gave a copy tags, a heart, stars, a note, a caption, or a place in a collection or in a set. The reasons for files left alone are also shown in Chinese.
  - **副本已自动导入图库时，“撤销复制”也有用了**：目的地是监视中的文件夹时，副本几秒内就会导入，之后按撤销一张都不会删。现在会删掉，除非你已经给副本加了标签、收藏、评分、备注、描述，或放进合集、套图。没能撤销的原因也有中文了。
- **After a move, the folder counts and the "What next?" message are right**: the numbers in the Gallery's folder list stayed old after Auto-Separate and Manual Sort, and "Moved 123 images. What next?" stayed on screen after that move had been undone. When an undo empties the folder you are looking at, the Gallery goes back to all folders instead of showing an empty one.
  - **移动之后，文件夹的数字和“接下来做什么”是对的**：自动分类和手动排序之后，图库左边文件夹的数字还是旧的；移动已经撤销，“已移动 123 张，接下来做什么？”却还留在画面上。撤销之后，正在看的文件夹如果已经空了，图库会回到全部文件夹，不再停在空的画面。
- **A double click on "Yes, proceed" no longer opens the picture behind the question.**
  - **在确认按钮上双击，不会再打开窗口后面的图片。**
- **Hearts are right after Keep / Reject and Showdown**: pictures these sorts put into the favorites showed no heart in the Gallery, and the counts beside the collections stayed old, until the program was opened again. Also, the favorites stood twice in the lists of destinations.
  - **“留汰”和“擂台”之后，爱心是对的**：这两种整理放进收藏的图，在图库里没有爱心，合集旁边的数字也是旧的，要重开程序才会更新。另外，“收藏”在目的地列表里出现了两次。
- **Undo after two moves in a row takes back the last one**: when two moves or copies had the same message (such as "Moved 1 image"), the second message was left out while the first was still on the screen, so its Undo button put back the files of the first move. The newer message takes its place now, everywhere in the program.
  - **连续移动两次后，“撤销”撤的是最后一次**：两次移动或复制的提示文字一样时（例如都是“已移动 1 张”），只要前一条还在屏幕上，后一条就不会出现，按“撤销”放回的是前一次的文件。现在新的提示会取代旧的，全程序都一样。
- **A move that breaks off can be undone from its message**: when moving or copying pictures stopped with an error halfway, the message only said that it failed; the files already moved could be put back only through "Recent moves and copies". The message has an Undo button now.
  - **移动到一半出错也能直接撤销**：移动或复制中途出错时，以前只提示失败，已经移走的文件要到“最近的移动和复制”里才能放回。现在这条提示上就有“撤销”。
- **Undoing a move says how far it is**: undoing a thousand files takes a minute, with nothing but a grey button to look at. The button and the bar count along now. After a reload in the middle the program said that the files had been moved; it follows the undo to its end now.
  - **撤销移动时看得到进度**：撤销一千个文件要一分钟左右，以前只有一个灰掉的按钮。现在按钮和进度条都会显示做到第几个。撤销到一半重新载入页面时，以前会说成“已移动”，现在会接着显示撤销，直到做完。
- **The check of a training set finds nearly equal pictures without being asked**: the box for it was off, and the result said only that the check was done. It is on now, and the result says how many were found of each kind, or that this was not looked for. A second check is quicker, because the pictures are read once.
  - **检查训练集时会直接找几乎一样的图**：这一项以前默认不勾，结果也只写“检查完成”。现在默认会找，结果写明每一种问题各有几张，没找的也会说明。图片只读一次，再查时更快。
- **Color analysis opened from the filter window stands in front of it**: it opened behind, and nothing seemed to happen. The tag window no longer opens on the color page afterwards, and a filter by color is named in your language.
  - **从筛选窗口打开的色彩分析会显示在前面**：以前开在筛选窗口后面，看起来像没反应。之后再打开“打标”，也不会停在色彩那一页；按颜色筛选时，条件写的是中文颜色名。
- **The result of Publish Set can be read**: the button to open the folder lay over the text, and in a low window the box was a thin line. When every file was there already it no longer looks like a success.
  - **“成套发布”的结果看得清了**：“打开文件夹”的按钮以前会压在文字上，窗口矮时整个结果框只剩一条缝。文件全都已经存在、一张也没导出时，不再显示成绿色的成功。
- **Plainer words around tagging**: “chunk”, “CUDA ready” and the like now say what they mean (“8 at a time”, “GPU speed-up ready”). In Chinese, Smart Tag no longer mixes in “tagger” and “captioner”, and the two ways of scrambling say what sets them apart.
  - **打标窗口的字更好懂**：“chunk”“CUDA 就绪”这类词改成大白话（“每次 8 张”“显卡加速可用”）。智能打标里的 tagger、captioner 改成“打标模型”“写描述的模型”；大番茄、小番茄也写明差在哪里：能不能设密码。
- **The color chart belongs to the picture you see**: going on to the next picture, the chart was often still drawn from the one before.
  - **颜色分布就是眼前这张图的**：翻到下一张时，画出来的常常还是上一张的颜色分布。
- **Tags stand in the right group**: "restaurant", "rice paddy" and "transparent umbrella" were taken for styles and "sweater" for a facial expression, because parts of their names say so. The most used tags were read through one by one, so the groups of the prompt pages, tag lists sorted by kind and random prompts are right: a random background is a place, not a beer, and a dress comes without a shirt and shorts.
  - **标签归到对的分类**：“餐厅”“稻田”“透明雨伞”以前被当成画风，“毛衣”被当成表情，因为英文名字里刚好有那几个字母。最常用的标签逐个看过了，提示词页的分类、按种类排的标签和随机提示词都跟着对了：随机的背景是一个地方，不会是一杯啤酒；抽到连衣裙，就不会再配衬衫和短裤。
- **A search that stands for a minute keeps its filters**: after more than a minute the filters that the words of a search had made (like tag:cat_ears) were forgotten by the search for the closest pictures and shown as filters of their own.
  - **搜索放久了，条件不会丢**：同一个搜索放着超过一分钟，由搜索词变成的条件（例如 tag:cat_ears）在找最接近的图片时会被忘掉，还会显示成另外加的条件。
- **The numbers beside prompt words are right**: the filter window said far more pictures than a word then showed, and words after a line break, with NovelAI weights like 1.2::cat:: or in escaped brackets were not found at all. The number, the pictures and "leave out" now read a prompt in the same way.
  - **提示词旁边的数字准了**：筛选窗口里写的张数以前比点下去看到的多很多；换行后面的词、带 NovelAI 权重的词（例如 1.2::cat::）和有反斜杠括号的词根本找不到。现在数字、图片和“排除”读提示词的方法完全一样。
- **A changed picture shows its new state at once**: after editing the info in a picture file, the Reader could go on showing the old prompt for days, because the browser had kept the old file.
  - **改过的图片马上就是新的样子**：改了图片文件里的信息后，看图页以前可能好几天都还显示旧提示词，因为浏览器留着旧文件。
- **Scrambling is honest about passwords**: the "Big Tomato" way takes four digits and ignored everything else without a word, so a picture with the password "hello" could be restored by anyone. The page says it while you type. And a picture restored with a wrong password was called "restored" while it was still scrambled; it now says that it still looks scrambled.
  - **打乱图片时，密码有没有用会写清楚**：“大番茄”的密码只认四位数字，别的字符以前会被直接忽略，也不会说：密码填“hello”，谁都能还原。现在打字时就会提醒。密码填错还原出来仍是乱的，以前也写“已还原”，现在会写看起来还是乱的。
- **Cancel means cancel when importing tags**: the tags were read in even when Cancel or Esc was pressed. It is one question now, with Import and Cancel, and says how many pictures the file holds.
  - **导入标签时，取消就是取消**：以前按“取消”或 Esc 也照样导入。现在是一个窗口，写明文件里有几张图，按钮是“导入”和“取消”。
- **Buttons of a question say what they do**: "Delete", "Import" or "Remove" instead of "Yes, proceed".
  - **确认窗口的按钮写明会做什么**：写“删除”“导入”“移除”，不再一律是“确认执行”。
- **What a filter leaves out is named**: the summary said "2 excluded". It names them now, like "umbrella, -rain".
  - **排除了什么会写出来**：摘要以前只写“已排除 2 个”，现在直接写出来，例如“雨伞，-雨”。
- **Random prompts know what can be seen**: a picture from behind gets no eye colour or smile, and a monochrome one no hair colour.
  - **随机提示词会顾到看得见什么**：从背后看的画面不会再抽到眼睛颜色或微笑，黑白画面不会抽到发色。
- **The favorites change their name with the language** in the list of Manual Sort's collections; they kept the old one until a reload.
  - **换语言后，手动排序里“收藏”的名字也会跟着换**，以前要重新载入才会变。
- **A comma between Chinese words in the search**: “绿发, 黄眼” took the comma for a part of the first word and found nothing; every word of such a list is read as its tag now, and each can be taken out alone. Beside a tag typed as tag:NAME the closest pictures are only looked for among the pictures with that tag.
  - **搜索里用逗号隔开的中文词**：“绿发, 黄眼”会把逗号当成第一个词的一部分，结果一张也找不到；现在每个词都会认成标签，也可以单独去掉其中一个。写了 tag:名称 时，“最接近的图片”也只在有这个标签的图里找。
- **The buttons that decide are in sight again**: on laptop screens the Keep / Skip / Reject buttons of Organize lay below the window's edge, and those of the A/B Showdown under the list of differences. The picture leaves room for them now, and the A/B buttons stand right under the pictures.
  - **做决定的按钮不再跑到屏幕外**：在笔记本屏幕上，“留/汰”的三个按钮落在窗口下缘外面，“A/B 擂台”的按钮还压在差异列表下面。现在图片会给按钮留出位置，A/B 的按钮就在图片正下方。
- **Pictures made with different seeds are never suggested to go**: two pictures can look the same and still have been made on their own. Duplicate Cleanup lists them as only alike now; only real copies are checked for the trash.
  - **种子不同的图不会再被建议清掉**：两张图看起来一样，也可能是分别生成的。现在“查重清理”会把它们列在“只是长得像”里，只有真正的副本才会被勾上。
- **Duplicates keep the original**: of two equal files the one with a copy's name (“name (1).png”, “name - Copy.png”) is the one suggested to go, and between equal names the older picture stays. Before, the one imported first stayed, which is usually the newest.
  - **重复图会保留原文件**：两个文件完全一样时，建议清掉名字像副本的那个（“名称 (1).png”“名称 - 副本.png”）；名字看不出来时留下较早的那张。以前留下的是先导入的，而导入时新图排在前面，留下的往往反而是最新的。
- **Duplicate Cleanup no longer checks different pictures for the trash**: it grouped everything at least 95% alike and checked all but one, so different pictures of one prompt were among them. What the pictures show is compared now: the files of one picture (saved again, resized or in another format) are a list of their own, and only there the extra files are checked for you. Pictures that only look alike are a second list with nothing checked.
  - **“查重清理”不再替你勾上不同的图片**：以前只要相似度到 95% 就归成一组，除了一张全部勾好，同一组提示词出的不同图片也会混在里面。现在会比对画面内容：同一张图的多个文件（重新保存、缩放或换过格式）单独一列，只有这里会预先勾好多出来的文件；只是长得像的图片另成一列，一张都不勾。
- **Another library starts empty**: after switching the library, the artist page, the similar pictures and Wander went on showing pictures of the last one, and an answer that was still on its way arrived in the new one. Building the similarity index also went through the pictures of every library, although the page counts only those of the open one.
  - **换图库后从头开始**：切换图库后，画师页、相似图和“漫游”以前还留着上一个图库的图，还没回来的结果也会跑进新图库。建立相似索引时，也会把所有图库的图都算一遍，而页面上数的只是当前图库的。
- **Changing a picture's info no longer wipes the rest of it**: the form in the large view showed seed, sampler, steps and CFG as empty although the file has them. Saving any change then removed them from the file, with every other setting of a WebUI picture, and a NovelAI picture lost its negative prompt. The form now shows what the file says, and everything you did not change stays in the file to the letter.
  - **修改图片信息不会再把其他内容抹掉**：大图里的修改表单，明明文件里有种子、采样器、步数和 CFG，却显示成空的；不管改了什么，一保存就会把它们从文件里删掉，WebUI 的图连其他参数也一起没了，NovelAI 的图会丢掉反向提示词。现在表单照文件里的内容填好，你没改的一个字都不会动。
- **Messages in your language**: the messages of the AI description settings, of starting to tag, of adding files to a training set and of stopping an export were always English, and so was what the program says about your graphics card. They follow the language now and give the reason in words instead of a raw answer.
  - **提示跟着语言走**：AI 描述设置、开始打标、往训练集加文件、停止导出时的提示，以及程序对你的显卡的说明，以前一直是英文。现在会跟着界面语言，也会用文字说明原因，不再显示一串原始回应。

- **Editing a picture's info really changes the file**: emptying the prompt of a JPG or WebP left the old one inside, where every other program still read it, and NovelAI and WebUI pictures kept a hidden copy in their pixels. Both are changed now. After saving, the program reads the file again and says when something is left, such as the workflow of a ComfyUI picture. The change can be undone, and the file is then the same as before to the last byte.
  - **改图片信息会真的改到文件**：以前清空 JPG 或 WebP 的提示词，旧的仍留在文件里，别的程序照样读得到；NovelAI 和 WebUI 的图还在像素里藏了一份。现在两处都会改。保存后程序会重新读一次文件，还有东西留下时会说明，例如 ComfyUI 图里的工作流。改完可以撤销，文件会恢复到和原来完全相同。
- **Find similar and duplicates without the model file**: with a finished index, a missing CLIP model shut the whole page, although comparing indexed pictures does not need it. Both work now; only new pictures, a dropped picture and a description still need the model.
  - **没有模型文件也能找相似、查重复**：索引已经建好时，只要 CLIP 模型不在，整页就用不了，其实比较看过的图并不需要它。现在两样都能用；只有新加的图、拖进来的图和按描述找还需要模型。
- **"Choose models to download" at once**: right after opening the Model Center a press on the button did nothing until the list below had loaded.
  - **“选要下载的模型”马上有反应**：以前刚打开模型中心时，要等下面的列表载入完，按这个按钮才有用。
- **Leftover English in the Chinese interface**: the translation services in the training page, the Civitai heading in the large view and the line about loaded models in Settings.
  - **中文界面里剩下的英文**：训练页的翻译服务、大图里的 Civitai 标题，以及设置里关于已载入模型的那一行，现在都是中文。
- **A picture can no longer run code in the program**: names in a picture's data (LoRA, model, sampler) were put into the Read Image page in a way that let a quote in the name end the text and add code after it. A picture made for that could have run its code when the mouse passed over the name. Names are only ever text now, and the browser is told to run the program's own files and nothing else, so such code would not run even if a page got it wrong again.
  - **图片再也不能在程序里运行代码**：图片数据里的名称（LoRA、模型、采样器）放进“读图”页时，名称里的引号可以让后面的文字变成代码；别人特意做的图片，鼠标划过那个名称就可能运行它。现在名称永远只是文字，浏览器也只允许运行程序自己的文件，就算以后哪个页面又出错，这样的代码也不会运行。
- **One crafted picture can no longer freeze the program**: 28 rules that read prompts and picture data took far longer the longer the text was, so a picture with a hundred thousand signs in its prompt could hold the whole program for minutes. Every rule reads each sign once now. On the way: words between `>_<` and a LoRA in the same prompt are found when you search for them.
  - **一张特制的图片再也不能卡死程序**：读取提示词和图片数据的规则里，有 28 条遇到越长的文字会慢得越多，提示词里有十万个符号的图片能让整个程序停住几分钟。现在每条规则对每个字只看一次。顺带修好：同一段提示词里 `>_<` 和 LoRA 之间的词，搜索时找得到了。
- **The filters count right after pictures leave a library**: after clearing a library or moving pictures to another one, the filter lists kept their old counts for up to a minute.
  - **图片离开图库后，筛选里的数量马上正确**：清空图库或把图片移到另一个图库之后，筛选列表最多一分钟还显示旧的数量。
- **Small windows stand in the middle of a low screen**: on a laptop 768 or 720 pixels high, short questions and forms stood at the top edge with empty space below them.
  - **矮屏幕上，小窗口回到正中间**：在 768 或 720 像素高的笔记本上，简短的询问和表单以前贴在最上面，下面空着一大片。
- **Esc after "Add to collection"**: the next press of Esc did nothing after that menu was closed with Esc. Now every press closes one thing, and the menu can be used with the keyboard as soon as it opens.
  - **“加入合集”之后的 Esc**：用 Esc 关掉这个菜单后，下一次按 Esc 没有反应。现在每按一次就关掉一层，菜单一打开也能直接用键盘操作。
- **One model for every search by picture content**: with the optional "search by what pictures show" model, the search by a description and by a picture from outside the library (Find Similar, and "Search by meaning instead" in the Gallery) used the older model and needed its own index. They now use the same one as the search box, in Chinese as well, and say how many pictures it has not looked at yet. Results of a description have no percentage any more: 12% looked like a poor hit and could be exactly the right picture.
  - **按画面找图都用同一个模型**：装了“按画面内容找”的可选模型后，按描述搜索和拖进来一张图搜索（“相似”页，以及图库里的“改用含义搜索”）以前仍用旧模型，还要另外建索引。现在和搜索框用同一个模型，中文也可以，还会写明有几张图还没看过。按描述搜到的图不再显示百分比：12% 看起来像没找对，其实可能正是要找的那张。
- **Find similar pictures without building an index**: with the optional "search by what pictures show" model installed, "Find Similar" and "Find near-duplicates" work at once, also for a picture that was only just added. In a comparison on 881 real pictures its matches shared more tags with the picture than those of the index (0.094 against 0.081 for the first twelve). Finding duplicates, a dropped picture and a description still use the index.
  - **不用先建索引也能找相似图片**：装了“按画面内容找”的可选模型后，“找相似图片”和“近似/重复图”马上就能用，刚加进来的图也可以。在 881 张真实图片上比较，它找到的图和原图共同的标签更多（前 12 张 0.094，对比索引的 0.081）。查重、拖图进来找、按描述找仍然使用索引。
- **A search that takes a moment says so**: right after a start the first search needs a few seconds to load its word lists, and until then the old pictures stood there as if nothing had happened. They stand back now and the line under the box says "Searching…".
  - **搜索要等一下时会说明**：程序刚启动后的第一次搜索要花几秒载入词表，这段时间画面还是原来的图片，像是没有反应。现在原来的图片会变淡，搜索框下面写着“正在搜索…”。
- **"Search by meaning" asks before it downloads**: with words in Chinese the link started a model download at once. It says the size and asks first now, and the progress shows the file's name without internal endings.
  - **“改用含义搜索”会先问再下载**：用中文搜索时，这个链接以前一点就开始下载模型。现在先说明大小并询问，下载进度里也不再出现内部的文件名后缀。
- **Pages fit big screens**: from 2,000 pixels up the program enlarges itself, but heights and widths were still worked out for the small size. Pages were taller than the screen with nothing at the end, some dialogs stuck out at the bottom, and the picture in the large view was cut. Every page now ends where the screen ends, on any size from 1280 up.
  - **大屏幕上每一页都刚好**：屏幕宽 2000 像素以上时，程序会自动放大，但高度和宽度仍照没放大时计算：页面比屏幕长、拉到底却是空的，有些窗口伸出屏幕下缘，大图也被裁掉一截。现在从 1280 起，任何尺寸都刚好排满屏幕。
- **Changing the page moves nothing sideways**: the bar at the top was laid out anew for each page, so the tab you had just clicked could jump up to 370 pixels away, and the scroll bar flashed for a moment. Both stay where they are now, also when the page is opened from the More menu.
  - **切换页面时不再左右跳动**：以前每一页都重新排一次顶部栏，刚点的分页可能会跳到 370 像素以外，滚动条也会闪一下。现在都留在原位，从“更多”菜单打开的页面也一样。
- **The first click after editing a caption counts**: in the export preview, leaving the text field built the whole preview again, so the click on the next picture was lost and Tab forgot where it was. The pictures in its list no longer overlap either.
  - **改完标注后，第一次点击就有效**：导出预览里，以前一离开文字框就会重建整个预览，点下一张图会没反应，按 Tab 也会忘记刚才在哪里。左侧列表的图片也不再互相重叠。
- **Folded sections and long windows look and work the same everywhere**: every folded row has the program's own arrow, the main buttons of a long window stay at its lower edge, and a tick box stands on one line with its words.
  - **折叠区块和长窗口处处一致**：每个能展开的标题都用同一种箭头；较长的窗口里，主要按钮固定在下缘，不用拉到底；勾选框和它的文字排在同一行。
- **The tabs at the top keep their words**: when space got tight, single tabs lost their word and showed only an icon. Now "More" gives up its word first, and the page tabs keep theirs from 1280 pixels up in Chinese and from 1366 in English.
  - **上方的分页保留文字**：空间不够时，以前会有个别分页只剩图标。现在先收起“更多”的文字，中文界面从 1280 像素起、英文从 1366 像素起，每个分页都看得到名称。
- **The censor page's buttons say what they do on a small laptop**: at 1366 pixels the three detection buttons were only icons, or had their words cut off in the Professional look. They have their words again in both languages, Settings stands beside the title, and the lists to choose from show their arrow again.
  - **打码页的按钮在小笔记本上也看得懂**：在 1366 像素宽的屏幕上，三个检测按钮以前只剩图标，专业外观里文字会被切掉。现在中英文都看得到文字，“设置”移到标题旁边，下拉列表也重新显示箭头。
- **Nothing is cut off on a low screen**: the Copy and Download buttons of the obfuscation preview were half outside the window, and an empty search result made the page a little taller than the screen.
  - **屏幕较矮时不再切掉东西**：混淆预览里的“复制图片”和“下载图片”以前有一半在窗口外；搜索没有结果时，页面会比屏幕稍长一点。
- **The caption window is plainer**: one line at its top says what the window is for, instead of a coloured box and a second note. When the preview cannot be made, it says why and which button tries again, in your language.
  - **标注编辑窗口更干净**：顶部用一行字说明这个窗口做什么，不再是一个色块加上另一段说明。预览做不出来时，会用你的语言写出原因和该按哪个按钮再试。
- **A status no longer goes back to its first text**: after every change on the page the program wrote all of its fixed texts again. "12 scored" turned back into "unavailable", a counter back into "Starting…", and scrolling the Gallery stuttered. Texts are written once now. Changing the language also reaches the parts that kept the old one until a reload, and the Gallery's orders keep their names ("Date" had become "Newest").
  - **状态文字不会再跳回最初的样子**：以前页面上一有变化，程序就把所有固定文字重写一遍：“已评 12 张”会变回“不可用”，进度会变回“正在开始”，滚动图库也会卡。现在每段文字只写一次。切换语言时，以前要重新载入才会换掉的地方，现在也会马上换；图库的排序名称也不会再从“日期”变成“最新”。
- **Dataset Maker names every picture of a big batch**: of more than 500 pictures added at once, only the first 500 got their file name; the others stayed nameless in the list, and the warning about equal names passed over them.
  - **数据集制作一次加入很多图时，每张都有文件名**：以前一次加入超过 500 张，只有前 500 张有文件名，其余在列表里一直没有名称，“文件名重复”的提醒也会漏掉它们。
- **A failed search says so**: when the pictures of a search could not be loaded, the Gallery went on showing those of the search before; when the closest pictures could not be read, it looked as if there were none. It now says what happened in words ("The program is not answering", not "Failed to fetch") and has a button to try again.
  - **搜索失败会说清楚**：以前图片载入失败时，图库继续显示上一次搜索的图片；读不到最接近的图片时，看起来又像一张也没有。现在会用平常的话说明原因（“程序没有响应”，不再是“Failed to fetch”），并提供“再试一次”。
- **An opened set is shown whole, and closing it takes you back**: a set opened from the Style Map, a description or a search was cut down by the filters that were still on, and closing it left you with other results than before. It now shows every picture of the set, also after a reload, and its × brings back the search you came from.
  - **打开的一组图会完整显示，关掉就回到原来的地方**：从画风地图、描述或搜索打开的一组图，以前会被还开着的筛选条件筛掉一部分，关掉后看到的也不是原来的结果。现在整组都会显示，重新载入后也还在，点 × 就回到打开它之前的搜索。
- **Windows keep the keyboard, and their ×**: the Tab key left several windows for the page behind them and never reached folded sections; closing a window opened from a menu lost your place. The × of a long window scrolled out of sight. Both stay now, and the menus in Settings are no longer cut off.
  - **窗口会留住键盘操作和右上角的 ×**：以前在好几个窗口里按 Tab 会跑到后面的页面，折叠起来的部分又到不了；关掉从菜单打开的窗口后，键盘位置也丢了；长窗口往下拉就看不到 ×。现在都会留住，设置里的菜单也不会被切掉。
- **Rows that go on to the side say so**: on a small window the sources and quick filters above the pictures ended in the middle of a word. An arrow at the end shows that there is more and moves the row.
  - **还有内容的横排会显示箭头**：窗口较小时，图片上方的来源和快速筛选会在字中间被切断。现在末端有箭头，点一下就能看到后面的。
- **Dataset Maker's lists are in your language**: in Chinese its 14 drop-down lists showed English words, and none of them had an arrow. The two buttons over the picture were a magnifying glass each; they say "Full size" and "Always full size" now, and the project menu says why its entries are grey.
  - **数据集制作页的下拉列表跟着语言走**：以前中文界面里的 14 个下拉列表都显示英文，也没有箭头。图片上的两个按钮原本都是放大镜，现在直接写“原图”和“每张都看原图”；项目菜单里的选项变灰时，也会说明原因。
- **Only one kind of number while picking**: in selection mode the pictures you had not picked showed their place in the list, in the same corner where the picked ones show 1, 2, 3. They show it only under the mouse now.
  - **选图时只有一种数字**：选择模式里，没选的图片会显示自己排第几，和已选图片的 1、2、3 在同一个角落。现在只有鼠标移上去才显示。
- **Batch tag editing works in random order**: with the Gallery sorted randomly, editing the tags of everything in the filter ended in an error.
  - **随机排序时也能批量改标签**：图库按随机排序时，对“筛选结果里的全部图片”批量改标签以前会报错。
- **A search with commas finds what has every piece**: only the first piece was really looked for, so a pasted prompt brought up thousands of pictures, and "red eyes, blue hair" also showed everything else with red eyes. Now every piece between the commas must be found, each wherever it stands: the prompt, a character's prompt, the file name, the model, a description or a note. Copy a whole prompt into the search box and you get the picture it belongs to.
  - **用逗号隔开的搜索，每一段都要符合**：以前其实只找第一段，贴一整段提示词会出来几千张图，“red eyes, blue hair”也会把其他红眼睛的图都列出来。现在逗号之间的每一段都必须找到，出现在哪里都可以：提示词、角色提示词、文件名、模型、描述或备注。把整段提示词贴进搜索框，就能找到那张图。
- **Names with brackets are found however they are written**: `sparkle \(honkai: star rail\)` and `sparkle (honkai: star rail)` are the same name, but a search found only the pictures written the same way, and with backslashes none at all.
  - **带括号的名字，两种写法都找得到**：`sparkle \(honkai: star rail\)` 和 `sparkle (honkai: star rail)` 是同一个名字，以前只找得到写法相同的图，带反斜杠时更是一张也没有。
- **The search box's × clears the search in the Professional look**: it lay under the "?" beside it, so a click opened the search help instead.
  - **专业外观的搜索框，点 × 会清除搜索**：以前它被旁边的“?”盖住，点下去打开的是搜索说明。
- **The buttons of the "no matches" card stay inside it**: with a long search, or in English, they stuck out of the card on both sides.
  - **“没有符合的图片”卡片里的按钮不再超出卡片**：搜索内容较长或界面是英文时，按钮以前会伸出卡片两侧。
- **Automatic censoring uses the graphics card**: the bundled detector ran almost entirely on the processor on Windows, about 2 seconds a picture. It now runs on an NVIDIA card, about seven times faster. Every picture is checked twice there, and when the two answers differ the processor decides, so a graphics card error cannot leave a picture uncovered.
  - **自动打码用上显卡**：在 Windows 上，自带的检测模型几乎全在处理器上运行，每张约 2 秒。现在用 NVIDIA 显卡运行，快约七倍。每张图会在显卡上检测两次，两次结果不一致时改由处理器重算，显卡出错也不会让图片漏掉打码。
- **No usage reports from the libraries either**: the library that runs `.pt` detection models told Google Analytics each time it was used (an id made from this computer's network card, the processor name and version numbers; no pictures, names or settings), and the official Windows build of ONNX Runtime reports usage events to Microsoft through Windows. The README said there was no telemetry, so both are switched off now, together with the same switch of the Hugging Face library.
  - **第三方套件也不再送统计**：运行 `.pt` 检测模型的套件，每次使用都会向 Google Analytics 报告（一个由网卡算出的编号、处理器名称和版本号，没有图片、名称或设置）；ONNX Runtime 的官方 Windows 版会通过 Windows 向微软报告使用情况。README 一直写着“没有统计或遥测”，所以现在两者都关掉，Hugging Face 套件的同类开关也一起关掉。
- **The program opens again after "Check Update" on Windows**: started with `run-portable.bat` or `run.bat`, it closed for the update and never came back, because the start script could not read which port to use. Updating from 3.11.0 to this version already uses the repaired script.
  - **Windows 上“检查更新”后程序会自己重新打开**：以前用 `run-portable.bat` 或 `run.bat` 启动时，更新会关掉程序，然后再也没打开，因为启动脚本读不到要用哪个端口。从 3.11.0 更新到这一版时，用的已经是修好的脚本。

- **Safer desktop window**: the desktop program of the Windows package uses Electron 44.13.3, which fixes the advisories published for 44.7.0. "Check Update" does not replace this part; the new Windows package has it.
  - **更安全的桌面窗口**：Windows 完整包里的桌面程序改用 Electron 44.13.3，修正了 44.7.0 已公布的安全公告。“检查更新”不会替换这一部分，新的 Windows 完整包才有。

- **Safer web framework**: Starlette 0.52 has five published advisories that are only fixed in its 1.x line. FastAPI runs on that line now, so the program uses 1.3.1. The library that locks files during model downloads (filelock) moves to 4.7.0 for the same reason.
  - **更安全的网页框架**：Starlette 0.52 有五个已公开的安全漏洞，只在 1.x 版本里修好。FastAPI 现在支持 1.x，程序改用 1.3.1。下载模型时锁定文件的套件（filelock）也因同样原因升到 4.7.0。
- **A web page can no longer make the program look on another computer**: an address of the program that named a network share made Windows look for the file there, and Windows signs in with your account when it does. Any page open in your browser could have asked for such an address. It is refused now before anything is looked up.
  - **网页不能再让程序去别的电脑找文件**：程序的网址里如果写了网络共享路径，Windows 会去那台电脑找文件，并用你的账户登录过去；浏览器里打开的任何网页都可能请求这样的网址。现在会直接拒绝，不再去找。
- **Descriptions by Claude, Gemini and newer OpenAI models work again**: with the model field empty, the program asked Claude and Gemini for models that no longer exist, so every picture failed. It now asks Claude Sonnet 5.6 and Gemini 3.5 Flash-Lite, and the field says which model an empty field means. A model that turns down a setting (temperature, the old name of the token limit) is asked again without it. The second prompt for refused pictures works with Claude and Gemini too, and their address may stay empty. Google Cloud projects can use the regions global, us and eu. Two names in the list of local models that Ollama does not know are corrected, and the sizes are the real ones.
  - **Claude、Gemini 和较新的 OpenAI 模型又能写图片描述了**：模型栏留空时，程序向 Claude 和 Gemini 要的是已经不存在的模型，所以每张都失败。现在会用 Claude Sonnet 5.6 和 Gemini 3.5 Flash-Lite，模型栏里也会写明留空时用哪个。模型不接受某项设置时（温度、旧写法的长度上限），会去掉那一项马上重问。“被拒绝时改用的提示词”现在对 Claude 和 Gemini 也有效，它们的网址也可以留空。Google Cloud 项目可以用 global、us、eu 这几个区域。本地模型清单里有两个 Ollama 不认识的名称已改正，大小也换成真实数字。
- **A refusal or half a sentence is no longer saved as the description**: when a model answered "I can't describe this image", that sentence was stored as the description and counted as done, and an answer that reached the token limit was stored with its last sentence broken off. Refusals are never stored now, and a cut-off answer keeps its whole sentences. The same goes for the local ToriiGate model. When Smart Tag or a batch finishes, it says how many pictures got no description and why (an error of the local model was not mentioned at all before), and how many were shortened. "Test connection" no longer says Connected when the service turned the key away.
  - **不会再把拒绝的话或半句话存成描述**：以前模型回答“我无法描述这张图片”时，这句话会被存成描述，还算作完成；达到 token 上限的回答，最后半句也照样存下来。现在拒绝的话一律不存，被截断的回答只保留完整的句子，本地的 ToriiGate 模型也一样。智能打标或批量描述结束时，会说明有多少张没有写出描述、原因是什么（以前本地模型出错时完全不提），以及有多少条被缩短。服务不接受密钥时，“测试连接”也不会再显示连接成功。
- **The log file holds no keys and none of your text**: the whole web address of every request went into the log file, and with it the Gemini key, the words sent to a translation service and the login of a proxy address. The log is what people attach to a bug report. The key no longer travels in the address, the log cuts addresses short, and log files of earlier versions are cleaned at the next start. If you used Gemini and gave someone a log file, make a new key.
  - **日志文件里不再有密钥和你的文字**：以前每次请求的完整网址都会写进日志文件，Gemini 的密钥、送去翻译的文字和代理网址里的账号密码也跟着写了进去，而报告问题时常常要附上日志。现在密钥不再放在网址里，日志里的网址会截短，旧版本留下的日志会在下次启动时清理。如果你用过 Gemini 又把日志文件给过别人，请换一个新密钥。
- **The negative prompt shows the negative prompt**: for some newer ComfyUI workflows, where one node writes both prompts, the prompt was shown a second time as the negative prompt, or the list of faults was shown as the prompt. Each side now shows its own text, and a workflow without a negative prompt shows none. The search patterns of a prompt cleaner and the question put to a picture-describing model are no longer taken for the prompt, and when the workflow keeps the finished prompt, that whole text is shown instead of its parts. Pictures already in the library are corrected the next time their folder is scanned, or all at once with "Re-read ComfyUI Prompts" in Dataset Audit.
  - **负面提示词不再显示成正面的**：有些较新的 ComfyUI 工作流由一个节点写出正负两段提示词，以前会把正面提示词再显示一次当作负面，或者把一串“不要出现的东西”当成提示词。现在两边各显示各的，没有负面提示词的工作流就留空。清理提示词用的规则清单、拿去问看图模型的那句话，也不再被当成提示词；工作流里存有最后完整的提示词时，会显示完整的那份，而不是其中几段。已经在图库里的图片，下次扫描所在文件夹时会更正；想一次改完，用“数据集体检”里的“重读 ComfyUI 提示词”。
- **16-bit grey pictures**: covering or exporting one no longer turns it white.
  - **16 位灰度图**：打码或导出后不再变成一片白。
- **Dataset Maker on a small laptop screen**: at 1366x768 the title of step 4 (Clean captions before export) showed only its top edge, and nothing on Linux. The strip of four step names above the numbered sections is left out when the side panel is narrow (it repeated them and took two rows there); wider windows keep it.
  - **小笔记本屏幕上的数据集制作**：在 1366x768 下，第 4 步（导出前清理字幕）的标题只露出一条边，在 Linux 上完全看不到。侧栏较窄时，不再显示编号区块上方那排四个步骤名（它重复了下面的内容，在这里还要占两行）；更宽的窗口照旧显示。
- **Searching by part of a LoRA or checkpoint name**: typing `model:anima` and pressing Enter after the name list had appeared searched only for the first name in the list. Enter now keeps what you typed, so it finds every name containing it; Down, Up, Tab or a click still picks one name.
  - **用部分名称搜索 LoRA 或模型**：输入 `model:anima` 后，如果等名称列表出现了再按回车，只会搜列表里的第一个名称。现在回车保留你输入的内容，会找出所有包含它的名称；要选其中一个，照旧用上下键、Tab 或点击。
- **Home counts what you can open**: the picture numbers on Home, in the library menu and beside the library name left in every record whose file had been moved or deleted. They now count the pictures that open, and Home says how many more do not. "Added today" counts only pictures that are new to the library: moving a file, finding it again or re-reading it no longer adds to it.
  - **首页的数字只算打得开的图片**：首页、图库菜单和图库名称旁的张数，以前把原文件已搬走或删掉的记录也算进去。现在只算打得开的，首页另外写出还有多少张打不开。“今日新增”只算新进图库的图片，搬动、找回或重新读取旧图不再算进去。
- **Esc closes an open menu and nothing else**: with a right-click menu, "Add to collection" or "Send to generator" open, Esc also jumped to the start page.
  - **Esc 只关掉打开的菜单**：右键菜单、“加入合集”或“发送到生成器”开着时，按 Esc 会顺带跳回开始页；现在只关菜单。
- **Why a file was not moved, in plain words**: moving pictures in the Gallery only said how many failed; it says the reason now. In Chinese the usual reasons (in use by another program, no permission, disk full, drive gone, broken picture) are Chinese sentences here, in Auto-Separate and in Manual Sort, no longer lines like "[WinError 32]".
  - **说清楚文件为什么没移动**：在图库里移动图片时，以前只说几张失败，现在会写出原因。常见的原因（被别的程序占用、没有权限、磁盘满了、磁盘断开、图片损坏）在图库、自动分类和手动排序里都是中文句子，不再是“[WinError 32]”之类。
- **What the program refuses is said in Chinese**: in the Chinese interface most answers came in English when something could not be done ("Collection not found", "Dataset project changed since it was loaded"). They are Chinese sentences now, and say what to do where that helps.
  - **做不到的时候用中文说明**：以前在中文界面里，做不到时的回答多半是英文（如“Collection not found”“Dataset project changed since it was loaded”）。现在都是中文，有办法解决的也会写出该怎么做。
- **A long job is not called failed for one lost answer**: when the computer was too busy to answer a single question about the progress, moving, copying, deleting, taking out, undoing a move, identifying artists, scoring and building the similarity index were reported as failed while they went on. The question is asked again now, and when nobody can say how a move goes on, the message says that instead of "failed". A move that was being cancelled is followed again after a reload.
  - **长时间的工作不会因为一次没连上就说失败**：电脑很忙的时候，只要有一次读不到进度，移动、复制、删除、移除、撤销移动、识别画师、美学评分和建立相似索引就会显示失败，其实还在进行。现在会再问几次；真的读不到移动的进度时，也会照实说读不到，而不是说失败。正在取消的移动在刷新页面后也会继续显示。
- **"Which model should I pick?" answers**: the question under the taggers opened the Model Center and left you there. It now unfolds three short answers, for who is not sure, for a computer without a graphics card and for tags without names, and one press takes the answer.
  - **“我该选哪个模型？”会给答案了**：以前点了只会打开模型中心，还是不知道选哪个。现在就地展开几句话：拿不准选哪个、没有显卡选哪个、不需要角色名选哪个，点一下就选好。
- **The Model Center in Chinese**: its cards were called "Same character (CCIP, deepghs)" or "Aesthetic Predictor" in the Chinese interface too, the taggers' card still said WD14 although other models are on it, and one model had two different sizes.
  - **模型中心的名称改成中文**：以前中文界面里的卡片也叫“Same character (CCIP, deepghs)”“Aesthetic Predictor”；打标模型那张卡片还写着 WD14，其实里面早就有别的模型；同一个模型还写了两种大小。
- **No half-translated tags**: about 3,400 tags had a Chinese name with an English word left in it ("steaming杯子"). 270 of the common ones have a real name now, the others show the tag itself.
  - **标签不再只翻译一半**：约 3400 个标签的中文名里夹着没翻译的英文（如“steaming杯子”）。常见的 270 个换成了正常的中文名，其余的直接显示原来的标签。
- **A tagging run can be stopped where it was started**: the tagging window has a Stop button while a run goes on, and says how many chosen pictures the run is for; until now it named the whole library.
  - **打标可以在打标窗口里停下**：正在打标时，窗口里就有停止按钮，也会写清楚这次给选中的几张图打标；以前写的是整个图库。
- **All the words fit on the cover of a chat disguise**: a long text was cut off on both sides. It wraps and gets smaller until it fits, and a text that cannot fit is refused in words. The line of a finished picture names the file that was written.
  - **聊天伪装的封面放得下整段文字**：长一点的文字以前两边会被切掉。现在会换行、缩小到放得下为止，实在放不下会说明原因。做好的图也会写出存成了哪个文件。
- **The watermark can be checked on any picture of the set**: press a picture in the list and the preview shows the mark on that one. A number outside its range is told in words beside the preview.
  - **水印可以在这一套的任何一张图上预览**：点列表里的图，预览就换成那一张。数值超出范围时，预览旁边会用文字说明。
- **A cover taken back takes the tick back**: in the censor editor a picture still counted as done after its last cover was undone, and the button to approve said nothing about why it could not be pressed.
  - **撤掉打码就不再算“完成”**：在打码编辑器里，把最后一处遮挡撤销以后，那张图还是显示已完成；“通过”按钮按不了时也没说原因。现在都改对了。
- **No words cut off in lists**: every page and window was measured with every tab and choice. In the training set's tag list the search field was 16 pixels wide on a small screen; the name of the detector, the scramble mode and what happens to an existing caption were cut. They are shorter now or have the room they need.
  - **下拉列表里的字不再被切掉**：每一页、每个窗口、每个选项都量过一遍。小屏幕上，训练集标签列表的搜索框以前只剩 16 像素宽；检测器名称、打乱方式、“图片已经有标注时”这几个列表的字会被切掉。现在改短了，或留够了位置。
- **Tagging says what it did**: the summary names the model and counts the time from the press of the button. A stopped run says how many pictures are done and that the others keep their tags. The window opens on the way of tagging you used last, Smart Tag says how many of the pictures have tags already, and each suggested tagger shows how big its download is.
  - **打标会说清楚做了什么**：完成后的统计写出用的是哪个模型，时间从按下按钮算起；中途停止会说打完了几张、其余的标签都没动。窗口打开时是你上次用的打标方式，智能打标会说其中几张已有标签，推荐的模型旁边写着要下载多大。
- **Approve a picture you covered yourself**: the review in the censor editor only approved pictures it had searched itself. A picture that is covered already can now be approved as it is, with the button or Enter.
  - **自己盖好的图也能直接通过**：打码编辑器的审核以前只能通过它自己检测过的图。已经盖好的图现在可以照现状通过，按按钮或回车都行。
- **The chat disguise names its files and shows where they are**: pictures from the library were called "image-453". They keep their file names, the whole folder is shown, and a button opens it. Without a default cover a text card is chosen, and choosing another cover takes the red question away.
  - **聊天伪装的文件有名字、找得到**：图库里的图以前叫 “image-453”，现在沿用原来的文件名；会写出完整的文件夹，并有按钮直接打开。没设默认封面时自动选文字卡片；换一种封面，红色提示就会消失。
- **The numbers of the watermark say what they take**: opacity, size and margin show their range, and a number outside it gets a red frame.
  - **水印的数字写明范围**：不透明度、大小和边距都标出能填多少，超出范围会有红框。
- **The tag list of a training set is found in Chinese**: typing 女孩 finds "1girl", and when nothing fits the list says so.
  - **训练集的标签清单可以用中文找**：输入“女孩”能找到 1girl；没有符合的标签时会直接说明。
- **Small pictures arrive 4 to 10 times faster**: each thumbnail was sent line by line; now it is sent in one piece. In a gallery of 45 pictures all of them were there after 0.5 instead of 2.9 seconds.
  - **缩略图快 4 到 10 倍**：以前每张缩略图是一行一行送出的，现在一次送完。45 张图从 2.9 秒缩短到 0.5 秒。
- **Censor Edit: Undo still works after another picture**: going to the next picture and back greyed Undo out. The steps of each picture now wait for it.
  - **打码页换一张再回来还能撤销**：以前切到下一张再切回来，撤销就变灰。现在每张图的步骤都会留着。
- **The random page keeps what was set up**: a reload went to another tab and emptied the two texts that are always added. The page, the chosen tags, the locks and both texts are there again.
  - **随机页记得上次的设置**：以前重新打开会跳到别的标签页，“每次都加上”的两段文字也会清空。现在停在哪一页、选了哪些标签、锁定和两段文字都会恢复。
- **Reader: a picture from the library keeps its file name** instead of "image-1140.png".
  - **读图页沿用图库里的文件名**，不再写成 “image-1140.png”。
- **Export for posting says that the caption file was written**, and turning the watermark on brings its fields into view.
  - **导出去发布会说明文字文件也写好了**；打开水印时，它的设置会直接滚到看得见的地方。
- **Tooltips and spoken names in the chosen language**: about twenty small buttons still spoke English in the Chinese interface.
  - **按钮提示都跟着界面语言**：中文界面里还有约二十个小按钮的提示是英文，已经补齐。
- **An answer that comes late no longer replaces what you look at now**: with a slow disk or a busy card, the numbers, collections, duplicates, comparisons or previews of another library or of an earlier choice could still appear, and Auto-Separate could ask about 611 pictures when 2 were meant. About twenty places now drop such an answer.
  - **晚到的结果不再盖掉现在看的内容**：硬盘慢或显卡忙的时候，另一个图库或上一次选择的数字、收藏夹、重复图、比较和预览可能还会冒出来，自动分类甚至会把 2 张说成 611 张。现在约二十处都会丢掉这种过期的结果。
- **The sorting keys move files only on the sorting page**: when a sort was still starting while you went on to the Gallery, W, A, S and D could move pictures from there.
  - **整理用的按键只在整理页有效**：整理还在启动时就切到图库，按 W、A、S、D 可能会在图库里把图片搬走。
- **New pictures waits for nobody who went elsewhere**: it could pull you back from another page and mark the pictures of the wrong library as seen.
  - **“新图片”不再把你拉回来**：以前读取完成时可能把你从别的页面拉走，还会把另一个图库记成“看过了”。
- **Censor Edit: undoing a filter for the whole queue keeps what was done since**: pictures you drew on after the filter stay as they are, and the message says how many.
  - **撤销整个队列的滤镜，不会带走后来的修改**：加了滤镜之后又画过的图保持原样，并会写出有几张。
- **Export for posting: the numbers follow the order in the window** when a numbered set is exported from there, and the set's own choice about prompts is used.
  - **导出去发布的编号跟着窗口里的顺序**：从一套编了号的图打开时，拖动顺序后编号会重排，并沿用那一套自己选的“是否保留提示词”。
- **Training set: "sentence only" and back shows the tag buttons again**, and a tag added from the suggestions can be undone and is written like the others.
  - **训练集切到“只看句子”再切回来，标签按钮会回来**；从建议里加的标签可以撤销，写法也和其他标签一致。
- **Videos: the next one opened never shows the message or preview of the one before.**
  - **视频：打开下一个时，不会再显示上一个的提示或预览。**
- **Training set open in two windows**: the window that saved last threw away what had been written in the other one. Both keep it now. Leaving the page asks only when something would really be lost.
  - **训练集开两个窗口**：以前后保存的窗口会盖掉另一个窗口写的描述，现在两边都留得住。离开页面时，只有真的会丢东西才会问。
- **Prompt statistics and comparison**: ratings such as "general" no longer count as tags, and a line break ends a tag as a comma does.
  - **提示词的统计和比较**：general 这类分级不再当成标签来数；换行和逗号一样会分开标签。
- **The program no longer stops answering after a connection was cut**: on Windows, closing the browser or losing a connection at the wrong moment could leave the program running but unreachable until it was started again.
  - **断开连接后程序不再“失联”**：在 Windows 上，浏览器刚好在连接时关掉或断线，程序可能还开着却再也打不开页面，只能重启。
- **Sorting by keys: quick keys do what you meant**: Z pressed right after a key took back the picture before it and then moved that one. Now it takes back the key you just pressed, also on the last picture, and nothing is sorted after Esc. A picture whose move failed is shown again.
  - **按键整理：按得快也不会弄错图**：按下按键后马上按 Z，以前会撤销再上一张，还把那一张搬到别处。现在撤销的就是刚才那一下，最后一张也一样；按 Esc 之后不会再整理任何图；移动失败的图会重新显示出来。
- **Model Center: a download stays visible on its card** after the window is closed and opened again, and another variant is no longer announced as ready. A folder path you type stays while the drives are searched, and a question is not replaced by another one.
  - **模型中心：下载中的模型关掉窗口再打开，进度还在卡片上**，也不会把没下载的另一个版本说成“已就绪”。搜索硬盘时，正在输入的文件夹路径不会被清空；正在问你的问题也不会被另一个问题换掉。
- **Style map: a late answer does not replace the pictures you picked meanwhile** in the gallery or in another library.
  - **画风地图：晚到的结果不会换掉你后来在图库里或另一个图库里选的图。**
- **Censor review: Approve follows the covers**: after a cover is taken back with Undo the picture waits again; Redo brings both back.
  - **打码复查：“通过”跟着遮盖走**：撤销遮盖后，这张会重新等你确认；重做会一起恢复。
- **Training set: one that finishes loading late does not open in another library.**
  - **训练集：读取较慢时换了图库，旧图库的训练集不会再打开到新图库里。**
- **Large libraries no longer make the whole program wait**: some requests held up all the others while they read the database. With 25,000 pictures the list of library folders stopped everything for 5 seconds and the count of missing colour data for 2.5. They now run beside the rest, and the folders are counted in one pass. Hearts, stars and edited descriptions no longer stop the program while a scan is writing, and quick ones are still saved in the order they were made.
  - **大图库不再让整个程序停住**：以前有些请求在读数据库时，其他操作都得等。图库有 2.5 万张图时，图库文件夹列表会让整个程序停 5 秒，统计缺少颜色数据的图会停 2.5 秒。现在它们在旁边运行，文件夹也一次数完。扫描正在写入时，点红心、打星、改描述也不再卡住程序；连续快点时仍然按你点的顺序保存。
- **Cleaning up duplicates: "Keep best" for all groups stays in its library**: if you closed the window and opened another library while the list was still being read, pictures of that library could have gone to the trash as well. Now nothing happens and a message says so.
  - **清理重复图：一次处理全部分组时只作用于当时的图库**：清单还在读取时关掉窗口、打开另一个图库，以前可能会把那个图库的图也移到回收站。现在什么都不会做，并用一条消息说明。
- **Text cards and watermarks in Chinese on more Linux computers**: with only the WenQuanYi Zen Hei font installed, which many Linux systems bring, the program said that no font knows the text. It uses that font now.
  - **更多 Linux 电脑能写中文文字卡片和水印**：只装了文泉驿正黑（很多 Linux 系统自带）时，程序以前会说没有字体能写这些字。现在会用这个字体。
- **Buttons stay in sight with the wider fonts of Linux**: in a small window the Save button of Save Options and Copy to Clipboard of the export window lay below the edge until you scrolled; they stay at the lower edge now. The last row of Home at 1280x720, the four quick filters of the Gallery and one list on the training page are no longer cut off. In Dataset Maker the third step, the "Auto" button and the words on Smart Tag went past the edge in English, and step 4 slid out of sight again.
  - **Linux 的字体较宽，按钮也不会跑出画面**：窗口较小时，“保存选项”的保存按钮和导出窗口的“复制到剪贴板”以前要往下滚才看得到，现在固定在窗口底部。首页在 1280x720 的最后一排、图库的四个快速筛选、训练页的一个下拉框也不再被切掉。英文界面的数据集制作里，第三个步骤、“Auto”按钮和智能打标按钮上的字也不再超出边缘，第 4 步不用滚动就看得到标题。
- **The first start after an update stays usable**: after an update that reads the picture information better, the program reads the pictures once more (watched folders right at the start, the others at their next import or rescan), and for those minutes the list of libraries could fail with "database is locked". Reading a known picture again now writes only what changed (2,000 pictures: 19 seconds before, 3 to 4 now), and reading the libraries no longer waits for a write.
  - **更新后的第一次启动也能正常用**：改进了图片信息读取的更新之后，程序会把整个图库重读一次；以前这几分钟里，图库列表可能报“database is locked”。现在重读已有的图只写入有变化的部分（2000 张从 19 秒降到 3 到 4 秒），读取图库列表也不用再等写入。
- **The Prompt Lab statistics of a large library open three times as fast**: 9 seconds became 3 with 25,000 pictures, with the same numbers. The program also reads its database once at the start, so the first page after switching on the computer no longer waits for the disk.
  - **大图库的提示词统计快了三倍**：2.5 万张图从 9 秒降到 3 秒，数字不变。程序启动时会先读一遍数据库，刚开机后打开的第一个页面不用再等硬盘。
- **The gallery stands still while you look through it**: when a new image came in from a watched folder, everything under your eyes moved, and further down the screen went empty and showed another place. Now a button says how many new images wait; they come in with it, or by themselves when you are back at the top. Coming back to the gallery from another page also finds the image you were looking at, even if new ones came in meanwhile.
  - **看图库时画面不再乱跳**：以前监看的文件夹一有新图，正在看的图就会移位；往下看得比较深时，画面会先变空，再跳到别的位置。现在列表不动，上方的按钮会告诉你新到了几张；点它，或回到最上面，新图才会进来。去别的页面再回来，即使中间有新图进来，也还是停在刚才看的那张。
- **A double click opens an image once and does nothing else**: the second click used to land in the view that had just opened, so it could put the cursor into the note (the arrow keys then no longer changed the image) or press a button there.
  - **双击图片只会打开它，不会误按别的东西**：以前第二下会落在刚打开的大图窗口里，光标可能跑进备注栏（方向键就不能换图了），或误按到那里的按钮。
- **The censor editor notices a detector set up in the Model Center**: it was only used after the page was opened anew, and the detector somebody had picked jumped back after every check of NudeNet.
  - **打码编辑器认得刚在模型中心装好的检测模型**：以前要重新打开页面才会用上；而且每次检查 NudeNet 之后，你选的检测模型又会跳回去。
- **Two parts in the same place are both covered**: the detector kept only the stronger of two finds that lie over each other, also when they were different parts, and the weaker one stayed uncovered.
  - **叠在一起的两个部位都会打码**：检测时两处重叠只留下把握大的那个，哪怕它们是不同的部位，另一个就没有打码。
- **A key pressed before the first picture is there judges nothing**: in "Keep / Reject" and "A/B Showdown" a key pressed right after Start decided about a picture nobody had seen yet.
  - **第一张图还没显示时按键不算数**：在“留 / 汰”和“A/B 对决”里，刚按开始就按键，会替你对一张还没看到的图做决定。
- **Models that arrive while the page is open**: Several models fetched in one go in the Model Center, and a detector that came while the Censor page was still reading what is there, count at once; before, the page went on without them until it was opened anew.
  - 模型中心一次下载多个模型，或打码页还在读取模型状态时刚好装好一个，现在马上算数；以前要重新打开页面才会用上。
- **A failing outline model no longer costs the find**: When the model that only draws outlines fails on a picture, what the two detectors found is covered all the same, with a box.
  - 只负责描边的模型在某张图上出错时，两个检测模型已经找到的部位照样打码（用方框），不再整张失败。
- **The arrow keys go on from the picture you are on**: When the Gallery read its list again, for example because new pictures arrived, the keyboard lost its place and the next arrow key went to the very first picture. It now stays on its picture, or goes to the next one that is still there.
  - 图库重新读取列表时（例如有新图进来），方向键会丢掉位置，下一次按就跳回第一张。现在会留在原来那张图上；那张已经不在时，接着后面还在的那张。
- **Prompt Lab and folder hints follow the language**: After a change of language, the tips of the slots and tags in Prompt Lab and the hint "Empty = folder" of an output field stayed in the language of before.
  - 切换语言后，提示词实验室里格子和标签的说明、以及输出文件夹的“留空 = …”提示会停在原来的语言，现在会一起换。
- **A change of the computer's network no longer leaves the page half open**: when a VPN switches on or a virtual network card wakes up, the browser drops every request that is still waiting, also those to this computer. A page that was just opening then stood there without some of its scripts or styles, and buttons did nothing. It notices, opens itself again once, and names the files if they still cannot be had.
  - 电脑的网络变了，页面不会再只开一半：打开 VPN 或虚拟网卡启动时，浏览器会丢掉所有还在排队的请求，连发给本机的也一样。正在打开的页面就会缺几个脚本或样式，按钮按了没反应。现在页面会发现，自己重新打开一次；还是拿不到时，会说出缺了哪些文件。
- **"No answer" is no longer taken for "no picture"**: a list or a small picture that got no answer is asked for again. Before, one lost answer was enough to say that the list could not be loaded, or that a picture's file was gone.
  - “没有回答”不再当成“没有图”：列表或小图没有收到回答时会再问一次。以前只要丢了一次，就会说列表载入失败，或者说图片文件不见了。
- **A quick flick drops, too**: a picture, a file or a row that was let go in the moment it reached its new place stayed where it was, without a word. That holds for every place that takes something dragged: the folder tree, the censor queue, the posting window, the reader, the disguise page, training sets and Prompt Lab.
  - 快速一甩也放得下：图片、文件或一行东西刚拖到新位置就放手时，会原地不动，也没有任何说明。所有可以拖放的地方都修好了：文件夹、打码队列、发图窗口、读图、伪装、训练集和提示词实验室。
- **The Similar page's first words follow the language**: after the index was read, "Type a few words..." and "Click Find Duplicates..." stayed in the language of before.
  - 相似页开头的说明会跟着换语言：读完索引后，“写几个词……”和“点击查找重复……”会停在原来的语言。
- **A stopped program is not "the file is gone"**: with the program closed and the page still open, pictures said that their file was missing. The page says that the program stopped, and the pictures come by themselves when it is back. Reads give up at once then instead of trying for seconds.
  - 程序停了，不再说成“图片文件不见了”：程序关掉而页面还开着时，图片会说文件不见了。现在页面只说程序停了，程序回来后图片会自己出现；这时读取也会马上停下，不再白等好几秒。
- **The "Drop folder or images to import" cover goes away by itself**: when a picture was drawn anew under the dragged files, or the drag was given up, the dark cover could stay over the Gallery until the page was loaded again.
  - 「拖入文件夹或图片来导入」的遮罩会自己收起：拖文件经过时刚好有图片重画，或者中途放弃拖动，深色遮罩以前可能一直盖在图库上，要重新载入页面才消失。
- **The assistant is told the right number of selected pictures**: right after "select all" and one click to leave a picture out, it was told that nothing is selected.
  - 助理收到的已选数量是对的：全选后点掉一张的那一刻，以前会告诉它「选了 0 张」。
- **Sort keys and the open library**: a key that puts a picture into a collection or keeps it works in the library the sort was started in. Opening another library while a press was still on its way ended with "Failed to add image to collection".
  - 分图按键与打开的图库：把图片放进合集或收藏的按键，一律在这次分图所属的图库里生效。按键还没处理完就切到别的图库时，以前会说「没能放进合集」。
- **Training set: results of the quality check and the character check go with their set**: they used to stay when you opened another training set, and an answer that came late was shown over the wrong pictures.
  - **训练集：质量检查和角色纯度的结果只属于被检查的那一套**：以前打开另一套训练集后，上一套的结果还留在画面上；晚到的结果也会显示在别的图上面。
- **Training set: buttons of a check never act on another set**: "Add trigger to N images" and the re-threshold "Apply" stayed on the page when you opened another training set, with the numbers of the one before. Now they go, and the threshold is previewed again for the set that is open.
  - **训练集：检查结果里的按钮不会作用到另一套**：以前打开另一套训练集后，“一键给 N 张图补触发词”和重定门槛的“套用”还留着，数字也是上一套的。现在会清掉，门槛会按当前这一套重新预览。
- **Training set: new words show at once, wherever they came from**: when tags were changed by a run of another training set, by a run you stopped, in the large view or in the batch editor, the open training set kept showing the old words or none. A word typed then replaced all the new ones. The set reads them again now, with its tag buttons and its list of all tags.
  - **训练集：文字在别处改了，这里马上看得到**：别的训练集在打标、打标中途停止、在大图里改标签、批量改标签之后，打开着的训练集以前还显示旧的文字或空白；这时手打一个词，会把新标签全部盖掉。现在会重新读取，标签按钮和“所有标签”列表也一起更新。
- **Training set: the list of all tags belongs to the open set**: it used to stay when you opened another set, and pruning by category then used the tags of the set before.
  - **训练集：“所有标签”列表跟着打开的那一套走**：以前打开另一套后列表还是上一套的，按类别排除标签时用的也是上一套的标签。
- **Training set: the progress of an export names its set**: the bar and its Cancel button are seen whichever set is open, and did not say which export they were about. In Chinese the line is Chinese now.
  - **训练集：导出进度会写明是哪一套**：进度条和“取消”在打开别的训练集时也看得到，以前没写是哪一套的导出。中文界面里这一行现在也是中文。
- **Smart Tag: the message at the end names the training set** when another one is open by then.
  - **Smart Tag：打标结束时会写明是哪一套训练集**：打标期间打开了别的训练集时，结束的提示会带上训练集的名字。
- **Training set: typing no longer keeps the other pictures from getting their words**: a letter typed while a set was being opened, or while new tags were on their way, sent the whole answer back; every picture not yet read stayed empty until the set was opened again. Letters typed at the very moment the answer arrives stay in the field, and a saved version of a description is not covered by the library's tags any more.
  - **训练集：打字不再让别的图拿不到文字**：打开训练集或新标签正在读取时打一个字，以前整批结果都会被丢掉，还没读到的图就一直是空的，要重新打开才有。现在照常读完；正在打的字不会被盖掉，保存过的描述版本也不会被图库的标签盖住。
- **Training set: sentences changed in the large view, imported tags and tags from a run that ended with an error show at once**; a sentence emptied in the library is empty in the set, too.
  - **训练集：在大图里改的描述、导入的标签、中途出错的打标结果都会马上显示**；图库里清空的描述，训练集里也会清空。
- **"Select all matching" means the pictures of the library it was pressed in**: only the filter was remembered, so a step that reached the program after another library was opened (the next page of a large download, a tag edit, a move, the Recycle Bin) used that library's pictures. When such an action ends after a switch, it also leaves the picks made there alone.
  - **"全选所有结果"只指按下时那个图库的图**：以前只记住了筛选条件，如果切换图库之后请求才送到（大量下载的下一页、改标签、移动、移到回收站），用到的会是另一个图库的图。这类操作在切换之后才结束时，也不会再清掉你在新图库里勾选的图。
- **Large view: a caption or note you are typing stays** when the program finishes its own caption or the details are read again. Save writes only the text you changed, so the sentence the program just wrote is not emptied.
  - **大图：正在打的描述和备注不会消失**：程序写完描述或重新读取信息时，以前会关掉编辑框、清掉打了一半的备注。保存时只写入你改过的那一项，程序刚写好的句子不会被清空。
- **Publish set: closing the window during an export and opening it with other pictures** showed the first export's result there and told the wrong set that it was exported. The result now comes as a message and counts for its own set; a slow list of the pictures before no longer replaces the new one.
  - **成套发布：导出时关掉窗口、再用别的图打开**，以前第一次的结果会显示在新窗口里，还会记到另一套图上。现在结果用提示消息告诉你，并记在原来那套图上；上一次还没读完的图片列表也不会盖掉新的。
- **Export prompts / tags: a slow answer for the pictures picked before is not shown for the ones picked now**, and Copy and Download wait until the texts are there ("Loading prompts..." could be saved as the file).
  - **导出提示词 / 标签：不会再显示上一次选的图的内容**；内容读好之前，复制和下载按钮不能按（以前可能把"正在加载提示词..."存成文件）。
- **The browser's Back button saves the note you are typing on a picture**: it used to throw the words away and leave the picture open. Now it saves them and closes the picture.
  - **在大图里写备注时按浏览器的“返回”，写的字会保存**：以前字会不见，大图也没有关掉；现在先保存，再关掉大图。
- **A note that is still being saved is shown when you come back to its picture**: with a slow program the field showed the old words until you changed pictures once more.
  - **备注还在保存时，回到那张图看到的就是刚写的字**：以前程序慢的时候会先显示旧的内容，要再换一次图才正常。
- **Make a set: leaving the page while the files are being written is asked about first**: reloading or closing stopped the export half way without a word, with part of the files in the folder. The desktop window asks the same.
  - **做一套图：正在写出文件时离开页面会先问一声**：以前刷新或关掉页面，导出会停在一半，文件夹里只有一部分文件，也没有说明。桌面窗口也会问。
- **The general error line promises nothing it cannot know**: it said your library and files had not been touched, also when files were being moved.
  - **出错时的提示不再说“图库和文件都没有动过”**：如果当时正在移动文件，这句话就不对；现在会请你看一下做到了哪里。
- **Tagging, scoring, artist identification and indexing never start in a library you opened while their model was being fetched**: getting a model can take minutes, and the run then began in whichever library was open. Now nothing starts and a message says so. Reading the list of pictures for "Identify all" stops as well instead of mixing two libraries.
  - **等模型下载时换了图库，打标、评分、认画师和建索引不会再跑到新打开的图库里**：下载可能要几分钟，以前下载完就在当时打开的图库里开始。现在不会开始，并会告诉你。“识别全部”读取图片清单时换图库也会停下，不会把两个图库混在一起。
- **A run that ends while another library is open names its own library**: "Tagged 3 images. What next?" stood over the pictures of the other one.
  - **在别的图库里收到完成消息时，会写明是哪个图库的**：以前“已打标 3 张，接下来做什么？”会出现在另一个图库的图片上面。
- **Auto-Separate never moves the pictures of a library you opened while it was still counting**: the question named the number of the library before, and the move then went through the one that was open.
  - **自动分类数图时换了图库，不会再搬到另一个图库的文件**：以前问你的是上一个图库的张数，按下去搬的却是当时打开的图库。
- **When the progress of tagging, an import or a search for moved files gets no answer, the page asks once a second again**: a lost answer had turned into three quick questions each time.
  - **读不到打标、导入或寻找文件的进度时，页面重新每秒问一次**：之前每丢一次回答就会连问三次。

## [3.11.0] - 2026-11-16

### Added / 新增

- **Rename a folder, or make a new one, from the sidebar**: each folder in the sidebar has a small menu (the dots at the end of its row, or a right-click). "Rename…" renames the folder on your disk and every picture in it keeps its tags, rating and sets, with an Undo; until now a folder could only be renamed outside the program, after which its pictures counted as missing. "Move the selection to a new folder here…" makes a folder inside it and moves the selected pictures in. Folders inside an Eagle library are left to Eagle.
  - **在侧栏里给文件夹重命名、新建文件夹**：侧栏里每个文件夹都有一个小菜单（行尾的三个点，或右键）。“重命名…”会在磁盘上给文件夹改名，里面图片的标签、评分和集合都保留，并且可以撤销；以前只能在程序外改名，改完图片就变成“文件丢失”。“把选中的图片移到这里的新文件夹…”会在里面新建文件夹并把选中的图片移进去。Eagle 资源库里的文件夹仍由 Eagle 管理。

- **The last Keep / Reject result is remembered**: the line at the end of a cull (move the kept, look at the rejected, rejected to the recycle bin) was the only place its two lists lived; once it was closed or replaced, a reject list that was not saved to a collection was gone. The Keep / Reject setup page now says what the last result was and offers the same actions again; it is in the function catalog too. Kept in this browser, per library.
  - **记住上一次留 / 汰的结果**：以前整理结束时的那一行（移动保留的、查看剔除的、剔除的送进回收站）是这两份名单唯一存在的地方；关掉或被别的提示顶掉之后，没有存进合集的剔除名单就没了。现在留 / 汰的设置页会写出上一次的结果，并能再次给出同样的操作；功能目录里也有。保存在这个浏览器里，每个图库各记一份。
- **Recent moves**: a move or copy could be undone only from its result message, which went away after twelve seconds or with the page. "Recent moves" (More menu, and the function catalog) lists the last runs, newest first, with when, how many files and where to, and an Undo for each one not undone yet. It covers the Gallery's Move and Copy, a drop on a folder and Auto-Separate; the program keeps the last 100 runs.
  - **最近的移动**：以前移动或复制只能从结果提示里撤销，而提示十二秒后或者换页就消失了。“最近的移动”（在“更多”菜单和功能目录里）按时间从新到旧列出最近的操作：什么时候、多少个文件、移到哪里，没撤销过的都可以撤销。图库的移动和复制、拖到文件夹、自动分类都算在内；程序保留最近 100 次。
- **Bring an Eagle library in (new, not yet tried on a real Eagle library)**: the Import dialog has "From an Eagle library…". Choose the library folder, see what it holds, then bring it in: the pictures are indexed where Eagle keeps them (nothing is copied, nothing in the Eagle folder is changed), and stars, notes, tags (as your own tags), folders (as collections, nested the same way) and source pages come along. Nothing a picture already has here is overwritten, so it can be run again after adding to the Eagle library. Bookmarks, items in the Eagle trash and its thumbnails are passed over and counted. It was built from public notes on the Eagle folder layout and tested on libraries made to that layout; Billfish libraries are not read.
  - **带入 Eagle 资源库（新功能，尚未在真实的 Eagle 资源库上试过）**：导入窗口里多了“从 Eagle 资源库…”。选择资源库文件夹，先看看里面有什么，再带进来：图片在 Eagle 存放的位置原地建立索引（不复制，也不改动 Eagle 文件夹），星级、备注、标签（作为你自己的标签）、文件夹（变成合集，嵌套关系相同）和来源网页一起带过来。图片在这里已有的内容不会被覆盖，所以往 Eagle 资源库加了东西之后可以再运行一次。书签、Eagle 回收站里的项目和它的缩略图会跳过并计数。它是根据公开的 Eagle 文件夹结构说明做的，并在按该结构制作的资源库上测试过；不读取 Billfish 资源库。
- **Drop pictures on a folder to move them**: in the browser, a picture dragged from the Gallery (or the whole selection, when the dragged picture is part of it) can be dropped on a folder in the sidebar. The folder lights up, the program asks the same question as "Move…" (how many files, where to), and the move has the same progress bar and Undo. In the desktop program a drag hands the files to other programs instead, so use "Move…" there.
  - **把图片拖到文件夹上即可移动**：在浏览器里，可以把图库里的一张图片（如果它在已选中的图片里，则是整个选择）拖到侧栏的文件夹上。文件夹会高亮，程序会像“移动…”一样先问一遍（多少个文件、移到哪里），移动时同样有进度条和撤销。桌面版里拖动是把文件交给其他程序，所以请在那里使用“移动…”。
- **Search by meaning from the Gallery**: when the Gallery's search finds no picture, the empty page offers "Search by meaning instead". The same words go to the picture-meaning search (the one on Find Similar), and the 100 closest pictures (the same first page Find Similar shows) open in the Gallery as one set, closest first, to select and act on. It needs the similarity index and says so when it is missing.
  - **在图库里按含义搜索**：图库搜索没有结果时，空白页会提供“改用含义搜索”。同样的词会交给按画面含义的搜索（就是“相似”页的那个），最接近的 100 张图片（和“相似”页的第一页相同）会作为一组在图库中打开，最接近的排在最前面，可以直接选中和操作。它需要相似索引，缺少时会说明。
- **Dataset Maker says what is left**: one line under the Dataset Maker header, on every tab, says what is still missing before export (no pictures, how many pictures have no caption, or the export's own reason) and its button leads to the tab where that is done.
  - **数据集制作页会说明还差什么**：标题下方的一行在每个页签都可见，说明导出前还缺什么（还没有图片、有多少张没有标注、或导出自己给出的原因），按钮会带你去对应的页签。
- **New Pictures**: Home has a fourth mission beside Pixiv Set Publishing. It opens the Gallery on only the pictures made since your last cull (the first time: the last 7 days) and offers "Keep / Reject them", which starts Manual Sort over exactly that set, or "Mark all as seen". The tile shows how many are waiting. The marker moves only when you finish that cull or mark the set as seen, never by looking, and marking can be undone. Also in the function catalog (Ctrl K).
  - **新图片**：首页在“Pixiv 成套发布”旁边多了第四个任务。它在图库里只显示上次挑选之后生成的图片（第一次是最近 7 天），并提供“逐张决定留 / 汰”（对这一组直接开始手动整理）或“全部标为已看过”。磁贴上会显示还有多少张待挑选。只有挑完或标为已看过时记号才会前移，光是看不会；标记可以撤销。功能目录（Ctrl K）里也有。
- **Pixiv mission: the last step leads**: on the Censor page, once a picture in the queue has been censored, "To Publish Set" becomes the main button and "Save All" steps back. Outside the mission, or before any censoring, nothing changes.
  - **Pixiv 任务：最后一步成为主按钮**：在打码页，队列里有图片打过码之后，“送到成套发布”成为主按钮，“全部保存”退为次要按钮。不在该任务中，或还没开始打码时，一切照旧。
- **Float as reference**: a picture can be kept in a small window above other programs while you draw or prompt elsewhere. It is in the viewer's tools menu and in the Gallery's right-click menu. The wheel zooms at the pointer, a drag moves a zoomed picture, and three buttons mirror it (H), show it in grey to read values (G) and bring the whole picture back (0). The desktop program opens its own always-on-top window, one per picture; Chrome and Edge use a picture-in-picture window (one at a time); other browsers open an ordinary window and say that it will not stay on top.
  - **浮动参考图**：在别处画画或写提示词时，可以把一张图放进一个始终显示在其他程序上方的小窗口。入口在看图窗口的工具菜单和图库的右键菜单里。滚轮以指针为中心缩放，放大后可拖动，三个按钮分别是镜像（H）、灰度看明暗（G）和回到整张图（0）。桌面版打开自己的置顶窗口，每张图一个；Chrome 和 Edge 使用画中画窗口（一次一个）；其他浏览器会打开普通窗口，并说明它不会保持置顶。
- **Wander through the library**: Find Similar has a third tab, Wander, for looking around rather than searching. Start from a random picture or from the one selected in the Gallery; each batch shows pictures somewhat like the last one, never one you already saw, and "More, a little further" goes on from the least similar picture of the batch, so the walk drifts through the library instead of circling. The pictures seen can be opened in the Gallery as one set. It uses the similarity index.
  - **在图库里漫游**：“相似”页多了第三个标签“漫游”，用来随便看看而不是搜索。可以从随机一张图开始，也可以从图库里选中的那张开始；每一批都是和上一批有点像、但你还没看过的图，“再来一批，走远一点”会从这一批里最不像的那张继续，所以会一路走远而不是原地打转。看过的图可以作为一组在图库中打开。它使用相似索引。
- **Compare two pictures you pick**: select exactly two pictures, open More in the selection bar and choose "Compare these two…". A dialog shows them side by side and lists what differs: prompt words added and removed, settings, LoRAs and the seed. Either picture opens in the viewer from there.
  - **比较你选的两张图**：正好选中两张图片，在选择栏的“更多”里点“比较这两张…”。对话框会把两张并排显示，并列出差别：提示词多了、少了哪些词，设置、LoRA 和种子。点其中一张可以直接在查看器里打开。
- **Missions hand over to their next step**: the Pixiv mission opens the Gallery already in select mode, so the first click picks a picture. When Auto-Separate finishes, its line offers "Sort the rest by hand", which opens Manual Sort for what the rule did not catch.
  - **任务会把你带到下一步**：“Pixiv 成套发布”任务打开图库时已经是选择模式，点一下就选中图片。自动分类完成后，那一行里多了“剩下的手动分”，直接打开手动分类处理规则没分到的图。
- **Find a picture from the Home page**: the first screen has a find box. Type words from the prompt, a tag, a model or a LoRA name (Chinese tag names work) and press Enter: the Gallery opens on the result, with everything its own search understands.
  - **在首页就能找图**：首页多了一个查找框。输入提示词里的词、标签、模型或 LoRA 的名字（中文标签名也可以），按回车，图库就会打开并显示结果；图库搜索支持的写法这里都能用。
- **Search by sampler, steps and CFG**: the Gallery search understands `sampler:"euler a"`, `steps:28`, `steps:20..30`, `steps>=30`, `cfg:7`, `cfg<=5.5`, alone or beside ordinary words (`rain sampler:euler steps>=28`). They work everywhere the search text is used: counts, select all matching, Auto-Separate, Manual Sort, bulk tagging and export. The search help lists them, and the Chinese keys 采样器 and 步数 work too.
  - **按采样器、步数和 CFG 搜索**：图库搜索认得 `sampler:"euler a"`、`steps:28`、`steps:20..30`、`steps>=30`、`cfg:7`、`cfg<=5.5`，可以单独用，也可以和普通词一起用（`rain sampler:euler steps>=28`）。凡是用到搜索文字的地方都生效：数量、全选匹配项、自动分类、手动分类、批量打标和导出。搜索帮助里已列出，也可以用中文的“采样器”“步数”。
- **Keep / Reject finishes the job**: a Keep / Reject session marked pictures and touched no file, so getting the rejects off the disk took about ten more clicks somewhere else. When a session ends, the line "Kept 31, rejected 58. No file was touched yet." now offers: move the kept to a folder (with Undo), look at the rejected in the Gallery, or send the rejected to the recycle bin (asked first, with the count). This works whatever the reject destination was, also with "Don't save". After each of these the remaining ones are offered again, and the Keep / Reject setup page brings the last result back after the line is closed.
  - **“保留 / 剔除”可以一步收尾**：以前“保留 / 剔除”只是给图片做记号，文件一个都没动，想把剔除的图从硬盘上清掉还要到别处再点十来下。现在一轮结束时会出现一行“保留 31 张，剔除 58 张，文件都还没动。”，可以：把保留的移到文件夹（可撤销）、在图库里查看剔除的图，或把剔除的移到回收站（会先确认并写明数量）。不管剔除的去向选的是什么（包括“不保存”）都可以用。每做完一个，剩下的会再次出现；这一行关掉之后，留 / 汰的设置页还能把上一次的结果找回来。
- **A note on a picture**: the picture viewer has a Note field: why you kept it, what to fix, whom it is for. It is saved when you leave the field (or with Ctrl+Enter), and the Gallery's search finds its words, like a caption's.
  - **给图片写备注**：图片查看器里多了“备注”一栏：为什么留下它、要修哪里、给谁用。离开输入框时自动保存（也可以按 Ctrl+Enter），图库搜索也能搜到备注里的字，和标注一样。
- **Pick the most different pictures from a selection**: cutting a pile of candidates down to a training set by eye is slow and keeps near-duplicates. Select the pile, open More in the selection bar and choose "Pick the most different…": say how many, and the Gallery shows exactly those, all selected, ready for the Dataset Maker or a collection. The pick starts from the most typical picture and keeps adding the one least like anything picked so far; a picture that resembles nothing else in the pile (a screenshot, a broken render) waits until the others are used. It uses the similarity index: pictures not in it cannot take part, and the result says how many that was.
  - **从选中的图片里挑出差别最大的几张**：靠眼睛把一堆候选图缩成训练集又慢，又容易留下近似重复的图。选中这一堆，在选择栏的“更多”里点“挑出最不一样的…”，填要几张，图库就只显示挑出的这些并全部选中，可以直接送去数据集或收藏集。挑选从最有代表性的一张开始，每次加入和已挑的图差别最大的一张；和这堆图里谁都不像的图（截图、坏图）会排到最后。它使用相似索引：不在索引里的图片无法参与，结果会告诉你有几张。
- **Find by pose or camera angle**: no tool searches drawn pictures by pose well, but the AI tagger already writes it in words (`from_above`, `cowboy_shot`, `sitting`, `arms_up`). The new "Find by pose or camera angle…" row in the Gallery sidebar's Filters section lists the pose and camera-angle tags your library really has, most used first, each with its Chinese name and its count. Press one to see its pictures; several can be pressed together. It says what it cannot know: pictures that were never tagged (with a shortcut to tag them), and it is as right as the tagger was.
  - **按姿势或视角找图**：没有哪个工具能很好地按姿势搜索绘画图片，但 AI 打标其实已经用文字写出来了（`from_above`、`cowboy_shot`、`sitting`、`arms_up`）。图库侧栏“筛选器”里新增“按姿势或视角找图…”一行，列出你的图库里实际出现的姿势和视角标签，按使用多少排序，带中文名和数量。点一个就能看到对应的图片，可以同时点多个。它会说明自己不知道的部分：还没打过标签的图片找不到（旁边有去打标的入口），准确度取决于打标。
- **The viewer says what changed from the picture before**: while trying variations, the question is what you changed between two tries. A new section in the picture viewer, "Changed from the picture before", lists only the differences from the picture made just before this one: prompt words added and removed, settings that differ (model, steps, sampler, CFG, size...), LoRAs added, removed or re-weighted, and whether the seed differs. The name of the compared picture opens it. The section is absent when there is nothing to compare.
  - **看图时会告诉你“和上一张相比改了什么”**：反复调整出图时，最想知道的是两次之间到底改了哪里。图片查看器里新增“和上一张相比改了什么”一栏，只列出与前一张图的差别：提示词多了、少了哪些词，哪些设置不同（模型、步数、采样器、CFG、尺寸等），LoRA 增加、移除或改了权重，以及种子是否不同。点对比的那张图的名字可以直接打开它。没有可比较的图时，这一栏不会出现。
- **Find Similar results open as a Gallery view**: a search by description, by picture or by upload ended in its own list, where pictures could only be handled one at a time. The line above the results ("100 pictures found") now has a button that opens exactly those pictures in the Gallery, all selected, so moving, tagging, collecting and sending to the Dataset Maker work on the whole result. The Gallery's banner says "100 from Find Similar" and its x gives the whole Gallery back.
  - **“相似”的搜索结果可以在图库里打开**：以前按描述、按图片或上传图片搜到的结果只在自己的列表里，只能一张一张处理。现在结果上方那一行（“找到 100 张图片”）有一个按钮，把这些图片原样在图库中打开并全部选中，移动、打标签、收藏、送到数据集都可以对整批结果操作。图库上方的提示会写“来自相似搜索的 100 张”，点它的 x 就回到完整图库。
- **Gallery search understands Chinese and Japanese tag names**: typing 猫耳 found nothing, because prompts and captions are in English. A word the bundled tag-name table knows as a whole name is now read as its tag (`cat_ears`), and the "read as" chip under the box shows it: "tag: cat_ears (猫耳)". When the library has no picture with that tag, the word is searched as the tag's English words instead. A word the table does not know is searched exactly as typed.
  - **图库搜索认得中文和日文的标签名**：以前输入“猫耳”什么都找不到，因为提示词和标注都是英文。现在，自带标签名对照表里能完整对上的词会按对应的标签（`cat_ears`）来搜，搜索框下方的“理解为”提示会写明：“标签：cat_ears (猫耳)”。图库里没有带这个标签的图片时，改为按这个标签的英文词搜索文字。对照表里没有的词，照你输入的原样搜索。
- **Auto-Separate can be undone**: the line that reports a finished move or copy ("Moved 214 images to ... What next?") now ends with Undo this move / Undo this copy. It puts every picture back where it was, or removes the copies it made; files changed since are left alone and counted. A run that finished with some failures has the same Undo on its message. Until now the largest bulk move in the program was the only one without a way back. The line goes away with the next press or page change; after that the same Undo is under More > Recent moves.
  - **自动分类可以撤销**：移动或复制完成后的那一行（“已移动 214 张图片到……接下来做什么？”）末尾多了“撤销这次移动 / 撤销这次复制”。它会把每张图片放回原处，或删除这次复制出的副本；之后被改动过的文件不会动，并会告诉你有几张。部分失败的那次提示上也有同样的撤销。此前，程序里最大的一种批量移动是唯一没有退路的。这一行在下一次点击或换页后就会消失；之后可以在“更多”>“最近的移动”里做同样的撤销。
- **A built-in assistant**: a chat panel on the right (the Assistant button in the top bar). Say what you want ("show me the pictures that have no tags yet", "put my 5-star pictures into a collection") and it searches the library, shows the result in the Gallery, selects pictures or opens the right page. It can also compare two tries, list the pose and angle tags of the library and pick a varied set. Adding or removing tags, setting stars, writing a note and filling collections show a card first and happen only after you confirm; it never moves, renames or deletes a file. It works in the library you have open. It uses a chat model you choose: one on this computer (Ollama, LM Studio) or an online service with your own key (OpenAI-compatible); an AI caption service you already set up is offered, and used only after you say so. An Ollama server is recognised and asked through its own interface with a 16k context: on the test PC the same 8B model then took 7.8 GB and answered in about a minute, where Ollama's default context (131k there) made it take 26 GB and not answer in ten. Off until you set it up, and the setup says exactly what is sent: your messages and what it looks up (file names, prompts, tags), never the pictures.
  - **内置助手**：右侧的聊天面板（顶栏的“助手”按钮）。直接说你想做什么（“把还没打标签的图片找出来”“把 5 星的图片放进一个收藏集”），它会搜索图库、把结果显示在图库里、选中图片或打开对应的页面。它还能比较两次出图的差别、列出图库里的姿势和视角标签、挑出一组差别大的图。加减标签、评星、写备注、放入收藏集会先给出一张确认卡，你确认后才执行；它不会移动、重命名或删除任何文件。它在你当前打开的图库里工作。使用你自己选择的模型：本机模型（Ollama、LM Studio）或用你自己 Key 的在线服务（OpenAI 兼容接口）；已经设置过的 AI 标注服务会作为选项提供，你同意后才会使用。识别到 Ollama 时会改用它自己的接口，并指定 16k 上下文：在测试用的电脑上，同一个 8B 模型因此只占 7.8 GB、约一分钟答完；而用 Ollama 的默认上下文（那台电脑上是 13 万）时要占 26 GB，十分钟都答不出来。设置之前不会启用，设置页会写明发送的内容：你的消息和它查到的信息（文件名、提示词、标签），图片本身不会发送。
- **Random sort can be shuffled again**: Random was one fixed shuffle, the same order on every visit. While the sort is Random, the button beside the sort menu (it reverses every other sort) becomes a dice: press it for a new order. Scrolling and loading more keep the order you are looking at, and the shuffle itself no longer walks through the library at a fixed step.
  - **随机排序可以重新洗牌**：以前“随机”只有一种固定顺序，每次打开都一样。现在排序选“随机”时，排序菜单旁边的按钮（其他排序时是“反转”）会变成骰子，按一下就换一种顺序。滚动和继续加载时顺序保持不变；洗牌本身也不再按固定间隔在图库里跳。
- **Find Similar reads descriptions in Chinese and 50+ other languages**: the similarity search's text model reads English only, so a Chinese description returned the same unrelated pictures whatever it said. An optional multilingual text model (about 132 MB, Apache-2.0, CPU, a few milliseconds per search) reads it against the index you already built; nothing is indexed again. A description in another language now shows a note with a one-click download, and the Model Center has a card for it. On a test library the Chinese and English descriptions of the same thing now put the same picture first in four of five cases (before: none).
  - **“相似”可以用中文等 50 多种语言描述图片**：相似搜索的文字模型只读得懂英文，所以中文描述不管写什么都返回同样几张无关的图。现在有一个可选的多语言文字模型（约 132 MB，Apache-2.0，用 CPU，每次搜索几毫秒），用的还是你已经建好的索引，不需要重建。用其他语言描述时，页面会提示并可一键下载；模型中心也多了一张卡片。在测试图库上，同一个意思的中文和英文描述，5 组里有 4 组的第一名相同（之前是 0 组）。
- **Undo after a move or copy from the gallery**: the message that reports a finished move or copy has an Undo button for 12 seconds. It puts every moved picture back in the exact place it came from, or removes the copies it just made. A picture that was moved again or changed since is left alone and counted in the report. The buttons on messages (Undo, Open folder, View) are now a readable framed button; in today's look they were white text on a pale fill.
  - **图库里移动或复制之后可以撤销**：移动或复制完成的提示上有“撤销”按钮，保留 12 秒。它会把每张移动过的图片放回原来的位置，或删除刚复制出的副本。之后又被移动或改动过的图片会保持现状，并在结果里写明数量。提示上的按钮（撤销、打开文件夹、查看）改成了看得清的描边按钮；以前在今天的外观里是浅色底配白字。
- **Search: part of a LoRA or model name is enough**: `lora:detail` now finds `detail_tweaker`, `add_detail` and every other LoRA whose name contains it, and `model:anima` works the same way (also with a minus in front). A whole name still means only that one. The filter list on the left shows the names that were matched.
  - **搜索：LoRA 或模型名只写一部分也能找到**：`lora:detail` 现在会找出 `detail_tweaker`、`add_detail` 等所有名字里带这段字的 LoRA，`model:anima` 同理（前面加减号排除也一样）。写完整名字时仍然只匹配那一个。左侧的筛选器会列出实际匹配到的名字。
- **All features can be searched**: the list behind "Find a feature... Ctrl K" has a search field. Type a word to narrow the list, press Enter to open the first match, use the arrow keys to move between rows.
  - **“所有功能”可以搜索了**：“查找功能… Ctrl K”打开的清单顶部有搜索框。输入一个词就会筛选，按 Enter 打开第一项，方向键在各行之间移动。
- **Gallery keys**: the arrow keys start at the first picture on screen without a click first; `/` puts the cursor in the search box; in select mode Ctrl+A selects everything in the current filter.
  - **图库快捷键**：不用先点一下，方向键就会从屏幕上的第一张图开始；`/` 把光标放进搜索框；选择模式下 Ctrl+A 选中当前筛选的全部图片。
- **Search terms can be removed one by one**: each term on the "Understood as" line under the search box has a small remove button; pressing it takes that term out of the box and searches again.
  - **搜索条件可以逐个移除**：搜索框下方“解析为”一行的每个条件都有一个小的移除按钮，点一下就把这个条件从搜索框里拿掉并重新搜索。
- **Favourite and rate from the picture viewer**: a heart beside "Your rating" favourites the open picture; with the viewer open, the keys 1 to 5 set the stars and 0 clears them.
  - **看图窗口里可以直接收藏和评分**：“我的评分”旁边多了一个爱心按钮，用来收藏当前这张图；看图窗口打开时，按 1 到 5 设置星级，按 0 清除。
- **Keyboard shortcuts in the Help menu** (Professional look): the shortcuts panel could only be opened with the `?` key; Help now lists it, and the panel includes the newer keys (Ctrl+K, `/`, the arrow keys, Space, Ctrl+A in select mode, 1 to 5 in the viewer).
  - **“帮助”菜单里有了键盘快捷键**（专业外观）：快捷键面板以前只能按 `?` 打开；现在“帮助”里能直接点开，面板里也补上了新的按键（Ctrl+K、`/`、方向键、空格、选择模式下的 Ctrl+A、看图时的 1 到 5）。
- **Interface look: Professional (preview)** (Settings › Appearance, off by default): the start of the new look. The owner's brand magenta as the one accent, flat sidebar rows of one height with quiet counts, one corner shape, the picture count as a title (kept on laptop widths), no box around the toolbar or the grid, and only the source tabs the library has pictures from. Settings › Reset also clears it, the Group runs switch and folded collections.
  - **界面外观：专业（预览）**（“设置 › 外观”，默认关闭）：新外观的开始。用作者品牌的洋红作为唯一强调色，侧栏每行一样高、数量安静靠右，统一圆角，图片数量作为标题（笔记本宽度也显示），工具栏和图片区不再有外框，只显示图库里真的有图片的来源。“设置 › 重置”也会清除它、“同批合并”开关和收起的合集。
- **Professional look: every page, not only the gallery**: Read Image, Organize, Censor, Find Similar, Dataset Maker, Reverse Prompt, Prompt Helper, Style Finder and Style Map now share one frame: the same content width, one panel style, one switch for the tools inside a page, regular-weight buttons and fields of one height. Boxes inside boxes became sections parted by a line, counts at the top of a page are a line of text, labels that ran at 8 to 11 px are 12 px or more, and the yellow "start here" pills and typed arrows are gone. Today's look is unchanged.
  - **专业外观：不只图库，每一页都换上了**：读图、整理、打码、相似、数据集、反推提示词、提示词助手、画风识别和画风地图现在共用一套版面：同样的内容宽度、同一种面板、同一种页内工具切换、常规字重的按钮、同样高度的输入框。盒子套盒子改成用细线分段，页面顶部的数字改成一行文字，原来只有 8 到 11 px 的标签放大到 12 px 以上，黄色的“从这里开始”标签和打字箭头都拿掉了。默认外观不变。
- **Organize: the empty preview has its own start button**, and Reverse Prompt says why its button is off ("Drop a picture above first"). In the Professional look a main button that is off is plain grey, Organize lines up with the other pages, the More button is no longer marked together with the page it opened, and the dataset's repeated step strip and Organize's repeated settings line are gone.
  - **整理：空的预览区有了自己的“预览结果”按钮**，反推提示词会说明按钮为什么不能按（“先在上面放进一张图”）。专业外观下，不能按的主按钮是普通灰色，整理页和其他页面左右对齐，“更多”不再和它打开的页面同时高亮，数据集重复的步骤条和整理页重复的设置摘要也拿掉了。
- **Professional look: fewer holes and unnamed buttons**: Prompt Helper's statistics put the long tag list on the left and the other cards beside it (cards with nothing to show yet are one line tall); Reverse Prompt shows where the answer will appear; the three Censor detect buttons carry words (Detect this, Detect all, Settings); Organize's main button sits right under its options.
  - **专业外观：少了空洞和没名字的按钮**：提示词助手的统计把长标签列表放在左边，其他卡片排在旁边（还没内容的卡片只占一行）；反推提示词会标出结果将显示的位置；打码页三个检测按钮有了文字（检测这张、检测全部、设置）；整理页的主按钮紧跟在选项下面。
- **Professional look: readable small text and controls that line up**: no text under 12 px on the other pages; buttons that are off stay readable; the Censor sliders start at one place; Prompt Helper opens with its name and one sentence on what it is for; the dataset's quick-drop button says how it differs from Remove ("X, Z undoes").
  - **专业外观：小字看得清，控件对得齐**：其他页面不再有小于 12 px 的文字；不能按的按钮仍然看得清；打码页的滑杆从同一位置开始；提示词助手开头有页名和一句用途说明；数据集的“快速剔除”按钮写明了它和“移除”的区别（“X，Z 撤销”）。
- **Professional look: the filter dialog**: the counts at the top are one line instead of nine boxes, the accent labels above each panel are gone, and tiles, fields and buttons use the same sizes as the pages.
  - **专业外观：筛选对话框**：顶部的统计从九个方块改成一行，每个面板上方的强调色小标拿掉了，选项块、输入框和按钮用和页面一样的尺寸。
- **Professional look: the other dialogs**: Smart Tag, batch export, the tag editor, rename, save options, the VLM settings and the smaller dialogs share one field, one drop-down and one button weight; a chosen option is lifted instead of outlined in the accent.
  - **专业外观：其他对话框**：智能打标、批量导出、批量标签编辑、重命名、保存选项、VLM 设置和几个小对话框共用同一种输入框、下拉框和按钮字重；选中的选项用抬起的底色表示，不再用强调色描边。
- **Professional look: Manual Sort shows the picture large**: the picture being sorted was 500 px on any screen; it now uses the room between the four folder cards (about 650 px on a 1080p screen, about 1,000 px at 1440p).
  - **专业外观：手动排序时图片更大**：以前排序中的图片在任何屏幕上都只有 500 px；现在会用满四个文件夹卡片之间的空间（1080p 约 650 px，1440p 约 1000 px）。
- **Professional look: the library at a glance**: the sidebar opens with Quick views (All pictures, Not tagged yet, Last 7 days) with live counts. With no picture under the pointer, the details panel shows how many pictures wait for tagging with a button to start, the models, LoRAs and tags used most (a click shows only those pictures) and All statistics, which opens the statistics dialog in the same look. The toolbar's controls share one shape. Its top bar keeps one filled button (Import Images): All features is a "Find a feature" field, the page guide and the language switch share a Help menu, and AI tagging sits with the gallery's tools.
  - **专业外观：一眼看懂图库**：侧栏最上面是“快速查看”（全部图片、未打标签、最近 7 天），带实时数量。鼠标没有指着图片时，右边的详情栏会显示还有多少张图没打标签和“开始打标签”按钮、最常用的模型、LoRA 和标签（点一下只看这些图），以及“全部统计”，打开同一外观的统计窗口。工具栏的按钮统一成一种样式。顶栏只留一个实心按钮（导入图片）：“全部功能”变成“查找功能”输入框，本页使用指南和切换语言放进“帮助”菜单，AI 打标移到图库工具栏。
- **Not tagged yet filter** (every look): a quick filter chip and the search word `no:tags` show the pictures no AI tagging run or tag edit has touched, the same pictures AI tagging works on by default.
  - **“未打标签”筛选**（所有外观）：快捷筛选和搜索词 `no:tags` 会只显示还没跑过 AI 打标、也没改过标签的图，也就是 AI 打标默认会处理的那些图。
- **Folder counts** (every look): each folder row shows how many pictures it holds with its sub-folders, like collections, and a library scanned from one folder opens on its sub-folders instead of one folded row.
  - **文件夹数量**（所有外观）：每个文件夹会像合集一样显示它和子文件夹里共有几张图；从一个文件夹扫描进来的图库，会直接展开它的子文件夹，不再只显示一行收起的文件夹。
- **Network proxy** (Model Center): enter the port of Clash, v2rayN or a similar tool once, and model downloads, package installs and update checks all use it, so TUN mode is not needed. Includes a connection test and one click for the system proxy; local addresses never use it.
  - **网络代理**（模型中心）：填一次 Clash、v2rayN 等工具的端口，模型下载、装包和检查更新都会走它，不用开 TUN 模式。可以测试连接，也可以一键用系统代理；本机地址不走代理。
- **One banner when the program's server stops**: instead of failing requests one by one, the page says the server stopped; refreshing a folder and the preview give a reason and a Retry.
  - 程序的服务器停止时，页面会用一条横幅说明，不再让请求一个个失败；刷新文件夹和预览失败时会说明原因并提供“重试”。
- **Ctrl K opens the feature catalog anywhere**, with a button in the top bar.
  - 在任何页面按 Ctrl K 都能打开功能目录，顶栏也有按钮。
- **Automatic update check**: once a day the program checks for a new version and only reminds; nothing changes until you press update. Off switch in Settings.
  - **自动检查更新**：每天检查一次新版本，只提醒，不按“更新”就什么都不会变。可以在设置里关闭。
- **A reload returns to the page you were on** instead of the Gallery.
  - 刷新页面后会回到原来所在的页面，而不是回到图库。
- **Group runs** (off by default): pictures from one generation run (same prompt, negative prompt, model and size, each made within 10 minutes of the previous) show as one stack with a count; the count opens the run in place and Fold closes it. Selecting a stack selects every picture in it, preview still walks every picture, and batch actions work on pictures as before. Runs are grouped only when the gallery is sorted by date. The switch sits next to the view buttons and is remembered.
  - **同批合并**（默认关闭）：同一批生成的图片（提示词、负面提示词、模型和尺寸相同，每张与上一张相隔不到 10 分钟）显示成一叠，带张数；点张数就地展开，点“收起”合回去。选中一叠就是选中其中每一张，预览照样一张张翻，批量操作照常按图片执行。只有按日期排序时才合并。开关在视图按钮旁边，会记住你的选择。
- **Collections inside collections**: a collection can hold other collections, like folders. Make one with a row's More (⋯) > New collection inside, drag a collection onto another to put it inside, drag it onto the strip that appears below the list to bring it back to the top, or use More > Move to…. A parent folds with its arrow and stays folded. Pictures dragged from the gallery onto a collection are added to it (a picked picture brings every pick). A parent shows its own pictures; deleting it moves the collections inside it up one level. A row's buttons now appear over its end on hover, so names are no longer cut short in the narrow sidebar.
  - **合集里的合集**：合集可以像文件夹一样放其他合集。在一行的“更多”（⋯）里选“在里面新建合集…”，把一个合集拖到另一个上就放进去，拖到列表下方出现的那一条就移回最上层，也可以用“更多”>“移到…”。上层合集可以点箭头收起，会记住。从图库把图片拖到合集上就会加入（拖已选中的图片会带上所有选中的）。上层合集只显示它自己的图片；删掉它时，里面的合集会往上移一层。每行的按钮改成鼠标移上去时盖在行尾，窄侧栏里的名字不再被截断。

### Changed / 变更

- **Browser extension, ready for the stores**: the options page says what is handed over when you save a picture (the picture and the address of its page, to the program on this computer only) and links to a privacy policy. The Firefox build declares the same to Firefox and needs Firefox 140 or later (it was 128). The policy and the store listing text are in `docs/`.
  - **浏览器扩展为上架做好准备**：扩展的设置页写明保存图片时会交出什么（图片和它所在网页的地址，只交给本机的程序），并附隐私政策链接。Firefox 版本向 Firefox 作了同样的声明，需要 Firefox 140 或更新（原来是 128）。隐私政策和商店说明文字在 `docs/` 里。

- **Search by meaning is offered whenever you search with words**: it used to appear only when the text search found nothing. A link now sits beside the "Understood as" chips; when the similarity index is empty, the message has a button to the Similar page.
  - **只要用词语搜索，就能改用含义搜索**：以前只有文字搜索一张都没找到时才出现。现在“解析为”那一行后面有一个链接；相似索引为空时，提示里带有去“相似”页的按钮。
- **Search by meaning says what it did not look at**: the search only covers pictures in the similarity index. When some are not in it yet, the answer says how many and offers to index them in the background.
  - **含义搜索会说明没看到哪些图**：含义搜索只覆盖相似索引里的图片。有图片还没进索引时，结果会写出有多少张，并可以一键在后台建立索引。
- **New Pictures says why there may be nothing new**: when a folder is not watched, the message says that folders are only checked now and then and leads to the folder list where "Watch for new pictures" is switched on.
  - **“新图片”会说明为什么可能没有新图**：有文件夹没开自动收入时，提示会说明文件夹只是隔一段时间检查一次，并带你去文件夹列表打开“自动收入新图”。
- **Random order is faster in a large library**: with 100,000 pictures the first shuffled page took about 1 second and a page half-way down about 9 seconds; they now take about 0.35 and 0.4 seconds. The order itself is unchanged.
  - **大图库里随机排序更快**：10 万张图时，随机排序的第一页要约 1 秒，翻到中间的一页要约 9 秒；现在分别约 0.35 秒和 0.4 秒。顺序本身不变。
- **One icon style**: the right-click menu, the feature catalog (Ctrl K), the help guide and the shortcut sheet used multi-colour emoji next to the line icons of the top bar; they all use the same line icons now. The sparkle icon that marked "AI" buttons is gone: each button shows what it does (tag, star, brush, target, search). Colour emoji in front of labels and messages (model, size, "done", tour, categories) are gone too; collection rows use the line folder.
  - **统一图标风格**：右键菜单、功能目录（Ctrl K）、帮助引导和快捷键表以前用彩色表情图标，和顶栏的线条图标混在一起；现在全部用同一套线条图标。标记“AI”按钮的闪光图标已去掉，每个按钮改用说明它作用的图标（标签、星、画笔、靶心、搜索）。标签和提示文字前面的彩色表情（模型、尺寸、“完成”、引导、分类）也已去掉；合集行改用线条文件夹图标。
- **Search at 100,000 pictures**: a text index makes the search box and prompt filters about ten times faster on large libraries (prompt search 1.2 s to about 0.1 s), with the same results. A word nearly every picture contains, such as `1girl`, still takes about 0.2 s to count exactly.
  - **10 万张图的搜索**：新增的文本索引让搜索框和提示词筛选在大图库上快了约十倍（提示词搜索从 1.2 秒降到约 0.1 秒），结果完全相同。像 `1girl` 这种几乎每张图都有的词，精确计数仍要约 0.2 秒。
- **Model Center puts the model cards first**: download source, model folders and the proxy fold into one line that says their state, and it opens by itself when something there needs a look.
  - **模型中心先显示模型卡片**：下载源、模型文件夹和代理收进一行，直接写明状态；其中有需要处理的问题时会自动展开。
- **The picture preview and the Reader show each fact once**: duplicated fields are folded.
  - 图片预览和读图里每项信息只显示一次，重复的字段折叠起来。
- **A chain of single-child folders is one row** in the gallery's folder tree.
  - 图库文件夹树里，只有一个子文件夹的连续层级合并成一行。
- **Neutral silver accent**: the interface accent is a neutral silver, so colour on screen comes from the pictures and data. Data colours are unchanged.
  - **中性银色强调色**：强调色改为中性银色，屏幕上的颜色只来自图片和数据。数据颜色不变。

### Fixed / 修复

- **Linux and slower computers**: on Linux (wider DejaVu fonts) the Gallery's four quick filters fit at 1366 px with videos in the library, and in the Professional look B the More button no longer shifts when the chosen page changes. On a slow computer a fast flick through the Gallery stays a flick: it no longer loads every picture it passes.
  - **Linux 和较慢的电脑**：在 Linux 上（DejaVu 字体更宽），图库里有视频时四个快速筛选在 1366 宽也放得下；“专业”外观 B 里换页时“更多”按钮不再挪动。在较慢的电脑上快速划过图库仍算快速划过，不会再把划过的每张图都加载一遍。

- **Desktop program: dragging pictures onto a folder or a collection in the sidebar (not yet tried in the packaged program)**: in the desktop program a card drag is a drag of the real files, which the sidebar did not recognise, so dropping on a folder or collection did nothing. The sidebar now knows which pictures such a drag stands for. Checked in a browser with the desktop program's side imitated; a real drag in the packaged program has not been run.
  - **桌面程序：把图片拖到侧栏的文件夹或合集上（尚未在打包后的桌面程序里试过）**：在桌面程序里，拖动卡片拖的是真实文件，侧栏认不出来，所以拖到文件夹或合集上没有反应。现在侧栏知道这样的拖动代表哪些图片。已在浏览器里模拟桌面程序一侧验证；还没有在打包后的桌面程序里真正拖过。
- **Moving a picture back to where an old record still pointed**: when a picture had been moved out of a folder outside the program, the library kept a record of the missing file. Moving a picture to that same place and name then failed and the file was put back. The old record now gives way to the picture that is really there.
  - **把图片移回旧记录还指着的位置**：如果图片是在程序外被移出文件夹的，图库里会留下一条“文件丢失”的记录；之后再把图片移到同一个位置、同一个名字，移动会失败，文件被放回原处。现在旧记录会让位给真正在那里的图片。
- **New Pictures remembers in one place**: where you left off was kept in the browser, so the browser and the desktop program each had their own idea of what is new. The program keeps it now, one marker per library; a marker an earlier version kept in the browser is taken over the first time.
  - **“新图片”的记号只存一处**：以前“看到哪里了”存在浏览器里，所以浏览器和桌面版各有各的“新图片”。现在由程序保存，每个图库一个；旧版本留在浏览器里的记号会在第一次使用时接过来。
- **Faster in a large library (measured at 100,000 pictures)**: a `steps:` search took about 1.7 s per request and now takes 0.3 s; a page in the middle of a name-sorted Gallery took 5 to 6 s and now takes about 0.5 s; `sampler:` and `cfg:` searches went from about 1.8 s to 1.3 to 1.4 s. The first page of the newest-first Gallery is unchanged at under 0.1 s. Four indexes are added at the next start (about 3 s per 100,000 pictures, once). Measured through the program on one PC with copies of real records.
  - **大图库更快（在 10 万张图片上实测）**：`steps:` 搜索每个请求约 1.7 秒，现在 0.3 秒；按名称排序时翻到中间一页要 5 到 6 秒，现在约 0.5 秒；`sampler:` 和 `cfg:` 搜索从约 1.8 秒降到 1.3 到 1.4 秒。按最新排序的第一页不变，不到 0.1 秒。下次启动时会新增四个索引（每 10 万张约 3 秒，只做一次）。这些数字是在一台电脑上、用真实记录的副本通过程序实测的。
- **One name, one dialog**: describing a picture in words was "Semantic search" on Find Similar and "Search by meaning" in the Gallery, with different numbers of results; both are "Search by meaning" now and start with the same 100. Right-clicking two selected pictures opened a separate tool that showed only a likeness percentage, while More > Compare these two showed what differs in the recipe: both open the same dialog now, and it also says how alike the two look.
  - **同一个名字，同一个窗口**：用文字描述找图，在“相似”页叫“语义搜索”，在图库叫“含义搜索”，结果数量也不一样；现在两处都叫“按含义搜索”，第一页都是 100 张。在两张选中的图片上右键，以前打开的是只显示相似百分比的另一个工具，而“更多”>“比较这两张”显示的是配方差异：现在两处打开同一个窗口，里面也会写出两张图有多像。
- **An Eagle library beside this program**: after bringing an Eagle library in, the sidebar showed one folder row per Eagle item (ten thousand items, ten thousand rows) and offered them as places to move pictures to. They are one row now (the library's "images" folder) and are not offered as destinations. Moving a picture out of an Eagle library, or sending it to the recycle bin, says first that Eagle loses it too.
  - **和本程序并用的 Eagle 资源库**：带入 Eagle 资源库之后，侧栏会给每个 Eagle 项目各显示一行文件夹（一万个项目就是一万行），还会把它们当成移动的目的地。现在它们合成一行（资源库的 images 文件夹），也不再作为目的地出现。把图片从 Eagle 资源库里移走或送进回收站之前，会先说明 Eagle 里也会失去它。
- **Smaller fixes**: "Sort the rest by hand" after Auto-Separate now leaves out the pictures that run just handled; a Keep / Reject session that came from New Pictures ends with two messages instead of three; "Nothing new" offers "Check the folders" (new pictures may simply not have been read in yet); the Pixiv mission's first step names the button as it is labelled, Censor Edit.
  - **小修正**：自动分类后的“剩下的手动整理”现在会排除这次刚处理过的图片；从“新图片”进入的留 / 汰结束时只出现两条提示而不是三条；“没有新图片”时可以点“检查文件夹”（新图可能只是还没读进来）；Pixiv 任务第一步里的按钮名称改成和按钮一致。
- **An action that names its pictures acts on those pictures (data safety)**: a set opened in the Gallery (new pictures, the rejected ones, a described set...) arrives with "all matching" selected. "Rejected to the recycle bin" after a Keep / Reject session, and Move to Trash or Remove from Gallery on one right-clicked picture, then took that whole selection instead of the pictures they named, so the question said "Move 58 files" when 6 were meant and would have trashed the kept ones too. They act on the named pictures now; the selection bar's own Trash and Remove still mean the selection.
  - **指明了图片的操作只作用于那些图片（数据安全）**：在图库里打开一组图片（新图片、被淘汰的、按含义找到的…）时，它们是以“全选符合条件的图片”的状态出现的。留 / 汰结束后的“淘汰的送进回收站”，以及在单张图片上右键的“移到回收站”“从图库移除”，会改用这整个选择而不是它们指明的图片，于是本来要处理 6 张，确认框却写着“移动 58 个文件”，连留下的也会被送进回收站。现在它们只作用于指明的图片；选择栏自己的“回收站”和“移除”仍然表示整个选择。
- **The Keep / Reject finish line keeps its other actions**: pressing one of them (look at the rejected, move the kept, rejected to the recycle bin) closed the line, and the list of rejects was not kept anywhere else. The remaining actions are offered again after each one.
  - **留 / 汰结束后的操作不再用一个少一批**：以前按下其中一个（看看淘汰的、移动留下的、淘汰的送进回收站），这一行就关掉了，而淘汰清单别处没有保存。现在每做完一个，剩下的会再次出现。
- **Search by meaning in Chinese**: with only the English text model installed, a Chinese description was answered with pictures that had nothing to do with it. The Gallery now offers the multilingual model first, as Find Similar does, and says so if it is declined.
  - **用中文按含义搜索**：只装了英文文字模型时，中文描述得到的是毫不相干的图片。现在图库会像“相似”页一样先提供多语言模型，不下载的话会说明原因。
- **What changed from the picture before**: the picture before is now one of the same library.
  - **与上一张相比改了什么**：现在“上一张”只在同一个图库里找。
- **Ctrl K closes the feature list again**: the list puts the cursor in its own search field when it opens, and the second Ctrl K was ignored there as "typing in a field", so it only closed with Esc or the X. It closes now; typing in any other field still keeps the key.
  - **Ctrl K 可以再次关闭功能目录**：功能目录打开时光标会落在它自己的搜索框里，第二次按 Ctrl K 被当成“正在输入”而忽略，只能用 Esc 或 X 关闭。现在可以关闭了；在其他输入框里打字时仍然不会被抢键。
- **Prompt Helper picture picker**: the picker listed only the newest 200 pictures and 200 search hits; it now goes on through the whole library as you scroll. A picture picked from a search that was not among the newest 200 was silently dropped (the box went back to "nothing chosen"); it is kept now. A failed load says why instead of showing "no images matched".
  - **提示词助手的选图窗口**：原来只列出最新的 200 张和 200 条搜索结果，现在向下滚动可以一直看到整个图库。以前从搜索结果里选中一张不在最新 200 张里的图，会被悄悄丢掉（选择框回到“未选择”），现在会保留。加载失败时会说明原因，而不是显示“没有匹配的图片”。
- **Manual Sort: typing in a text field no longer sorts pictures**: while a sorting session was running, letters typed into a search box or a dialog (W, A, S, D, space, Z, Y) were taken as sorting keys and moved or skipped pictures. Keys typed into any text field are now left to that field.
  - **手动分类：在输入框里打字不会再触发分类**：分类进行中，在搜索框或对话框里输入的字母（W、A、S、D、空格、Z、Y）以前会被当成分类按键，导致图片被移动或跳过。现在，在任何输入框里打的字都只属于那个输入框。
- **Chinese interface: "caption" reads 标注**: the Dataset Maker and the export, search and tagging texts mixed the English word into Chinese sentences ("生成 caption", "Caption 编辑器"). About 180 texts now say 标注. File names (`caption.txt`) and the search key `no:caption` are unchanged.
  - **中文界面：“caption”统一写成“标注”**：数据集、导出、搜索和打标的文字里以前把这个英文词夹在中文句子里（“生成 caption”“Caption 编辑器”），约 180 处现在都写“标注”。文件名（`caption.txt`）和搜索关键字 `no:caption` 不变。
- **Style Map: an axis end the tags cannot name shows its letter alone**: it showed "X —", which read as a missing value. The tooltip still says why.
  - **画风地图：标签说不出含义的坐标轴端只显示轴名**：以前显示“X —”，看起来像缺了内容。鼠标悬停仍会说明原因。
- **Small layout and wording fixes after a full pass over every page**: Prompt Helper's cards are no longer cut on a short window (1366 x 768); a message in Find Similar's result area spans it instead of sitting in a narrow box; Style Finder's status card says what was identified once results exist, and its "Load more" button no longer shows before an artist is picked.
  - **全部页面检查一遍后的小修正**：窗口较矮（1366 x 768）时提示词助手的卡片不再被切掉；相似页结果区里的提示占满整行，不再挤在一个窄框里；画风识别有结果后，状态卡会说明已识别多少张，“加载更多”在没选画师时不再出现。
- **Dataset Maker: "Import from the gallery" takes you there ready to pick**: with nothing selected it only said to go and select first, and the button that brings pictures back sat in the selection bar's More menu. It now opens the Gallery in select mode with "Send to Dataset Maker" first in the bar.
  - **数据集：“从图库选择导入”会直接带你去选图**：以前没有选图时只提示“先去图库选”，而把图片带回来的按钮藏在选择栏的“更多”里。现在会打开图库并进入选择模式，“送到数据集”排在底部栏第一个。
- **Style Finder: "Is my artist in the vocabulary?" answers without the model in memory**: after a restart, or once the program had let the model go, it said to run an identification first. It now reads the model's name list from disk (39,261 names) and answers at once.
  - **画风识别：“我的画师在词表里吗？”不需要模型在内存里也能回答**：以前重启之后或程序释放模型之后，它会让你先跑一次识别。现在直接读磁盘上的名单（39,261 个名字），马上回答。
- **Style Map says why there are fewer dots than pictures**: "147 pictures … shown as 47 dots: near-identical pictures share one".
  - **画风地图会说明为什么点比图少**：“147 张……画成 47 个点：几乎相同的图合成一个点”。
- **Top bar: a page you were sent to shows its tab**: Send to Dataset Maker and other hand-offs opened the page without marking it in the bar.
  - **顶栏：被带去的页面也会显示自己的标签**：“送到数据集”等跳转以前打开了页面，但顶栏没有标出当前在哪。
- **Thumbnails are the right way up**: a JPEG stored rotated (phones and some editors mark it with an orientation tag) showed upside-down or sideways in the gallery, Style Finder and the style map while the big picture was upright. Thumbnails now follow the tag; ones made before are redrawn the first time they are shown.
  - **缩略图方向正确了**：带方向标记的 JPEG（手机和部分软件会这样存）在图库、画风识别和画风地图里是倒着或横着的，而大图是正的。缩略图现在会按标记转正；以前生成的会在第一次显示时重新生成。
- **Closing the picture viewer leaves you where you were**: opening a picture from Find Similar, the Organize preview, Prompt Helper or the search panel switched to the Gallery first, so closing it left you there.
  - **关掉看图窗口后还在原来的页面**：以前从相似、整理预览、提示词助手或搜索面板打开图片会先跳到图库，关掉后人就留在图库了。
- **Find Similar**: every result has "Find similar" (it needed a picture ID you could not see); the slider is named "Picture similarity at least", says it does not limit a text search, and searches again when you let go; a stale "waiting for the index" message no longer stays over a finished index.
  - **相似**：每条结果都有“找相似”（以前要先知道看不到的图片 ID）；滑块改名为“图片相似度至少”，说明它不限制文字搜索，松手后会自动重新搜索；索引已经建好时不会再留着“还在等索引”的提示。
- **Dataset workbench**: Undo takes back a trigger word added with "add to captions" (it did nothing), and says so when there is nothing to undo; the line above the caption reads "+4 个标签" instead of "+4 tags" and the tag count under it follows changes made by buttons; the "..." menu closes on Escape or a click elsewhere.
  - **数据集工作台**：用“加入 caption”加的触发词现在可以撤销（以前点了没反应），没有可撤销的内容时会提示；caption 上方的“+4 tags”改为“+4 个标签”，下方的标签数会跟着按钮造成的修改更新；“...”菜单按 Esc 或点别处会关上。
- **Wording**: 自订 is 自定义 everywhere; the export page's "Setup" and "Gallery" and the reader's "Prompt 标签" are Chinese; an artist named "rito_(ritoxiaying)" shows "RR" as its initials, not "R(".
  - **用词**：“自订”统一为“自定义”；导出页的“Setup”“Gallery”和读图页的“Prompt 标签”改成中文；画师“rito_(ritoxiaying)”的首字母显示为“RR”，不再是“R(”。
- **Style Finder results**: the picture chips under an artist read "Reader" and "Build" in the Chinese interface; they now read 读图 and 构建. In the Professional look the accent stays on Identify all: avatars, percentages and "view in gallery" are plain, and the detail's two buttons sit together under the numbers.
  - **画风识别结果**：中文界面下画师详情里图片的小按钮写着“Reader”“Build”，现在是“读图”“构建”。专业外观下强调色只留给“识别全部”：头像、百分比和“在图库中查看”改为普通样式，详情里的两个按钮并排放在数字下面。
- **Top bar: More keeps its place**: a page opened from More gets its tab after More instead of before it, so More and the tabs before it no longer shift from page to page.
  - **顶栏：“更多”的位置固定了**：从“更多”里打开的页面，它的标签现在出现在“更多”后面而不是前面，“更多”和它前面的标签不会再随页面左右移动。
- **After a third blind review of the other pages** (Professional look unless noted): a Find Similar result has six word buttons instead of six look-alike icons, and Reader, Collection and Edit no longer share icons in any look; the Censor page's Detect all and video censor have their own icons and its style menu shows an arrow; Organize's run button takes the accent only once a target folder is given; the Dataset grid no longer puts a warning triangle on every picture without a caption (every look), its steps line up and step 3 says what to do; Prompt Helper's cards sit in an even grid and a recipe's "send to build" is a plain button. Reverse Prompt's two panels fill the window height and its run button spans its panel.
  - **第三轮盲评其他页面之后**（未注明的都是专业外观）：相似结果下面是六个文字按钮，不再是六个长得差不多的图标，“读图”“合集”“编辑”在所有外观下都不再共用图标；打码页的“检测全部”和视频打码有了各自的图标，样式菜单显示下拉箭头；整理页的执行按钮要填了目标文件夹才用强调色；数据集的网格不再给每张没有 caption 的图片打警告三角（所有外观），步骤对齐，第 3 步写明了要做什么；提示词助手的卡片排成整齐的格子，配方的“送去构建”改为普通按钮。反推提示词页的两栏填满窗口高度，推测按钮与面板同宽。
- **Style Map: the "similarity model" space works on a real library**: with the similarity index built, choosing this space answered "Internal server error" (the map added up every file's timestamp, which no longer fits in a whole number after six pictures). It also left most healthy pictures out as "cannot be placed": a rule meant for the style model's broken pictures does not fit this model, whose pictures all share one large value. On a 147-picture library the map went from an error, then 42 placed pictures, to all 147.
  - **画风地图：“相似模型”坐标在真实图库上能用了**：建好相似索引后选这个坐标会报“Internal server error”（地图把每个文件的时间戳加在一起，六张图之后就超出了整数范围）。它还把大多数正常图片当成“无法定位”丢掉：那条规则是给画风模型的坏图准备的，不适用于这个模型。147 张的图库从报错、再到只放得下 42 张，变成 147 张全部在图上。
- **Find Similar: the Find Duplicates button has its label back**: its text was painted in the button's own colour, so it looked like an empty block. In the Professional look, each search result is a picture with one row of icon buttons instead of four rows of buttons, a duplicate pair is one card with two large pictures, and the search form keeps one main button.
  - **相似：“查找重复”按钮的文字回来了**：文字被涂成了和按钮一样的颜色，看起来是一个空色块。专业外观下，每条搜索结果是一张图加一行图标按钮（以前是四行按钮），一对重复图是一张卡片里两张大图，搜索区只保留一个主按钮。
- **Censor > Review says what an earlier detection found**: after "Detect all", a picture with nothing to censor still read "Detect first to review regions". It now says it was checked and nothing was found, or that it was censored automatically.
  - **打码 > 审核会说明之前的检测结果**：用过“检测全部”之后，没有需要打码区域的图片仍然显示“先检测才能审核”。现在会说明已经检测过、没有找到，或者已经自动打码。
- **Organize: the page's settings button says what it opens**: it read "Settings" with the same icon as the program's Settings in the top bar; it now reads "Auto-Separate Settings", the name of the dialog it opens.
  - **整理：页面上的设置按钮写明了它打开什么**：以前它和顶栏的程序“设置”同名同图标；现在叫“自动分类设置”，和它打开的对话框同名。
- **Read Image (Professional look): the small buttons are one size**: Copy, Find and the format switch in the result panel came in three sizes and two greys; Copy and its options arrow now read as one control.
  - **读图（专业外观）：小按钮统一成一种**：结果面板里的“复制”“找图”和显示格式按钮以前有三种大小、两种灰色；“复制”和旁边的选项箭头现在连成一个控件。
- **Fold arrows are drawn, not typed**: nine folds (Censor side cards, Dataset cards and its advanced and extra sections, the tagging dialog's advanced options, Model Center network settings, the selection panel, the dataset check sections, the export preview tools) used a typed triangle, a gear or a plus sign as their arrow. They now use the same line arrow as the rest of the program. The queue's four move buttons (top, up, down, bottom) and the caption position buttons use line icons instead of typed arrows, and screen readers get their names. Censor > Adjust: the eight sliders have a normal thin track again (it was as thick as its box), and in the Professional look they are plain rows instead of eight framed boxes.
  - **折叠箭头改为绘制的线条箭头**：九处折叠（打码侧栏卡片、数据集卡片及其高级和附加区、打标对话框的高级选项、模型中心的网络设置、选择面板、数据集检查分区、导出预览工具）以前用打出来的三角形、齿轮或加号当箭头，现在和程序其他地方一样用线条箭头。队列的四个移动按钮（置顶、上移、下移、置底）和 caption 位置按钮也改成了线条图标，读屏软件能读出它们的名称。打码 > 调整：八个滑块恢复为正常的细轨道（之前粗得和外框一样），专业外观下不再是八个带框的小格子。
- **"Clear all filters" on the empty gallery works**: the button shown when no picture matches reloaded the page instead, and the same filters came back with the same empty result. It now clears them at once.
  - **空图库页上的“清除所有筛选”真的能清除了**：没有图片符合条件时出现的这个按钮，以前只是把页面重新加载一遍，筛选条件原样回来，结果还是空的。现在会立即清除。
- **A collection that another filter empties says so**: with a folder, a search or a filter on as well, an empty result read "No images in this collection yet". It now says nothing in the collection matches the other filters and offers "Show the whole collection".
  - **合集被其他筛选条件筛空时会如实说明**：同时开着文件夹、搜索或筛选条件时，空结果以前显示“此合集还没有图片”。现在会说明是其他筛选条件造成的，并提供“显示整个合集”按钮。
- **Quick filters fit on a laptop again**: since the Untagged chip joined the search row, the English quick filters needed a sideways scroll at 1366 px. The row packs tighter earlier, the English chip reads "Untagged", and with the video switch present the chips drop their small icon.
  - **笔记本宽度下快速筛选又能放在一行了**：加入“未打标签”后，英文界面在 1366 px 宽时快速筛选需要横向滚动。现在这一行会更早收紧，英文按钮改为“Untagged”，有视频开关时按钮会省掉小图标。
- **Select mode: a Shift range no longer collapses when you add one more picture**: after picking a range with Shift, clicking or Ctrl-clicking another picture left the range outlined but reduced the real selection to that one picture, so Move, Add to collection and the rest acted on a different set than the one shown.
  - **选择模式：用 Shift 选了一段后再点一张，不会再把整段丢掉**：以前用 Shift 选了一段，再点击或 Ctrl 点击另一张图，画面上那一段还带着选中框，实际选中的却只剩最后那一张，移动、加入合集等操作处理的和你看到的不是同一批。
- **Clear all filters also empties the search box**, even while the cursor is still in it; emptying the box by hand drops the "read as" line under it. In the picture viewer, Escape closes an open Copy or Tools menu first instead of the whole viewer, and the Tools list is no longer cut off on 1366-wide screens.
  - **“清除所有筛选”会连搜索框一起清空**，光标还在框里也一样；手动删空搜索框时，下面的“解析为”一行也会消失。看图窗口里，“复制”或“工具”菜单打开时按 Esc 先关菜单，不再直接关掉整个窗口；1366 宽的屏幕上“工具”列表也不再被切掉。
- **AI tagging dialog: the model scores say what they are**: the line under the model read "Q4/5 • S1/5 • Stable 3/5"; it now reads "Quality 4/5 • Speed 1/5 • Stability 3/5 (5 is best)". The Chinese subtitle no longer mixes in "tagger" and "Tags".
  - **AI 打标对话框：模型评分写明了含义**：模型下方原本是“质量4/5 • 速度1/5 • 稳定3/5”，现在是“质量 4/5 • 速度 1/5 • 稳定性 3/5（5 分最好）”。中文副标题不再夹着“tagger”“Tags”。
- **Dialogs no longer draw a frame around the whole window**: every open dialog put a 2 px coloured line around the program window (the focus mark was on the full-screen layer behind the dialog).
  - **对话框不再给整个窗口画一圈框**：以前只要打开对话框，程序窗口四周就会多一圈 2 px 的彩色线（焦点标记画在了对话框背后的全屏层上）。
- **Import: Enter in the folder box starts the import**, like the button; it used to only check the path. In the Professional look the AI tagging dialog keeps the accent for Start alone.
  - **导入：在文件夹输入框里按 Enter 就会开始导入**，和点按钮一样；以前只会检查路径。专业外观下，AI 打标对话框只有“开始打标”使用强调色。
- **Read Image: an edited copy of a dropped picture no longer goes to a temporary folder**: the save path was pre-filled with the program's upload folder (which is emptied later) and a random file name. It now defaults to the save folder's `reader` folder with the picture's own name, and that folder is created by the save. A new "Edit and save a copy" button at the top opens the editor, which sits at the end of the panel.
  - **读图：拖进来的图片另存时不再默认存到临时文件夹**：保存路径原本预填的是程序的上传临时文件夹（之后会被清空）和一串随机文件名。现在默认是保存文件夹下的 `reader` 文件夹加图片原名，保存时会自动创建。顶部新增“编辑并另存”按钮，直接打开位于面板最下方的编辑区。
- **Example text reads as an example**: Manual Sort's folder boxes and the Prompt Helper's fixed start/end boxes showed examples that looked like filled-in values; they now begin with "e.g.". The Censor colour box is labelled "Pen color" (it only applies to the pen).
  - **示例文字看起来就是示例**：手动排序的文件夹输入框和提示词助手的固定开头/结尾输入框里，示例看起来像已经填好的值；现在以“例如”开头。打码页的颜色框标为“钢笔颜色”（它只对钢笔有效）。
- **No more "Something went wrong" for a browser note**: the Style Map could show the error strip ("reloading usually fixes it") while everything worked, because the browser's size-observer note was treated as an error. Real errors are still shown.
  - **不再把浏览器的一条提示报成“出了点问题”**：画风地图一切正常时也可能弹出错误条（“重新载入通常就好了”），原因是把浏览器关于尺寸监听的提示当成了错误。真正的错误照常显示。
- **Dataset check speaks plainly, in your language**: problems read "This picture has no caption to write" or "This picture cannot be opened" with what to do next, instead of English sentences with the path quoted inside; the path keeps its own line.
  - **数据集检查用你的语言把问题说清楚**：问题会写成“这张图片没有可写出的 caption”“这张图片打不开”，并说明下一步怎么做，不再是夹着路径的英文句子；路径仍单独一行。
- **Manual Sort says what was done when you stop**: leaving a session shows how many pictures were sorted, skipped and left, instead of only "paused".
  - **手动排序中途退出时会说明做了多少**：退出时显示已排序、跳过和剩余的张数，不再只有“已暂停”。
- **Censor > Adjust says what its three buttons apply to**; in the Professional look Save All is not highlighted while the queue is empty, and Find Similar, Style Finder and Style Map open with one sentence on what the page is for.
  - **打码 > 调整：三个按钮上方写明了应用范围**；专业外观下队列为空时“全部保存”不再高亮，相似、画风识别、画风地图的开头各有一句话说明这一页是做什么的。
- **Dataset export no longer calls a readable picture "missing"**: pictures whose EXIF Orientation is 0 or another undefined value (common from editors and phone apps) were reported as "Source image is missing or unreadable" and blocked from export. They are read as normal, unrotated pictures, as viewers show them.
  - **数据集导出不再把能打开的图片说成“缺失”**：EXIF 方向值是 0 或其他未定义数值的图片（修图软件和手机应用常见）会被报成“源图片缺失或无法读取”并挡住导出。现在按不旋转的普通图片处理，和看图软件显示的一样。
- **Messages that stay on screen can be closed and do not follow you**: a "saved, open folder" message and the "what next?" banner stayed until clicked, with nothing showing that a click closes them, and sat over the next page's controls. They now have a close button and go away when you move to another page.
  - **停留在屏幕上的提示可以关掉，也不会跟着你走**：“已保存，打开文件夹”和“接下来做什么？”这类提示要点一下才消失，却没有任何关闭标记，还会盖住下一页的按钮。现在有关闭按钮，换页时也会自动消失。
- **Manual Sort: the resume and discard questions name their buttons**: both said "Yes, proceed"; they now say "Resume" and "Discard session", and resuming is no longer a red button. A dialog with its own button label no longer leaves it on the next dialog.
  - **手动排序：恢复和丢弃的确认框按钮写明了动作**：以前两个都是“确认执行”；现在分别是“继续排序”和“丢弃会话”，恢复也不再是红色按钮。自带按钮文字的确认框不会再把文字留给下一个确认框。
- **Organize on short screens (Professional look)**: at 1366x768 the filter list showed two of its eight rows with nothing saying there were more; the list keeps all its rows and the panel scrolls. The progress panel's Hide button is no longer red like Cancel.
  - **小屏幕上的整理页（专业外观）**：1366x768 下筛选列表八行只显示两行，也看不出下面还有；现在列表保留全部行，由面板滚动。进度面板的“隐藏”按钮不再和“取消”一样是红色。
- **Privacy Tools says what it does**: the page line read "scramble prompts and metadata"; the tool scrambles the picture itself. The Professional look shows that line under the page title. The Censor brush and pen no longer share one icon; "No tags" and "N selected" are translated.
  - **隐私处理写明了用途**：页面说明原本写“打乱 prompt 与 metadata”，实际是把图片画面本身打乱。专业外观会在页面标题下显示这行说明。打码页的画笔和钢笔不再共用同一个图标；“No tags”“N selected”补上了中文。
- **Prompt Helper: the picture you chose stays shown**: in Build and Compare the preview of the chosen picture appeared and a moment later turned back into "choose a picture" (the language refresh rewrote it). It now stays until you pick another.
  - **提示词助手：选好的图片预览不会再消失**：在“构建”和“对比”里，选好的图片预览刚出现就又变回“请选择图片”（被语言刷新覆盖了）。现在会一直显示到你换一张为止。
- **Style Finder: the "Use GPU if available" checkbox was invisible**: only its label showed, so it could not be seen whether it was on. It now shows its box in every look.
  - **画风识别：“可用时使用 GPU”的勾选框看不见**：以前只显示文字，看不出是否打开。现在所有外观下都会显示勾选框。
- **Laptop heights: selection mode and Style Finder** (1366x768): in selection mode the batch panel took half the gallery sidebar and the collections list stopped mid-row with nothing saying it went on; the panel now drops its explanations and puts its two buttons side by side there, and the list fades at the bottom while more is below. Style Finder's pinned run buttons read as cards piled on the model settings; they are one slim footer there now. "Done selecting" shows a check instead of a sparkle.
  - **笔记本高度下的选择模式和画风识别**（1366x768）：选择模式时批量面板占了图库侧栏一半，合集列表在一行中间被截断，看不出下面还有；现在那里会省掉说明文字、两个按钮并排，列表下面还有内容时底部会渐隐。画风识别固定在底部的按钮以前像几张卡片叠在模型设置上；现在那里是一条精简的底栏。“完成选择”改用勾号，不再是闪光图标。
- **An empty collection says how to fill it**: it showed "No images match your filters, try removing some filters" (the language refresh overwrote its own message); it now says the collection is empty and to drag pictures onto it or use Add to collection, in both languages.
  - **空合集会说明怎么加入图片**：以前显示“没有符合条件的图片，试试去掉几个筛选条件”（语言刷新覆盖了它自己的提示）；现在会说明这个合集还是空的，可以把图片拖进来或用“加入合集”，中英文都一样。
- **Main colours**: the gallery, Reader and Censor palettes and the colour filter now find main colours in HSV. RGB filled the top places with light and dark versions of one colour; on 400 real pictures near-duplicate pairs fell from 2.04 to 0.82 per picture and colour-filter tags a picture should have but did not from 54.1% to 15.2%. Pictures analysed before count as needing analysis; their old colours keep working until then.
  - 图库、图片读取器和打码页的色板，以及颜色筛选，现在用 HSV 找主色。RGB 会让同一种颜色的深浅版本占满前几名；在 400 张真实图片上，每张图的近似重复色从 2.04 对降到 0.82 对，该有却没有的颜色标签从 54.1% 降到 15.2%。之前分析过的图会显示为需要分析，分析前旧颜色继续可用。
- **Install progress**: installing a feature shows the real file, megabytes, percent, speed and time left, for Python packages and Hugging Face downloads alike. Steps with no percentage say what they are doing and the bar moves.
  - 安装功能时会显示真实的文件名、MB、百分比、速度和剩余时间，Python 包和 Hugging Face 下载都一样。没有百分比的步骤会说明正在做什么，进度条也在动。
- **Install failures say why**: a failed package install says the folder cannot be written, a file is in use, the network failed, the disk is full or the path is too long, instead of "returned non-zero exit status 1". A folder that cannot be written is no longer mistaken for a locked file and retried.
  - 装包失败会说明原因：文件夹没有写入权限、文件被占用、网络不通、磁盘满了或路径太长，不再只显示“returned non-zero exit status 1”。没有写入权限不再被当成文件被占用而重试。
- **Starting from a folder without write permission**: the launchers say so before installing anything and offer to open again as administrator, instead of failing one install at a time.
  - 从没有写入权限的文件夹启动时，启动脚本会在安装前说明，并可以用管理员身份重新打开，不再一个个安装失败才发现。
- **The program starts lighter, and Model Center opens without waiting**: a background hardware check imported PyTorch at every start, which kept about 730 MB of memory and a CUDA context holding graphics memory next to ComfyUI, and Model Center's status started two PyTorch subprocesses on every opening (3.8 to 7.1 s) and loaded transformers to check SAM3. The checks now read the installed files and one cached subprocess answer instead. Measured: server memory at idle 880 MB to 147 MB with no graphics memory held, the first page after a start ready in 1.3 s instead of 6.3 s, Model Center's status 0.15 to 0.5 s. The browser also keeps the interface's scripts between starts (about 30% faster start).
  - **程序启动更轻，模型中心打开不再等待**：以前每次启动时，后台的硬件检测都会加载 PyTorch，占住约 730 MB 内存，还建立 CUDA 上下文占用显存（和 ComfyUI 抢）；模型中心每次打开都要启动两个 PyTorch 子进程（3.8 到 7.1 秒），检查 SAM3 时还会加载 transformers。现在改为查看已安装的文件，并复用一次子进程检查的结果。实测：空闲时服务器内存从 880 MB 降到 147 MB，不再占用显存；启动后第一页从 6.3 秒降到 1.3 秒就能用；模型中心状态 0.15 到 0.5 秒。浏览器也会在两次启动之间保留界面的脚本（启动快约 30%）。
- **A fast scroll through a large library fills the screen at once**: flinging the gallery asked for the thumbnail of every card it passed (hundreds in a few seconds), and the pictures left on screen waited behind them: 9.7 s of blank tiles with real 960x1440 pictures. Cards drawn mid-flick now wait until the gallery settles, the nearest load first, and cards that leave the page cancel a thumbnail still on the way: about 1.1 s. Scrolling at a reading pace loads as before.
  - 在大图库里快速滚动时，以前每经过一张卡片都会请求缩略图（几秒内几百个），停下后屏幕上的图要排在它们后面：用 960x1440 的真实图片实测，空白 9.7 秒。现在快速滚动途中画出的卡片会等停下后再加载，离屏幕中央最近的先加载，滚出页面的卡片会取消还没到的缩略图：约 1.1 秒。正常浏览速度的滚动照常边滚边加载。
- **Gallery pages load faster**: each page checked twice as many pictures on disk as it shows, and resolved every picture's full path one by one, which on Windows opens each file. It now checks only what it shows and resolves each folder once. At 100,000 pictures a page went from about 100 ms to 40 ms in the program (measured in-process); a picture reached through a linked folder is still refused.
  - 图库每一页以前会在磁盘上检查两倍于显示数量的图片，并逐张解析完整路径（在 Windows 上会逐个打开文件）。现在只检查要显示的图片，同一文件夹只解析一次。10 万张图时，一页从约 100 ms 降到 40 ms（在程序内实测）；经由链接文件夹访问的图片仍会被拒绝。
- **The folder check on Linux**: it told Linux users to move the folder to `D:\SD-Image-Sorter` to stop needing administrator rights; it now says to move it into the home folder (`~/SD-Image-Sorter`) or make it theirs. It also checks the Linux package folders (`lib/python3.x/site-packages`), and when `run.sh` cannot create its environment in a read-only folder it says so instead of suggesting `apt install python3-venv`. Run in WSL with `run.sh` and the real `run-portable.sh`.
  - 文件夹检查以前叫 Linux 用户把文件夹移到 `D:\SD-Image-Sorter`、以后就不用管理员；现在会说移到主文件夹（`~/SD-Image-Sorter`）或改成自己所有。它也会检查 Linux 的包文件夹（`lib/python3.x/site-packages`）；`run.sh` 在只读文件夹里建不了运行环境时，会直接说明原因，不再建议 `apt install python3-venv`。已在 WSL 里用 `run.sh` 和真实的 `run-portable.sh` 实测。
- **Install progress on slow connections**: large Hugging Face files arrive in steps of about 64 MB (40 s apart at 1.5 MB/s, measured through a slowed proxy), and between steps the speed and the time left disappeared. The speed is now the file's average, the time left counts down between steps, the time so far shows until the first step arrives, "may have stalled" waits for several of the gaps it has seen, and the line is wide enough to stay on one line.
  - Hugging Face 的大文件是一段一段到的（每段约 64 MB；用限速代理实测，1.5 MB/s 时每 40 秒一段），两段之间速度和剩余时间会消失。现在速度按整个文件的平均算，剩余时间在两段之间继续倒数，第一段到之前显示已进行的时间，“可能卡住了”的提醒会按已出现过的间隔放宽，这一行也够宽，不再折成两行。
- **Messages from the program's server in one language**: the server writes its reasons in English and Chinese together, and toasts and error lines showed both ("代理没有保存成功：Enter an HTTP or mixed port ... / 请填 ..."). They now show only the half for the interface language.
  - 服务器写的原因是中英两句连在一起，提示和错误信息以前两句都显示（例如“代理没有保存成功：Enter an HTTP or mixed port ... / 请填 ...”）。现在只显示界面语言那一句。
- **A SOCKS proxy address says why it is refused**: it now says SOCKS is not supported because pip and some downloads cannot use it, and to enter the HTTP or mixed port instead.
  - 填 SOCKS 代理地址时，现在会说明不支持 SOCKS 的原因（pip 和部分下载用不了），并提示改填 HTTP 或混合端口。
- **The library menu keeps your last open or close**: a menu reopened while a new library was being set up closed by itself, and pressing Esc while the menu was loading did not stop it from opening.
  - 新建图库时，如果在设置完成前重新打开图库菜单，菜单会自己关掉；菜单还在加载时按 Esc 也拦不住它弹出来。现在都以你最后一次操作为准。
- **A renamed or moved library folder says so**: the gallery could show "No images yet" with no notice when its folder had been renamed. It now says the files cannot be found, and Find Moved Files opens on the folder most likely to hold them.
  - 图库文件夹被改名或移走时，图库可能只显示“还没有图片”，没有任何提示。现在会说明找不到这些文件，“查找移动的文件”也会直接填好最可能的文件夹。
- **Dark muted red is brown in the colour filter**: dark hair and shadows such as #3C282D no longer count as red.
  - 颜色筛选里，像 #3C282D 这样的深色头发和阴影不再算作红色，而是棕色。
- **Escape in the preview's tag or caption editor**: it closes the open editor first and never drops what was typed on a single press.
  - 在预览里编辑标签或描述时，按 Esc 先关闭正在编辑的框，按一下不会丢掉已输入的文字。
- **Confirms name the count**: Remove and Recycle Bin say how many pictures and what happens to them; a copy sort no longer asks and says what started.
  - “移除”和“移到回收站”的确认会写明多少张图、会发生什么；复制方式的分拣不再询问，而是说明已经开始了什么。
- **Labels follow a live language switch**: the library name, gallery card badges, generator hints, the entry page, Similar, Prompt Lab, Artist and video status were written by script and kept the old language until a reload.
  - 图库名称、图库卡片标记、生成器提示、首页、相似图、提示词实验室、画师识别和视频状态这些由脚本写入的文字，以前切换语言后要刷新才会变；现在会立即跟着切换。

### Removed / 移除

- **One interface: V Opus and the trial interface are retired**: the program had three interfaces over one library, and only the classic one got new features (none of this version's additions reached the other two). On the owner's decision the program now has one interface. The Interface row in Settings and the V Opus entry in the function catalog are gone; the old addresses `/vopus/`, `/v4/` and `/next/` open the program. Your library, settings and files are not touched. A source install no longer needs Node.js to start, and packages are smaller.
  - **只保留一套界面：V Opus 和试验界面已停用**：以前程序在同一个图库上有三套界面，而新功能只进了经典界面（这个版本新增的功能在另外两套里一个也没有）。按所有者的决定，程序现在只有一套界面。设置里的“界面”一项和功能目录里的 V Opus 入口已移除；旧地址 `/vopus/`、`/v4/`、`/next/` 会直接打开程序。图库、设置和文件都不受影响。从源码运行不再需要 Node.js，安装包也更小。

## [3.10.2] - 2026-10-30

Desktop program creates and renames libraries; questions use its own dialogs; updates say what's new.

桌面程序能新建、重命名图库；询问都用程序自己的对话框；更新后说明改了什么。

### Fixed / 修复

- **New library and Rename library work in the desktop program / 桌面程序里能新建和重命名图库**: Both asked for the name with the browser's prompt box, which the desktop program does not have (it throws "prompt() is not supported"), so the buttons did nothing there. They, and naming a collection or a sorting section, now ask in the program's own dialog. A check fails if a page uses the browser prompt box again.
  - 这两个按钮用浏览器自带的输入框询问名称，而桌面程序没有这种输入框（会报错 "prompt() is not supported"），所以在桌面程序里按了没反应。现在它们，以及给合集或整理分组命名，都改用程序自己的对话框。如果再有页面使用浏览器输入框，检查会失败。
- **Every question is asked in the program's own dialog / 所有询问都用程序自己的对话框**: Deleting a library, trashing duplicates, removing images from a dataset or an audit, overwriting captions with Smart Tag, changing tags on every image of a batch export and selecting more than 10,000 filtered images asked with the browser's own box ("127.0.0.1:8487 says", buttons not translated; a plain system box in the desktop program). They now ask in the program's dialog: Escape answers no, and a question that removes or overwrites something starts on Cancel. When Smart Tag cannot start, the message is now translated. A check fails if a page uses the browser's confirm or alert box again.
  - 删除图库、把重复图片移到回收站、从数据集或审查结果里移除图片、用智能打标覆盖已有标注、批量导出时给所有图片增删标签、选中超过 1 万张筛选结果，以前都用浏览器自带的确认框询问（显示“127.0.0.1:8487 显示”，按钮没有翻译；桌面程序里是系统自带的对话框）。现在都改用程序自己的对话框：按 Esc 等于“取消”，会删除或覆盖内容的询问默认停在“取消”上。智能打标无法启动时的提示现在也有中文。如果再有页面使用浏览器的确认框或提示框，检查会失败。
- **After an update the program says what changed / 更新后会说明改了什么**: The first time the program opens after an update (classic or V Opus; seen in one counts for both), a notice shows the new version's summary from its release notes, in the interface language, with a Full notes link; it shows once and leaves after 15 seconds. A fresh install shows nothing. An install updated from a version before this notice existed still gets it when its library holds pictures.
  - 更新后第一次打开程序时（经典界面或 V Opus，在一个里看过就不会在另一个里再出现），会显示新版本发布说明里的摘要（跟随界面语言），并附“完整说明”链接；只显示一次，15 秒后自动消失。全新安装不会显示。从还没有这个提示的旧版本更新上来时，只要图库里有图片，也会显示。
- **Settings has an About section / 设置里有了“关于”**: Classic Settings now shows the version, a Check for updates button, and the two support actions, Copy diagnostics and Open log folder, which were reachable only from the card a stalled import shows. V Opus already had them under Settings > About.
  - 经典界面的设置里现在显示版本号，有“检查更新”按钮，还有两个反馈问题时用的操作：复制诊断信息、打开日志文件夹。以前它们只出现在导入卡住时的卡片上。V Opus 的“设置 > 关于与更新”本来就有。
- **Settings says where the desktop program is / 设置会说明桌面程序在哪里**: In-app updates never install the desktop program, so an install from before 3.8.0 that was updated in the program has no `SD Image Sorter.exe`, and nothing said so. Opened in a browser on Windows, classic Settings > General and V Opus Settings > Desktop now say whether the program folder holds it; when it does not, they say how to get it (quit, extract the full Windows package over the same folder; the `data` folder is not in the package, so the library, settings and models stay) and link the download page.
  - 程序内更新从不安装桌面程序，所以 3.8.0 之前装的、一直在程序里更新的，文件夹里没有 `SD Image Sorter.exe`，而且没有任何提示。现在在 Windows 上用浏览器打开时，经典界面的「设置 > 常规」和 V Opus 的「设置 > 桌面版」会说明程序文件夹里有没有它；没有时，会说明怎么获取（退出程序，把完整的 Windows 包解压到原来的文件夹并覆盖；`data` 文件夹不在包里，图库、设置和模型都会保留），并附上下载页链接。
- **The Reader's paste button reads the clipboard / 读图的粘贴按钮直接读取剪贴板**: The classic Reader's "Paste from Clipboard" button only said "Ready. Press Ctrl+V now."; it now reads the clipboard at once, and waits for Ctrl+V only where the browser does not allow reading it. V Opus's Paste button already did. Win+V needs neither: picking a picture there sends it to the Reader like Ctrl+V (checked on Windows 11), and the hint now says so.
  - 经典界面读图的“从剪贴板粘贴”按钮以前只会提示“准备好了，现在按 Ctrl+V”；现在会直接读取剪贴板，只有浏览器不允许读取时才等你按 Ctrl+V。V Opus 的“粘贴”按钮本来就会直接读取。Win+V 两样都不需要：在里面选一张图，会像 Ctrl+V 一样送进读图（已在 Windows 11 上实测），提示文字现在也写明了。
- **The empty gallery fits the screen / 空图库的引导完整显示**: While the library has no pictures, the generator chips, search, filters, sort and zoom fold away (they have nothing to act on yet and come back with the first picture; a filter with no result keeps them), so the whole card fits a 1366 x 768 screen. The four getting-started steps sat as three plus a lone fourth with empty space beside it; they are now two by two. The hint no longer leaves one character on its own line, and on large screens the gallery panel reaches the bottom instead of ending mid-screen.
  - 图库里还没有图片时，生成器标签、搜索、筛选、排序和缩放先收起来（还没有可操作的对象，第一张图进来就会回来；筛选后没有结果时不会收起），整张卡片在 1366 x 768 的屏幕上能完整显示。四个新手步骤原来排成三个加孤零零的第四个，旁边一片空白；现在排成两行两列。提示文字不再剩一个字单独一行；大屏幕上图库面板一直延伸到底部，不再在半屏处断开。
- **The guide names places as the program shows them / 引导里的名字和程序里一致**: The first-run guide sent users to a "Settings & Models" gear that is called Settings, with models in Model Center, and listed tabs (Picture library, Sort pictures, Censor edit) the top bar does not show. The gear, its dialog and the guide now use the top bar's and Settings' own names, and a check fails when a label changes without the guide.
  - 新手引导让用户去点「设置与模型」齿轮，但它其实叫「设置」，模型在「模型中心」；列出的页面（图片库、整理图片、打码编辑）顶栏上也没有。现在齿轮、它的窗口和引导都用顶栏和设置里的真实名字；以后改了名字却没改引导，检查会失败。
- **Pasted pictures are named "pasted" again in V Opus / V Opus 粘贴的图片重新以 pasted 命名**: Since 3.10.1, V Opus's Paste picture button saved a picture from the clipboard as clipboard.png instead of pasted.png (as before, and as classic does). Found by the full browser test run.
  - 从 3.10.1 起，V Opus 的“粘贴图片”按钮把剪贴板里的图片存成 clipboard.png，而不是以前（和经典界面一样）的 pasted.png。由完整的浏览器测试发现。

## [3.10.1] - 2026-10-30

### Fixed / 修复

- **Pictures copied or dragged from QQ open in the Reader / 从 QQ 复制或拖出的图片能在读图里打开**: QQ and some other programs hand over a picture as its file location (`<img src="file://...">` or a `file://` link) instead of the picture itself, so the Reader, gallery paste, Quick collect, Privacy and similar-image search did nothing with them. They now read the original file from disk, with its full generation details, in classic and V Opus. A drop or paste that carries no usable picture now says what was missing instead of staying silent. A pasted picture that carries its generation details no longer gets a false "may be incomplete" warning. Locations on network shares are refused before they are looked up, because looking one up makes Windows sign in to that computer.
  - QQ 等程序复制或拖出图片时，给的是图片的文件位置（`<img src="file://...">` 或 `file://` 链接），不是图片本身，所以读图、图库粘贴、快速收集、隐私处理和找相似图都没有反应。现在会直接从磁盘读取原文件，生成信息完整保留，经典界面和 V Opus 都一样。拖入或粘贴的内容里没有可用图片时，会说明缺了什么，不再毫无反应。粘贴的图片带着完整生成信息时，不再误报“信息可能不完整”。网络共享上的位置在查找之前就会被拒绝，因为查找它会让 Windows 自动登录那台电脑。
- **Importing no longer writes _real.png files unasked / 导入不再擅自生成 _real.png 文件**: An import used to save a `<name>_real.png` next to every chat disguise image it found, without asking, and a picture whose hidden copy was the same as what it shows got a pure duplicate, so a folder could double in size. Restoring is now a choice in the import dialog's advanced options ("Restore chat disguise images", off by default and remembered once ticked), the same in all three interfaces; library rescans, auto-refresh, folder watching and collected pictures never restore. A picture whose hidden picture is the same as the one shown is never copied, and Privacy's Restore calls it not a disguise. When the option is on, the import's summary says how many real pictures it saved (neither interface's summary ever received that count before).
  - 以前导入时，只要发现聊天伪装图就会在旁边另存一份 `<文件名>_real.png`，不问一声；藏着的图和显示的图一样时，存下的就是一份重复文件，文件夹可能因此翻倍。现在还原改为导入对话框“高级选项”里的一个选择（“还原聊天伪装图”，默认关闭，勾选后会记住），三个界面都一样；图库重新扫描、自动刷新、文件夹监视和收集图片都不会还原。藏着的图和显示的图一样时绝不另存，隐私工具的“还原”也会说它不是伪装图。勾选后，导入完成的提示会说明另存了几张真图（此前两个界面的提示都收不到这个数）。

## [3.10.0] - 2026-10-28

V Opus and the new interface have every feature the classic interface has: the Style Map, videos, GIF and video censoring, collecting, Send to generator, the chat disguise and the rest, each with Ctrl K. Failed downloads say why in words.

V Opus 与新界面补齐了经典界面的全部功能：画风地图、视频、GIF/视频打码、收集、发送到生成器、聊天伪装等，并都能用 Ctrl K 找到。下载失败会用文字说明原因。

### Fixed / 修复

- **Style Map in V Opus / V Opus 有了画风地图**: The 3D map of your pictures' styles is a V Opus tool now: build the index for CLIP, CSD or Kaloscope as a job you can pause, turn and zoom the map, find a picture and its nearest ones, read what the axes mean, pick dots with a box or a lasso and send them to a batch, the censor step, a dataset or the Library, and lay the map out along your own axes. The picture window has a Style Map button.
  - 图片画风的三维地图成了 V Opus 的工具：可为 CLIP、CSD 或 Kaloscope 建立索引（任务可暂停），旋转缩放地图，找图和找最像的图，看坐标轴的含义，用框选或套索选点并发送到批次、打码、数据集或图库，还能按你自己的轴重新排布。看图窗口也有“画风地图”按钮。
- **Videos in V Opus / V Opus 支持视频**: An All / Pictures / Videos filter, a play mark and length on every tile, hover to play and scrub, playback in the big view with loop, sound and frame steps, and the video support install with its progress and every failure said in words. Actions that only work on pictures are shown off for a video with the reason, and a mixed pick acts on the pictures and says how many videos were left out.
  - “全部 / 图片 / 视频”筛选，每个缩略图都有播放标记和时长，悬停即播放并可拖动进度，大图里播放支持循环、声音和逐帧，视频支持的安装有进度，每种失败都有说明。只适用于图片的操作对视频会灰掉并说明原因；混合选择时只处理图片，并说明跳过了几个视频。
- **Censor GIFs and videos in V Opus / V Opus 可给 GIF 和视频打码**: The library's Censor sends GIFs and videos to a GIF and video censor that runs as a job (Stop, progress, honest results, picked up again after a reload); pictures still go to the censor step. Video censoring now uses the same ffmpeg as video support, so it is never downloaded twice (classic too).
  - 图库的“打码”会把 GIF 和视频交给 GIF/视频打码，以任务形式运行（可停止、有进度、结果如实，刷新页面后会接上）；图片照旧进入打码步骤。视频打码现在和视频支持共用同一个 ffmpeg，不会下载两份（经典界面也是）。
- **Collect, the browser extension and Send to generator / 收集、浏览器扩展和发送到生成器**: Ctrl+V in the library and Paste picture in the import dialog save a picture or a picture address; the browser extension's pairing, paired list and Revoke are in Settings, and a collected picture shows where it came from. Send to generator shows a picture's recipe as WebUI, NovelAI or ComfyUI text, copies or saves the workflow, and queues it in ComfyUI at the address you set.
  - 在图库按 Ctrl+V，或在导入对话框点“粘贴图片”，即可保存图片或图片地址；浏览器扩展的配对、已配对列表和撤销都在设置里，收集来的图片会显示来源。“发送到生成器”会以 WebUI、NovelAI 或 ComfyUI 的格式显示图片的参数，可复制或保存工作流，并发送到你设置的 ComfyUI 地址排队。
- **Everything else classic had / 经典界面的其余功能**: Privacy's chat disguise (cover picture, packing, restore); saving, renaming and deleting VLM prompt presets and the AI defaults; a Desktop settings tab, Quick collect, a hard refresh, the Background models line and one output folder; customizing the top bar; adding a batch's picks to another batch; auto-sorting the censor queue with saved profiles; the tag blacklist presets; leaving out already sorted pictures; tool cards on Home; pausing colour analysis; hiding the unreadable-files line; text repair in Settings; and Ctrl K for all of them. V Opus and the new interface now lack nothing the classic interface has.
  - 隐私工具的聊天伪装（封面、打包、还原）；VLM 提示词预设的保存、改名、删除，以及 AI 默认设置；“桌面”设置页、快速收集、强制刷新、后台模型和统一输出文件夹；自定义顶栏；把批次里选中的图加入别的批次；打码队列自动分组排序及保存方案；标签黑名单预设；排除已整理的图片；首页工具卡片；暂停颜色分析；隐藏无法读取文件那一行；在设置里修复文字；这些都能用 Ctrl K 找到。V Opus 和新界面现在不缺经典界面的任何功能。
- **Fixes found on the way / 顺带修复**: A failed picture download or video support install now says why in words (the site could not be reached, it took too long, it answered an error) instead of the system's own error text, and an HTTP error no longer became a number shown as the error. Stopping the colour analysis really stops it (it used to start the next round). A full top bar keeps room for the AI chip, the update hint and Jobs (the brand then shows only its mark), and More appears only once you hide a page. GIF and video censoring without NudeNet says so and points to the Model Center instead of calling the picture unreadable. On a laptop the Privacy options fit without scrolling, the search box keeps its width with the info card open, and the English sort menu reads "Sort: Newest". The browser extension says the new download failures in its own language too. In the new interface a double-click opens the picture it began on (the recipe column used to open under the pointer first, so the neighbouring picture opened). Hints in text fields are never cut off any more: a long default folder drops its leading folders (the tooltip shows all of it), and the search boxes use shorter examples when narrow.
  - 图片下载或视频支持安装失败时，现在会用文字说明原因（连不上网站、太慢超时、网站返回错误），不再显示系统自己的错误文字；HTTP 错误也不再变成一个数字当作错误显示。停止颜色分析现在真的会停下（以前会接着开始下一轮）。顶栏放满页面时会给 AI 状态、更新提示和任务留出位置（此时商标只显示图标），“更多”只在你收起页面后出现。没有 NudeNet 时，GIF/视频打码会直说并指向模型中心，不再说成图片读不出。笔记本屏幕上，隐私工具的选项不用滚动就能看全，打开信息卡时搜索框也保持够宽。浏览器扩展也会用自己的语言说明新的下载失败原因。新界面里双击会打开你点的那张图（以前配方栏先在指针下弹出，结果打开的是旁边那张）。输入框里的提示文字不再被截断：默认文件夹太长时省略前面几层（悬停可看完整路径），搜索框变窄时换用更短的示例。

## [3.9.2] - 2026-10-28

The gallery says when a refresh in place takes a while, and keeps your place when the picture you were reading leaves the results with others above it.

图库原地刷新较久时会提示；你正在看的图和上面的图一起离开结果时，仍停在原处。

### Fixed / 修复

- **Long gallery refreshes say so / 图库刷新较久时会提示**: When a job finishes (tagging, scoring, captions) or pictures leave the results, the gallery reloads every page you scrolled through in place, and Load More waits meanwhile. It used to wait without a word; after a moment the Load More row now says "Updating the gallery…" and gives the button back when the refresh lands.
  - 任务完成（打标、评分、caption）或有图离开结果时，图库会原地重新载入你看过的每一页，期间“加载更多”会等待。以前它不声不响地等；现在稍过片刻，“加载更多”那一行会显示“正在更新图库…”，刷新完成后按钮恢复可用。
- **Your place survives a deleted selection / 删掉一批图后仍停在原处**: When the picture you were reading left the results together with pictures above it (a deleted selection, a move out of the Library), the gallery kept its scroll offset and landed rows further on. The picture right after yours now takes its place, else the nearest one before it.
  - 你正在看的图和它上面的一些图一起离开结果时（删除了一批图、移出图库），图库以前只保持滚动位置，结果会落到好几行之后。现在由紧接在后面的那张图接替它的位置，没有的话就是前面最近的一张。

## [3.9.1] - 2026-10-27

The dataset checks cover pictures imported from a folder and count tokens exactly for every base model; pictures that cannot be read keep their AI work; long actions no longer freeze the program, and several results say what really happened.

数据集检查覆盖从文件夹导入的图，所有底模都能精确计数 token；读不到的图保留 AI 结果；长时间操作不再卡住程序，多处结果会如实说明。

### Fixed / 修复

- **Pictures that cannot be read keep their AI work / 读不到的图保留 AI 结果**: A picture whose drive was unplugged, or whose file would not open, lost its AI and natural-language captions, aesthetic scores, AI rating and similarity data the moment the gallery listed it, and a caption from a paid cloud model cost money to make again. They stay now. When the file is back, the program compares it with what it had: the same picture keeps everything; a different picture at the same path loses the machine's work (it used to keep the old picture's AI tags), and hand-typed tags stay either way.
  - 图所在的硬盘拔掉、或文件打不开时，图库一列出它，AI 和自然语言 caption、美学分数、AI 评级和相似度数据就会被清掉；用付费云端模型生成的 caption 还得再花钱重做。现在都会保留。文件回来后程序会和原来的比对：同一张图全部保留；同一路径换成了别的图时才清掉 AI 结果（以前反而会留下旧图的 AI 标签），手打的标签都保留。
- **Dataset checks cover folder pictures / 数据集检查包含文件夹里的图**: Pictures imported from a folder were skipped by the health check ("local imports are not in the DB yet") and by character purity (CCIP), so a dataset built from a folder could not be checked. Both read them now, in the classic interface and Vopus: subject-count and trigger fixes apply to them too, and a flagged picture can be located. The health check's spelling, framing and frequency checks read the tags that export instead of the Library's tags. The Quality Audit counts their typed captions (it called every one untagged) and gives them the blur, flat and long-caption checks, which skipped them without a word.
  - 从文件夹导入的图以前会被健康检查（“本地导入的图片尚未入库”）和角色纯度（CCIP）跳过，用文件夹做的数据集没法检查。现在经典界面和 Vopus 都会检查它们：人数标签和触发词的修正同样适用，被标出的图也能定位。健康检查的拼写、构图和频率检查改为读取实际导出的标签，而不是图库标签。审计会计入它们输入的 caption（以前把每张都算成没有 caption），并对它们做模糊、过平和 caption 过长检查，以前会不声不响地跳过。
- **Exact token counts for every base model / 所有底模都有精确 token 数**: Only Anima was counted exactly; now SDXL (and no base model) counts with CLIP, FLUX with T5 and Krea 2 with Qwen3, each with its own one-time download (2 to 14 MB). Krea 2 keeps 507 tokens of a caption, not 512: its prompt template takes the rest. The tokenizers were checked to count the same as the ones the trainers and the model use, on 4,000 captions each.
  - 以前只有 Anima 能精确计数；现在 SDXL（以及未选底模）用 CLIP、FLUX 用 T5、Krea 2 用 Qwen3 计数，各自按需下载一次（2 到 14 MB）。Krea 2 的 caption 最多读 507 个 token，而不是 512：剩下的被它的提示词模板占用。每个分词器都在 4,000 条 caption 上核对过，与训练器和模型实际使用的计数一致。
- **Common tags in the Vopus subject-count fix / Vopus 人数修正里的通用标签**: A count tag that came from the batch's common tags (such as "solo") could not be taken off one picture. The fix now offers to move it into the captions: every other picture keeps it, written into its caption where it is missing, then Apply takes it off the conflicting ones. One Undo puts both back, the tag in its old place among the common tags.
  - 来自批次通用标签的人数标签（例如“solo”）以前没法只从一张图上去掉。现在修正会提供把它移进 caption：其他图都保留它（缺的会写进 caption），然后“应用”就能把它从有冲突的图上去掉。一次撤销会把两边都还原，标签回到通用标签里原来的位置。
- **No more freezes from long work / 长时间操作不再卡住程序**: Sending pictures to the trash (about 35 ms each), duplicate cleanup, image protect/restore (3 to 13 s a picture), browsing a slow folder, listing a library on an unplugged drive (over ten minutes for 80,000 pictures before) and 34 other actions whose work grows with the library ran on the server's main loop and held up every other request. They run beside it now.
  - 移到回收站（每张约 35 毫秒）、清理重复图、图片加密/还原（每张 3 到 13 秒）、浏览较慢的文件夹、列出拔掉硬盘上的图库（8 万张以前要十多分钟），以及另外 34 个随图库变大而变慢的操作，以前都在服务器主循环上执行，会卡住其他所有请求。现在都在旁边执行。
- **Honest results / 结果如实说明**: Duplicate cleanup said "Moved N" with N = the pictures it asked to move; it now says how many moved and why the rest did not. A picture that went to the trash while its gallery entry could not be removed says so. Manual Sort says when it cannot save its place. Keep/Reject decisions that could not be saved to a collection keep a Retry. AI captions no longer read an error answer as "Done! 0 captioned". A failed combined export says why. Thirteen error messages showed "HTTP 500" instead of the reason; they show the reason. The Review Cockpit says in plain words which pictures it covers, instead of "local-path items are not materialized".
  - 清理重复图以前说“已移动 N 张”，N 是要移动的数量；现在会说实际移了几张、其余为什么没移。移进回收站但图库条目没能删掉的图会说明。手动排序存不了进度时会提示。留/汰整理里没能存进收藏的决定会保留“重试”。AI caption 不再把错误回应当成“完成！0 张”。合并导出失败会说明原因。13 处错误提示以前只显示“HTTP 500”，现在显示原因。审阅驾驶舱用平实的话说明它检查了哪些图，不再显示“本地路径项目尚未物化”。
- **Controls no longer stay stuck / 按钮不再卡住**: GIF/video censoring kept Start greyed out after one poll got no answer; it keeps asking, says when it lost contact and when it is back, and frees Start for a job the program no longer knows. The restart banner's buttons work again when a restart never comes back. A Vopus sort-by-rules undo that left some images can run again for them.
  - GIF/视频打码只要一次轮询没有回应，“开始”就一直灰着；现在会继续询问，失去联系和恢复时都会提示，程序已不认得的任务会让“开始”恢复可用。重启一直没回来时，重启横幅上的按钮会恢复可用。Vopus 按规则整理的撤销若有几张没能还原，可以再撤销一次。
- **Readable at a glance / 一眼看得清**: On light pictures the Dataset Maker grid's queue numbers and file names were nearly invisible (1.03:1 contrast); they sit on a dark backdrop now. The Censor queue's "1 selected" no longer wraps into two lines beside All / None / Filter. The folder browser opens the nearest folder that exists and says why, instead of jumping to the drive list. The gallery's search row stays on one line at every desktop width; it broke onto two at 1280 in English, between 1536 and 1680 with a video library and at 2560 in Chinese.
  - 在浅色图片上，数据集制作网格里的序号和文件名几乎看不见（对比度 1.03:1）；现在有深色底衬。打码队列里的“已选 1 张”不再挤成两行。文件夹浏览器打不开某个文件夹时，会打开最近一层能打开的文件夹并说明原因，不再直接跳到驱动器列表。图库的搜索栏在各种桌面宽度下都保持一行；以前英文在 1280、有视频的图库在 1536 到 1680、中文在 2560 时会折成两行。

## [3.9.0] - 2026-10-27

The dataset Check step gets three checks: subject-count conflicts with a fix, possibly blurry or very flat pictures, and exact Anima token counts (classic interface and Vopus). Export and Check wait until a project's caption versions are read.

数据集的检查步骤新增三项：人数标签冲突的修正、可能糊或过平的图、Anima 的精确 token 数（经典界面和 Vopus 都有）。项目的 caption 版本读完之前，导出和检查会等待。

### Added / 新增

- **Subject-count conflicts in the Check step / 检查步骤的人数标签冲突**: a caption that says `1girl` and `2girls` (or `multiple girls`), or `solo` beside two or more people, is listed with a fix to preview. The fix keeps the higher count and takes `solo` off multi-subject pictures (`solo_focus` is left alone); you tick the pictures to change and apply them in one undoable step. The idea is from BooruDatasetTagManagerPlus; the code is new.
  - 同一张图的 caption 里 `1girl` 和 `2girls`（或 `multiple girls`）并存，或多人图带 `solo`，会列出可预览的修正：保留较高的人数、去掉多人图上的 `solo`（不动 `solo_focus`），勾选要改的图后一步应用，可一步撤销。思路来自 BooruDatasetTagManagerPlus，代码为新写。
- **Exact Anima token counts in the Check step / 检查步骤里的 Anima 精确 token 数**: with the base model set to Anima, every caption is counted with the two tokenizers Anima reads it with, Qwen3-0.6B and T5 v1.1 XXL, and "too long" means either count is over 512. The two small tokenizer files (about 14 MB, Apache-2.0) are downloaded once on request, pinned and SHA-256 verified; until then the old estimate stays and says it is an estimate. The idea is from dataset-annotation-studio (Apache-2.0); the counting code is new.
  - 底模设为 Anima 时，每条 caption 都用 Anima 读取它的两个分词器（Qwen3-0.6B 和 T5 v1.1 XXL）精确计数，任一计数超过 512 就算太长。两个很小的分词器文件（约 14 MB，Apache-2.0）按需下载一次，固定版本并校验 SHA-256；在此之前仍用旧的估算，并标明是估算。思路来自 dataset-annotation-studio（Apache-2.0），计数代码为新写。
- **Blurry and very flat pictures in the Check step / 检查步骤里的糊图和过平图**: pictures that may be soft or blurry (low Laplacian variance) or are very flat (almost one colour) are listed as hints with their numbers. They are scored on the CPU in a background job (300 pictures take about 3 seconds), cached per file, and never deleted. The blur threshold (default 50, chosen on 1,000 real anime pictures plus 10 blurred by hand; 0 skips it) can be changed; no threshold separates soft-shaded art from real blur, so the hint only says "may be". How it was chosen, and where it is weak, is written in `docs/MODELS_CONSIDERED.md`. The idea is from lora-dataset-studio (non-commercial licence, so only the idea; the code is new).
  - 可能偏软或糊（拉普拉斯方差低）、或过于平（几乎同一种颜色）的图，会作为提示列出并带上数值。分数用 CPU 在后台任务里算（300 张约 3 秒），按文件缓存，从不删除文件。清晰度阈值可改（默认 50，依据 1,000 张真实二次元图和 10 张手工模糊的图；0 为不查糊图），没有任何阈值能把柔和上色和真的糊分开，所以提示只说“可能”；阈值怎么定的、哪里不准，写在 `docs/MODELS_CONSIDERED.md`。思路来自 lora-dataset-studio（非商业许可，只借思路，代码为新写）。
- **The same three checks in the classic interface / 经典界面里的同样三项检查**: the classic Dataset Maker now has what Vopus got first. The Review Cockpit health check lists subject-count conflicts with a tick per picture, one Apply and one Undo. The Quality Audit gets "Blurry / flat" (a sharpness field, scored in the background with progress and a Stop button, shown as badges that filter the queue) and "Long captions" (an estimate until Anima's two tokenizer files, about 14 MB, are downloaded on request; then exact Qwen3 and T5 counts, also in the caption editor's counter).
  - 经典数据集制作现在也有 Vopus 先得到的三项检查。审阅驾驶舱的健康检查会列出人数标签冲突，可逐张勾选、一键应用、一键撤销；审计里新增「糊图 / 过平」（清晰度输入框，后台评分，有进度和停止按钮，结果是可过滤队列的徽章）和「过长的 caption」（Anima 的两个分词器文件约 14 MB，按需下载前只是估算，下载后用 Qwen3 和 T5 精确计数，caption 编辑器下的计数也一样）。
- **Limits of the new checks / 新检查的限制**: subject-count fixes work on Library pictures, not on folder pictures; a conflicting tag that comes from the batch's common tags cannot be removed from one picture's caption (a message says so), and Undo restores only the captions not edited after the fix. The blur threshold of 50 was chosen on 1,000 ComfyUI pictures judged by a model, not rated by people, plus copies blurred by hand: soft or dark anime art can still be listed, so raise the field (for example to 60) or set it to 0 to skip blur. Exact token counts are for Anima only; other base models keep the estimate.
  - 人数标签修正只对图库里的图有效，文件夹里的图不行；冲突的标签如果来自这批图的通用标签，就没法只从一张图的 caption 里去掉（会有提示）；撤销只恢复修正之后没有再编辑过的 caption。清晰度阈值 50 是用 1,000 张 ComfyUI 图（由模型判断，不是人工评分）和手工模糊的副本定的：柔和或偏暗的二次元图仍可能被列出，可以把数值调高（例如 60），或设为 0 不查糊图。精确 token 数只针对 Anima，其他底模仍是估算。

### Fixed / 修复

- **Dataset export waits for caption versions / 数据集导出等 caption 版本读完**: a project reads its saved caption versions after it opens, page by page in a large project. Until they are read, Export and Check are disabled and say "Reading the project's caption versions..."; before, they could be pressed and showed an English "Saved caption versions are not loaded" in either language, and the check stayed failed until it was run again. A failed read says "Can't read the project's caption versions right now. Reload the project, then export.", and its message no longer says "Could not save caption version".
  - 项目打开后会读取保存的 caption 版本，大项目分页读取。读完之前「导出」和「检查」会停用，并显示「正在读取项目的 caption 版本...」；以前可以按下，中英文界面都会出现英文的 "Saved caption versions are not loaded"，检查会一直停在失败，要再跑一次。读取失败时提示「现在读不到项目的 caption 版本。重新载入项目后再导出。」，失败消息也不再写成「无法保存 caption 版本」。
- **"Empty captions" in the classic Quality Audit / 经典审计里的「空 caption」**: Library pictures were judged by their Library tags, so a picture with a caption typed in the Dataset Maker was listed as "would export empty .txt files", and one whose caption was cleared there was not. The check now reads the caption each picture exports, for Library and folder pictures alike (Vopus already did).
  - 图库里的图以前按图库标签判断，所以在数据集制作里打了 caption 的图会被列为「会导出空的 .txt」，在这里清空了 caption 的图反而不会。现在图库图和文件夹图一样，按每张图实际导出的 caption 判断（Vopus 本来就是这样）。
- **Style Map recompute / 画风地图重新计算**: asking for a recompute again (or from a second tab) while the same map is being computed takes that result instead of computing it a second time.
  - 同一张画风地图正在计算时再要求重新计算（或从另一个标签页），会直接用这次的结果，不再重算一遍。

## [3.8.1] - 2026-10-27

English counts read right for one across the classic interface, Vopus, the program's messages and the browser extension, and the lines that stayed English in Chinese mode are translated.

英文数量为 1 时用单数（经典界面、Vopus、程序消息和浏览器扩展），中文界面里残留的英文提示补上中文。

### Fixed / 修复

- **English counts / 英文数量**: every count in the classic interface, Vopus, the program's messages and the browser extension says the singular for one ("1 image is", "1 region", "1 problem stops this export"), and no text writes "image(s)" any more. Sentences that could not read right for one were reworded.
  - 经典界面、Vopus、程序消息和浏览器扩展里的英文数量为 1 时用单数（如 "1 image is"、"1 region"），不再写 "image(s)"；数量为 1 时读不通的英文句子改写了。
- **Chinese where English was left / 补齐中文**: Queue Solitaire's undo messages, the Censor queue's "loaded" line, the image counts in Prompt Lab's stats, the Smart Tag overwrite question, the VLM model list status, the artist cards' image count and the Mass Tag scope follow the language setting.
  - 队列接龙的撤销提示、打码队列的「已载入」、提示词实验室统计里的张数、Smart Tag 覆盖确认、VLM 模型列表状态、画师卡片的张数和批量标签的范围，现在都跟着语言设置走。
- **A picture opened during an import / 导入中打开的图片**: a picture opened while a quick import is still reading it says "Still reading this picture's details…" and fills in by itself, instead of "Size null×null", "Generator Unknown" or "Couldn't recover a prompt" (classic preview and Vopus card).
  - 快速导入还在读取时打开的图片，会显示「还在读取这张图的信息…」并在读完后自动填上，不再显示 "null×null"、「未知生成器」或「没能读出提示词」（经典预览和 Vopus 卡片）。
- **Text with special characters / 特殊字符**: file names, tags and other values that contain `$&` or `{…}` show exactly as written in messages.
  - 文件名、标签等内容里有 `$&` 或 `{…}` 时，消息里原样显示。

## [3.8.0] - 2026-10-26

SD Image Sorter can now stay running as a desktop program on Windows (tray, a global shortcut, pictures dragged out as files) and gather pictures by itself: watched output folders, a browser extension, paste, and videos in the same library. The tag panel picks PixAI v1.0 on an NVIDIA card with 12 GB or more for fresher characters and series, the DanbooruTagQuery taggers join the list, your own VLM prompt presets are kept, and the LoRA export writes each tag once.

SD Image Sorter can now stay resident: the Windows package opens a desktop program that lives in the tray, watches your generator output folders and adds new pictures to the gallery by itself. Pictures also arrive from web pages (browser extension), from the clipboard (Ctrl+V) and from video files, and any picture can be sent back to ComfyUI, WebUI or NovelAI.

现在程序可以常驻：Windows 包里有一个住在托盘里的桌面程序，监看生成器的输出文件夹，新图自己进图库。图片也可以从网页（浏览器扩展）、剪贴板（Ctrl+V）和视频文件进来，任何一张图都能送回 ComfyUI、WebUI 或 NovelAI。

### Added / 新增

- **Desktop program (Windows) / 桌面程序（Windows）**: `SD Image Sorter.exe` sits at the top of `windows-portable.zip` next to `run-portable.bat`, which still starts the browser mode unchanged. Closing the window keeps it in the tray (Quit is in the tray menu); the tray menu also has Open SD Image Sorter, Quick collect, Pause / Resume folder watching and Create desktop and Start menu shortcuts; a global shortcut (default Ctrl+Alt+Space) focuses the gallery search; Settings > Desktop > Start at login is optional; gallery pictures can be dragged out as files. The first start installs the core packages in a visible console window (internet needed) and offers desktop and Start menu shortcuts (no administrator rights). It sends nothing anywhere.
  - `SD Image Sorter.exe` 在 `windows-portable.zip` 的最上层，和 `run-portable.bat` 并列；`run-portable.bat` 仍照旧启动浏览器模式。关闭窗口会收进托盘（退出在托盘菜单里）；托盘菜单还有「打开 SD Image Sorter」「快速收集」「暂停监看文件夹 / 恢复监看文件夹」「创建桌面和开始菜单快捷方式」；全局快捷键（默认 Ctrl+Alt+Space）跳到图库搜索；可选 设置 > 桌面 >「登录时启动」；图库里的图可以当作文件拖出去。第一次启动会在可见的控制台窗口里安装核心组件（要联网），并询问是否创建桌面和开始菜单快捷方式（不需要管理员权限）。它不对外发送任何东西。
- **Watch for new pictures / 自动收入新图**: tick "Watch for new pictures" on a folder in Library Folders (the Manage button above the folder tree, or the offer after a folder import) and new pictures from a ComfyUI or WebUI output folder join the gallery within seconds, without Import Images, catches up on pictures made while the program was closed, and has a Vopus and new-interface switch.
  - 在「图库文件夹」（文件夹树上方的「管理」按钮，或导入文件夹完成后的提示）里给文件夹勾上「自动收入新图」：ComfyUI 或 WebUI 输出文件夹里的新图几秒内就进图库，不用再点「导入图片」，程序关着时生成的图下次启动会补上；Vopus 和新界面里也有这个开关。
- **Send to generator / 送回生成器**: right-click a picture > "Send to generator…" (or Generator in the picture preview): copy the WebUI or NovelAI prompt, copy or save the ComfyUI workflow, or Run in ComfyUI with New seed or Same seed. The ComfyUI address (default 127.0.0.1:8188) is set in Settings > ComfyUI address.
  - 右键图片 >「送回生成器…」（或图片预览里的「生成器」）：复制 WebUI 或 NovelAI 的提示词，复制或保存 ComfyUI 工作流，或用「新种子」/「相同种子」「在 ComfyUI 运行」。ComfyUI 地址（默认 127.0.0.1:8188）在 设置 >「ComfyUI 地址」里改。
- **Browser extension and paste to collect / 浏览器扩展与粘贴收集**: a Chrome / Edge / Firefox extension saves a right-clicked web picture with its source page into `collected/<date>`; install steps and pairing are in Settings > Browser extension, and the program builds the Chrome and Firefox folders itself (no build step). Ctrl+V in the gallery (or Paste picture in the Import Images window) saves a pasted picture or picture address the same way. The extension talks only to 127.0.0.1.
  - Chrome / Edge / Firefox 扩展可以把网页上右键的图片连同来源页面存进 `collected/<日期>`；安装步骤和配对在 设置 > 浏览器扩展，Chrome 和 Firefox 的文件夹由程序自己生成（无需构建）。在图库里按 Ctrl+V（或「导入图片」窗口里的「粘贴图片」）可以用同样的方式保存粘贴的图片或图片地址。扩展只和 127.0.0.1 通信。
- **Videos in the library / 图库里的视频**: videos in watched and scanned folders join the gallery (hover to play, read the prompt, the Videos filter above the gallery). ffmpeg (LGPL build, about 77 MB on Windows) downloads only when you press "Install video support"; a system ffmpeg is used when there is one.
  - 被扫描和监看的文件夹里的视频会进图库（悬停播放、读提示词、图库上方的「视频」筛选）。ffmpeg（LGPL 版，Windows 约 77 MB）只在你点「安装视频支持」时下载；系统里已有就直接用。
- **Resident resource use / 常驻时的资源占用**: idle AI models are freed (Settings > Background > Free unused AI models after), work falls back to the CPU while the GPU is busy, and background work runs below normal priority.
  - 闲置的 AI 模型会释放（设置 > 后台 >「闲置的 AI 模型多久后释放」），GPU 忙时改用 CPU，后台任务用低于正常的优先级运行。
- **Your own VLM prompt presets / 自己的 VLM 提示词预设** (issue #21): in VLM Captioning Settings > Prompt Configuration, "Save as new preset" keeps the prompts in the boxes under a name of your choice; your presets are listed under "My presets" after the built-in ones, and you can save changes into one, rename it or delete it. Deleting a preset, or applying one over prompts you typed, can be undone from the line under the list. The dialog reopens on the preset you last used. Presets are kept in `data/config/vlm-prompt-presets.json`, so updates leave them alone; the built-in presets cannot be changed. The Krea 2 preset, which had no entry in the list, is now there.
  - 在「VLM 描述设置 > 提示词配置」里，「另存为新预设」会用你起的名字保存框里的提示词；你的预设列在内置预设之后的「我的预设」里，可以保存修改、重命名或删除。删除预设、或用预设覆盖了你自己写的提示词，都可以在列表下方那行撤销。对话框会停在你上次用的预设。预设存在 `data/config/vlm-prompt-presets.json`，更新不会动它；内置预设不能修改。之前列表里漏掉的 Krea 2 预设现在也在了。
- **DanbooruTagQuery B/16 and L/16 taggers / DanbooruTagQuery B/16 与 L/16 打标模型** (issue #20): two new local taggers in AI tagging and the Model Center (WD14 card), built with DINOv3 and trained on danbooru posts up to 2025 (11,424 tags with characters and series). On 240 AI-generated test pictures B/16 tagged common tags about as well as SwinV2 and L/16 as well as EVA02 with fewer, more precise tags (2.3 s vs 3.0 s per picture on 6 CPU threads); both also name the series, which the WD models cannot, and more of the newer characters. Downloads ~370 MB / ~1.2 GB on first use; the weights are under Meta's DINOv3 License. They use their official preprocessing, their rating is worked out from their tags, and each picture needs about 1 GB of working memory, so their batch is sized from the free memory and their GPU memory is capped.
  - AI 打标和模型中心（WD14 卡片）新增两个本地打标模型，基于 DINOv3，用到 2025 年的 danbooru 数据训练（11,424 个标签，含角色和作品）。在 240 张 AI 生成的测试图上，B/16 的常见标签和 SwinV2 差不多，L/16 和 EVA02 一样准而且标签更少更精确（6 个 CPU 线程每张 2.3 秒对 3.0 秒）；两者还会标出 WD 模型没有的作品名，以及更多新角色。第一次使用时下载约 370 MB / 1.2 GB；权重采用 Meta 的 DINOv3 许可。它们使用官方预处理，分级由打出的标签推算；每张图约需 1 GB 工作内存，所以批量按可用内存决定，GPU 内存也有上限。

- **Open in Dataset Maker from Batch export / 从批量导出打开数据集制作** (issue #5): the caption export dialog writes captions only; a line under "Where to save sidecar files" now offers "Open in Dataset Maker", which takes the selected pictures there, where the Export step copies pictures and captions under paired new names (001.png + 001.txt).
  - 批量导出 caption 的对话框只写 caption 文件；「sidecar 文件保存位置」下面新增一行「在数据集制作中打开」，把选中的图带过去，在数据集制作的「导出」步骤里把图片和标签文件一起复制、成对重新命名（001.png + 001.txt）。

- **Clear current library where you can see it / 「清空当前图库」放在看得到的地方**: the gallery sidebar's first line names the open library and offers Clear library at its right, away from Select Images and Import; Settings > General ends with the same action, and Vopus has it at the foot of the library rail and in Settings > Library. All of them check for running jobs first and ask with the library's name; the files on disk stay.
  - 图库侧栏第一行写出当前打开的图库，右边就是「清空图库」，和「选择图片」「导入」分开；设置 > 常规 的最后也有同一个操作，Vopus 在图库侧栏底部和 设置 > 图库 里。它们都会先检查有没有正在跑的任务，再用图库名字确认；硬盘上的文件不动。

- **Reset all settings / 恢复所有设置**: Settings (classic) and Settings > Appearance (Vopus) can put every preference the program keeps in the browser (language, sizes, sound, start page, tabs, panels, tool options) back to its default, after a question that starts on Cancel. Libraries, saved searches, presets, drafts, jobs and the folders you picked stay.
  - 设置（经典界面）和 设置 > 外观（Vopus）可以把程序存在浏览器里的偏好（语言、大小、声音、起始页、标签页、面板、工具选项）恢复成默认值，确认框默认选中「取消」。图库、保存的搜索、预设、草稿、任务和你选过的文件夹都保留。

### Changed / 变更

- **The default tagger follows your graphics card / 默认打标模型跟着显卡走**: on an NVIDIA GPU with 12 GB or more, the tag panels now preselect PixAI v1.0 and mark it Recommended; on other computers SwinV2 stays the default. SwinV2's tag list (EVA02 uses the same one) stops around early 2024 and has no series tags. On 240 real AI-generated pictures PixAI v1.0 named 130 of the 168 characters in their prompts (SwinV2 79, EVA02 74) and 110 of the 126 series (SwinV2 and EVA02 none), with general tags, hair and eye colour and ratings as good. It is about ten times slower (0.53 s vs 0.05 s per picture on an RTX 3090) and downloads about 2 GB on first use. A tagger you picked before stays picked, and `SD_IMAGE_SORTER_DEFAULT_TAGGER_MODEL` in `.env` still decides when it is set.
  - 有 12 GB 以上 NVIDIA 显卡时，打标面板现在默认选 PixAI v1.0，并标为「推荐」；其他电脑仍默认 SwinV2。SwinV2 的标签表（EVA02 用的是同一份）只到 2024 年初左右，也没有作品标签。在 240 张真实的 AI 生成图上，提示词里写到的 168 个角色 PixAI v1.0 认出 130 个（SwinV2 79 个，EVA02 74 个），126 个作品认出 110 个（SwinV2 和 EVA02 一个都没有），一般标签、发色眼色和分级一样准。它慢约十倍（RTX 3090 上每张 0.53 秒对 0.05 秒），第一次使用要下载约 2 GB。你以前选过的打标模型保持不变；`.env` 里设了 `SD_IMAGE_SORTER_DEFAULT_TAGGER_MODEL` 时仍以它为准。
- **In-app update and the desktop program / 程序内更新与桌面程序**: the update (`app-patch.zip`) only replaces program files and never touches `SD Image Sorter.exe`, which is locked while it runs. The release manifest now records `shell_version` and `min_shell_version`; when a release needs a newer desktop program, "Check Updates" says so and points to the full package instead of installing half-way. Inside the desktop program the update restarts the server by itself.
  - 更新包（`app-patch.zip`）只替换程序文件，不会碰运行中被锁定的 `SD Image Sorter.exe`。发布清单新增 `shell_version` 和 `min_shell_version`；某个版本需要更新的桌面程序时，「检查更新」会说明并指向完整包，不会更新到一半。在桌面程序里更新后服务会自己重启。
- **Package sizes / 包的大小**: `windows-portable.zip` grows from about 22 MB to about 165 MB because it carries the desktop program (Electron). The Linux packages stay browser mode only, with no desktop program.
  - `windows-portable.zip` 因为带上桌面程序（Electron），从约 22 MB 增加到约 165 MB。Linux 包仍然只有浏览器模式，没有桌面程序。
- **README / 说明**: the Windows steps, the resident features and the "what goes online" table (ComfyUI address calls stay on this computer unless you point them elsewhere, the ffmpeg download, the extension talks only to 127.0.0.1) are updated.
  - 更新了 Windows 的启动步骤、常驻功能的说明和「哪些功能会联网」表（ComfyUI 地址的调用默认只在本机，除非你把地址指向别处；ffmpeg 下载；扩展只和 127.0.0.1 通信）。

### Fixed / 修复

- **PixAI v1.0 no longer squeezes onto a busy graphics card / PixAI v1.0 不再挤进被占用的显卡**: it asked for 3 GB of free video memory but uses about 8.3 GB, so beside ComfyUI it could start on the GPU while Windows moved the rest into system RAM. It now goes on the GPU only when about 8.3 GB is free (cards of 16 GB and more also get the hard memory limit). On the CPU it needs about 6 GB of free memory; with less, tagging does not start and says what is short and what to do (close the other program, or tag with SwinV2). The message is in the language the program is shown in (AI tagging, Smart Tag and single-picture tagging), and if the GPU gives out part-way, the run stops there and keeps the pictures already tagged instead of failing every remaining one.
  - 它只要求 3 GB 空闲显存，实际要用约 8.3 GB，所以开着 ComfyUI 时可能照样上 GPU，放不下的部分被 Windows 挪到系统内存。现在空闲显存约 8.3 GB 才上 GPU（16 GB 以上的显卡还会加上显存上限）。用 CPU 时需要约 6 GB 空闲内存；不够就不开始打标，并说明缺多少、可以怎么做（关掉占用的程序，或改用 SwinV2）。这句话用程序当前的语言显示（AI 打标、Smart Tag 和单张打标都是），如果显卡中途撑不住，打标会在那里停下并保留已经打好的图片，而不是剩下的每张都失败。
- **The prompt for pictures that already have tags / 图片已有标签时用的提示词**: VLM captioning sends a separate user prompt for pictures that already have tags, but it was kept out of sight, so editing the User Prompt seemed to do nothing on tagged pictures. It is now its own box, "User prompt when the picture has tags", shown while "Include danbooru tags as context" is ticked; leave it empty to send the User Prompt with the tags added at the end.
  - VLM 描述给已经有标签的图片发送的是另一段 User Prompt，但它原本看不到，所以改了 User Prompt 在有标签的图上好像没用。现在它有自己的输入框「图片已有标签时用的 User Prompt」，勾选「把 danbooru 标签作为上下文」时显示；留空时发送 User Prompt 并在末尾附上标签。
- **Ratings worked out from tags follow danbooru's lines / 由标签推算的分级改用 danbooru 的标准**: taggers without a rating output (DanbooruTagQuery, PixAI v0.9) rated nudity and visible nipples as explicit and swimsuits or cleavage as questionable. Now sex and genitals are explicit, nudity questionable and revealing clothes sensitive. Against a WD rating head on 240 real pictures, DanbooruTagQuery B/16's ratings agreed on 177 instead of 139, wrongly-explicit pictures fell from 37 to 4, and no more explicit pictures were missed.
  - 没有分级输出的打标模型（DanbooruTagQuery、PixAI v0.9）以前把裸露和露出乳头判成 explicit，泳装、乳沟判成 questionable。现在性行为和生殖器才是 explicit，裸露是 questionable，暴露的穿着是 sensitive。在 240 张真实图上和 WD 的分级输出对比，DanbooruTagQuery B/16 一致的从 139 张变成 177 张，误判成 explicit 的从 37 张降到 4 张，漏判的 explicit 没有增加。
- **A tagger that outgrows the graphics card no longer drains the PC / 打标模型超出显卡时不再耗尽系统内存**: on Windows the NVIDIA driver moves video memory that does not fit into system RAM instead of failing, so a too-large batch could fill the RAM and the program's halve-the-batch fallback never ran. Memory-hungry taggers now get a hard GPU memory limit, and hitting it halves the batch as intended.
  - Windows 上 NVIDIA 驱动会把放不下的显存挪到系统内存而不报错，批量太大时可能把内存占满，程序原本的「批量减半」也不会触发。现在耗内存的打标模型有 GPU 内存上限，碰到上限就照原设计把批量减半。
- **The export preview shows the tags you have now / 导出预览显示当前的标签** (issue #5): after AI tagging, Smart Tag or VLM captioning, the Batch export preview and Dataset Maker showed the old tags until the program was restarted, and changing an export option re-rendered only the first 50 pictures. The preview now draws again when the dialog opens, when a tagging run ends and on every option change, for every picture; your own caption edits stay.
  - AI 打标、Smart Tag 或 VLM 描述完成后，批量导出预览和数据集制作仍显示旧标签，要重启程序才更新；改导出选项也只重画前 50 张。现在打开对话框、打标结束、每次改选项都会对所有图重画预览，你自己改过的 caption 保留。
- **The default LoRA caption stops repeating tags / 默认 LoRA caption 不再重复标签** (issue #5): "LoRA caption file" wrote a tag-style prompt as it was next to the tag rows, so shared tags appeared twice (`long_hair` and `long hair`) and the prompt kept its underscores with "Convert tag underscores to spaces" ticked. Such a prompt is now split into its tags, cleaned of weights, `<lora:…>` and BREAK, given the same underscore and blacklist rules, and each tag is written once. A sentence-style prompt is kept as written; "Prompt text" still writes the raw prompt.
  - 「LoRA caption 文件」以前把标签式 prompt 原样放在标签前面，相同的标签会出现两次（`long_hair` 和 `long hair`），勾了「把标签的下划线换成空格」prompt 里的下划线也还在。现在这类 prompt 会拆成标签，去掉权重、`<lora:…>` 和 BREAK，套用同样的下划线和黑名单规则，每个标签只写一次。句子式 prompt 照原样保留；「Prompt 文本」模式仍写原始 prompt。
- **"Keep original filenames" keeps every name / 「保留原文件名」不再改名** (issue #5): Dataset Maker turned `a..b.png` into `a.b.png` and dropped spaces at the ends of a name; the exported picture and caption now carry the source picture's exact name.
  - 数据集制作会把 `a..b.png` 改成 `a.b.png`、去掉名字首尾的空格；现在导出的图片和标签文件保留原图的完整名字。

- **The generator tabs count what the filters leave / 生成器分页的张数跟着筛选变**: with a search or another filter on, the tabs above the gallery still showed the whole library's count per generator, so "ComfyUI (500)" could open a gallery of 20. Each tab now shows how many pictures it would open with the other filters as they are (the tooltip also gives the library count), and the library counts come back when the filters clear.
  - 开着搜索或其他筛选时，图库上方的生成器分页仍显示整个图库的张数，「ComfyUI (500)」点开可能只有 20 张。现在每个分页显示在其他筛选不变时点开会有几张（提示里也写图库共几张），清掉筛选后回到图库张数。

- **The browser extension says the program's errors in your language / 浏览器扩展用你的语言说出错误**: a refused save showed the program's English sentence even in a Chinese browser (a site that refused the picture, a file that is not a picture, a pairing that expired). The extension now has every such message in English and Chinese.
  - 保存被拒时（网站不给图、文件不是图片、配对已过期），扩展在中文浏览器里也显示程序的英文句子。现在每一种都有中英文。

- **The shortcuts panel lists every gallery key / 快捷键面板列出图库的所有按键**: [ and ] (thumbnail size), Delete (remove the selected pictures from the gallery; the files stay), Ctrl+V (save a copied picture), Space or K (play or pause a video in the preview) and , or . (one frame back or forward) were missing.
  - 面板漏了 [ 和 ]（缩略图大小）、Delete（把选中的图片移出图库，文件保留）、Ctrl+V（保存复制的图片）、Space 或 K（播放或暂停预览里的视频）、, 或 .（后退或前进一帧）。

- **Library clicks on a filter you already have / 在「库」里点已有的筛选**: picking `blue_eyes` in the Library next to a typed `blue eyes` made a second chip for the same term, and clicking a tag, prompt, LoRA or checkpoint that was already a filter did nothing at all. Every way of adding a prompt filter now uses one spelling, and such a click closes the Library and says the value is already a filter.
  - 在「库」里点 `blue_eyes`，旁边已有手打的 `blue eyes` 时会多出一个同义的筛选；点一个已经在筛选里的标签、提示词、LoRA 或模型则毫无反应。现在加入提示词筛选的每条路都用同一种写法，这样的点击会关闭「库」并说明它已在筛选中。

- **Chinese labels use the Chinese colon / 中文标签改用全角冒号**: about sixty places joined a label and its value with an English colon in code, so the Chinese interface showed lines such as `打标失败: …` and `自由文本: blue` beside the language pack's `：`. They now use `：` in Chinese (`打标失败：…`) and stay `Label: value` in English.
  - 程序里大约六十处用英文冒号把标签和值拼在一起，中文界面因此出现 `打标失败: …`、`自由文本: blue` 这类写法，和语言包里的 `：` 不一致。现在中文用 `：`（`打标失败：…`），英文仍是 `Label: value`。

- **An error nothing caught is said on screen / 没人接住的错误会显示出来**: when part of the classic interface fails, a strip at the bottom says what failed and that the library was not touched, with Reload and Copy the error (personal paths hidden), instead of leaving a half-working page.
  - 经典界面有部分出错时，底部会出现一条说明：什么出错了、图库没有被改动，并提供「重新加载」和「复制错误」（个人路径已隐藏），不会只留下一个半坏的页面。

- **Laptop screens and missing files / 笔记本屏幕与丢失的文件**: at 1366×768 the search row stays on one line, so the pictures start higher. The missing-files banner offers Find Moved Files and Show folders first and puts clearing the records last; a library whose every file is missing says how many and how to get them back, instead of "No images yet".
  - 1366×768 下搜索栏保持一行，图片从更高的位置开始。文件丢失提示先给「找回移动的文件」和「显示文件夹」，清除记录放到最后；所有文件都找不到的图库会说明有多少张、怎么找回来，而不是显示「还没有图片」。

- **Back in Vopus / Vopus 里的后退**: the browser and mouse Back buttons return to the page shown before and Forward comes back; with the big picture or a menu open, Back closes it and stays. On the first page, Back warns once before leaving the program.
  - 浏览器后退键和鼠标侧键会回到上一个页面，前进键回来；打开大图或菜单时，后退会先把它关掉、留在原页。在第一个页面按后退会先提醒一次，再按才离开程序。

- **The open library's name / 当前图库的名字**: the entry page could show 主图库 / Main library over the name of the library you had open after the language was applied again, and quick collect, disk usage and Vopus settings said "Main library" in the Chinese interface; they now show the open library's name, and the default library is named in the interface language until you rename it.
  - 语言重新套用后，入口页可能把你打开的图库名字换回「主图库 / Main library」；快速收集、磁盘占用和 Vopus 设置在中文界面里写「Main library」。现在都显示当前图库的名字，默认图库在改名前跟着界面语言显示。

- **The search row on a laptop with videos / 有视频时笔记本上的搜索栏**: the All / Pictures / Videos switch pushed the aspect toggle and sort onto a third row at 1366×768. The switch now appears only when the open library has videos (or its filter is on), and then the row makes room for it.
  - 「全部 / 图片 / 视频」开关在 1366×768 下把宽高比和排序挤到第三行。现在只有当前图库里有视频（或这个筛选开着）时才显示它，显示时搜索栏会给它腾出位置。

- **A review left from an earlier Find Moved Files run / 上一次「找回移动的文件」留下的待选**: when a run found no new ambiguous match but an earlier one was still waiting, "Need your choice 1" stayed folded with its "Review & fix these matches" button inside. The group now opens whenever something waits for your choice.
  - 这次没有新的需要你选的匹配、但上一次留下的还没处理时，「需要你选择 1」会折叠着，「检查并修复这些匹配」按钮藏在里面。现在只要有待选的就会展开。

- **Vopus menus: a click keeps the submenu open / Vopus 菜单：点击不会把子菜单关掉**: moving to "Rate" or "Add to batch" opened the submenu, and the click that usually follows closed it again. A click on such a row now only opens it.
  - 移到「评分」或「加入批次」时子菜单已经打开，接着的点击反而把它关掉。现在点这种项目只会打开。

- **Prompt Lab Stats on a laptop screen / 笔记本屏幕上的提示词助手统计页**: at 768 px high the Stats page was clipped instead of scrolling, so with more checkpoints or a longer recipe line the Recipe Suggestions buttons (Try in Gallery, Use in Random, Send to Build) were out of reach. Stats now scrolls.
  - 在 768 像素高的屏幕上，统计页超出部分会被直接裁掉而不能滚动；模型多一些或配方那行长一些时，「配方建议」里的按钮（在图库里试、用在随机里、送到构建）就点不到了。现在统计页可以滚动。

- **Security updates / 安全更新**: Pillow 13.0.0 (37 image-parsing advisories published in October 2026), filelock 4.2.4, setuptools 84.2.1 and certifi 2026.10.23; fastembed moves to 0.9.1, the first release that works with Pillow 13.
  - Pillow 13.0.0（2026 年 10 月公布的 37 个图片解析漏洞）、filelock 4.2.4、setuptools 84.2.1、certifi 2026.10.23；fastembed 升到 0.9.1（第一个能配合 Pillow 13 的版本）。

## [3.7.0] - 2026-10-17

One program now serves two interfaces: the classic one stays the start page and Vopus, the second interface, is switched on in Settings. The database is copied before every upgrade, and libraries that Vopus 1.0.0 had upgraded are repaired. Moves, undo, exports and batch censoring always say how they ended. Letter shortcuts no longer swallow browser keys such as Ctrl+Shift+R, and the browser Back button goes up one level like Esc.

同一个程序现在有两套界面：经典界面仍是首页，第二套界面 Vopus 在设置里切换。数据库每次升级前都会先复制一份，用过 Vopus 1.0.0 的图库会被修复。移动、撤销、导出和批量打码都会说明最后结果。字母快捷键不再吃掉 Ctrl+Shift+R 这类浏览器按键，浏览器后退键像 Esc 一样退一层。

### Added / 新增

- **Vopus interface / Vopus 界面**: the backend serves the classic interface at `/` and Vopus at `/vopus/` (old `/v4/` addresses redirect). Settings → Interface switches between them; the choice is kept in `data/config/interface.json`. Release packages ship the built Vopus (`frontend-v4/dist`); launchers rebuild it when it is missing or stale and Node.js is installed.
  - 后端在 `/` 提供经典界面，在 `/vopus/` 提供 Vopus（旧的 `/v4/` 地址会跳转）。设置 → 界面 可以切换，选择保存在 `data/config/interface.json`。发布包内含构建好的 Vopus（`frontend-v4/dist`）；缺少或过期时，装了 Node.js 的启动器会重新构建。
- **Browser Back goes up one level / 浏览器后退键退一层**: in the classic interface, Back and the mouse back button close the topmost dialog, panel or menu (through the same Escape handling), otherwise return to the previous page; Forward goes back again. On the first screen the first Back only says so, and a second one within three seconds leaves.
  - 经典界面里，后退键和鼠标侧键会关闭最上层的对话框、面板或菜单（走同一套 Esc 处理），否则回到上一个页面；前进键可以再回去。在第一个页面按后退，第一次只会提示，三秒内再按一次才离开。
- **Dataset Maker queue tools / 数据集队列工具**: filter the queue by tags, and add a tag to the selected images from an in-app field that skips images already carrying it.
  - 队列可以按标签筛选；可以在程序内的输入框给选中的图加标签，已经有这个标签的图会被跳过。
- **README: what goes online / README：哪些功能会联网**: both language sections list every connection the program makes, when, and what it sends.
  - 中英文两部分都列出程序的每一种联网、什么时候发生、送出什么。

### Changed / 变更

- **Schema backup and repair / 数据库备份与修复**: before a schema upgrade the database is copied to `data/backups` (the newest three copies are kept); migration 062 repairs migrations 049–051 for databases Vopus 1.0.0 had taken to 060/061, and is a no-op otherwise.
  - 升级数据库结构前先复制到 `data/backups`（保留最近三份）；迁移 062 为被 Vopus 1.0.0 升到 060/061 的数据库补做 049–051，其他情况不做任何事。
- **Dialogs and keys / 对话框与按键**: dialogs take focus, Esc and the Tab trap belong to the topmost one, focus returns to the opener, and Gallery keys wait while an overlay is open.
  - 对话框会取得焦点，Esc 和 Tab 只作用于最上层，关闭后焦点回到打开它的按钮；有浮层开着时，图库的按键会让路。
- **Reading position / 阅读位置**: switching views or refreshing keeps the picture you were reading; a new sort, filter, search or library opens at the top.
  - 切换视图或刷新时停在正在看的图；换排序、筛选、搜索或图库时从顶部开始。
- **Library scope / 图库范围**: collections, duplicate scans, artist results and tag backups stay in the current library; a tab keeps its own library when another tab switches.
  - 合集、查重结果、画师识别结果和标签备份都只属于当前图库；另一个标签页切换图库时，本标签页保持自己的图库。

### Fixed / 修复

- **Browser shortcuts / 浏览器快捷键**: single-key shortcuts ignore Ctrl, Alt and ⌘, and a capture-phase guard (`frontend/js/modules/core/key-guard.js`) keeps reload, address-bar, tab and dev-tools combos away from every page handler. Ctrl+Shift+R no longer opens a random picture, Ctrl+R no longer switches the censor tool, and Ctrl+A / Ctrl+D / Ctrl+1–9 reach the browser where the page did not mean to take them.
  - 单键快捷键在按住 Ctrl、Alt 或 ⌘ 时不触发；捕获阶段的保护（`frontend/js/modules/core/key-guard.js`）让刷新、地址栏、标签页和开发者工具组合键不会被任何页面处理。Ctrl+Shift+R 不再随机打开一张图，Ctrl+R 不再切换打码工具，页面原本无意占用的 Ctrl+A / Ctrl+D / Ctrl+1–9 交还给浏览器。
- **Honest outcomes / 如实的结果**: moves, Auto-Separate, dataset export, batch censoring and undo always say how they ended; an undo that left some files can be run again; a cross-drive move whose source stays takes its copy back; a publish export says what each file lost and cannot damage the file it replaces; a censor save asked to keep metadata says when it could not.
  - 移动、自动分类、数据集导出、批量打码和撤销都会说明最后结果；没撤销完的可以再撤销一次；跨磁盘移动删不掉原图时会收回复制出去的那份；成套发布导出会说明每个文件丢了什么，也不会弄坏被替换的文件；打码保存要求保留元数据却做不到时会说明。
- **A move waits for a picture that is still being read / 移动会等图片读完**: on Windows a file another program is reading cannot be moved, and this program reads a picture itself while it shows it or makes its thumbnail. A sort key pressed the moment a picture appeared could fail with "in use by another program"; a move now waits up to about two seconds for the reader and still reports a file that stays locked.
  - 在 Windows 上，正被其他程序读取的文件无法移动，而本程序显示图片或生成缩略图时自己也在读它。图片一出现就按分类键，可能失败并提示「文件正由另一个程序使用」；现在移动会最多等约两秒，文件一直被占用时仍会如实报告。
- **Prompt Lab / 提示词助手**: an exclusion rule can exclude a whole category, the "tag is missing" condition is checked, and seed and count reach tag sets.
  - 排除规则可以排除整个分类，「缺少某个标签」条件生效，种子和数量会套用到标签组。

### Security / 安全

- fsspec 2026.6.0 or newer (CVE-2026-104851), anyio 4.14.2, transformers 5.10.4.
  - fsspec 升到 2026.6.0 以上（CVE-2026-104851）、anyio 4.14.2、transformers 5.10.4。

## [3.6.1] - 2026-10-05

Saving no longer needs setup: an empty folder field saves into the program's own output folder, and a second version of a picture is numbered instead of stopping the save. Manual Sort leaves out pictures that were already sorted, the default LoRA export writes each tag once with the trigger as typed and uses kohya's folder layout, and the Censor Adjust tab shows its preview on the picture again. Many small workflow fixes came from walking through the three home-page missions.

保存不用先设置：保存文件夹留空时存到程序自带的 output 文件夹，同一张图再存一个版本会自动加编号而不是卡住。手动排序会排除已分类的图，LoRA 默认导出每个标签只写一次、触发词照你输入的写，并采用 kohya 文件夹结构；打码的调色预览重新显示在图上。另外把首页三个任务从头走了一遍，修正了许多流程细节。

### Added / 新增

- **Program output folder / 程序自带的 output 文件夹**: the Censor editor, Pixiv set publishing and video / GIF censoring save into `output/censor`, `output/publish` and `output/video-censor` when the folder field is empty. Settings → General → Where saves go moves the root for every flow (an absolute folder; files, symlinks and junctions are refused), and the toast after a save opens the folder. `GET/PATCH /api/output-folders`, `POST /api/output-folders/reveal`.
  - 打码编辑器、Pixiv 成套发布和视频 / GIF 打码在保存文件夹留空时，存到 `output/censor`、`output/publish` 和 `output/video-censor`。设置 → 常规 → 保存位置 可一次改掉所有流程的根目录（必须是绝对路径的文件夹；文件、符号链接和联接点会被拒绝），保存后的提示可直接打开文件夹。
- **Same-name handling for saves / 保存时的同名处理**: "When a file with the same name exists" offers Number it (default, `name_2`, `name_3` …), Replace the old file, or Skip it. Numbering claims the name atomically, so two saves never take the same file.
  - 「遇到同名文件时」可选自动加编号（默认，`name_2`、`name_3`…）、覆盖旧文件或跳过。编号以原子方式占用文件名，两次保存不会写到同一个文件。
- **Manual Sort leaves out already sorted pictures / 手动排序排除已分类的图**: pictures that Auto-Separate or Manual Sort copied or moved are remembered (migration 051, `sorted_images`) and left out of new sessions; a note shows how many, with Include them / Leave them out. Undo removes or restores the mark and the toast names the action it undid. `POST /api/sort/scope-count`; `exclude_sorted` on session start.
  - 自动分类或手动排序复制或移动过的图会被记住（迁移 051，`sorted_images`），新会话不再列入；提示会显示数量，可「重新包含」或「排除它们」。撤销会删除或还原标记，提示会写明撤销了哪个动作。
- **kohya folder layout by default / 默认 kohya 文件夹结构**: dataset export writes into `<folder>/<repeats>_<name>/` (the trigger word, else `dataset`), recorded in the export manifest; uncheck "kohya folder structure" for the flat layout. The output status lists up to 10 other kohya folders with a manifest next to it and warns that they would train twice.
  - 数据集导出写进 `<文件夹>/<repeats>_<名称>/`（名称为触发词，否则为 `dataset`），并记录在导出清单里；取消勾选「kohya 文件夹结构」可恢复直接写入。输出状态会列出旁边最多 10 个带清单的其他 kohya 文件夹，并提醒它们会被训练两次。
- **Mission-led Gallery batch bar / 跟随任务的图库批量栏**: inside a mission the batch bar puts that mission's next step first.
  - 在任务里，批量操作栏把该任务的下一步放在最前面。
- **Smart Tag finish notice / 智能打标完成提示**: a notice with the counts appears beside Run when a Smart Tag run ends.
  - 智能打标结束时，「运行」旁会显示带数量的完成提示。

### Changed / 变更

- **Video censor output / 视频打码输出**: the default folder moved from a `censored` folder next to the source pictures to `output/video-censor`; the last source and output folders are remembered.
  - 默认输出从原图旁边的 `censored` 文件夹改为 `output/video-censor`；会记住上次的来源和输出文件夹。
- **One numbering style / 统一编号格式**: moves, dataset naming, uploads, library imports, chat disguise and media censoring number a clash as `name_2`, `name_3` … (`utils/unique_names.py`); moves used to start at `_1`.
  - 移动、数据集命名、上传、图库导入、聊天伪装和媒体打码遇到同名时都编号为 `name_2`、`name_3`…；移动以前从 `_1` 开始。
- **Pixiv publish defaults / Pixiv 发布默认值**: pictures without censoring are left out by default; the watermark starts off each time the dialog opens; the result says what was left out and which name fields apply.
  - 没有打码的图默认不导出；每次打开对话框水印都默认关闭；结果会说明排除了哪些、哪些命名字段有效。
- **Confirm buttons and mission steps / 确认按钮与任务步骤**: the red confirm button is kept for moves, not downloads or copies; a mission's steps show the first time only.
  - 红色确认按钮只留给移动，下载和复制不再用红色；任务步骤只在第一次显示。
- **zh-CN naming / 中文命名**: AI tagging is called AI 打标 everywhere, Smart Tag is 智能打标, local taggers are 本地打标器.
  - AI 打标、智能打标、本地打标器在整个中文界面统一使用。

### Fixed / 修复

- **Censor Adjust preview / 打码调色预览**: a CSS rule pinned the canvas filter to none, so the Adjust sliders changed nothing on screen. The preview shows again, a one-line badge says while it is only a preview, and the save dialog offers to apply it to the current picture first.
  - 一条 CSS 规则把画布滤镜固定为无，调色滑杆在画面上没有效果。预览重新显示，单行标记说明目前只是预览，保存对话框会提示先套用到当前图片。
- **Censor editor details / 打码编辑器细节**: rename dialog hints and a reachable Apply button; the "saved" badge follows the picture's actual saved state; the three Reset buttons are named for what they reset; the review counter follows queue reorders; the Open folder toast stays until dismissed; metadata and format choices are no longer reset on every load.
  - 改名对话框有提示、「套用」按钮够得到；「已保存」标记跟随图片实际的保存状态；三个重置按钮写明各自重置什么；复核计数跟着队列重排；「打开文件夹」提示会一直显示到关闭；元数据和格式选项不再每次载入都被重置。
- **Default LoRA export captions / LoRA 默认导出的 caption**: every tag was written twice and the trigger was split (`mylora_walk` and `mylora walk`); each tag is now written once and the trigger exactly as typed. Gallery training captions (caption_tags / caption_merged) stop repeating Smart Tag's tags, and an AI caption that is only the image's own tags is no longer reused as its sentence.
  - 每个标签被写两遍、触发词被拆开（`mylora_walk` 和 `mylora walk`）；现在每个标签只写一次，触发词照你输入的写。图库的训练 caption（caption_tags / caption_merged）不再重复智能打标的标签，只由图片自身标签组成的 AI caption 不再被当成句子重用。
- **Manual Sort resume / 手动排序续做**: resume uses the folders you edited, Continue on the home page resumes the session, the resume panel sits on top, slot fields show the folder name of long paths, Auto-Separate says what it did, and the already-sorted note no longer blinks while counting.
  - 续做会用你改过的文件夹，首页「继续」会接着上次的会话，续做面板在最上层，长路径的槽位显示文件夹名称，自动分类会说明做了什么，已分类提示在计数时不再闪烁。
- **What-next banner / 「下一步」提示条**: it closes when you leave the page, start a manual sort or start selecting images, instead of covering the canvas, the slots or the action bar.
  - 离开页面、开始手动排序或开始选图时会自动关闭，不再盖住画布、槽位或操作栏。
- **Runtime labels / 运行时文字**: the i18n re-apply no longer resets labels set while you work (Select Images / Done Selecting, the loading message, the model picker and filter modal titles, export progress, tagger hints, rename dialog).
  - 界面语言重新套用时，不再把操作中设定的文字（选择图片 / 完成选择、加载信息、模型选择与筛选对话框标题、导出进度、打标器提示、改名对话框）重置回去。
- **zh-CN UI / 中文界面**: rating names, tag-mode labels, path errors and every static aria-label are translated.
  - 分级名称、标签模式文字、路径错误和所有固定的按钮提示（aria-label）都已翻译。
- **Gallery and dataset / 图库与数据集**: imported folders unfold in the sidebar tree; filter group counts show 0 after Clear; a calmer import progress line without "0 left"; readable small text over the home page cover; the dataset export header count follows a reject undone with Z; a red token count says why and what to do; the Dataset workbench fits 1366×768.
  - 导入的文件夹在侧栏树中展开；筛选分组按「清除」后显示 0；导入进度不再显示「剩 0」；首页封面上的小字看得清楚；用 Z 撤销剔除后导出标题的数量会更新；token 数变红时说明原因和怎么做；数据集工作台在 1366×768 下排版正常。
- **Linux and macOS / Linux 与 macOS**: UNC paths stay recognised as network paths on POSIX hosts; records whose path this OS cannot place are never offered for clearing; export blames case-only twins on the right stems; the support log redacts macOS `/private` paths; the shortcut list stays inside the stage.
  - POSIX 系统上 UNC 路径仍被识别为网络路径；本系统无法定位路径的记录不会被列为可清除；导出能正确指出只差大小写的同名文件；支持日志会隐藏 macOS 的 `/private` 路径；快捷键列表不再超出画面。

## [3.6.0] - 2026-10-02

A 3D Style Map tab shows your whole library as a cloud of dots grouped by drawing style, in three switchable spaces including the optional CSD style model: colour the dots, find any Gallery picture on it, drop a picture to find its nearest, see what the two ends of each axis look like or lay out your own axis from example pictures, box-select dots and send them to a collection, Censor, Dataset Maker or the Gallery. Models you already have in ComfyUI or the Hugging Face cache are used in place instead of downloaded again. ComfyUI prompts are read right, /api refuses requests from other websites, and the portable launcher no longer reinstalls packages at every start on GPU installs. Rescan your library folders once after upgrading so the metadata fixes reach old pictures.

3D 画风地图新分页把整个图库画成按画风聚集的点云，可切换三种空间（含可选的 CSD 画风模型）：可按属性给点上色、在地图上找到图库里的任一张图、丢一张图找最像的、看每个轴两端的代表图或用范例图自订轴、框选后送去合集、打码、数据集或在图库里只看这些图。你在 ComfyUI 或 Hugging Face 缓存里已有的模型会直接使用，不再重复下载。ComfyUI 提示词读得更准，/api 会拒绝其他网站发来的请求，GPU 安装的便携版不再每次启动都重装依赖。升级后请对图库文件夹重新扫描一次，元数据修正才会套用到旧图。

### Added / 新增

- **Style Map / 画风地图**: a new top-bar tab draws the library in 3D, one dot per picture, with similar styles close together. Three spaces can be switched: style identification (Kaloscope), similarity (CLIP), and CSD, an optional style-descriptor model that groups pictures by how they are drawn (about 2.44 GB, CC-BY-4.0; it needs torch 2.6 or newer, which Prepare installs). The layout is PCA; UMAP is an optional install that is computed in the background. The first visit builds an index of style vectors in GPU batches (about 21 pictures/s on an RTX 3090, up from 3.9) and follows your Style Finder model settings. Merged near-duplicates are expanded into their members on request.
  - 新的顶栏分页把图库画成 3D 点云，每张图一个点，画风相近的靠在一起。可切换三种空间：画风识别（Kaloscope）、相似（CLIP），以及可选的 CSD 画风描述模型，按画法把图放在一起（约 2.44 GB，授权 CC-BY-4.0；需要 torch 2.6 或更新版本，准备 / 下载时会一并装好）。布局用 PCA；UMAP 为可选安装，在后台计算。第一次进入会建立画风向量索引（GPU 分批，RTX 3090 上约每秒 21 张，原来是 3.9 张），并跟随「画风识别」的模型设置。合并的近似重复图可按需展开成各个成员。
- **Style Map dot colours and region landmarks / 画风地图点颜色与区域标记**: colour the dots by generator, folder, artist, or any of the three aesthetic scores (CLIP, Waifu Scorer, anime grade). The map labels regions with their style tags and likely artists. The map follows the current Gallery filter.
  - 点可按生成器、文件夹、画师、或三种美学评分（CLIP、Waifu 评分、动画等级）上色。地图会给各区域标出画风标签和可能的画师，并跟随图库当前的筛选。
- **Drop a picture, find the nearest / 丢一张图找最像的**: drop any picture on the map to list its nearest pictures and see where they sit; a neighbour that cannot be placed on the map says so. Oversized uploads are refused before parsing.
  - 把任意图片丢到地图上，会列出最像的图并标出位置；无法放到地图上的邻居会明说。过大的上传会在解析前就被拒绝。
- **Find a picture on the map / 在地图上找图**: View on the Style Map, in the Gallery's right-click menu and the picture viewer, flies to the picture's dot and lists its nearest. The map's locate box searches with the Gallery's syntax (file name, `tag:`, `prompt:`) and says how many matches sit outside the current filter or have no style data yet.
  - 图库右键菜单和看图窗口里的「在画风地图中查看」会飞到这张图的点，并列出最像的图。地图上的定位框使用和图库相同的搜索写法（文件名、`tag:`、`prompt:`），并说明有多少张符合的图不在当前筛选里、或还没有画风数据。
- **Axis meanings / 轴的含义**: the floor grid names X, Y and Z, and a card shows the pictures at both ends of every axis with the style tags (monochrome, sketch, realistic and the like) that set the ends apart. Only style tags are used; when the tags cannot name the difference, the card says so and points to the pictures.
  - 地面网格标出 X、Y、Z，卡片显示每个轴两端的代表图，以及把两端分开的画风标签（monochrome、sketch、realistic 等）。只用画风标签；标签说不出差别时，卡片会明说，请看两端的图。
- **Your own axes / 自订轴**: in the axis card, put a few example pictures in the left and right box of an axis (for example thick paint and flat colour) and the map is laid out by "more like the left or the right", with your names on the grid. Axes you leave out keep the current layout with your directions taken out. The card says when the two boxes cannot be told apart, when examples have no style data, and when two axes point the same way. Definitions are pictures, so they work in all three spaces; they are kept per library, and Back to the model layout restores the map.
  - 在轴的卡片里，给某个轴的左栏、右栏各放几张范例图（例如厚涂和平涂），地图就会按「更像左栏还是右栏」重新排列，网格上显示你取的名字。没定义的轴沿用当前排法，并扣掉你定义的方向。两栏分不太开、范例没有画风数据、两条轴方向几乎相同时，卡片都会明说。定义存的是图片，所以三种空间都能用；按图库分别保存，「还原原本排法」可回到原地图。
- **Box-select and send / 框选并送出**: Shift+drag or the box-select switch picks dots, which can be sent to a collection, Censor, Dataset Maker, or opened in the Gallery showing only those pictures (with a banner to leave that view). These picture sets stay hidden from the collection list.
  - Shift+拖曳或框选开关可选中点，再送去合集、打码、数据集，或在图库中只看这些图（有横幅可退出该视图）。这类图片集合不会出现在合集列表里。
- **Trusted model folders and "Model sources" card / 信任模型文件夹与「模型来源」卡**: Model Center shows where models are read from. It finds pinned models in ComfyUI installs and Hugging Face caches, asks before using a found ComfyUI, and uses a trusted copy instead of downloading again. Network drives and NAS folders are added by you, including by drive letter. If a trusted file goes missing, nothing is downloaded behind your back and the message says so.
  - 模型中心显示模型从哪里读取。它能在 ComfyUI 安装和 Hugging Face 缓存里找到所需模型，发现 ComfyUI 时会先询问，并直接用受信任的副本，不再重复下载。网络磁盘和 NAS 文件夹由你自己加入，也支持用盘符加入。受信任的文件不见时，程序不会背着你下载第二份，并会提示原因。
- **Gallery filters by anime grade and Waifu score / 按动画等级和 Waifu 评分筛选图库**: two new Gallery filters.
  - 图库新增两个筛选：动画等级、Waifu 评分。
- **Customizable top bar / 可自定义顶栏**: every tab and its order can be customised, and the bar re-measures when the window shrinks. The Gallery toolbar stays pinned under the top bar while the grid scrolls.
  - 每个分页及其顺序都可自定义，窗口缩小时顶栏会重新测量。图库滚动时工具栏固定在顶栏下方。
- **Tag library "Show all" / 标签库「显示全部」**: lifts the 500-row cap.
  - 解除标签库 500 行的上限。
- **Repair shows pixel match / 修复显示像素是否一致**: when relinking a moved picture, each candidate shows whether its pixels match, and relinking a mismatched candidate asks for confirmation.
  - 手动配对移动过的图片时，每个候选会显示像素是否一致，配对像素不同的候选前会要求确认。
- **Re-read ComfyUI Prompts / 重读 ComfyUI 提示词**: Settings → Dataset Audit has a button that parses every ComfyUI image of the current library again from its file with the current parser. Only rows whose prompt or negative prompt come out different are rewritten; tags, scores and captions stay. A file that no longer parses to a prompt keeps its stored text. The result says how many changed, were already right, were kept, and were not found.
  - 设置 → 数据集体检 新增按钮，用现在的解析器把当前图库里的每张 ComfyUI 图从文件重新读一遍。只有提示词或反向提示词读出来不一样的图才改写；标签、评分、描述都不动。文件读不出提示词的图保持原样。结果会说明多少张有变化、多少张本来就对、多少张保持原样、多少张找不到文件。
- **Quality tag from the anime grade / 质量词来自动画等级**: the dataset caption slot `{quality}` uses the deepghs anime grade when a picture has one (masterpiece → "masterpiece, best quality", best → "best quality", great and good → "good quality", normal → nothing, low → "low quality", worst → "worst quality"), the same ladder NoobAI-XL's model card uses. Pictures without a grade keep the CLIP score buckets; your own override still wins.
  - 数据集 caption 的 `{quality}` 槽位在图片有 deepghs 动画等级时改用它（masterpiece → "masterpiece, best quality"，best → "best quality"，great 和 good → "good quality"，normal → 不写，low → "low quality"，worst → "worst quality"），与 NoobAI-XL 模型卡的质量词阶梯一致。没有等级的图仍按 CLIP 分数分档；你自己填的覆盖值仍然优先。

### Security / 安全

- **Cross-site and DNS-rebinding guard / 跨站与 DNS 重绑定防护**: `/api` refuses requests whose Host is not a loopback name on the bound port, whose Origin is not a loopback origin, or that the browser marks cross-site without such an Origin. Other local web apps on localhost stay allowed.
  - `/api` 会拒绝：Host 不是绑定端口上的本机名称、Origin 不是本机来源、或浏览器标为跨站却没有本机 Origin 的请求。本机上其他网页程序仍然可用。
- **Model files load only from trusted places / 模型文件只从可信位置加载**: full-pickle weight files load only from the program folder or a trusted model folder.
  - 完整 pickle 格式的模型权重只会从程序文件夹或信任的模型文件夹加载。
- **Offline NAS and power loss / 离线 NAS 与断电**: an offline NAS path no longer freezes the program, and the settings file survives a power cut; a failed settings save now says why.
  - 离线的 NAS 路径不再卡住程序，设置文件能承受断电；设置保存失败时会说明原因。

### Changed / 变更

- **Progress and error messages follow the UI language / 进度与错误信息跟随界面语言**: scan, tagging, Smart Tag, Auto-Separate, gallery moves, artist identification, character purity, moved-files search, model setup timeouts and GPU fallbacks now show their status, counts, finish and failure text in the chosen language instead of a bilingual backend sentence, and keep the actionable cause.
  - 扫描、打标、智能标签、自动分类、图库移动、画师识别、角色纯度、已移动文件搜索、模型安装超时和 GPU 回退，现在的状态、数量、完成和失败文字都按所选界面语言显示，不再出现后端的双语句子，并保留可操作的原因。
- **One colour palette / 统一配色**: the theme picker is gone; the interface keeps a single palette.
  - 移除主题选择，界面只保留一套配色。
- **Tidier layouts / 更整洁的版面**: the Entry page right column is grouped into missions, library and tools, and its privacy note wraps beside the switcher instead of overlapping it; the library menu fits short windows; Settings tabs stay clear of Close; the Auto-Separate action bar stays sticky at 1280 wide; side panels that continue below the fold are marked at 1366×768; model file paths fold behind a one-line disclosure; no lone buttons sit on their own row (Censor presets, export preview, compare, dataset queue); the Prompt Lab random layout and category cards fit laptop widths; shortcut lists show the keys that are really bound.
  - 入口页右栏重新分成任务、图库和工具，隐私说明在切换器旁换行而不再重叠；图库菜单能放进较矮的窗口；设置的分页不再贴到「关闭」；自动分类的操作栏在 1280 宽度下保持固定；1366×768 下继续往下的侧栏有提示；模型文件路径折叠成一行说明；不再有孤零零占一行的按钮（打码预设、导出预览、对比、数据集队列）；提示词实验室的随机布局和分类卡片适配笔记本宽度；快捷键列表只列出真正绑定的按键。
- **CI**: the backend test suite runs in parallel (pytest-xdist, up to 4 workers) and measures coverage only with `--backend-coverage`.
  - 后端测试并行运行（pytest-xdist，最多 4 个进程），只有加 `--backend-coverage` 才统计覆盖率。

### Fixed / 修复

- **Portable launcher reinstalling at every start / 便携版每次启动都重装**: on installs where onnxruntime-gpu or -directml had replaced the CPU build, each launch installed the plain onnxruntime pin again and the repair step then removed it and downloaded the GPU wheel again. The launcher now leaves that pin out while a GPU or DirectML build is installed, and every launcher writes why it reinstalls (first run, requirements changed, import failed, rebuild requested) on screen and to `data/logs/launcher.log`.
  - 装了 onnxruntime-gpu 或 -directml 的安装，每次启动都会把 CPU 版 onnxruntime 装回去，修复步骤再把它移除、重新下载 GPU 版。现在装着 GPU 或 DirectML 版时，启动器会跳过那一行；所有启动器都会在屏幕上和 `data/logs/launcher.log` 写出重装的原因（第一次运行、依赖清单变了、导入失败、要求重建）。
- **Selection and filter scope / 选择与筛选范围**: every "act on the matches" path (select all, export, tag, move) uses the whole Gallery filter, the filter count keeps the scope, and loading a preset or smart folder replaces the filter instead of merging into it.
  - 所有「对匹配结果执行」的操作（全选、导出、打标、移动）都用完整的图库筛选，筛选计数保持同一范围，载入预设或智能文件夹会替换筛选而不是叠加。
- **Scan fingerprints / 扫描指纹**: a changed file that cannot be rehashed, or a legacy row with no stored mtime/size, no longer keeps a stale fingerprint that could hide a change.
  - 内容变了但无法重新计算哈希的文件，以及没有记录修改时间和大小的旧记录，不再保留过期指纹而掩盖变化。
- **Reconnect and moved-file repair / 重新连接与已移动文件修复**: an approximate size/time match is verified against the pixels, exact matches are compared against a known digest, mismatched pixels are counted, a transient read failure is not remembered as unknown, repair listing no longer blocks the server, and finish, stop and failure text follows the UI language.
  - 只靠大小和时间近似匹配时，会用像素验证；完全匹配会和已知摘要比对；像素不同的会被计数；临时读取失败不再被记成未知；修复列表不再卡住服务器；完成、停止和失败的文字跟随界面语言。
- **ComfyUI prompt tracing / ComfyUI 提示词追踪**: workflows with a long chain of text nodes (21+) took 16-40 seconds per image to parse because every route to a shared input was walked again; the trace now reuses what it already found, with identical results. A LoraManager trigger-word output (just `<lora:...>` tags) no longer becomes the prompt: the trace carries on to the next source, and a prompt that really is only LoRA tags is still kept. Text held by a model patch node (AttentionCouple regions, artist cross-attention) is harvested when the main trace finds nothing, and a run-time source (LLM, prompt expander) reads the value stored by a display node beside the path.
  - 由很多文字节点串成的工作流（21 个以上）以前每张图要解析 16-40 秒，因为共用的输入会被每条路径重走一遍；现在追踪会复用已找到的结果，结果与以前完全一致。LoraManager 触发词输出（只有 `<lora:...>` 标签）不再变成提示词：追踪会继续找下一个来源，真的只写了 LoRA 标签的提示词仍会保留。主追踪找不到时，会读取模型补丁节点（AttentionCouple 分区、画师交叉注意力）里的文字；运行时才产生文字的来源（LLM、提示词扩写）会读取路径旁边显示节点保存的值。
- **Metadata false positives / 元数据误判**: a JSON comment with no ComfyUI structure (chat-app GIF stickers saved as `.jpg`) no longer reads as ComfyUI; it stays `unknown` with the comment kept. In ComfyUI graphs, text that never flows into a sampler or conditioning is no longer stored as the prompt: Markdown/Note nodes, GPU device names and other settings of post-processing pipelines, text-overlay layers, and the system prompt or instructions of an LLM/VLM node. A linked text input keeps the value typed before it was wired, so that stale widget is no longer read as the prompt; display nodes (ShowText, PreviewAny, showAnything) are read instead. A zeroed-out negative (ConditioningZeroOut) is no negative. All-in-one generator nodes count as the generation step, prompt text wrapped in a JSON payload is read instead of the style-preset name beside it, and SamplerCustomAdvanced graphs reach their prompt through BasicGuider.
  - 没有 ComfyUI 结构的 JSON 注释（聊天软件存成 `.jpg` 的 GIF 贴图）不再判成 ComfyUI，归为 `unknown`，注释原文仍保留。ComfyUI 图里从未流向采样器或条件的文字不再被当成提示词：Markdown/Note 笔记节点、后期处理流程里的显卡名称等设置、文字叠加图层、LLM/VLM 节点的系统提示词和指令。已接线的文字输入保留的是接线前手打的旧值，该旧值不再被当成提示词，改读显示节点（ShowText、PreviewAny、showAnything）。被 ConditioningZeroOut 清零的负面提示词视为没有负面。一体化生成节点算作生成步骤，包在 JSON 里的提示词会被读出而不是旁边的风格预设名，SamplerCustomAdvanced 图能通过 BasicGuider 找到提示词。
- **ComfyUI prompts / ComfyUI 提示词**: Impact Pack pipe nodes (ToBasicPipe, FromBasicPipe, FromBasicPipe_v2, EditBasicPipe, the Detailer pipes) are followed by output slot, so the positive and negative conditioning are told apart instead of the whole pipe being read as one text. Tag generators' `ban_tags` / `exclude_tags` links (TIPO, WD14Tagger) are no longer walked into the positive. A hires or refiner pass that reuses the same conditioning no longer stores the prompt twice. A pipe behind a switch node resolves through the selected branch. On the owner's 1,447 ComfyUI images 413 came out different and 0 worse.
  - Impact Pack 管线节点（ToBasicPipe、FromBasicPipe、FromBasicPipe_v2、EditBasicPipe、Detailer 管线）按输出端口追踪，正向和反向条件不再被当成同一段文字整条读进来。打标生成器（TIPO、WD14Tagger）的 `ban_tags` / `exclude_tags` 接线不再被走进正向。高清修复或精修复用同一份条件时，提示词不再存两遍。管线经过开关节点时，按选中的分支解析。在主人的 1,447 张 ComfyUI 图上，413 张结果不同、0 张变差。
- **Quick Auto Censor on Windows CPU installs / Windows CPU 安装的快速自动打码**: the Windows CPU install pinned onnxruntime 1.20.1, which reads ONNX opset 21 at most, while every YOLO exported by current PyTorch / Ultralytics (Wenaka, yolov8s-seg, yolo26s-seg) is opset 22. The pin is now 1.21.0, the version the Windows GPU package already uses. When a model still cannot be read, the message names the model's opset and the runtime's, and says to update onnxruntime or re-export with opset 17.
  - Windows CPU 安装锁定的 onnxruntime 1.20.1 最多只能读 ONNX opset 21，而现在 PyTorch / Ultralytics 导出的 YOLO（Wenaka、yolov8s-seg、yolo26s-seg）都是 opset 22，导致 YOLO 检测器加载失败、组合模式悄悄只跑 NudeNet。现在锁定 1.21.0，与 Windows GPU 包已用的版本相同。模型仍读不了时，提示会写出模型和运行库各自的 opset，并说明更新 onnxruntime 或用 opset 17 重新导出。
- **Censor feedback / 打码反馈**: a detector that did not run says so instead of "No match", a running detection shows its state and repeat clicks no longer queue more, and batch summaries count every processed picture.
  - 检测器没有运行时会明说，而不是显示「未匹配」；检测进行中会显示状态，重复点击不再排队更多；批量摘要会计入每一张处理过的图。
- **Tags / 标签**: weighted prompt tags are sorted into their real category, lone-backslash tags are kept, and `.5`-style weights are stripped.
  - 带权重的提示词标签会归入真正的分类，只有反斜杠的标签会保留，`.5` 这类权重会被去掉。
- **Dataset Audit and Settings / 数据集体检与设置**: the health verdict and re-read progress stay on screen, the on/off buttons in Settings say what is actually set, and the two Dataset import cards have their intended surface.
  - 体检结论和重读进度会留在屏幕上，设置里的开关按钮会写出实际状态，数据集的两张导入卡片恢复应有的底色。
- **Gallery scroll / 图库滚动**: an old scroll position is no longer re-applied to the Library, and state labels no longer snap back after a translation pass.
  - 不再把旧的滚动位置套到图库上，状态文字也不会在翻译刷新后变回原样。
- **Gallery search / 图库搜索**: typing `tag:blu` no longer applies the exact tag "blu" after half a second, which emptied the grid while the suggestion list was still open. The box waits until the token is complete: a space, Enter, an accepted suggestion, or a typed value that is one of the suggestions. At 1366 px the last visible generator chip fades into the toolbar so the cut reads as "more to the right".
  - 输入 `tag:blu` 时不会再在半秒后套用标签「blu」本身，此前会在建议列表还开着时清空图库。搜索框会等词完整后才套用：空格、回车、选中一条建议，或输入的值正好是建议之一。1366 宽度下最后一个生成器标签渐隐进工具栏，看得出右边还有。
- **Export and previews / 导出与预览**: no English placeholder in the export dialogs' count line, the prompt format button switches NovelAI and SD both ways, Edit joins the action row as an icon button, and sliders show their track.
  - 导出对话框的数量行不再出现英文占位，提示词格式按钮可在 NovelAI 与 SD 之间双向切换，「编辑」改为操作行里的图标按钮，滑块能看到轨道。

## [3.5.1] - 2026-09-28

GIF and video folders can be auto-censored frame by frame. Privacy Tools gain chat disguise, a plain looping GIF of the queue, and stripping of prompts hidden in pixels. Optional Waifu Scorer V3 and deepghs anime grades sit beside the corrected CLIP aesthetic score. PixAI Tagger v1.0 is available. Libraries, collections, duplicates, and tag backups stay inside the library that started the job.

GIF 和视频文件夹可以逐帧自动打码。隐私工具新增聊天伪装、把队列收成普通循环 GIF，以及清掉藏在像素里的提示词。可选的 Waifu Scorer V3 和 deepghs 动画等级跟修正后的 CLIP 美学分放在一起。新增 PixAI Tagger v1.0。图库、合集、查重和标签备份都留在启动任务的那个图库里。

### Added / 新增

- **Folder video and GIF censor / 文件夹视频和 GIF 打码**: auto-censor every frame of the GIFs and videos in a folder. Manual censoring has its own quick keys. Box-only detections can draw an ellipse or a fitted outline, and the edge can grow. Auto mosaic uses a cell of 1/100 of the picture's long side.
  - 文件夹里的 GIF 和视频可以逐帧自动打码。手动打码有自己的快捷键。只有框的检测可以画椭圆或贴合轮廓，边缘可以外扩。自动马赛克格子是画面长边的百分之一。
- **Anime censor detector and face guard / 动漫打码模型与脸部保护**: an opt-in anime detector, and a face guard that skips detections that are really a face. Both download from Model Center when you Prepare them.
  - 可选的动漫检测器，以及会跳过「其实是脸」的脸部保护。都在模型中心准备时才下载。
- **Chat disguise / 聊天伪装**: Privacy Tools can build a chat-disguise image and copy it out as a file. A scan recognises a disguise PNG and writes the real picture beside it as `<name>_real.png`, without replacing the disguise. Pack the queue into a plain looping GIF.
  - 隐私工具可以做聊天伪装图并复制成文件。扫描认出伪装 PNG 后，会在旁边另存真图 `<name>_real.png`，不覆盖伪装图。也可以把队列收成一张普通循环 GIF。
- **Pixel-hidden prompt stripping / 清掉藏在像素里的提示词**: "strip metadata" also clears a NovelAI or WebUI stealth prompt stored in the lowest bits. A picture without that carrier keeps its pixels unchanged. Protecting a file twice no longer scrambles it again, and ZIP names are UTF-8.
  - 「去除元数据」也会清掉藏在最低位的 NovelAI / WebUI stealth 提示词。没有这种载体的图，像素原样保留。同一张图保护两次不会再被搅乱，ZIP 内的文件名使用 UTF-8。
- **Anime aesthetic scores / 动画美学分**: Waifu Scorer V3 (0-10) and the deepghs grade (masterpiece through worst) are optional scores on the aesthetic pass. PixAI Tagger v1.0 sits next to v0.9.
  - 美学分可以同时给出 Waifu Scorer V3（0-10）和 deepghs 等级（masterpiece 到 worst）。PixAI Tagger v1.0 跟 v0.9 并列可选。

### Fixed / 修复

- **CLIP aesthetic scores were off / CLIP 美学分有偏差**: CLIP is built with QuickGELU, matching the OpenAI weights. Scores from 3.5.0 and earlier are kept and marked to score again. Score Aesthetic redoes them when you run it. Nothing is rewritten on upgrade.
  - CLIP 改为 QuickGELU，与 OpenAI 权重一致。3.5.0 及更早的分数保留，并标成待重算。你自己跑「评分」时才会重算，升级不会改写旧分数。
- **Censor boxes on rotated JPEGs / 旋转 JPEG 的打码框**: AI boxes land on the picture you see, and a large EXIF-rotated JPEG is saved where the box was. Detection and review approval keep manual strokes. Stripping generation metadata keeps a palette image's colours.
  - AI 框落在你看到的画面上；大尺寸、带 EXIF 旋转的 JPEG 会按框的位置保存。检测和审核通过都会留下手绘笔触。去掉生成元数据时，调色板图片的颜色保持不变。
- **Each library keeps its own work / 每个图库只处理自己的内容**: a browser tab keeps its library when another tab switches. Collections, duplicate scans, artist style results, and tag backup import/export stay in the current library. A Smart Tag run with the booru tagger off writes only the description. Cancelling after a reload names only this tab's run.
  - 一个分页保持自己的图库，不会被另一个分页的切换带走。合集、查重、画师风格结果、标签备份的导入导出都留在当前图库。关掉 booru 打标的 Smart Tag 只写描述。重新载入后取消，只取消这个分页自己的那一次。
- **Tag search and whole-library jobs / 标签搜索与全库任务**: tag search answers from the library's tag counts. Tags written by another process show up at once. Fixing duplicate rating tags refreshes those counts. Find-missed lists every missed image. Whole-library AI runs say how many images they will process. The finished-run average counts tags. Large taggers use smaller batches, rest between GPU batches, and keep one tagger loaded.
  - 标签搜索改读图库的标签计数。别的进程刚写入的标签立刻可见。修掉重复的分级标签后，计数会刷新。漏标列表一次列出全部。全库 AI 任务会先说要处理多少张。完成时的「平均标签数」按标签计算。大输入打标器用更小的批次，GPU 批次之间会休息，同时只留一个打标器。
- **Gallery, sort, and reader say what happened / 图库、分拣、读图会说明结果**: dropping files asks before copying them into imports. Move and copy start from the last destination. An undo that changed nothing, or did not restore tags, says so. A move into another library that fails part-way says how many moved. Manual Sort names whose library an unfinished sort belongs to and asks before resuming or discarding it. Colour analysis continues until every image is analyzed. Find Moved Files lists every "already in gallery" conflict. Reader paste works again, and a saved edit stays in that image's own metadata format.
  - 拖入文件会先问再复制进 imports。移动和复制从上次的目的地开始。撤销没有改变、或没有恢复标签时会说清楚。搬到另一个图库中途失败时会说已经搬了多少。手动分拣会说明未完成的进度属于哪个图库，继续或丢掉之前会问。颜色分析会做到每一张。找回移动过的文件会列出每一个「已在图库」冲突。读图的粘贴恢复可用，保存的编辑仍写回这张图自己的元数据格式。
- **Prompt rules, dataset keys, and a few pages / 提示词规则、数据集快捷键和几个页面**: an exclusion can name a whole category, and a "tag is missing" condition is checked. Seed and count reach tag sets when Prompt Lab slots are used. Prompt Helper says when a prompt has no random part. Dataset workbench keys act only while that page is open, and the empty import zone is a band. Caption edits in the export preview survive a reload until exported. The Natural Language tab runs what it shows; ToriiGate stays on Smart Tag. Publish sets export the censored file without generation info. Simplified Chinese is drawn with YaHei. Installing an update asks first while work is running.
  - 排除规则可以排除一整类，也会检查「缺少某个标签」。Prompt Lab 槽位会把种子和数量带到标签组。没有随机部分时，提示词助手会说明。数据集快捷键只在这一页打开时生效，空的导入区是一条横带。导出预览里改过的标注在导出前重载仍然保留。自然语言分页跑的是它显示的那一项；ToriiGate 留在 Smart Tag。发布集会导出打码结果且不带生成信息。简体中文用 YaHei 绘制。有任务在跑时，安装更新会先问。

## [3.5.0] - 2026-09-25

The stable release of the 3.5 line: everything from 3.5.0-beta.1 to beta.6, plus the changes below. 3.5 is the last release of the V3 line.

3.5 系列正式版：包含 3.5.0-beta.1 到 beta.6 的全部内容，以及下面的改动。3.5 是 V3 系列的最后一版。

### Highlights since 3.5.0-beta.6 / beta.6 之后的重点

- **Gallery batch actions are on screen again**: after selecting images, the Move / Tag / Censor / Collection / More bar sits at the bottom of the window; a layout rule had parked it after the whole grid. Selected tiles show a check mark and pick order.
  - 选好图后，底部的移动、打标、打码、加入合集、更多操作栏又回到画面上（之前被一条样式规则挤到整片图的后面）；选中的图显示 ✓ 和顺序。
- **No hard stops**: exports skip problem images instead of refusing, Censor exports un-censored images as they are when you choose, and caps on claims, moves, blacklists, tag counts and watermark regions were raised or removed.
  - 不再硬挡：导出遇到有问题的图会跳过而不是拒绝；没打码的图可以选择照原图导出；认领、搬移、黑名单、标签数、水印区域的上限都放宽或拿掉。
- **Libraries stay separate**: "Move N into this library" moves every image, the unsaved Dataset draft stays in its own library, and deleting a library also removes its collections and dataset projects.
  - 图库互不串：「移进这个图库」会搬全部；未保存的数据集草稿留在自己的图库；删除图库会一并清掉它的合集和数据集项目。
- **.txt tags and WD14 tags stop overwriting each other**: a re-tag keeps its scored row, a tag the tagger drops comes back from the .txt, and an unchanged sidecar writes nothing on rescan.
  - .txt 标签和 WD14 标签不再互相覆盖：重新打标保留自己的置信度，打标器不再给的标签会从 .txt 回来，sidecar 没变时重扫不写库。
- **Model setup says what happens**: first use states the size, the packages and whether a restart follows; a restart happens in place from the launcher and setup continues afterwards.
  - 模型准备先说清楚：第一次使用会告诉你下载多大、装几个包、要不要重启；重启由启动器原地完成，回来后接着准备。
- **Missions show their steps**: LoRA / Pixiv / Organize missions list what each step asks, with the current one marked.
  - 任务会列出步骤：LoRA、Pixiv、整理任务会写出每一步要做什么，并标出现在在哪一步。
- **Silent failures fixed**: confirm dialogs closed any way count as Cancel, find-near reports a busy AI runtime instead of "CLIP could not read this image", export never saves an empty file, and late censor renames never reuse a name.
  - 修掉默默失败：确认框用任何方式关掉都算取消；AI 忙时找相似会说清楚；导出不会存成空文件；打码改名不会撞名。
- **Faster**: gallery page 0.36 s to 0.045 s (migrations 047/048 add indexes), Mass Tag on 1,000 images 170 s to 106 s, dataset audit full check about 25x faster.
  - 更快：图库翻页 0.36 秒降到 0.045 秒（迁移 047/048 加索引）；批量打标 1000 张 170 秒降到 106 秒；数据集完整查重约快 25 倍。
- **Python 3.11 portable fix**: folder scans no longer crash on the bundled Python 3.11 (os.path.isjunction fallback).
  - 修掉可携版内嵌 Python 3.11 扫描文件夹会崩溃的问题。
- **Clearer pages**: Censor keeps Save All on screen at 1366x768, the tagger says what Start will tag, repeated explanations were removed, Model Center shows the model cards first, and settings toggles read On / Off.
  - 页面更清楚：1366x768 的打码页看得到「全部保存」；打标会说明这次标哪些图；重复的说明拿掉；模型中心先显示模型卡片；设置开关统一显示开 / 关。
- **Chinese UI is Chinese**: 73 tooltips and 5 placeholders follow the UI language, the default library shows as 主图库, and each thing has one name (数据集, 合集, 模型中心).
  - 中文界面全是中文：73 个提示和 5 个占位文字跟着界面语言；默认图库显示为「主图库」；同一个东西只用一个名字。
- **Quieter launcher**: missing thumbnails no longer flood the launcher window.
  - 缺缩略图不再刷满启动器窗口。

### Fixed / 修复
- **Separate libraries no longer mix All counts / 独立图库不再混用 All 数量**: switching to an empty library zeros generator/tag/folder stats, gallery filters, and selection for that workspace. Mass Tag, including a queued Mass Tag, lists and tags only the images of the library it was started in, and library-health totals follow the current library.
  - 切到空图库时，All / 生成器 / 标签 / 文件夹数字只算当前库；筛选条件和选择不会从上一库带过来；批量打标（包括排队中的批量打标）只处理启动时所在图库的图片。
- **Similar / Collections / Dataset stay inside a library / Similar、收藏、Dataset 不再串库**: similarity search, duplicate scans, collection lists, Dataset projects, prompt insights, aesthetic/artist/entry counts, and color backfill only see the current workspace. Switching libraries refreshes those panels. Upgrading keeps every existing collection and its images, and the main library keeps its existing similarity index.
  - Similar 搜索、重复图、收藏夹、Dataset 项目、提示词统计、美学分 / 画师 / 入口页计数、颜色回填都只看当前库；切库会刷新这些面板。升级时现有收藏夹和其中的图片都会保留，主图库沿用原有的相似度索引。
- **Entry overlay no longer steals clicks / 入口页不再挡住点击**: decorative veils and the overflowing identity footer pass clicks through to mosaic tiles; Check for Updates on the entry page opens the version popup instead of instantly closing it.
  - 装饰层与溢出的身份区块不再抢走磁贴点击；入口页「检查更新」会打开版本弹窗，而不是立刻关掉。
- **Import toast dismiss / 导入提示可关掉**: toast cards accept clicks again, so the post-import hint can be dismissed.
  - 导入后的 toast 可以点掉。
- **Detail modal × closes / 详情 × 可关闭**: the image preview close button stays above the info column, so clicking it closes the modal like Escape does.
  - 详情弹窗的 × 不再被右侧信息栏挡住，点击即可关闭，和 Escape 一样。
- **No first-run Welcome back toast / 首次进入不再欢迎回来**: Entry → Library restores scroll quietly; the greeting only appears for a resume from a previous browser session.
  - 从入口进图库只静默恢复滚动；「欢迎回来」只在上一次浏览器会话留下位置时出现。
- **VLM caption job toast / VLM 标注完成会提示**: finishing or failing a caption batch now shows a global toast, not only the hidden NL-tagger status line.
  - 批量标注完成或启动失败会弹出 toast，不再只写在可能被收起的状态行里。
- **Sidecar tags in gallery index / sidecar 标签进入图库索引**: a Danbooru-style ``.txt`` next to an image is indexed into the ``tags`` table (source=sidecar) on scan, so the gallery tag cloud and filters can see it. Manual and tagger tags are kept; an unchanged sidecar writes nothing on rescan.
  - 扫描时会把图旁的标签列表 sidecar 写入标签表，图库标签云和筛选看得到；手动与打标器标签保留，sidecar 没变时重扫不会重写。
- **Spaced Dataset trigger / 空格触发词不再挡导出**: a trigger such as ``long hair girl`` is accepted. Plain spaces are allowed; commas, line breaks, tabs, and other control whitespace still fail.
  - ``long hair girl`` 这类带普通空格的触发词可以通过校验，不再挡住 Dataset 导出；逗号、换行、制表符等仍会被拒绝。
- **Combined export uses DATA_DIR / 合并导出写入 DATA_DIR**: the one-file combined tag export lands in ``DATA_DIR/combined-exports``, including portable and env-overridden data roots, not ``backend/data``.
  - 合并导出改写到 ``DATA_DIR/combined-exports``，不再固定落在 ``backend/data``。
- **Folder-scan reports file size / 文件夹扫描回报文件大小**: Dataset folder import with thumbnails off fills file size and modified time from the directory scan instead of 0, without opening every image.
  - Dataset 文件夹扫描即使不内嵌缩略图也会回报文件大小和修改时间，不再全是 0，也不会逐张打开图片。
- **Aesthetic missing-torch is 503 / 缺少 torch 时美学分返回 503**: scoring one image when torch/open_clip is missing now returns 503 instead of a generic 500.
  - 单张美学分在依赖未装时改为 503，不再冒成未处理的 500。
- **Artist Identify no silent 2.8 GB download / 画师识别不再偷偷下载**: Identify only loads local Kaloscope + LSNet files. Missing assets return 503 and tell the user to Prepare (~2.8 GB). Prepare still downloads after confirm.
  - 识别只读本机已准备的文件；缺模型回 503 并提示先 Prepare，不再在识别时自动拉约 2.8 GB。
- **Local .pth is not ONNX / 本地 .pth 不再当 ONNX**: a Kaloscope ``.pth`` is loaded as PyTorch/Kaloscope. Mapping may sit one folder up. Torch checkpoints never fall through to onnxruntime.
  - 本地 ``.pth`` 按 PyTorch/Kaloscope 加载，不再误走 ONNX；``class_mapping.csv`` 可以在上一层目录。
- **TIPO uses a ready 200m-ft / TIPO 会选用已就绪的 200m-ft**: if only 200m-ft is on disk, both TIPO pickers default to it instead of pushing a 1.1 GB v2.1 download. A saved choice that is installed is kept.
  - 本机只有 200m-ft 时，两个 TIPO 选单都默认用它，不再只推 1.1 GB 的 v2.1；已安装的已存选择保持不变。
- **``/api/tag/single`` honors OppaiOracle / 单张打标认 OppaiOracle**: ``tagger_model=oppai-oracle-v1.1`` uses the dedicated ONNX loader instead of WD14's HuggingFace Hub path (which returned 503).
  - 单张打标选 OppaiOracle 时走专用后端，不再误走 WD14 去 HuggingFace 然后 503。
- **Prepare restart is not Ready / 需要重启时不再显示已就绪**: after Prepare installs packages that this process cannot load, the model card says Restart required instead of Ready.
  - Prepare 装了本进程还加载不了的包时，卡片显示「需要重启」，不再标成已就绪。
- **Prepare keeps newer transformers / Prepare 不再降级 transformers**: the release lock is a floor. An older install is still raised to the lock (torch 2.10 to the 2.13.0 security lock), but a newer compatible one such as transformers 5.7.x is left in place, so ToriiGate is not broken by a downgrade.
  - 发布锁定版本是下限：较旧的安装仍会升到锁定版本（torch 2.10 升到 2.13.0 安全版本），较新的兼容版本（如 transformers 5.7.x）不会被降级。
- **Duplicate scan names missing embeddings / 查重不再把 0 组当成全库结论**: when CLIP coverage is incomplete, the toast and summary say how many images were actually compared instead of “finished, 0 groups”.
  - 没有向量或只扫到一部分时，会写明已索引张数，不再只报「完成、0 组」。
- **Duplicates panel unlocks at 12/12 / 12/12 不再卡在索引中**: a finished embed snapshot no longer keeps the panel on “embeddings still running”.
  - 进度已是 12/12 时，不再假装还在跑 embeddings。
- **CL Tagger v2 gated 401 is not a raw Hub dump / CL Tagger v2 的 401 不再原文甩出**: a Hugging Face 401/403 becomes the existing token/terms guidance instead of the Hub HTML or JSON body.
  - Hugging Face 401/403 会改成「接受条款 + 配置 token」的说明，不再把 Hub 原文堆到界面上。
- **Dataset project 400/409 copy / 项目契约错误会显示**: create, delete, and export show the API ``code`` / ``message`` (name conflict, invalid source, not found) instead of the fetch wrapper or raw JSON.
  - 建立、删除、导出失败会显示对应说明，不再把 HTTP 包装字串或 JSON 原文丢到 toast / 结果框。
- **Export preview waits for caption versions / 导出预览不再闪「未加载」**: while annotation heads are loading, preview stays on “Refreshing preview...” and retries when history is ready.
  - 打开项目时预览会等版本历史，不再先闪「Saved caption versions are not loaded」。
- **Gallery send to Reader / Reverse / Privacy / 图库可送到读图、反推、隐私处理**: the More menu and context menu hand selected images to those tools, matching Censor and Dataset Maker. Privacy Tools receives every selected image.
  - 选中图片后可送到读图、反推提示词、隐私处理，不必再只靠拖放；隐私处理会收到全部选中的图片。
- **README lists all 9 local taggers / README 写全 9 个本地打标**: the feature list, runtime tables, and credits name OppaiOracle and CL Tagger v2, matching the catalog count.
  - 功能列表与致谢不再只写 WD14 / Camie / PixAI，和「9 个本地打标」对得上。
- **Update check hides GitHub 403 / 更新检查不再显示 GitHub 403 原文**: a GitHub 401/403 on the update check shows a short “GitHub temporarily refused” message instead of the raw HTTP error, and a GitHub error object is no longer read as a release.
  - 检查更新遇到 GitHub 401/403 时显示简短说明，不再显示 HTTP 错误原文；GitHub 的错误物件也不会被当成版本资讯。

## [3.5.0-beta.6] - 2026-08-25

ComfyUI / WebUI / WebP embedded prompts recover more reliably (UI workflow, Get/Set, Flux t5xxl, EXIF `Workflow:`, UTF-16, NovelAI stealth WebP). Existing library rows need a re-scan to refresh stored prompt fields.

ComfyUI、WebUI、WebP 图里嵌的 prompt 现在读得到（UI workflow、Get/Set、Flux t5xxl、EXIF Workflow:、UTF-16、NovelAI stealth WebP）。旧图库要重扫才会更新已存栏位。

### Fixed / 修复
- **ComfyUI UI workflow and hybrid geninfo / ComfyUI UI workflow 与 hybrid 参数**: parse UI `workflow` when the API `prompt` chunk is missing or is only an upscale subgraph; keep `generator=comfyui` when a graph is present; use a full A1111 `parameters` trailer as executed text or a Reader edit, without letting a truncated decoy replace a fuller encoder prompt.
  - 没有 API `prompt`、或只有放大 subgraph 时，从 UI `workflow` 取字。有 ComfyUI graph 时 generator 保持 comfyui。完整 `Steps`/`Sampler` trailer 当 executed text 或 Reader 编辑；截断 decoy 不会盖掉更完整的 encoder prompt。
- **Off-PNG carriers / 非 PNG 载体**: promote EXIF/WebP `Workflow:` / `Prompt:` prefixes (including NUL-separated fragments) and repair UTF-16 UserComment into the same parse path.
  - EXIF/WebP 的 `Workflow:` / `Prompt:`（含 NUL 分段）与 UTF-16 UserComment 提升到同一条解析路径。
- **InvokeAI not stolen as ComfyUI / InvokeAI 不再被当成 ComfyUI**: `invokeai_graph` uses a nodes object; it is no longer promoted as a ComfyUI UI workflow.
  - `invokeai_graph` 的 nodes 是 object，不再被提升成 ComfyUI UI workflow。
- **Natural-language and Flux encoder keys / 自然语言与 Flux 编码器字段**: graph position wins over format scoring for `t5xxl` / `text_g` / `text_l` / `populated_text`; harvest still accepts NL sentences without commas and rejects bus titles, paths, and sampler names.
  - `t5xxl` / `text_g` / `text_l` / `populated_text` 以图位置为准，不靠格式打分。harvest 接受无逗号自然语言，拒绝总线标题、路径、sampler 名。
- **NovelAI Diffusion V5 character prompts / NovelAI Diffusion V5 角色提示词**: V5 still stores PNG Comment / WebP EXIF in the V4 shape (`v4_prompt`, `params_version` 4). The parser now reads top-level `characterPrompts` and `caption.char_captions` (up to 22 slots) and recognizes `nai-diffusion-5-*` Source names.
  - V5 仍用 V4 的 Comment/`v4_prompt`。现在会读 `characterPrompts` 与 `char_captions`（最多 22 个），并识别 `nai-diffusion-5-*`。
- **NovelAI / A1111 stealth WebP / NovelAI 与 A1111 的 WebP stealth**: lossless RGBA/RGB WebP now uses the same signed LSB decoder as PNG (`stealth_pngcomp` / `stealth_pnginfo` / RGB variants). Pixiv-saved NovelAI WebP with no EXIF is readable. Default scan re-parses existing rows (`PARSED_METADATA_VERSION` 10).
  - 无损 WebP 的 alpha/RGB LSB stealth 与 PNG 同一套解码。没有 EXIF 的 NovelAI WebP（常见于 Pixiv 转档）现在读得到。默认扫描会重解析已索引列。
- **ComfyUI settings-only parameters / 只有 Model hash 的 ComfyUI PNG**: a `parameters` chunk that is only `Clip skip` / `Model hash` / `Version: ComfyUI` no longer invents a prompt; the checkpoint is recovered for filters.
  - 只有设定行、没有正向 prompt 的 ComfyUI PNG 不会把 `Clip skip` 当 prompt，但会记下 checkpoint 供筛选。
- **Gallery uses scanned metadata / 扫完图库就能用新 metadata**: after Scan, gallery search, prompt filters, Auto-Separate selection, and the image detail modal use stored compact `_parsed` (including NovelAI character slots). Slot text is indexed; it is not written into the base `prompt` column.
  - 扫描后，搜索 / prompt 筛选 / 自动分类选中集 / 详情弹窗都用已存 `_parsed`（含 NovelAI 角色槽）。角色槽会进检索，不会改写正向 `prompt` 栏。
- **Reader character slots / Reader 角色槽**: NovelAI V4/V5 character prompts now show in Image Reader as cards, matching the gallery preview.
  - NovelAI 角色提示词在 Reader 里也以卡片显示，和图库预览一致。
- **Dataset review keys / Dataset 审阅快捷键**: on the Dataset Maker workbench, `X` drops the current image from the set without a confirm dialog, and `Z` undoes the last drop. `A`/`D` still step. Tag pills keep category colors.
  - 工作台用 `X` 剔除当前图（不弹确认），`Z` 撤销；`A`/`D` 仍翻图。标签颜色分类不变。
- **Lucida auto-mask batch / Lucida 批量遮罩**: Dataset Maker can generate and save Lucida/rembg masks for the whole set (`POST /api/masks/auto-batch`). Existing masks are skipped so the job is resumable.
  - Dataset Maker 可对整批图生成并保存 Lucida/rembg 遮罩；已有遮罩会跳过，可中途再跑。

## [3.5.0-beta.5] - 2026-08-25

Most optional package installs continue downloading model weights in the same click. A restart is required only when a loaded module was replaced, a Windows DLL is locked, or import works only in a clean process — and then Model Center offers Restart now and continue. TIPO ships v2.1 with a public CPU wheel; Gallery chrome stops jumping.

多数套件安装后可立刻继续下载模型；只有覆盖已加载模块、DLL 被锁、或干净进程才能 import 时才要重开，并提供「立即重启并继续」。TIPO 升到 v2.1 且走官方 CPU wheel；图库顶栏不再乱跑。

### Added / 新增
- **Bundled MIT Chinese/Japanese tag aliases + character catalog / 内置 MIT 中日文标签别名与角色目录**: tag autocomplete now resolves CJK queries out of the box (长发 → `long_hair`, 初音未来-style aliases → the canonical character tag) using [StoryAura/Danbooru-Dataset-csv](https://huggingface.co/datasets/StoryAura/Danbooru-Dataset-csv) (MIT). Tag details show series/copyright and parent tags; export implication-dedup uses the catalog's parent_tag graph on top of the curated core table; Dataset Maker can color popular character tags before any WD14 model is downloaded. A personal `data/danbooru_zh.csv` still overrides the bundled table.
  - 标签补全开箱即可用中日文别名（输入「长发」会提示 `long_hair`）。标签资料显示作品 copyright 与父标签；导出蕴含去重叠上 StoryAura 的 parent_tag 图；即使尚未下载 WD14，热门角色标签也能正确着色。`data/danbooru_zh.csv` 仍可覆盖内置表。
- **Accepting a character tag also inserts its series / 接受角色标签时一并写入作品**: choosing `hatsune_miku` from autocomplete (comma-separated tag boxes, not Prompt Lab insert mode) also writes `vocaloid` when that copyright is known and not already in the field. The dropdown shows the series before you accept.
  - 在逗号分隔的标签框里选中 `hatsune_miku` 时，若词表知道作品且栏里还没有，会一并写入 `vocaloid`。下拉里会先看到作品名。Prompt Lab 插入模式只补全当前词，不会加逗号。

### Changed / 变更
- **Prepare no longer restarts after every pip install / 安装后不再每次都要重开**: optional packages that import in this process continue to model-weight download in the same click. A restart is required only when a loaded module was replaced, Windows locked a DLL, or import works only in a clean interpreter. When that happens, Model Center offers Restart now and continue; remaining downloads resume after relaunch.
  - 能在当前进程 import 的套件会立刻继续下载模型权重。只有覆盖了已加载模块、Windows DLL 被锁、或只有干净进程能 import 时才要重开。这时模型中心提供「立即重启并继续」，剩下的下载会在重开后自动接上。
- **TIPO v2.1 plus a lighter 200M-ft choice / TIPO 升级 v2.1，并保留轻量 200M-ft**: Reverse Prompt and Dataset Maker let you pick `v2.1` (TIPO-v2.1-1B-A200M Q8_0, ~1.1 GB, default) or `200M-ft` (~210 MB). Both run on CPU; no dedicated GPU. v2.1 and the older v2 1B checkpoint are the same RAM class (~1–2 GB), so v2 is not offered separately. First use of a missing variant asks before downloading, and Danbooru rating words are mapped for v2.1 (`general` → `safe`).
  - 反推和数据集可在 v2.1（默认，约 1.1 GB）与较轻的 200M-ft（约 210 MB）之间选择，都走 CPU，不必独显。v2.1 与旧 v2 1B 内存需求相同，所以不再单独提供 v2。缺权重时会先确认再下载；v2.1 会把 Danbooru 分级词映射到它的词表。
- **TIPO runtime installs a prebuilt CPU wheel / TIPO 运行时改装官方预编译 CPU wheel**: Model Center Prepare is the public-install path. It installs `llama-cpp-python` from the first-party extra-index (`whl/cpu`) with `--only-binary` (py3-none wheels: Windows portable 3.12 and Linux portable 3.13), then `tipo-kgen`. It will not compile from the PyPI sdist, and the card no longer tells users to pip into a backend they do not own. Covered hosts: Windows x86_64, Linux x86_64, Linux aarch64, macOS Apple Silicon. Other hosts fail closed.
  - 模型中心「准备」是公开发布的安装路径：先装官方 CPU wheel（禁止源码编译；`py3-none` 覆盖 Windows 便携 3.12 与 Linux 便携 3.13），再装 tipo-kgen。缺依赖文案改为点「准备」，不再叫用户自己 pip。支持 Windows x86_64、Linux x86_64 / aarch64、macOS Apple Silicon；其他平台直接拒绝而不是现场编译。
- **Desktop chrome is a gallery workbench / 顶栏按图库工作台收**：Import and AI Tag stay on Gallery only. Reverse Prompt, Prompt Helper, and Style Finder default into More (catalog and entry tiles still reach them). Prompt Lab / Style Finder no longer open a Start-here lecture; Help unhides it. Hard refresh moved to Settings. Update buttons use the SVG sprite.
  - 「导入 / AI 打标」只留在图库。反推、提示词助手、画风识别默认进「更多」。进阶房间不再一进门上课。强制刷新进设置。

### Fixed / 修复
- **Nav status chips stay icon-sized / 顶栏状态不再撑开按钮**: the AI-busy and color-analysis chips no longer expand to a 220px label that shoves Import/Tag every 1.5s. Elapsed time and percent sit on the icon; the full sentence stays in the tooltip. Filter Apply and Scan Cancel keep a reserved width so “Apply · ~1,234 images” / “Stopping...” do not resize the footer.
  - AI 忙碌与色彩分析芯片不再拉成 220px 把「导入/打标」挤走。耗时和百分比叠在图标上，完整句子放 tooltip。筛选「应用」和扫描「取消」预留宽度，文案变长不会改按钮尺寸。
- **Gallery chrome no longer jumps while you use it / 图库工具条不再边用边跳**: generator tab counts stay visible on every pill (instead of appearing only on the selected one). Scan/metadata status sits under the toolbar, not between the buttons. Sort stays a fixed width. Buttons no longer shrink on press, and hover on Grid/Large/Waterfall no longer looks like the selected view.
  - 生成器分页的数字一直显示，不再只在选中时冒出来把 pill 撑宽。扫描/读元数据状态改到工具条下方，不再插在按钮中间。排序下拉固定宽度。按钮按下不再缩小；网格/大图/瀑布的 hover 不再长得像已选中。
- **Mode switches keep their size when selected / 模式开关选中不再跳位**: segmented controls no longer bold or lift the chosen option. Manual Sort Slot / Showdown / Cull, Auto-Separate vs Manual Sort, Original / Censored, caption-type (booru / both / nl), Sync zoom, and radio segmented pills keep the same font-weight and position; only color and fill change.
  - 分段开关不再靠加粗或上移表示选中。手动排序三模式、自动分类/手动、原图/打码、caption 类型、同步放大、以及单选分段条，选中只改颜色与底，不再把旁边的按钮挤走。
- **Gallery gives vertical space back to images / 图库把垂直空间还给图**：the missing-files banner is one compact row; the All/None filter summary starts collapsed so Folders is first; Clear library sits in the sidebar footer instead of the thumbnail toolbar. Nav chrome is 56px.
  - 缺档横幅收成一行；筛选摘要默认折叠，文件夹树在前；「清空图库」放到侧栏底部，不再跟缩图列抢。顶栏高度 56px。
- **Censor workspace matches Graphite / 打码工作台去玻璃**：pill toolbars, glow, and hover-lift are gone; panels use the same 4–6px hairlines as Gallery.
  - 去掉胶囊工具条、光晕和 hover 上移，侧栏和画布跟图库同一套石墨发丝线。
- **Folder browser no longer punches a blue-glass hole / 文件夹浏览不再漏出蓝玻璃**：the post-tokens inline palette (orange + cyan blur) moved into Graphite tokens.
  - 写在 tokens.css 之后的 inline 橙/青玻璃已收回 Graphite token。
- **Entry cover-mode buttons stay put / 入口页封面模式按钮不再乱跑**: the status caption, mode switch, and local-run note are separate grid slots. Switching Off / Single / Slideshow / Film no longer shoves the buttons sideways when the caption changes length.
  - 状态文案、模式开关、本地说明分成固定格子。切换无 / 单张 / 轮播 / 胶卷时，文案变长不会把按钮挤走。
- **Product claims match the shipped app / 对外说法对齐现货**: artist identification is no longer labelled experimental or backed by a hardcoded sample list; a failed Kaloscope load is retryable instead of locking a placeholder. README / Why Choose Us stop claiming to be the only AI-art manager, stop marking Allusion as having no SD metadata, and cite Eagle and Billfish. First use of a feature downloads that model with a progress overlay (about 1 GB asks first) instead of a frozen or permanently disabled button. Agent docs drop glassmorphism and the wrong database path.
  - 画师识别不再标成实验功能、也不再靠一份写死的样本名单；Kaloscope 加载失败可以重试，不会锁成 placeholder。README / 为什么选我们 不再自称「唯一」，不再把 Allusion 写成没有 SD 元数据，并点名 Eagle 与 Billfish。第一次用某个功能会下载对应模型并显示进度（约 1 GB 先确认），按钮不再永久禁用。代理文档去掉 glassmorphism 与错误的数据库路径。

## [3.5.0-beta.4] - 2026-08-04

Beta 4 introduces durable, isolated multi-library workspaces and restores the Gallery comfort features that previously looked present but silently did nothing. Long-distance virtual scrolling now stays aligned across all desktop Gallery modes and UI scales, while NovelAI V4/V4.5 WebP files retain their positive and negative prompts without weakening corrupt-EXIF validation. Similarity setup, Auto-Separate destinations, and VLM concurrency guidance are also clearer.

Beta 4 新增持久且严格隔离的多图库工作区，并修复此前看似存在却静默失效的图库续看与每日进度功能。长距离虚拟滚动现可在所有桌面图库模式与 UI 缩放下保持对齐；NovelAI V4/V4.5 WebP 会保留正向和负向提示词，同时不放宽损坏 EXIF 的拒绝规则。相似度准备、自动分类目标目录与 VLM 并发建议也更加清晰。

## [3.5.0-beta.3] - 2026-08-01

Beta 3 restores startup for legacy Windows portable installations that received Beta 2 through the in-app updater. The app patch is again parseable by the bundled Python 3.11 runtime, release tests now enforce that compatibility across every shipped Python source, and isolated Playwright transform caches remove an intermittent CI collection race.

Beta 3 修复旧版 Windows portable 通过应用内更新安装 Beta 2 后无法启动的问题。应用补丁重新兼容内置 Python 3.11，发布测试会检查补丁内每个 Python 源文件的语法兼容性；Playwright 分片也使用独立转换缓存，消除间歇性的 CI 测试收集竞态。

## [3.5.0-beta.2] - 2026-07-31

Beta 2 closes two high-impact correctness and desktop UX defects found after the first public beta. Signed Stealth PNG Info carriers are now decoded across alpha/RGB and compressed/uncompressed variants, existing incomplete PNG records are re-parsed after the parser revision bump, and Queue Solitaire keeps the user's scroll position across drag, selection, sorting, collapsing, and other same-session re-renders. The release pipeline is also stabilized across Windows, macOS, Linux, and both Linux portable architectures.

Beta 2 修复首个公开测试版之后发现的两个高影响正确性与桌面体验问题：元数据解析器现可读取 alpha/RGB、压缩/未压缩的签名 Stealth PNG Info 载体，并通过解析器修订号自动重解析旧的 PNG 不完整记录；队列接龙在拖拽、选择、排序、折叠及其他同会话重渲染后保持用户当前滚动位置。发布流水线同时已在 Windows、macOS、Linux 与两种 Linux portable 架构上稳定通过。

## [3.5.0-beta] - 2026-07-19

v3.5.0 stable 落地 v4.0「清爽极光」重设计：新增任务入口页与可定制导航，图库/排序/打码/打标四大工作流同步升级，并重做 LoRA/Dataset 导出、完整搜索语法、查重清理、颜色搜索和大图库后台任务。beta 到 stable 的收口补齐 Krea 2 自然语言优先 Smart Tag、Qwen3-VL Instruct 推荐路径、AI/Mass Tag 生命周期竞态、扫描与元数据边界、打码输出完整性、模型运行时诊断，以及 Model Manager 等高风险模块拆分与桌面回归覆盖。

v3.5.0 stable ships the v4.0 "Fresh Aurora" redesign with a mission entry page and customizable navigation, coordinated Gallery / Sort / Censor / Tagging upgrades, rebuilt LoRA/Dataset export, a complete search language, Duplicate Cleanup, color search, and durable large-library jobs. Beta-to-stable closure adds Krea 2 natural-language-first Smart Tag guidance, an explicit Qwen3-VL Instruct recommendation, AI/Mass Tag lifecycle race fixes, scan and metadata edge-case hardening, censor output integrity, model-runtime diagnostics, and desktop regression coverage around the final high-risk module splits.

### Changed / 变更 (function entrances rework, owner feedback 2026-07-07)
- **Mission-scoped smart nav bar / 任务智能导航栏**: clicking a mission tile on the entry page now scopes the top bar to only that pipeline's tabs, in order and with step numbers (LoRA → ①Library ②Dataset; Pixiv → ①Library ②Censor; Organize → ①Library ②Sort), plus a mission chip whose ✕ restores your full bar. The choice persists across restarts.
  - 在入口页点任务磁贴后，顶栏只显示该任务需要的页面（带 ①② 步骤编号），配一个任务 chip，点 ✕ 恢复完整标签栏。选择跨重启记住。
- **Customizable tab bar / 自定义标签栏**: a new checklist under the More menu decides which views stay in the top bar; everything tucked stays reachable through More-menu mirrors. Dataset leaves the default bar (reached via the LoRA mission, its mirror, or the catalog), and 成套发布 leaves the More menu (the Pixiv mission, the gallery publish button, and the catalog are its entrances).
  - 「更多」菜单新增「自定义标签栏」勾选清单；被收起的页面都能从「更多」的镜像入口到达。数据集移出默认顶栏（走 LoRA 任务/镜像/功能清单），成套发布移出「更多」（走 Pixiv 任务/图库发布按钮/功能清单）。
- **Function catalog / 所有功能清单**: 自由模式 and 全部工具 were the same thing — the survivor is a catalog modal listing every feature with a one-line usage, grouped into core views / pipelines / tools; each row jumps straight there. 隐私处理 (buried inside the Reader's tool tabs) also gets its own entry tile.
  - 自由模式与全部工具重复——合并为「所有功能」清单弹窗：核心页面/成套流程/工具三组，每行一句用途、点击直达。藏在读图页里的「隐私处理」同时升级为入口页磁贴。
- **Entry tile hierarchy / 入口磁贴层级**: the Library is the app's home and gets the biggest full-width tile; the Model Center moves to the bottom row (its wd14-missing badge still glows) and now deep-links to the AI Models tab instead of landing on Settings. Language switch + update check join the entry page's corner.
  - 图片库升级为最大的通栏磁贴；模型中心移到底排（缺核心模型时徽章依旧高亮），点开直达「AI 模型」页签而不再落在设置页。语言切换和检查更新加入入口页右上角。

### Changed / 变更 (entry page facelift, owner feedback 2026-07-06)
- **Cover art now shows the whole image / 门面图完整显示**: the entry cover switched from a hard crop (only a slice of the artwork visible) to a two-layer fit — the full image letterboxed in the left canvas over a blurred full-bleed echo of itself, so nothing is cut off and the page still feels covered edge to edge.
  - 入口页门面从硬裁切（只能看到画的一角）改为双层贴合：完整原图以适应模式放在左侧画布，底下垫一层它自己的全屏模糊回声——画面一点不切，页面依旧铺满。
- **Cover display-mode switch (off / single / slideshow / film) / 门面展示模式四挡开关**: the one-way 不想展示 link becomes a four-state switch — 无 (blank), 单张 (one image, 换一张 to swap manually), 轮播 (auto-rotating slideshow), 胶卷 (four oblique sprocket-framed film strips rolling your works across the canvas, alternating directions, reduced-motion aware). The choice persists and stays in sync with the settings toggle. A new `GET /api/entry/hero-pool` feeds the rotating modes: ★5 works first, then newest — so a fresh unrated library still gets a living wall, and single mode falls back to latest works instead of a blank half-canvas.
  - 原来只有单向的「不想展示」，现在是四挡开关：无 / 单张（手动换一张）/ 轮播（自动换）/ 胶卷（四条斜向胶卷框滚动播放你的作品，双向交错，尊重系统减弱动效设置）。选择会记住并与设置里的开关保持同步。新增 `GET /api/entry/hero-pool` 供轮播/胶卷取图：★5 优先、其余按最新排序——没打过分的新库也有滚动墙，单张模式也会回退到最新作品而不是留一片黑。
- **Model Center is now a first-class tile / 模型中心升级为一级入口**: new users start by downloading models, so the Tools group leads with a full-width 模型中心 tile showing live ready/total counts; while the core WD14 tagger is missing it glows blue with a 从这里开始 badge. Same model manager the gear icon opens.
  - 新用户的第一步是下载模型——工具区第一排新增通栏「模型中心」磁贴，实时显示就绪/总数；核心打标模型（WD14）未装时高亮蓝框并挂「从这里开始」徽章。打开的就是右上角齿轮同一个模型管理器。
- **Right column tightened / 右侧栏收紧**: the mission/tools column is vertically centered with tighter row gaps instead of top-hugging with a dead lower half.
  - 任务/工具栏改为垂直居中、行距收紧，不再顶着上沿留一大片下方空白。

### Fixed / 修复 (Aurora color audit, 2026-07-07)
- **Sort-view WASD "right" color restored to amber / 排序视图 WASD 右键颜色恢复琥珀色**: the four direction colors are green/blue/red/amber, but the right key and right folder slot were written as `var(--accent-primary)` back when that token was orange — the Aurora palette remap silently turned them blue, colliding with the left key. Pinned to the intended amber. Same class of remap casualty fixed in the Prompt Lab diff view (the "only B" chip's background had turned blue, same as "only A"; now amber to match its text).
  - 四个方向色本是 绿/蓝/红/琥珀，但右键与右侧文件夹当年写的是 `var(--accent-primary)`（当时它是橙色）——极光配色重映射后悄悄变成了蓝色，和左键撞色。已钉回琥珀色。Prompt Lab 对比视图的「仅 B」标签底色是同类事故（曾和「仅 A」一样变蓝），也已修复。
- **Long-tail color drift swept to Aurora tokens / 长尾漂移色收敛到极光 token**: header info chips, VLM status chips, cull keep/reject/skip flashes, the Reader's LoRA chips (now purple = AI/model domain), and a never-defined `--accent` variable whose off-palette fallback was actually rendering — all now use the semantic tokens. Data-viz palettes (direction keys, danbooru category dots, Queue Solitaire section colors, generator badges) are documented as exemptions in `docs/DESIGN.md` §color-exemptions.
  - 顶栏信息角标、VLM 状态条、快速筛选的保留/淘汰/跳过闪光、读图页的 LoRA 标签（改为紫色=AI/模型域）、以及一个从未定义导致回退色实际生效的 `--accent` 变量——全部收敛到语义 token。数据可视化配色（方向键、danbooru 分类圆点、接龙分区色、生成器徽章）已在 `docs/DESIGN.md` §color-exemptions 登记为豁免。

### Fixed / 修复 (tagger quality round)
- **Camie Tagger v2 read the wrong ONNX output head — now fixed and pinned by tests**: the camie-v2 export has three outputs (`initial_predictions`, `refined_predictions`, `selected_candidates`); without an `output_index` the runtime silently read index 0, a coarse intermediate head. Real-image A/B: the shipped head missed every character (0/4 known characters), missed halo/horns/guitar, emitted `open_mouth`+`closed_mouth` together, and rated an explicit image `sensitive`; the refined head scores `kayoko_(blue_archive)` 0.99 / `1girl` 1.00 / `halo` 0.88. After the one-line fix (`output_index: 1`) a full 29-image re-run restored camie to WD-family quality (ground-truth recall 35/52 → 48/52, characters 4/4). The official model metadata confirms the app's ImageNet preprocessing was always correct — the damage was purely the output head.
  - Camie Tagger v2 此前静默读取了错误的 ONNX 输出头（index 0 的粗预测中间头），导致角色全部认不出（4 个已知角色 0 命中）、halo/horns/吉他全漏、`张嘴`+`闭嘴`同时出现、explicit 图被评成 sensitive。修复为 `output_index: 1`（refined 头）后,29 张真实图片复测恢复到 WD 系列同级水平（真值命中 35/52 → 48/52,角色 4/4）,并加入行为级回归测试（mock 按真实三头结构、粗头故意放垃圾,一旦回退立刻红灯）。官方模型元数据证实 App 的 ImageNet 预处理一直是对的——问题全在输出头。

### Fixed / 修复 (tagger audit fix-all batch)
- **ToriiGate is a captioner, not a tagger / ToriiGate 定位为字幕模型，不再当打标器 (owner decision)**: measured as a gallery tagger it emitted 5-7 loose non-danbooru tags per image with invented details, so tag mode is now disabled everywhere — `/api/tag` rejects it with a clear 400 pointing at Smart Tag's natural-language mode, the gallery model dropdown hides it, and the Smart Tag consensus slots refuse it (config-driven, so any future captioner-only model is blocked automatically). It stays in the catalog for Smart Tag captions and model downloads. Its caption grounding also switches to the official model-card format (`# Booru tags for the image\n[tags]` ahead of the query) instead of improvised phrasing the model was never trained on.
  - 实测把 ToriiGate 当图库打标器用时，每张只吐 5-7 个松散的非 danbooru 词还会编造细节——因此打标模式全面关闭：`/api/tag` 会返回明确的 400 并指引改用智能打标的自然语言模式，图库模型下拉隐藏它，Smart Tag 共识槽位也拒绝它（按配置驱动，未来任何 captioner-only 模型都会自动被拦）。它仍保留在目录中供智能打标字幕与模型下载使用。字幕的标签引导词也改为官方模型卡格式（`# Booru tags for the image\n[tags]` 放在问题之前），不再用模型没训练过的自创措辞。
- **Tag provenance: re-tagging never destroys your manual tags / 标签来源追踪：重新打标不再毁掉手动标签**: every tag row now records `source` (tagger / vlm / manual / trigger) and `category` (general / character / copyright / artist / rating / meta) via migration 024. Pipeline re-tags replace only their own rows — tags you added by hand survive, and when a re-tag emits a tag you already added manually, your row wins. Tag import marks rows `manual`; VLM tag merges keep existing provenance and mark additions `vlm`.
  - 每条标签现在记录来源（tagger / vlm / manual / trigger）与类别（general / character / copyright / artist / rating / meta）（migration 024）。管线重新打标只替换自己写的行——你手动加的标签会保留；重打标出现你已手动添加的同名标签时，以你的为准。标签导入的行记为 manual；VLM 标签合并保留原有来源、新增行记为 vlm。
- **VLM tagging hardened: vocabulary gate + reasoning strip / VLM 打标加固：词表闸门 + 思维链剥离**: VLM-generated tags now pass a danbooru-vocabulary gate before persisting — hallucinated non-vocabulary tags and rating words are dropped (with a count surfaced) instead of becoming permanent library tags; kaomoji vocabulary passes. `<think>…</think>` reasoning blocks (DeepSeek-R1 / QwQ-style models) are stripped from output before parsing, sibling `reasoning_content` fields are ignored, and `finish_reason=length` truncation is flagged with a warning. The tags-format prompt no longer asks the model for rating words.
  - VLM 生成的标签落库前先过 danbooru 词表闸门——幻觉出的非词表标签与分级词会被丢弃（并统计数量），不再变成永久库标签；颜文字词表可通过。`<think>…</think>` 思维链（DeepSeek-R1 / QwQ 系模型）在解析前剥离，`reasoning_content` 字段直接忽略，`finish_reason=length` 截断会记警告。tags 格式的提示词也不再要求模型输出分级词。
- **Kaomoji tags survive intact / 颜文字标签完整保留 (P1-4)**: `^_^`, `0_0`, `@_@`, `:3`, `^^^` and friends are real WD14 expression vocabulary, but the pipeline used to delete them as "symbolic noise" and every underscore formatter corrupted the survivors (`^_^` → `^ ^`). A shared curated set + shape heuristic now exempts emoticons from noise-stripping and underscore→space conversion across the export engine, Smart Tag captions, and the LoRA sidecar path; prompt-syntax junk (`::`, `--`, `//`) is still stripped.
  - `^_^`、`0_0`、`@_@`、`:3`、`^^^` 等都是真实的 WD14 表情词表，但管线此前把它们当「符号噪声」删除，各处下划线格式化还会把幸存者写坏（`^_^` → `^ ^`）。现在共享的白名单 + 形状启发式让颜文字在导出引擎、智能打标字幕、LoRA sidecar 全路径豁免噪声清洗与下划线转空格；提示词语法垃圾（`::`、`--`、`//`）照常清除。
- **Diffusion-pipe split export / diffusion-pipe 双文件导出 (P0-3)**: batch export gains an "NL twin" option — tags land in `image.txt` and the natural-language caption in `image_nl.txt` (suffix configurable), single-line with the trigger injected, sharing the same stem so trainer pairing always holds. Under the `unique` policy a clash on the twin fails that row atomically (never a tag file without its NL half). Response reports `nl_sidecars_written`; the export modal gains the checkbox.
  - 批量导出新增「NL 副档」选项——标签写进 `image.txt`，自然语言字幕写进 `image_nl.txt`（后缀可配置），单行且自动注入触发词，与主档同名词干保证训练器配对。`unique` 策略下副档撞名时该行原子性报错——绝不会只写出标签一半。响应带 `nl_sidecars_written` 计数；导出弹窗新增勾选框。
- **Export preview can no longer lie / 导出预览不再骗人 (P1-7)**: the caption-editor preview used to approximate non-template content modes with a synthesized template, so the preview could disagree with the exported file. It now renders through `build_sidecar_content` — the exact engine the export writes with (`content_mode` on `/api/tags/export-preview`). The Booru/NL/Both compose rule also whitespace-flattens the NL sentence on both backend and frontend (kohya reads line 1 only), and sidecar files are always written with LF newlines on Windows.
  - Caption 编辑器预览此前用合成模板「近似」非模板内容模式，预览可能与实际导出文件不一致。现在预览直接走 `build_sidecar_content`——与导出写盘完全同一引擎（`/api/tags/export-preview` 新增 `content_mode`）。Booru/NL/两者的合成规则前后端同步把 NL 句子压平成单行（kohya 只读第一行），Windows 上 sidecar 一律以 LF 换行写出。
- **Sidecar name clashes are reported, not papered over / sidecar 撞名如实报告，不再悄悄改名 (P1-6)**: under the default `unique` policy a name collision used to rename the caption to `{stem}_1.txt` — a file that pairs with no image, silently corrupting the training set. Collisions now fail that image with a message naming the sidecar and its owner (`beside_image` mode treats a caption already sitting next to the image as "already exported" and skips). `overwrite`/`skip` behave exactly as before.
  - 默认 `unique` 策略下撞名此前会把标注改名成 `{stem}_1.txt`——一个不与任何图片配对的文件，训练集被悄悄污染。现在撞名会让该图报错，消息指明被占用的文件名与占用者（`beside_image` 模式下图片旁已有标注视为「已导出」而跳过）。`overwrite`/`skip` 行为不变。
- **Tagger preprocessing parity + Anima category sections / 打标预处理对齐官方 + Anima 分类段落 (P2-13a, P3-11, P3-14)**: transparent PNGs are now composited onto white before tagging (bare RGB conversion turned transparency into a black background) and the letterbox resample matches SmilingWolf's official BICUBIC. The Anima presets follow the official model-card order with real category sections — `{quality}, {safety}, {count}, {trigger}, {characters}, {copyright}, {artists:@}, {general}. {nl_caption}` — driven by the recorded tag categories (heuristic fallback for legacy rows); `{count}` accepts `6+girls`; the tags-only preset's quality default is fixed; and a fused-caption fallback no longer echoes the whole tag list into the sentence. Model cards in the tagger UI now state the measured verdicts (eva02 best, pixai high-recall-but-hallucinates → consensus recommended, oppai ratings run loose).
  - 透明 PNG 现在先合成到白底再打标（裸 RGB 转换会把透明区变成黑背景），letterbox 缩放对齐 SmilingWolf 官方的 BICUBIC。Anima 预设按官方模型卡顺序输出真实分类段落——`{quality}, {safety}, {count}, {trigger}, {characters}, {copyright}, {artists:@}, {general}. {nl_caption}`——由已记录的标签类别驱动（旧数据回退启发式）；`{count}` 支持 `6+girls`；tags-only 预设的画质默认值修正；融合字幕回退不再把整串标签重复进句子。打标 UI 的模型卡现在写明实测结论（eva02 最准、pixai 召回高但有自信幻觉→建议共识模式、oppai 分级偏松一级）。
- **Caption editor consistency batch / Caption 编辑器一致性批次 (P3-15)**: find/replace now matches whole tags by default (`_`/space/case folded) with an opt-in substring mode — replacing `girl` no longer mangles `2girls`; the batch-export editor defaults NL-bearing images to Both exactly like the Dataset Maker (explicit choices still win) and the export payload matches the preview; the fragile global fetch monkey-patch that injected caption fields is replaced by explicit payload plumbing.
  - 查找/替换默认整标签匹配（折叠 `_`/空格/大小写），子串模式改为可选——替换 `girl` 不再误伤 `2girls`；批量导出编辑器对带 NL 句子的图默认「两者」，与 Dataset Maker 一致（显式选择仍优先），导出内容与预览一致；此前注入字幕字段的全局 fetch 补丁替换为显式传参。

### Added / 新增
- **Training-purpose export filter / 训练目的导出过滤 (tagger audit P2-19)**: the batch-export modal's Advanced panel gains a purpose dropdown sharing Smart Tag's vocabulary — Style LoRA drops style/artist tags so the target style stays unnamed; Character LoRA drops detected character-name tags when a trigger word (or Class Token) carries the identity. Applied inside the real export engine so every content mode (including templates) inherits it, and the live preview shows exactly what will be written. Off by default — no silent tag removal.
  - 批量导出「高级选项」新增训练目的下拉，与智能打标共用同一词表——画风 LoRA 删除画风/画师标签（目标画风不被点名）；角色 LoRA 在有触发词（或 Class Token）承载身份时删除识别到的角色名标签。过滤发生在真正的导出引擎里，所有内容模式（含模板）统一生效，实时预览所见即所得。默认关闭——不做静默删标签。
- **Danbooru implication dedup on export / 导出时的 danbooru 蕴含去重 (tagger audit P2-18)**: an opt-in checkbox collapses redundant parent tags when a more specific child is present — `cat_ears` drops `animal_ears`, transitively (`school_swimsuit` drops both `one-piece_swimsuit` and `swimsuit`). Ships with a curated ~180-pair table; drop a `danbooru_implications.csv` into `data/` to extend it.
  - 新增可选勾选框：当更具体的子标签存在时折叠冗余的父标签——有 `cat_ears` 就删 `animal_ears`，且可传递（有 `school_swimsuit` 时 `one-piece_swimsuit` 和 `swimsuit` 一起删）。内置约 180 对精选蕴含表；把 `danbooru_implications.csv` 放进 `data/` 即可扩充。
- **Character-trait pruning checklist / 角色特征修剪清单 (tagger audit P1-17)**: a 🎯 button next to the export blacklist (both the batch-export modal and the Dataset Maker) asks the new `POST /api/tags/trait-candidates` endpoint for innate traits — hair / eyes / skin / body markers — shared across the selected images, ranked by frequency. You review the checklist and the picked tags append to the blacklist, so the trigger word absorbs the character's identity the way community character-LoRA practice expects. Never deletes anything silently.
  - 导出黑名单旁（批量导出弹窗和数据集制作页都有）新增 🎯 按钮，调用新的 `POST /api/tags/trait-candidates` 端点，找出选中图片共有的先天特征——发/眼/肤/体貌——按出现频率排列成清单。你勾选审核后加入黑名单，让触发词按社区角色 LoRA 惯例承载角色身份。绝不静默删除。
- **LoRA training-data correctness batch / LoRA 训练数据正确性批次 (tagger audit P0)**: exported captions now tell the truth. (1) *Per-image rating*: `{rating}`/`{safety}` template slots resolve from each image's actual tagger rating instead of a hardcoded `safe` — an explicit-rated image exports `explicit`, the Anima preset speaks the model card's vocabulary (`questionable`→`nsfw`), rating-marker tags are removed from `{tags:filtered}` when the template has a rating slot (no more `safe, …, explicit` in one caption), and unrated images honestly render nothing. (2) *Per-image quality*: the hardcoded `score_5` is gone from the Anima presets; `{quality}` now prefers the image's aesthetic-score bucket (masterpiece ≥7 … worst quality <3, empty in the normal band) and falls back to the preset default only when unscored. (3) *Single-line guarantee*: built-in presets flatten multi-paragraph NL captions and multi-line prompts into one line — kohya-style trainers read only the first line, so a 3-line caption silently trained on a third of its text; deliberate multi-line custom templates are untouched. (4) *Smart Tag persistence*: the trigger word is now written as a top-confidence tag row (character mode used to delete the character name AND keep the trigger only inside the caption string — a later tags-mode export had no subject token at all), and the tagger's rating verdict is persisted as a tag row like the plain pipeline does (it used to be silently dropped). (5) *Export health check*: every batch export returns a trainer-consumability report shown as a toast — unpaired caption filenames (`_1` collision renames), multi-line captions, missing trigger, conflicting rating tokens, empty captions.
  - 导出的训练标注现在句句属实。(1) *按图分级*：`{rating}`/`{safety}` 模板槽从每张图自己的打标分级解析，不再硬编码 `safe`——explicit 图导出 `explicit`，Anima 预设使用官方模型卡词汇（`questionable`→`nsfw`），模板带分级槽时分级标签会从 `{tags:filtered}` 中移除（同一行 caption 里不会再同时出现 `safe` 和 `explicit`），未评级的图诚实地不输出分级词。(2) *按图画质*：Anima 预设里硬编码的 `score_5` 已删除；`{quality}` 优先用图片的美学分档位（≥7 masterpiece … <3 worst quality，普通档为空），只有未评分时才回退到预设默认值。(3) *单行保证*：内置预设会把多段自然语言字幕和多行提示词压平成一行——kohya 系训练器只读第一行，三行的 caption 等于只用三分之一文本在训练；自定义多行模板不受影响。(4) *Smart Tag 落库*：触发词现在会写成置顶置信度的标签行（此前角色模式删掉角色名后触发词只存在于 caption 字符串里——之后用 tags 模式导出时整行没有任何主体词），打标器的分级结论也会像普通打标一样落库（此前被悄悄丢弃）。(5) *导出体检*：每次批量导出返回训练可用性报告并以提示条展示——标注文件名与图片不配对（`_1` 碰撞改名）、多行标注、缺少触发词、分级词互相矛盾、空标注。
- **Metadata "never lose a prompt" architecture / 元数据「永不失联」四层架构 (owner request)**: metadata parsing moves from case-by-case node fixes to a general system that makes misses rare, visible, and retroactively fixable. (1) *Generic prompt harvest*: when precise graph tracing fails, ALL text in the workflow is scored for prompt-likeness against the bundled 140k danbooru vocabulary (a string whose comma tokens are mostly booru tags IS a prompt, whatever custom node holds it) — no node knowledge needed, decoys like file paths / sampler names / model files are rejected, and natural-language prompts pass on comma structure alone. (2) *Raw retention + one-click repair*: when a scan still can't find a positive prompt, the image's original metadata chunks are stored gzipped in the DB (migration 023); Settings → Dataset Audit gains a "Re-parse Missing Prompts" button that replays stored envelopes — and, as fallback, the files themselves — through the current parser as a cancellable background job, so **every future parser upgrade repairs your whole library without re-scanning folders, even for files that were moved or deleted**. New endpoints: `GET /api/metadata/health`, `POST /api/metadata/reparse`, `GET /api/metadata/reparse-status`. (3) *Regression corpus*: real-world workflow shapes are frozen as fixtures (`backend/tests/fixtures/comfyui_workflows/`) with a one-command extractor (`scripts/extract_workflow_fixture.py`) — every future bug report becomes a permanent test. The detail modal now explains *why* when a prompt genuinely isn't in the file (runtime wildcards / stripped on export) instead of a bare "No prompt". Live-verified: a 657-image owner folder that previously parsed 0 prompts recovered **657/657** through the repair job in 53 seconds.
  - 元数据解析从「逐个节点修 bug」升级为通用体系，让漏解析变得罕见、可见、且可事后补救。(1) *通用文本收割*：精确图追踪失败时，对 workflow 里的**所有**文本按内置 14 万 danbooru 词表打「提示词相似度」分（逗号分词命中率过半的就是提示词，不管它在哪个自定义节点里）——无需认识节点，文件路径/采样器名/模型文件等诱饵会被排除，自然语言提示词靠逗号结构也能过关。(2) *原文留底 + 一键修复*：扫描仍找不到正向提示词时，把图片原始元数据块 gzip 存进数据库（migration 023）；设置 → 数据集体检新增「重新解析缺失提示词」按钮，把留底原文（以及还在的文件）用当前解析器重放，作为可取消的后台任务——**以后每次解析器升级，一键即可修复整个图库，无需重扫文件夹，文件被移动或删除也能修**。新端点：`GET /api/metadata/health`、`POST /api/metadata/reparse`、`GET /api/metadata/reparse-status`。(3) *回归语料库*：真实 workflow 形态冻结为 fixture（`backend/tests/fixtures/comfyui_workflows/`），配一条命令的提取工具（`scripts/extract_workflow_fixture.py`）——以后每个 bug 报告都变成永久回归测试。详情弹窗在提示词确实不在文件里时（运行时 wildcard / 导出被去除）会说明原因，不再只显示「无提示词」。实测：所有者一个曾经 0 解析的 657 张文件夹，修复任务 53 秒 **657/657** 全部找回。
- **Top-bar brand → entry page / 顶栏品牌区一键回入口页**: navigation stays the classic fixed top bar (an Aurora left-rail experiment was reverted on owner review — "make it back to the toppest bar"), and the brand block now returns to the mission entry page on click / Enter / Space, even for users who skip the entry at launch.
  - 导航保持经典的顶部固定栏（Aurora 左侧导航栏实验按所有者反馈已回退——"回到最顶上的栏"），品牌区现在点击 / Enter / 空格即可回到任务入口页，即使设置了「跳过入口页」也有效。
- **Search bar v2: full filter query language / 搜索栏 v2：完整筛选查询语言 (owner request)**: the key:value search now covers every filter the app has — 21 keys with English + Chinese aliases (tag / prompt / checkpoint / lora / generator / rating / score / stars / width / height / size / aspect / color / brightness / saturation / seed / artist / folder / has / no), comparison operators (`score>=7`, spaces OK), ranges (`score:6..8`), exact resolution (`size:1024x1536`), and negation (`-tag:blurry`). A live "Understood as:" chip line narrates every parse with ⚠ chips naming bad values AND the legal ones; a ? button opens a syntax-reference modal rendered from the parser's own table; a filter-modal button sits right next to the box. Values fuzzy-autocomplete Danbooru-search style from your own library (tags / checkpoints / LoRAs / prompt tokens with usage counts) or from the legal enum values, with full keyboard navigation.
  - key:value 搜索升级为覆盖全部筛选能力的查询语言——21 个键位、中英文别名（tag 标签 / prompt 提示词 / checkpoint 模型 / lora / generator 生成器 / rating 分级 / score 美学 / stars 星级 / width 宽 / height 高 / size 尺寸 / aspect 比例 / color 主题·色温 / brightness 亮度 / saturation 饱和度 / seed 种子 / artist 画师 / folder 文件夹 / has·no），支持比较运算（`score>=7`，可带空格）、区间（`score:6..8`）、精确分辨率（`size:1024x1536`）、排除（`-tag:blurry`）。输入框下方实时显示「解析为：」chip 行，格式错误会用 ⚠ 标出并直接告诉你合法值；旁边新增 ? 语法帮助按钮（内容由解析器自己的语法表渲染，文档永不漂移）和筛选弹窗按钮（不用再开侧栏）。输入值时按 Danbooru 模糊搜索的方式从你自己的库里补全（标签/模型/LoRA/提示词，带使用次数），枚举键本地补全，全程支持键盘操作。
- **Duplicate Cleanup workflow / 查重清理工作流 (Tier 1)**: a new whole-library near-duplicate review lives under nav Tools → 查重清理. One click scans every CLIP-embedded image into duplicate GROUPS as a cancellable background job with live progress — hnswlib ANN when available, exact chunked comparison otherwise, and **no library-size cap** (the old pair-based duplicates endpoint refused >5000 images; Debt-17 closed). Each group shows its members side by side, best-first, with a suggested keeper (your star rating first, then aesthetic score, resolution, file size) highlighted and the rest pre-checked. "Keep best, trash rest" per group, or "Keep best everywhere…" across all groups; the summary shows groups / redundant images / reclaimable bytes. Deletion reuses the existing Recycle-Bin pipeline (big batches auto-switch to the durable background job); results persist to disk so the review survives restarts. New endpoints: `POST /api/duplicates/scan`, `GET /api/duplicates/scan-status`, `GET /api/duplicates/groups`.
  - 导航「工具 → 查重清理」新增全库近似重复审查。一键把所有已建 CLIP 向量的图片扫描成重复分组，后台任务可取消、有实时进度——有 hnswlib 就走 ANN 加速，没有就走精确分块比对，且**不再限制图库大小**（旧的成对查重端点超过 5000 张直接拒绝；Debt-17 关闭）。每组成员并排展示、按优先级排序，建议保留的一张高亮（优先你的星级，其次美学分、分辨率、文件大小），其余默认勾选。可单组「保留最佳，清理其余」，也可「全部保留最佳…」一键处理所有组；摘要行显示组数 / 冗余张数 / 可释放空间。删除完全复用现有回收站管线（大批量自动转后台任务）；结果落盘，重启后审查进度不丢。新端点：`POST /api/duplicates/scan`、`GET /api/duplicates/scan-status`、`GET /api/duplicates/groups`。
- **Color filter completed: search by dominant hue / 颜色筛选补完：按主色搜图 (Tier 1)**: `color:red`, `color:蓝`, `-color:粉` now work — 12 hue values (red / orange / yellow / green / cyan / blue / purple / pink / brown / white / black / gray, zh aliases included) alongside the existing warm/cool/neutral temperatures. The filter modal's Colors panel gains a Dominant Colors multi-select with color dots. Powered by a new `dominant_color_tags` column classified at analysis time from the already-stored top-5 dominant colors (skin tones deliberately carry no tag so anime close-ups don't flood "orange"); migration 022 backfills every analyzed image from the stored JSON in seconds — no image files are reopened. New API params `color_hues` / `exclude_color_hues` thread through gallery, count, selection, bulk tag scope, VLM batch scope, export scope, and auto-separate.
  - `color:red`、`color:蓝`、`-color:粉` 现在真的能用了——12 个主色值（红/橙/黄/绿/青/蓝/紫/粉/棕/白/黑/灰，中文别名可用）与原有的暖/冷/中性色温并存。筛选弹窗「颜色」面板新增带色点的「主色」多选。底层是新的 `dominant_color_tags` 列：分析时从已存的前 5 主色分类（肤色刻意不打标签，避免动漫特写把"橙色"淹没）；migration 022 直接用已存 JSON 秒级回填所有已分析图片，不重新打开图片文件。新 API 参数 `color_hues` / `exclude_color_hues` 贯通图库、计数、选择、批量标签范围、VLM 批次范围、导出范围与自动分类。
- **Publish Set workbench / 成套发布工作台 (Tier 1)**: the entry page's Pixiv mission tile finally does what it promised (Pick → Censor → Rename → Export). Select images in the Gallery → batch bar → More → "Publish set…" (also under nav Tools → Publish Set): drag rows into publish order, and each image auto-pairs with its censored version (`{stem}_censored.*` — found next to the original first, then anywhere in the library; the suffix is configurable). A master "use censored where available" toggle plus a per-image Original/Censored segment control what gets published; export copies the set into any folder as `01.png`, `02.jpg`, … (prefix / start number / digit count configurable, source extension kept) with an optional `caption.txt`. Safety rule: an item set to Censored whose pair is missing FAILS that item — the uncensored original is never silently substituted; existing files are skipped unless Overwrite is checked, and numbering is positional so a fix-and-retry keeps every file's number stable. New endpoints: `POST /api/publish/censor-pairs`, `POST /api/publish/export`.
  - 入口页的「Pixiv 成套发布」任务卡终于名副其实（挑选 → 打码 → 重命名 → 导出）。在图库选中图片 → 底部操作条 → 更多 → 「发布这组…」（导航「工具 → 成套发布」也能进）：拖拽排出发布顺序，每张自动配对打码版（`{stem}_censored.*`——先找原图旁边，再全库按文件名找；后缀可配置）。「有打码版时优先使用」总开关 + 每张的「原图/打码」切换决定发布内容；导出把整组按 `01.png`、`02.jpg`… 顺序命名复制到任意文件夹（前缀/起始编号/位数可调，保留源文件扩展名），并可附带 `caption.txt` 文案。安全规则：选了「打码」但配对丢失的图片会直接报错——绝不悄悄用未打码原图顶替；已存在的文件默认跳过（可勾选覆盖）；编号按位置分配，修完错误重试时每张图的编号保持不变。新端点：`POST /api/publish/censor-pairs`、`POST /api/publish/export`。
- **Tag autocomplete v2 everywhere / 标签补全 v2 全面铺开 (owner request)**: every comma-separated tag input now shares one danbooru-grade type-ahead — the Dataset Maker caption editor, the image-detail tag editor, the mass tag add/remove boxes, the batch-export caption textareas, all three blacklist boxes (Dataset Maker / AI tagging / batch export), and the Prompt Lab writing boxes (insert mode: completes the word under the caret without adding commas, respects `(tag:1.2)` weight syntax). A new `GET /api/tags/suggest` merges your own library tags (frequency-ranked, highlighted counts) with a bundled 140k-tag danbooru vocabulary (MIT-licensed, popularity-ranked, alias-aware — typing `boobs` suggests `breasts`), each suggestion carrying its 14-category color dot (same palette as the tag pills). Drop an optional `danbooru_zh.csv` into `data/` (see `backend/assets/README.md`; not bundled for license reasons) and CJK queries fuzzy-match Chinese aliases with zh subtitles in the dropdown — the DanbooruSearch-style 中文模糊搜索. Suggestions never block typing; Enter/Tab accepts, and surfaces with their own Enter handlers (detail modal) yield cleanly to the accept.
  - 所有逗号分隔的标签输入框现在共用同一套 danbooru 级补全——Dataset Maker caption 编辑器、图片详情标签编辑、批量标签的添加/移除框、批量导出 caption 编辑框、三个黑名单框（Dataset Maker / AI 打标 / 批量导出）、以及 Prompt Lab 写作框（插入模式：只补全光标下的词、不加逗号，兼容 `(tag:1.2)` 权重语法）。新增 `GET /api/tags/suggest`：合并你自己的库内标签（按使用次数排序、次数高亮）与内置 14 万条 danbooru 词表（MIT 许可、按热度排序、别名可搜——输入 `boobs` 会提示 `breasts`），每条建议带 14 类彩色圆点（与标签药丸同一调色板）。在 `data/` 放入可选的 `danbooru_zh.csv`（见 `backend/assets/README.md`；因许可证原因不随包附带）后，中文查询可模糊匹配中文别名并在下拉里显示中文副标——即 DanbooruSearch 式的中文模糊搜索。补全永不阻挡打字；Enter/Tab 接受，自带 Enter 行为的输入框（详情弹窗）会正确让位。
- **Gallery thumbnail-size control / 图库缩图大小控制 (owner FB-3)**: the gallery toolbar gains a visible − slider + control next to the view buttons — drag to fit more or fewer images per page (120–400px), live in grid, large, and waterfall modes, persisted across restarts. The `[` `]` shortcuts step the same value (they were previously wired to a control that didn't exist in the page, so nothing worked).
  - 图库工具栏在视图按钮旁新增可见的「− 滑杆 +」缩图大小控制：拖动即可一页看更多或更少（120–400px），网格/大图/瀑布流三种视图实时生效，重启后记住。`[` `]` 快捷键与滑杆同一份数值（此前它们挂在一个页面里根本不存在的控件上，等于全部失效）。
- **Entry page recomposition / 入口页重排 (owner FB-2)**: mission and tool tiles align into calm equal-geometry rows under Missions / Tools group labels (the "乱而不散" offsets read as noisy misalignment); with no ★5 cover the canvas shows a quiet aurora gradient instead of a black void; and the bottom-left corner grows into a greeting plus a live stat row — library total, added today, handled today, day streak.
  - 入口页任务/工具卡片在「任务 / 工具」分组标签下等宽等高对齐（原「乱而不散」的错位设计实际读起来就是乱）；没有 ★5 门面图时画布显示安静的极光渐层而不是一片黑；左下角扩展为问候语 + 实时统计行——库内图片、今日新增、今日已处理、连续整理天数。
- **Gallery toolbar search + quick chips / 图库工具栏搜索与快捷筛选 (Aurora Phase 3, #25a)**: a key:value search box (`tag:silver_hair` `checkpoint:` `lora:` `seed:314159` + free text) feeding the same filter store as the filter modal, plus one-click chips for 有参数 / 美学 7+ / 无字幕. The `[` `]` thumbnail-size keys now drive the same value as the size slider (they previously fought over separate saved states).
  - 新增 key:value 搜索框（`tag:银发` `checkpoint:` `lora:` `seed:314159` + 自由文本），与筛选弹窗共用同一份筛选状态；另有「有参数 / 美学 7+ / 无字幕」一键快捷片。`[` `]` 缩略图快捷键现在与大小滑杆同源（此前两者各存各的会互相打架）。
- **Gallery bottom action bar / 图库底部批量操作条 (Aurora Phase 3, #25a)**: batch actions move from the left panel to a floating bottom bar — Move / Tag / Censor Edit / Add to collection up front, everything else (copy, dataset, mass tag, exports) under More ▾ with the destructive pair separated at the bottom; a stats line shows selected count · matched/total · thumbnail cache size · AI queue depth. The new Tag button runs AI tagging on JUST the selected images (the tag modal shows the scope and can switch back to whole-library).
  - 批量操作从左栏移到底部悬浮操作条：移动 / 打标 / 打码编辑 / 加入合集直接可点，其余（复制、数据集、批量标签、导出）收进「更多 ▾」，危险操作（移除/回收站）用分隔线隔离在最底部；右侧统计行显示已选数 · 命中/总数 · 缩略图缓存 · AI 队列。新的「打标」按钮只对选中的图片跑 AI 打标（打标弹窗会显示范围，可一键切回全库）。
- **Pink selection + pick order / 粉色选中与挑选顺序**: selected tiles now carry the pink ring + a ♥ pick-order badge (1st, 2nd, …) per the Aurora color contract (pink = your decisions, purple = AI output, blue = next action); favorites and the active Select toggle go pink too, and the aesthetic badge turns purple.
  - 按 Aurora 配色契约（粉=你的决定、紫=AI 产物、蓝=下一步），选中的图现在是粉色描边 + ♥ 挑选顺序徽章（第 1、2…张）；收藏心、选择模式开关同步变粉，美学分徽章改为紫色。
- **Filter modal: live hit count, Unscored tier, saturation range / 筛选弹窗：实时命中数、未评分档、饱和度区间 (24d)**: the Apply button now previews "应用筛选 · 预计 N 张" as you change filters (new `GET /api/images/count`); the aesthetic "Unscored" quick tier is a real filter (`aesthetic_unscored`, previously a dead button); and a min/max saturation range joins brightness. New gallery filters also include `no_caption` and `seed`.
  - 「应用筛选」按钮现在随改动实时预览「预计 N 张」（新增 `GET /api/images/count`）；美学「未评分」快捷档从死按钮变成真筛选（`aesthetic_unscored`）；亮度旁新增饱和度 min/max 区间。图库筛选还新增 `no_caption`（无字幕）与 `seed`（种子）。
- **Sort stage: live count, focus mode, named presets / 排序台：实时计数、专注模式、命名预设 (Aurora Phase 3, #25e)**: the setup card shows a live "≈N images in scope" count that follows your folder and filter choices; a 🧘 focus mode hides the top nav bar so the WASD stage fills the screen; named presets save/load/delete the entire setup (folders, collection slots, slot layout, mode, action, filters); the sorting HUD gains a mute toggle and the progress line now shows percent + images/min throughput.
  - 排序设置卡新增「范围内约 N 张图片」实时计数，随文件夹/筛选变化自动刷新；新增 🧘 专注模式（隐藏顶部导航栏，WASD 舞台占满全屏）；命名预设可保存/载入/删除整套配置（文件夹、收藏夹槽位、槽位布局、模式、动作、筛选）；分拣 HUD 新增静音开关，进度行显示百分比与「张/分」速度。
- **Censor sidebar tabs + review conveyor / 打码侧栏分页 + 审核流水线 (Aurora Phase 3, #25d)**: the right sidebar becomes three tabs — 画笔 Brush (all existing manual + auto-detect tools, unchanged), 调整 Adjust (photo filters), and the new 审核 Review conveyor: detect the current image, check/uncheck each found region (unchecked stays uncensored), then Approve & Next bakes the kept regions and auto-advances through the queue (Prev / Next / Skip included). Detection boxes draw on a separate preview layer that is never written into the saved image.
  - 打码右侧栏改为三个分页：画笔（原有手动与自动检测工具全部保留）、调整（照片滤镜）、审核（新流水线：检测当前图 → 逐个区域勾选/取消，取消勾选=该处保留不打码 → 「通过并下一张」烘焙勾选区域并自动前进，含上一张/下一张/跳过导航）。检测框画在独立预览层上，永不写入保存结果。
- **Tagger 智能一趟 landing tab / 打标弹窗「智能一趟」落地页 (Aurora Phase 3, #25b)**: the AI tag modal gains a Smart Tag one-pass tab in first position — a guided entry that opens the full Smart Tag workspace (booru taggers with optional voting, noise cleanup, trigger word, optional natural-language caption) and forwards the armed Gallery selection scope. Selecting images in Gallery and pressing 打标 lands here; the global AI Tag button still opens the familiar Local tagger tab directly.
  - 打标弹窗新增第一个分页「智能一趟」：引导式入口一键打开完整 Smart Tag 工作区（booru 打标器可选投票、噪声清洗、触发词、可选自然语言描述），并自动带上图库已选范围。在图库选中图片后点「打标」默认落在这里；全局「AI 打标」按钮仍直达熟悉的本地打标分页。
- **Caption preview health strip + trigger check / Caption 预览健康条 + 触发词检查 (Aurora Phase 3)**: the batch-export caption preview always shows a checks strip — edited / empty / blacklist hits / duplicates / max tokens, plus a missing-trigger count when a LoRA trigger word is set — and images whose final caption is missing the trigger word carry a ⚑ badge in the queue.
  - 批量导出的 caption 预览常驻「检查」健康条：已编辑 / 空 caption / 黑名单命中 / 重复词 / 最多标签，设置 LoRA 触发词时还会统计「缺触发词」；最终 caption 缺触发词的图片在队列里带 ⚑ 徽章。
- **Caption editors consolidated: two-box model everywhere / Caption 编辑器统一：双框模型全覆盖 (Aurora #25c)**: the batch-export Caption Editor now speaks the same per-image caption model as the Dataset Maker's two-box editor — a Booru / Both / NL type segment per image, an editable natural-language box seeded from the stored VLM sentence, a live "Will export" composed line, B+N / NL queue chips, and bulk "set loaded" / "auto-assign" actions; the health strip and ⚑ check now measure the composed final caption. `/api/tags/export-batch` and `/api/tags/export-combined` accept the same `image_types` + `image_nl_overrides` fields the dataset export already speaks (absent fields = byte-identical pre-feature output), and both export engines share one compose rule so the preview text is exactly what lands in the sidecar.
  - 批量导出的 Caption 编辑器与 Dataset Maker 双框编辑器正式统一为同一套逐图 caption 模型：每张图有 Booru / 两者 / NL 分段开关、可编辑的自然语言框（自动带出已存的 VLM 句子）、实时「导出效果」合成行、队列 B+N / NL 徽章、「已载入批量设置 / 自动分配」按钮；健康条与 ⚑ 检查改按合成后的最终 caption 统计。`/api/tags/export-batch` 与 `/api/tags/export-combined` 现在接受与数据集导出相同的 `image_types` + `image_nl_overrides`（不传=输出与从前逐字节一致），两套导出引擎共用同一条合成规则——预览看到的文本就是写进 sidecar 的文本。
- **Dataset export manifest / 数据集导出清单**: every dataset export now writes an `export_manifest.json` next to the captions — a settings snapshot (output mode, naming pattern, trigger word, prefix, blacklist, common tags…), per-image results (source/output/caption paths, skip reason, error), and total/exported/skipped/failed counts, so a training set's provenance is reproducible.
  - 数据集导出现在会在输出目录写入 `export_manifest.json`：本次导出的设置快照（输出模式、命名规则、触发词、前缀、黑名单、通用标签等）、逐图结果（源/输出/caption 路径、跳过原因、错误）与总数/成功/跳过/失败统计，训练集来源可复现。
- **Missing-file repair review / 移动文件修复审查 (Roadmap-C)**: when Find Moved Images hits ambiguous matches (one found file, several same-name-same-size records), they now persist as reviewable items — a new modal previews the found file, lists the candidate records, and commits your per-row choice: relink / relink+remove-others / skip. New endpoints `GET /api/images/repair-candidates`, `POST /api/images/repair-confirm`, `GET /api/image-preview-by-path`.
  - 「找回移动的图片」遇到不确定匹配（一个文件对应多条同名同大小记录）时，现在会保存下来供审查——新弹窗预览找到的文件、列出候选记录，逐条确认：重连 / 重连并移除其余 / 跳过。新增端点 `GET /api/images/repair-candidates`、`POST /api/images/repair-confirm`、`GET /api/image-preview-by-path`。
- **Background bulk jobs for huge selections / 超大选择的后台批量任务**: token-scoped (or ≥500-image) Gallery delete, remove-from-gallery, and same-name sidecar export now run as durable background jobs instead of one long blocking request: real progress (processed/total), cooperative cancel, bounded error samples, and IDs snapshotted server-side before any mutation. New unified endpoints `GET /api/bulk-jobs`, `GET /api/bulk-jobs/{id}`, `POST /api/bulk-jobs/{id}/cancel`; existing endpoints accept opt-in `background: true`. Small selections keep the original instant path.
  - 整库筛选范围（或 ≥500 张）的删除、移出图库、同名 sidecar 导出改为可靠的后台任务，不再占用一个漫长的阻塞请求：真实进度（已处理/总数）、可取消、有限错误样本、且在任何改动前先在服务端固定 ID 快照。新增统一端点 `GET /api/bulk-jobs`、`GET /api/bulk-jobs/{id}`、`POST /api/bulk-jobs/{id}/cancel`；原端点支持 `background: true` 选择加入。小量选择仍走原来的即时路径。
- **AI job queue survives restarts / AI 任务队列跨重启持久化**: the FIFO queue for gallery tagging / Smart Tag / VLM caption batches is now write-through persisted to `data/state/ai-job-queue.json` (atomic writes, corrupt files degrade to an empty queue with a log). Jobs queued — including one that was running — at shutdown are re-queued in order on next launch instead of silently vanishing.
  - 图库打标 / Smart Tag / VLM 描述批次共用的 FIFO 队列现在实时落盘到 `data/state/ai-job-queue.json`（原子写入，文件损坏时降级为空队列并记录日志）。关机时还在排队的任务——包括正在运行的那个——下次启动会按原顺序重新入队，不再无声消失。
- **Mission entry page / 任务入口页 (Aurora Phase 2)**: launch surface with the four mission lanes (LoRA dataset, Pixiv set publishing, batch organize, free mode), live-count function tiles, a resume slab for saved manual-sort sessions, a daily ★5 full-bleed cover (换一张 / 不想展示), an activity streak line, and top-level ESC returning to the entry without losing view state. New `GET /api/entry/summary` + `activity_log` daily counters (migration 020). Settings gains 跳过入口页 and ★5 门面 toggles.
  - 新增任务入口页：四条任务动线（LoRA 数据集 / Pixiv 成套发布 / 批量整理 / 自由模式）、带实时数字的功能马赛克、手动分拣「接着上次」锚块、每日 ★5 全屏门面（换一张 / 不想展示）、连续整理天数；顶层 ESC 随时回入口且不丢视图状态。新增 `GET /api/entry/summary` 与 `activity_log` 日计数（migration 020）；设置里新增「跳过入口页」「★5 门面」开关。
- **Frontend control audit / 前端控件审计**: `scripts/audit_frontend_controls.py` parses `frontend/index.html`, scans `frontend/js/**/*.js`, and classifies controls as `referenced-by-id`, `referenced-by-data`, `delegate-only`, `native-control`, `static-only`, or `needs-runtime-check`. It reports evidence only; it never recommends deleting controls.
  - 新增 `scripts/audit_frontend_controls.py`：解析 `frontend/index.html`，扫描 `frontend/js/**/*.js`，把控件归类为 `referenced-by-id`、`referenced-by-data`、`delegate-only`、`native-control`、`static-only`、`needs-runtime-check`。它只输出证据，不给删除建议。
- **Contract tests for delegated controls / 委托控件契约测试**: regression coverage confirms known delegated controls such as Reader tabs, Dataset tabs, Dataset queue mode buttons, and Censor filter presets are not misreported as static-only.
  - 新增契约测试，锁住 Reader tabs、Dataset tabs、Dataset queue mode、Censor filter presets 等已知委托控件，避免被误报为静态按钮。
- **v3.5.0 release plan skeleton / v3.5.0 计划骨架**: `.plans/sd-image-sorter-release/v3.5.0-plan.md` records the phase gates, assumptions, and current first-stage scope.
  - 新增 `.plans/sd-image-sorter-release/v3.5.0-plan.md`，记录阶段门、假设和当前首阶段范围。
- **Smart Tag VLM grounding toggle / Smart Tag VLM 标签辅助开关**: VLM captioning can now explicitly disable sending booru tags as captioner context while keeping the default on.
  - Smart Tag 的 VLM 描述现在可显式关闭“把 booru 标签作为上下文发给 captioner”，默认仍保持开启。
- **Dataset caption polish quick actions / Dataset caption 微调快捷动作**: Caption polish now exposes Clear prefix, Reset template, and Refresh Chinese reading-aid actions with real handlers.
  - Dataset Caption 微调补上真实可用的清空前缀、重置模板、刷新中文阅读辅助按钮。

### Changed / 变更
- **Copies are no longer indexed into the library / 复制不再写入图库 (owner decision)**: every copy flow (Manual Sort copy mode, Auto-Separate copy, Gallery batch copy) used to insert a full DB row for each copied file — after one copy-based sort session the gallery showed every image twice. A copy is now a plain file output: the source row is untouched, the copy gets NO row (`new_image_id` is always null in move/copy results), and the copied file only enters the library if you scan its folder later. Sort-session undo still removes the copied file; old saved sessions with indexed copies keep their original undo behavior.
  - 所有复制流（手动排序复制模式、自动分类复制、图库批量复制）此前会为每个副本写入完整数据库行——用复制模式整理一轮后，图库每张图都变两张。现在复制就是纯文件输出：原图记录不动、副本不建行（move/copy 结果里的 `new_image_id` 恒为 null），副本只有在以后扫描它所在文件夹时才进入图库。排序会话的撤销仍会删掉副本文件；改动前保存的旧会话保持原有撤销行为。
- **Fresh Aurora design tokens / 「清爽极光」设计 token (Aurora Phase 1)**: the new last-loaded `tokens.css` owns the palette — blue-tinted dark surfaces, a three-step text ramp, three semantic accents (blue #5CC8FF = next action, pink #FF8FC0 = user decisions, purple #A78BFF = AI output), unified 2px blue focus rings, solid-blue primary buttons with dark ink, a flat canvas (neon washes/grid retired), and Noto Sans SC + IBM Plex Mono + Oswald typography. Every legacy token is remapped and ~470 hardcoded legacy colors across 13 stylesheets now reference tokens.
  - 全新最后加载的 `tokens.css` 接管全局配色：蓝调暗色表面、三阶文字色、三个各司其职的强调色（蓝 #5CC8FF=下一步、粉 #FF8FC0=用户决定、紫 #A78BFF=AI 产物）、统一 2px 蓝色焦点圈、实心蓝主按钮配深色文字、平坦画布（霓虹光斑与网格纹理退役）、思源黑体 + IBM Plex Mono + Oswald 字体组。所有旧 token 已重映射，13 个样式表中约 470 处硬编码旧色改为 token 引用。
- **Module extraction completed / 模块拆分收尾**: `app.js` now delegates RequestManager and localStorage helpers to `modules/core/` (the duplicated inline copies are removed), matching the architecture contract added with the main.py / sorting_service / image_service split.
  - `app.js` 的 RequestManager 与 localStorage 工具收束到 `modules/core/`（删除内联重复实现），与 main.py / sorting_service / image_service 拆分一起满足架构契约测试。
- **Dependency security / 依赖安全**: python-multipart bumped 0.0.27 → 0.0.31 (fixes CVE-2026-53538/53539/53540); the four starlette advisories whose fixes only exist on the 1.x line (incompatible with fastapi 0.136) are now reviewed-and-documented ignores alongside the existing entries — the dependency audit gate is green again.
  - python-multipart 升级 0.0.27 → 0.0.31（修复 CVE-2026-53538/53539/53540）；四条只在 starlette 1.x 才修复（与 fastapi 0.136 不兼容）的公告按既有惯例记录为已审阅忽略，依赖审计闸门恢复绿色。
- **Global component pass / 全局组件首轮收束**: nav tabs, buttons, danger actions, inputs, gallery toolbar, shared panels, modals, model cards, empty states, progress bars, toasts, and the Gallery selection panel now share the same visual language. Every primary action button across every view is now the single clean Aurora blue — the legacy orange primaries are fully retired.
  - 导航 tabs、按钮、危险动作、输入框、图库工具栏、共享面板、弹窗、模型卡、空状态、进度条、toast、图库多选面板完成首轮统一。全部视图的主操作按钮统一为干净的 Aurora 蓝，旧橙色主按钮全面退役。
- **Version metadata / 版本元数据**: app metadata, README download links, and release note scaffolding now target `3.5.0`.
  - app metadata、README 下载链接和 release notes 骨架已同步到 `3.5.0`。
- **Settings toggle rows: whole-row click + visible state / 设置开关行：整行可点 + 明确的开关状态 (owner feedback)**: the Sound / Entry page / ★5 cover rows only reacted on their small ghost button, whose on/off change was nearly invisible — they read as dead buttons. The whole row is now the click target and the button shows an unmistakable accent-on / dimmed-off state.
  - 声音 / 入口页 / ★5 门面三行此前只有右侧的小按钮能点，且按下后几乎看不出状态变化——被当成假按钮。现在整行都是点击区域，按钮有清晰的「亮=开 / 暗=关」状态。
- **Style Finder grid packs denser / 风格识别网格更密 (owner feedback, design rule: 网格=快速扫视)**: grid cards drop from 260px to 190px minimum with compact padding and a smaller avatar — roughly 2x more artists per row; list mode stays the detail view.
  - 网格卡片最小宽从 260px 降到 190px、内距收紧、头像改小——一行大约能放两倍的画师；列表模式继续承担详情浏览。
- **Smart Tag modal compacted / 智能标注弹窗收紧 (owner feedback)**: width capped at 880px; the booru section packs the two tagger pickers on one row and the four numeric fields on the next; number inputs are capped at 120px — a threshold box holds "0.35", not prose.
  - 弹窗宽度收到 880px；Booru 区第一行放两个 tagger 选择器、第二行放四个数字字段；数字输入框最宽 120px——阈值框装的是「0.35」，不是文章。

### Fixed / 修复
- **ComfyUI prompts behind custom conditioning nodes / ComfyUI 自定义 conditioning 节点后的提示词**: workflows that route the prompt through custom conditioning processors (e.g. the Anima node pack: `KSampler.positive → AnimaArtistCrossAttn → AnimaArtistPack → ShowText → Concatenate → Text`) parsed with an EMPTY positive prompt — the tracer only followed a fixed list of text-input keys and dead-ended on node-specific link names like `artist_pack`/`base_prompt`. The tracer now knows `base_prompt`/`positive`/`conditioning` channels and, when every known key misses, bridges through the remaining links (model/clip/vae/latent plumbing excluded) until a text chain resolves. An owner folder where **all 657 images** parsed without positive prompts now parses 657/657 with both positive and negative. Re-scan affected folders to refresh stored metadata.
  - 提示词经过自定义 conditioning 节点的 workflow（如 Anima 节点包：`KSampler.positive → AnimaArtistCrossAttn → AnimaArtistPack → ShowText → Concatenate → Text`）此前解析出的正向提示词是空的——追踪器只认固定的文字键位清单，遇到 `artist_pack`/`base_prompt` 这类节点私有的连线名就断链。现在追踪器认识 `base_prompt`/`positive`/`conditioning` 通道，且当所有已知键位都落空时会沿其余连线桥接（model/clip/vae/latent 等管线通道除外）直到找到文字链。所有者提供的一个 **657 张全军覆没**的文件夹现在 657/657 全部解析出正负提示词。受影响的文件夹重新扫描即可刷新已存的 metadata。
- **Whole-graph text fallback could shadow the real prompt / 全图文本回退会被负向提示词遮蔽**: the last-resort text harvest collected CLIPTextEncode nodes first and returned as soon as it found ANY — so a graph whose only literal encoder held the NEGATIVE prompt returned that negative as the positive, and the second-stage scan of other text nodes was dead code. The fallback is now a single scored pass over every text-bearing input (see the L2 scorer above), and it only fills the side (positive/negative) that tracing actually failed to resolve instead of overwriting a good traced value.
  - 兜底文本收割先收 CLIPTextEncode、收到任何结果就提前返回——如果图里唯一的字面 encoder 装的是负向提示词，它会被当成正向返回，而第二阶段对其他文本节点的扫描是永远跑不到的死代码。现在兜底是对所有含文本输入的单趟打分收割（见上方 L2 判分器），且只补追踪真正失败的那一侧（正向/负向），不再覆盖已追踪到的正确值。
- **Negative prompt could resolve to POSITIVE text through ControlNet chains / ControlNet 链上负向提示词可能解析成正向文本**: the tracer's generic key list contained `positive`, and first-hit-wins meant tracing `KSampler.negative` through a ControlNetApply node could walk the node's positive input and return the positive prompt as the negative. Tracing is now side-aware: the negative trace prefers `negative` channels and never bridges through the opposite side's conditioning link. Caught by the new workflow regression corpus on day one.
  - 追踪器的通用键位清单里有 `positive`，加上先到先得，`KSampler.negative` 经过 ControlNetApply 节点时可能沿其正向输入把正向提示词当成负向返回。现在追踪带方向：负向追踪优先 `negative` 通道，且永不桥接到对侧 conditioning 连线。这是新回归语料库上线第一天就抓到的 bug。
- **Search-syntax help stuck in its first language / 搜索语法帮助卡在首次打开的语言**: the help modal's rows are JS-rendered and cached, but the cache listened for the browser's OS-level `languagechange` event instead of the app's `languageChanged` — switching the interface language never re-rendered the rows. They now re-render on the app event (immediately if the modal is open).
  - 搜索语法帮助的行是 JS 渲染并缓存的，但缓存监听的是浏览器 OS 级的 `languagechange` 事件而不是应用自己的 `languageChanged`——切换界面语言后行内容永远不刷新。现在监听应用事件（弹窗开着时立即重渲染）。
- **Style Finder "use GPU" ignored on the ONNX path / 风格识别「可用时使用 GPU」在 ONNX 路径被忽略**: local `.onnx` artist models were loaded with onnxruntime's default provider order, which prefers CUDA when onnxruntime-gpu is installed — the toggle only ever affected the Kaloscope torch path. ONNX sessions now build their provider list from the toggle (CPU-only when off; intersected with actually-available providers so CPU-only installs never break).
  - 本地 `.onnx` 画师模型此前用 onnxruntime 默认 provider 顺序加载——装了 onnxruntime-gpu 时默认就是 CUDA 优先，开关只对 Kaloscope torch 路径有效。现在 ONNX session 的 provider 列表跟随开关（关=纯 CPU；并与实际可用 provider 求交集，纯 CPU 安装不会因此报错）。
- **Black flash when switching images in the detail view / 详情页切图黑闪**: navigating prev/next hid the current image (opacity 0 + gray skeleton block) until the next one finished loading — every switch flashed. The previous image now stays on screen and the next one swaps in only after it has decoded; the skeleton is reserved for the initial cold open.
  - 详情页上一张/下一张时会先把当前图隐藏（透明度 0 + 灰色骨架块）等下一张加载完——每次切换都闪一下。现在上一张图保持显示，下一张解码完成后瞬间替换；骨架屏只保留给首次冷打开。
- **Scrollbar no longer re-wraps panel text / 滚动条不再挤压文字换行**: expanding a section (e.g. LoRAs in the gallery sidebar) made the panel overflow, the appearing scrollbar stole 8px of width, and every label re-wrapped. Scroll containers with user-driven content height (gallery sidebar, modal bodies, detail info column, tools menu) now reserve the scrollbar gutter permanently, so content width never changes.
  - 展开某个区块（如图库侧栏的 LoRA 列表）导致面板超高时，突然出现的滚动条会吃掉 8px 宽度、所有文字重新换行。内容高度随操作变化的滚动容器（图库侧栏、弹窗主体、详情信息栏、工具菜单）现在永久保留滚动条位置，内容宽度不再变化。
- **WASD slot cards: folder buttons outside the box / WASD 槽位卡的文件夹按钮跑出卡片**: the A/D cards' path inputs refused to shrink below the browser's ~170px input minimum, pushing the 📁 browse button clean out of the card border. Inputs may now shrink (`min-width: 0`) and the button never compresses.
  - A/D 槽位卡的路径输入框不肯缩到浏览器默认的约 170px 以下，把 📁 浏览按钮整个挤出了卡片边框。现在输入框允许收缩（`min-width: 0`），按钮永不被压扁。
- **UI text coverage + Simplified-Chinese purity / 界面文案补全与简体统一**: 13 toast/button strings that silently fell back to English (collection-picker errors, the aesthetic-failure toast, dataset retry/status labels, remove-background Preview/Apply, the Smart-Tag progress error, the large-export notice, sort resume counters) now have proper entries in both language packs, and ~20 Dataset template-help strings that shipped in Traditional Chinese are converted to Simplified Chinese.
  - 13 条此前静默回退英文的提示/按钮文案（合集选择器错误、美学评分失败提示、数据集重试/状态、去背景预览/应用、Smart Tag 进度错误、大文件导出提示、排序恢复计数等）补上双语词条；Dataset 模板帮助区约 20 条繁体中文全部转换为简体。
- **Linux GPU tagging / Linux GPU 打标修复**: Linux installs only ever got the CPU-only `onnxruntime` (pip platform markers cannot select by hardware), so WD14/NudeNet/CLIP stayed on CPU even with an NVIDIA card — as a Linux portable user reported. `repair_onnxruntime.py` now supports Linux: it detects NVIDIA via `nvidia-smi` and swaps in `onnxruntime-gpu[cuda,cudnn]` (x86_64; bundles the CUDA 12 + cuDNN 9 runtime wheels). The Linux portable launcher runs the repair unconditionally at startup (matching Windows portable), and WD14 Prepare in Feature Setup triggers it on Linux too. Non-NVIDIA machines keep the small CPU runtime; aarch64 is skipped (no PyPI wheels).
  - Linux 此前只会装 CPU 版 `onnxruntime`（pip 平台标记无法按硬件选包），有 NVIDIA 卡也只能 CPU 打标——正如一位 Linux portable 用户报告的那样。`repair_onnxruntime.py` 现已支持 Linux：用 `nvidia-smi` 检测到 NVIDIA 后换装 `onnxruntime-gpu[cuda,cudnn]`（x86_64；自带 CUDA 12 + cuDNN 9 运行库 wheel）。Linux portable 启动器现在启动时无条件运行该修复（与 Windows portable 一致），Feature Setup 里的 WD14 Prepare 在 Linux 上同样会触发。非 NVIDIA 机器保持小体积 CPU 运行时；aarch64 无 PyPI wheel，自动跳过。
- **Dataset Workbench right-pane reachability / Dataset 工作台右侧栏可达性**: the right operation pane now scrolls in Workbench mode, so optional caption-polish controls are reachable instead of being clipped below the viewport.
  - Dataset Workbench 右侧操作栏现在可滚动，Caption 微调里的可选控件不会被裁在视口外不可达。
- **ESC no longer hijacks open menus or selection mode / ESC 不再劫持打开的菜单与选择模式**: the ESC-to-entry shortcut fired from a capture-phase listener that could run before an open dropdown or the gallery selection mode handled the same keypress (listener registration order), so ESC with the More ▾ menu open could bounce you to the entry page. The entry shortcut now declaratively defers to the gallery More menu, the nav tools menu, and active selection mode — ESC closes/clears those first; only a bare ESC goes home.
  - 「任意位置 ESC 回入口」此前在捕获阶段监听，可能抢在打开的下拉菜单 / 图库选择模式之前处理同一次按键（取决于监听器注册顺序）——开着「更多 ▾」按 ESC 会被弹回入口页。现在入口快捷键会显式让位给图库「更多」菜单、导航工具菜单与选择模式：ESC 先关菜单/清选择，空手再按才回入口。
- **Tools-menu modal entries no longer black out the views / 工具菜单的弹窗入口不再黑屏**: every `.nav-tab` click ran `switchView(tab.dataset.view)`, but the Tools-menu entries that open modals (Duplicate Cleanup, and now Publish Set) carry no `data-view` — `switchView(undefined)` hid every view and left the background black behind the modal. The shared binding now ignores tabs without a target view.
  - 所有 `.nav-tab` 点击都会执行 `switchView(tab.dataset.view)`，但工具菜单里打开弹窗的入口（查重清理、新增的成套发布）没有 `data-view`——`switchView(undefined)` 会把所有视图藏起来，弹窗背后一片黑。共享绑定现在会忽略没有目标视图的按钮。
- **Gallery reflows when the sidebar collapses / 收合侧栏后图库即时重排 (owner FB-4)**: virtual-list items were positioned once at creation and never moved again — collapsing the filter sidebar (or any width change) left a dead band where the sidebar used to be, with the grid stuck at its old column count. Layout refresh now repositions every rendered tile in place (loaded thumbnails don't flash) and re-evaluates the visible range, driven by both the collapse button and the container ResizeObserver.
  - 虚拟列表的图块此前只在创建时定位一次、之后永不移动——收合筛选侧栏（或任何宽度变化）后，原侧栏位置留下一条空带，网格卡在旧列数。现在布局刷新会就地重排所有已渲染图块（已加载的缩略图不闪烁）并重算可见范围，收合按钮与容器 ResizeObserver 两条路径都生效。
- **4-agent UX audit, round 1: one-page rule for the owner-named disasters / 4 agent UX 审计第一轮：所有者点名灾难的一页化 (design rule 6)**: owner added design rule #6 — *if it can be one page, widen the window instead of scrolling*. The dataset 分屏 compare panel no longer auto-flows into the editor grid's 640px image column (full-width now, and its placeholder title is a real explanation instead of the literal key text); the Smart Tag modal grows 880→1360px into a two-column zero-scroll layout; the VLM settings modal becomes the same 1360px two-column grid (the prompt template details opens by default); Settings & Models reorganizes into 4 tabs (General / Models / Disk / Audit — was a single 3000-4700px scroll). Also: the nav More ▾ menu is ALWAYS visible (Duplicate Cleanup and Publish Set were unreachable at ≥1920px where the overflow ladder never engaged), dataset caption textareas grow to fill their 470px void, an empty trigger word now renumbers files as `001.png` instead of `_001.png`, and the similarity tab's ready-state header no longer contradicts its own index count.
  - 所有者新增设计规则 #6——**能一页就一页，把窗口做宽而不是让人滚动**。数据集「分屏」对比面板不再流进编辑器网格 640px 的图片列（现在全宽，占位标题也从字面量键名换成真正的说明）；Smart Tag 弹窗 880→1360px 两栏零滚动；VLM 设置弹窗同样改为 1360px 两栏网格（提示词模板默认展开）；「设置与模型」重组为 4 个分页（通用 / 模型 / 磁盘 / 体检——此前是一条 3000-4700px 的长滚动）。另外：导航「更多 ▾」菜单永远可见（≥1920px 时溢出阶梯不触发，查重清理和成套发布曾经完全无法到达）、数据集 caption 输入框自动填满原本 470px 的空洞、触发词为空时导出编号从 `_001.png` 修正为 `001.png`、相似页「模型已就绪」标题不再与索引计数自相矛盾。
- **4-agent UX audit, round 2: the WASD stage HUD was invisible / 4 agent UX 审计第二轮：WASD 舞台 HUD 整组隐形**: the sort stage's 🧘 focus and 🔊 mute buttons plus the progress bar/stats were unpositioned flow children rendered UNDER the z-indexed image — invisible and unclickable (the segmented sorted/skipped bar never even had CSS). The HUD is now pinned to stage corners: mute + focus top-left (mirroring the working 退出 top-right), progress + throughput bottom-right, and the minimap moves bottom-left — it used to sit 800px wide dead-center ON TOP of the S drop zone. All verified by live hit-testing at 1920×1080.
  - 排序舞台的 🧘 专注、🔊 静音按钮和进度条/统计原是无定位的流式元素，被带 z-index 的图片盖住——看不见也点不到（已排序/已跳过分段条更是从未有过 CSS）。HUD 现在钉在舞台四角：静音+专注在左上（与右上正常工作的「退出」对称）、进度+速度在右下、缩略图导航条移到左下——它此前 800px 宽横在正中央、正好压住 S 投放区。全部经 1920×1080 实测点击命中验证。
- **UX audit round 2, sort setup & filter modal one-paged / 第二轮：排序设置与筛选弹窗一页化 (rule 6)**: the Manual Sort setup was a 1900px+ single column inside a 980px card — it now splits into destinations (left, with A|D side by side and the start CTA) and scope/behavior (right) inside a 1460px card; the shared filter modal grows 1100→1560px and its primary column flows panels two-up (scroll height 3006→1514px, roughly one screen at 1440p). The entry page's "Manual Sort" tile now actually lands on the Manual Sort sub-tab instead of whatever sorting tab was last active, and the filter modal footer note is mode-aware — it no longer promises to "refresh the gallery" when opened from Manual Sort / Auto-Separate / the censor queue, where it does no such thing.
  - 手动排序设置页原是 980px 卡片里 1900px+ 的单列长卷——现在 1460px 卡片内拆成左（目标槽位，A|D 并排 + 开始按钮）右（筛选范围与行为）两栏；共用筛选弹窗 1100→1560px，主列面板两两并排（滚动高度 3006→1514px，1440p 下约一屏）。入口页「手动排序」磁贴现在真的落在手动排序子页（此前落在上次激活的整理子页上）；筛选弹窗底部说明按入口模式切换文案——从手动排序/自动分类/打码队列打开时不再谎称「会刷新图库结果」。
- **Style Finder stats no longer surface sub-threshold noise / 风格识别统计不再泛起低于阈值的噪声**: legacy `artist_predictions` rows written before the identify pipeline enforced its confidence floor could surface a "found artist" at 0.1% confidence on a library that never ran identification. The stats aggregation now folds rows below the default threshold (3%) into 未定 instead of listing them as discoveries.
  - 旧版识别管线未强制置信度下限时写入的 `artist_predictions` 行，会让从未跑过识别的图库显示一个 0.1% 置信度的「已发现画师」。统计聚合现在把低于默认阈值（3%）的行并入「未定」，不再当成发现列出。
- **Similar tab now bridges to Duplicate Cleanup / 相似页新增「查重清理」入口**: the Similar tab's pair-based Find Duplicates and the whole-library group-based Duplicate Cleanup didn't know about each other; the Duplicates panel now carries a one-line explanation of the difference plus a button that opens Duplicate Cleanup directly.
  - 相似页的成对查重与整库分组的「查重清理」互不知情；查重面板现在有一行差异说明 + 直达「查重清理」的按钮。
- **UX audit round 2, polish batch / 第二轮杂项**: scan/move/batch-move progress and completion messages from the backend are now bilingual (they surfaced raw English in the progress bars and toasts — "Reading image details…", "Completed! Copied N images."); one feature had three Chinese names (手动分拣/手动排序/手动分类) and is now 手动排序 everywhere, matching 自动分类; the global 色彩分析 toast no longer opens (or lingers) as a stuck-looking "0/0 0%" when there is nothing to analyze; tiny scans no longer stack two info toasts within a second; the Auto-Separate action pane loses its ~240px dead gap above the run button; the sort resume banner's Resume/Discard buttons are finally translatable.
  - 后端扫描/移动/批量移动的进度与完成消息全部改为双语（此前进度条和提示直接冒英文——"Reading image details…"、"Completed! Copied N images."）；同一个功能的三个中文名（手动分拣/手动排序/手动分类）统一为「手动排序」，与「自动分类」对仗；全局「色彩分析」悬浮条在没有可分析图片时不再以「0/0 0%」的假死样子打开或滞留；小图库扫描不再一秒内叠两条提示；自动分类执行栏的运行按钮上方去掉约 240px 空洞；排序恢复横幅的 Resume/Discard 按钮终于可翻译。

### Notes / 注意
- No user workflow, default sort/copy behavior, backend API contract, DOM id, or destructive action default was changed in this first stage.
  - 首阶段未改变用户工作流、排序/复制默认行为、后端 API 契约、DOM id 或危险动作默认值。
- Release package build, `lazy_release_qa.py`, and real portable boot smoke are still pending the next phase gate.
  - release package 构建、`lazy_release_qa.py`、真实 portable 启动 smoke 仍等待下一阶段门。

## [3.4.3] - 2026-06-12

ToriiGate「详细NL」不再输出半截 JSON：模型原始 JSON 在写入点解析为纯句子，旧的脏数据由迁移自动清洗；WD14+ToriiGate 改为两阶段流水线（先全部打标→卸载→再描述），修复整机黑屏/崩溃。合集支持批量加入（多选面板按钮 + 扫描完成一键建合集），Dataset Maker 补上 Smart Tag 并重做 Split 比较编辑器，浮层定位和扫描刷新也完成修复。

ToriiGate "detailed NL" captions no longer leak truncated raw JSON: model output is parsed to plain prose at the write point and a migration heals previously stored rows. WD14+ToriiGate now runs as a two-phase pipeline (tag everything, unload, then caption) — fixing whole-machine black screens. Collections gain bulk add (selection-panel button + one-click collection after scan), Dataset Maker gains Smart Tag and a rebuilt Split comparison editor, and popup positioning plus scan refresh behavior are fixed.

### Fixed / 修复
- **"Detailed NL" captions were truncated raw JSON / 「详细NL」输出半截 JSON**: ToriiGate is JSON-finetuned and often answers `{"description": ..., "tags": ...}`; the pipeline stored that raw text (cut off at 160 tokens) into `nl_caption`/`ai_caption`, so exports contained broken JSON. Output is now sanitized at the write point (full parse → truncated-string recovery → wrapper strip), prompts explicitly forbid JSON, the detailed token budget is 512, and the cloud-VLM `nl_caption` path parses JSON-shaped replies too. **Migration 019** cleans previously stored rows (idempotent, conservative — only JSON-shaped text is touched).
  - ToriiGate 是 JSON 重度微调模型，常回 `{"description": ..., "tags": ...}`；流水线把这段原文（且在 160 token 处截断）直接存进 `nl_caption`/`ai_caption`，导出自然是烂的。现在写入点强制解析为纯句子（完整解析→半截字符串恢复→剥壳兜底），提示词明确禁止 JSON，详细模式 token 上限提到 512，云端 VLM 的 `nl_caption` 路径同样解析 JSON 形态回复。**迁移 019** 自动清洗历史脏数据（幂等、保守，只动 JSON 形态文本）。
- **Whole-machine black screens during WD14+ToriiGate / WD14+ToriiGate 跑图整机黑屏**: both models used to load up front and stay resident together; on mid-VRAM cards ToriiGate's GPU load failed and fell back to CPU **float32 (~20+GB RAM)**, taking the whole OS down. The pipeline is now two-phase — WD14 tags everything, releases its session, only then does ToriiGate load with the full GPU. Plus three guards: a GPU pre-flight headroom check, a CPU dtype guard (fp32 only with ~24GB+ free RAM, bf16 with ~13GB+, otherwise a clear error instead of an OS crash), and periodic memory-pressure checks during captioning. Booru tags are persisted even if the caption phase fails to load. Thresholds tunable via `SD_TORIIGATE_*` env vars.
  - 此前两个模型开跑就同时驻留；中等显存的卡上 ToriiGate GPU 加载失败后以 **float32 回退到 CPU（吃 20+GB 内存）**，直接把系统干崩。现在改为两阶段：WD14 全部打完标→释放会话→ToriiGate 独占全部显存再加载。另加三道防护：GPU 余量预检、CPU 精度守门（空闲内存 ~24GB+ 才用 fp32，~13GB+ 用 bf16，再不够给出明确报错而不是让系统崩溃）、描述阶段周期性内存压力检查。描述阶段加载失败时已打的 booru 标签照常落库。阈值可用 `SD_TORIIGATE_*` 环境变量调整。
- **Caption editor: NL text missing, tag colors missing / 字幕编辑器看不到 NL、标签没颜色**: "Both"/"Natural Language" modes showed only tags because one seeding path ignored the stored `ai_caption` fallback; fixed. Tag chips in the caption editor now carry the 14-category danbooru colors (artist/character/copyright/...), and switching content mode refreshes the preview immediately.
  - 「两者」/「自然语言」模式只显示标签——其中一条数据填充路径漏掉了 `ai_caption` 兜底，已修。字幕编辑器里的标签芯片现在带 14 类 danbooru 分类颜色，切换内容模式即时刷新预览。
- **Popup positioning + collection picker / 浮层定位与加入合集**: selection-panel "Add to collection" now opens the picker, and Gallery right-click menus / collection pickers / Tools / update popups / autocomplete share one viewport-safe positioner that handles UI zoom and screen edges.
  - 多选面板「加入合集」现在会打开选择器；图库右键菜单、合集选择器、Tools、更新弹窗、自动完成统一使用视窗安全定位，处理 UI 缩放与屏幕边界。
- **Dataset Maker Split UI / Dataset Maker 分割比较界面**: Split is now a two-card comparison editor with image previews, separate Booru and natural-language fields, labels, open-next/close actions, and no overlap with the base editor controls.
  - 「分割」改成双卡比较编辑器：图片预览、Booru 与自然语言独立字段、清楚标签、打开下一张/关闭操作，并且不会被原编辑器按钮遮挡。
- **Disk usage and scan completion refresh / 磁盘占用与扫描完成刷新**: cache/runtime usage reports exact byte counts from an iterative `os.scandir` scan instead of "Large / not fully scanned"; completed scans refresh the folder tree automatically.
  - 缓存/运行时占用改用迭代式 `os.scandir` 精确扫描并显示真实数值，不再显示「较大 / 未完整扫描」；扫描完成后 Folders 树自动刷新。
- **Training-purpose tag filtering / 训练用途标签过滤**: Smart Tag purpose filtering now applies to the final caption and stored tag rows. The rule is conservative because official Kohya/Diffusers docs define caption mechanics, not a universal LoRA-purpose deletion table: Style removes only clearly style/artist-like general tags; Character removes detected character names only when a trigger word is set; General/Concept preserve context.
  - Smart Tag「训练用途」现在真正作用到最终 caption 与落库 tag rows。规则保守，因为 Kohya/Diffusers 官方文档定义的是 caption 机制，不是 LoRA 用途删标表：Style 只移除明确像风格/画师的 general tags；Character 只有设置 trigger word 时才移除检测到的角色名；General/Concept 保留上下文。
- **`@xxx` / `artist:xxx` recognized as artist tags / `@xxx`、`artist:xxx` 识别为画师标签**: Anima-style `@name` and SDXL-style `artist:name` prompts now categorize (and color) as artist/style instead of "general".
  - Anima 的 `@名字`、SDXL 的 `artist:名字` 风格提示词现在归入画师分类并显示对应颜色，不再当普通标签。

### Added / 新增
- **ToriiGate options + tag grounding / ToriiGate 参数与标签辅助**: Smart Tag's ToriiGate mode gains a "description length" select (detailed by default, brief available) and a default-on "ground with booru tags" toggle that feeds phase-one WD14 tags into ToriiGate for more accurate descriptions.
  - Smart Tag 的 ToriiGate 模式新增「描述长度」选择（默认详细，可选简短）和默认开启的「以 booru 标签辅助」开关——把第一阶段 WD14 的标签喂给 ToriiGate 做参照，描述更准。
- **Bulk add to collection / 批量加入合集**: new `POST /api/collections/{id}/items/bulk` accepts explicit ids or a selection token (whole filtered scope); the multi-select panel gains an "Add to collection" button; the right-click picker now uses one bulk call instead of N requests.
  - 新增批量接口，支持显式 id 列表或筛选范围 token；多选面板新增「加入合集」按钮；右键加入合集也改为一次批量调用。
- **One-click collection after scan / 扫描完成一键建合集**: when a scan imports new images, the "what's next" banner offers "Create collection" — names it after the folder and bulk-adds everything just imported, so separate datasets stop blurring together in the gallery.
  - 扫描导入新图后，完成横幅新增「建立合集」按钮——按文件夹命名并把刚导入的图片批量加入，不同数据集不再混在一起。
- **VLM caption generation parameters in UI / VLM 描述生成参数进界面**: caption `max_tokens` (was hardcoded 1024) and `temperature` (was 0.3) are now configurable in VLM Advanced Settings, alongside previously backend-only `retry_delay`, `max_image_size`, and the NSFW retry prompt.
  - 描述用的 `max_tokens`（此前写死 1024）和 `temperature`（0.3）现在可在 VLM 高级设置里调，同时补上后端早已支持但界面缺失的重试间隔、最大图片尺寸、NSFW 重试提示词。
- **Multi-line, persistent custom templates / 自订模板多行+记忆**: export template override fields are now textareas — free words, spaces, and blank lines around `{placeholders}` survive rendering; the field content persists across reloads instead of resetting to default.
  - 模板覆盖输入框改为多行——`{占位符}` 周围的自由文字、空格、空行都会保留进输出；内容跨刷新记忆，不再每次回到默认。
- **Smart Tag VLM jobs force `nl_caption` output / Smart Tag 强制自然语言输出格式**: per-job VLM config now pins `output_format=nl_caption`, so presets configured for JSON analysis can't corrupt caption runs.
  - 每个任务的 VLM 配置强制 `output_format=nl_caption`，为 JSON 分析配置的预设不会再污染描述任务。
- **Dataset Maker Smart Tag + clearer entry points / Dataset Maker Smart Tag 与入口整理**: Dataset Maker's right side now exposes Smart Tag. Mass Tag Editor opens with the expected scope from its entry point (current selection from the selection panel, current filter from the filter modal), and Prompt Helper / Style Finder move under Tools to reduce navbar crowding.
  - Dataset Maker 右侧补上 Smart Tag。Mass Tag Editor 会按入口使用预期范围（多选面板=当前选择、Filter 视窗=当前筛选），Prompt Helper / Style Finder 移入 Tools，减少导航栏拥挤。

### Upgrading / 升级注意
- Migration 019 runs automatically on first start and only rewrites JSON-shaped `nl_caption`/`ai_caption` text; clean rows are untouched. ToriiGate now defaults to **detailed** descriptions (~3× slower per image than before) — switch to "brief" in Smart Tag's ToriiGate options if you preferred the old speed.
  - 迁移 019 首次启动自动执行，只改写 JSON 形态的描述文本，干净数据不动。ToriiGate 默认改为**详细**描述（单张比以前慢约 3 倍）——想要旧速度可在 Smart Tag 的 ToriiGate 选项里切回「简短」。

## [3.4.2] - 2026-06-12

AI jobs now queue instead of failing: starting tagging / Smart Tag / VLM captioning while another AI job runs enqueues it (FIFO) and it auto-starts when the current job finishes — no more 409 "busy, come back later". The Clear Library button is back on the gallery page where you can see it. Filter presets finally have their UI, the WASD combo counter is visible again, and `/api/prompts/generate` honors `count`.

AI 任务现在会排队而不是报错：当另一个 AI 任务在跑时启动打标 / Smart Tag / VLM 描述，会自动加入队列（先进先出），当前任务结束后自动开始——不再弹 409"忙碌请稍后"。清空图库按钮回到图库页面一眼可见的位置。筛选预设终于有了界面入口，WASD 连击计数重新可见，`/api/prompts/generate` 的 `count` 参数真正生效。

### Added / 新增
- **AI job queue / AI 任务队列**: gallery tagging, Smart Tag, and VLM caption batches share a FIFO queue. A busy runtime returns `{"status": "queued", "queue_position": N}` (duplicate consecutive submits are merged with `duplicate: true`); the queue drains automatically after success, error, or cancel; each kind's cancel endpoint also removes its queued entries; pollers show "Queued #N / 排队中 #N" and an F5 while queued re-attaches the progress UI. The queue is in-memory and does not survive a restart. 409 remains only for the fail-closed sibling-status-unknown case.
  - 图库打标、Smart Tag、VLM 批量描述共用一个先进先出队列。运行中再启动会返回排队状态（连续重复提交自动合并）；当前任务成功、出错或取消后队列自动继续；各自的取消接口同时清掉排队中的同类任务；进度条显示"排队中 #N"，排队期间 F5 后进度界面自动恢复。队列在内存中，重启服务后不保留。仅"无法确认兄弟任务状态"的保守拒绝场景仍返回 409。
- **Filter presets UI / 筛选预设界面**: the save/load/delete preset logic existed since earlier versions but had no buttons — the filter editor now has a presets bar (name input, save button, preset chips with load/delete).
  - 保存/载入/删除筛选预设的逻辑早已存在但一直没有入口按钮——筛选编辑器现在有了预设栏（命名、保存、点击载入、删除）。

### Fixed / 修复
- **Clear Library button visible on the gallery page / 清空图库按钮回到图库页面**: it was hidden inside the Import modal's collapsed "Advanced options" where nobody could find it. It now sits at the right end of the gallery toolbar — always visible, danger-styled, separated from everyday controls, with the same double-confirmation flow.
  - 此前藏在导入弹窗折叠的"高级选项"里根本找不到。现在固定显示在图库工具栏最右端——红色危险样式、与常用按钮保持距离，确认弹窗流程不变。
- **Prompts `count` honored / Prompt 生成 count 参数生效**: `/api/prompts/generate` accepted `count` (1-20) but always returned one prompt. It now returns a reproducible `prompts[]` batch (fixed seed gives seed+i per slot); the single-prompt top-level response shape is unchanged for existing callers.
  - `/api/prompts/generate` 此前接受 `count`（1-20）却永远只回一条。现在返回可复现的 `prompts[]` 批量（固定 seed 时第 i 条用 seed+i）；顶层单条响应结构保持不变。
- **WASD combo counter visible again / WASD 连击计数重新可见**: the combo kept counting after every successful sort action, but its display element was accidentally dropped in the v2.6.0 markup restructure — restored.
  - 连击其实一直在计数，但其显示元素在 v2.6.0 重构时被误删——已恢复。
- **VLM batch start no longer blocks the server / VLM 批量启动不再阻塞服务器**: counting a large filtered selection at batch start ran on the event loop; it now runs in a worker thread.
  - 批量启动时统计大筛选集的查询此前跑在事件循环上，现已移入工作线程。
- **/api/dataset/translate docs match reality / 翻译接口文档与实现一致**: the docs described request fields and per-item error semantics that never existed; rewritten to the real VLM/external provider contract (no behavior change).
  - 文档此前描述了从不存在的请求字段与逐条错误语义；已按真实的 VLM/外部翻译提供方契约重写（行为无变化）。
- **Model Manager manual-upgrade hint / 模型管理器升级提示**: a static hint now explains that downloaded models live in the old folder's `data` directory when upgrading by unzipping into a new folder — nothing is lost, copy the folder over.
  - 模型管理器新增固定提示：手动解压新版本到新文件夹后模型"全部缺失"时，模型其实都在旧文件夹的 `data` 目录里，整个复制过来即可恢复。

### Upgrading / 升级注意
- No database migration. The AI-job 409 "busy" contract is gone for the three start endpoints — third-party scripts (if any) should treat `{"status": "queued"}` as success-pending instead of retrying.
  - 不含数据库迁移。三个 AI 启动接口不再返回 409"忙碌"——如有第三方脚本，请把 `{"status": "queued"}` 当作"已受理待执行"处理，无需重试。
- **Manual upgraders / 手动升级用户**: if you unzip a new release into a NEW folder, copy the old folder's entire `data` directory into it first — it holds your library database AND all downloaded models. Skipping this makes every model show "missing" (nothing is actually lost).
  - 如果你是解压新 zip 到**新文件夹**升级：请先把旧文件夹的整个 `data` 目录复制过去——里面有你的图库数据库和所有已下载模型。不复制的话所有模型会显示"缺失"（其实什么都没丢）。

### Verified, no change needed / 验证无需修改
- The CLIP similarity ANN index roadmap item was already shipped in v3.3.2 (hnswlib top-k bypass with exact re-scoring + persisted vector cache; 50k-image exact search measured at ~13ms). The optional hnswlib accelerator stays out of the default install on purpose — wheels are not guaranteed on every platform and the exact path is already fast.
  - CLIP 相似度 ANN 索引这一路线图项目其实在 v3.3.2 已上线（hnswlib top-k 加速 + 精确重打分 + 持久化向量缓存；5 万图精确搜索实测约 13ms）。可选的 hnswlib 加速器刻意不进默认安装——并非所有平台都有预编译包，且精确路径已经够快。

## [3.4.1] - 2026-06-11

Smart Tag now honors "skip images that already have AI tags": a new default-on checkbox skips already-tagged gallery images (no tagger call, no VLM caption), shows a skipped count in progress and the completion message, and can be unchecked to re-tag. Previously the documented `skip_existing` option was accepted but never applied. Also fixes three non-functional UI surfaces: the SAM3 confidence slider, the Quick Auto Censor button, and Analytics tag clicks.

Smart Tag 现在真正支持"跳过已有 AI 标签的图片"：新增默认勾选的选项，已标记的图库图片会被直接跳过（不跑 tagger、不跑 VLM），进度与完成信息显示跳过数量；想重新打标取消勾选即可。此前文档中的 `skip_existing` 参数虽被接受但从未生效。同时修复三处"假功能"界面：SAM3 置信度滑块、一键自动打码按钮、统计面板标签点击。

### Added / 新增
- **Smart Tag skip-existing**: skips DB images whose `tagged_at` marker is set (same definition as the gallery's untagged filter — an image tagged with zero matches still counts as tagged). Applies to both selected images and filter/selection scopes; Dataset Maker local-file sources are never skipped. Progress payload gains a `skipped` count. On a tag-state lookup failure the run fails open and processes everything rather than silently dropping work.
  - **Smart Tag 跳过已标记**：以 `tagged_at` 标记判定（与图库"未标记"筛选同一定义；打过标但零命中的图也算已标记）。选中图片与筛选范围都生效；数据集制作的本地文件来源不受影响。进度新增 `skipped` 计数；查询失败时宁可全量重打也不静默丢图。

### Fixed / 修复
- **ComfyUI runtime-generated prompts**: workflows that build the positive prompt at runtime (e.g. a VLM like Qwen3-VL feeding CLIPTextEncode through ShowText) no longer extract a stale cached prompt from a previous run — queuing 5 runs in a batch used to stamp all 5 images with the prompt of an older, different image. The parser now resolves current-run literals upstream first (including DanbooruGallery selections, the actual source post of the run) and only falls back to display caches when nothing else is recoverable. Re-parse affected images via the preview window's "Re-read info" or by rescanning the folder.
  - **ComfyUI 运行时生成的提示词**：正向提示词在运行时生成的工作流（如 Qwen3-VL 经 ShowText 接入 CLIPTextEncode）不再抽到上一轮的陈旧缓存——以前一次排队 5 张会让 5 张全部带上更早另一张图的提示词。解析器现在优先回溯本轮的字面值（包括 DanbooruGallery 的本轮选图），全部不可得时才退回显示缓存。受影响的图片可用预览窗"重新读取信息"或重新扫描该文件夹刷新。
- **SAM3 confidence slider now works**: the censor editor's confidence slider was sent to the API but never consumed — every refinement ran at fixed thresholds regardless of the slider. The value now gates both the mask score and the text-prompt presence check; low-confidence refinements fall back to bounding-box censoring (counted separately in the UI). `/api/censor/refine-mask` and per-item batch overrides accept the new optional `sam3_confidence` field.
  - **SAM3 置信度滑块真正生效**：打码编辑器的置信度滑块此前虽随请求发送但后端从未使用——无论怎么调，细化都按固定阈值跑。现在滑块同时控制掩码得分与文本提示存在性两道门槛；低置信度的细化会退回边界框打码（UI 单独计数）。`/api/censor/refine-mask` 与批量逐项覆盖均支持新增的可选 `sam3_confidence` 字段。
- **Quick Auto Censor button restored**: the one-click "detect + censor the whole queue" flow had a live handler and help copy but the button itself was missing from the page, making the documented feature unreachable. The button is back in the censor sidebar's Auto Detect card; the underlying pipeline was audited end-to-end and needed no repairs.
  - **一键自动打码按钮恢复**：「检测+打码整个队列」的一键流程有完整的处理逻辑和帮助文案，但页面上的按钮本身丢失，文档承诺的功能无法触达。按钮已恢复到打码侧栏的自动检测卡片中；底层流程经逐行审计无需修复。
- **Analytics tag click no longer crashes**: clicking a tag in the Analytics panel threw a silent error against a removed DOM element — the filter was applied internally but the modal never closed, the gallery never reloaded, and the active-tag chip never appeared. Tag clicks now use the same renderer as the rest of the tag filter UI.
  - **统计面板标签点击不再崩溃**：在统计面板点击标签会对一个已被移除的 DOM 元素抛出静默错误——筛选内部已生效，但弹窗不关闭、图库不刷新、标签条也不出现。现在与其余标签筛选 UI 使用同一渲染路径。

### Upgrading / 升级注意
- No database migration. If you routinely re-tag existing images, uncheck the new "Skip images that already have AI tags" box in the Smart Tag dialog.
  - 不含数据库迁移。如果你习惯对已标记图片重新打标，请在 Smart Tag 对话框中取消勾选"跳过已有 AI 标签的图片"。

## [3.4.0] - 2026-06-10

Full-pipeline reliability release driven by a three-track audit (frontend UI/UX, backend, end-to-end pipeline). Tag categories are correct again (clothing tags no longer leak into "background", protecting LoRA caption exports), bulk tag operations and AI jobs now cover exactly the scope you filtered, long-running jobs report real errors instead of fake success and survive page reloads, and censored images refresh their thumbnails immediately.

由三路全面体检（前端 UI/UX、后端、端到端流程）驱动的可靠性大版本。标签分类恢复正确（服装类标签不再被误判为"背景"，保护 LoRA caption 导出）；批量标签操作与 AI 任务的作用范围与你筛选的完全一致；长任务出错时如实报错、刷新页面后可恢复；打码保存后缩略图立即更新。

### Fixed / 修复
- **Tag categorization regression**: common outfit/body/action tags (tank_top, pencil_skirt, winter_coat, holding_egg…) were misrouted to "background" since v3.3.3; dataset export "remove background tags" could silently strip clothing tags from LoRA training captions. Category rules reordered with a garment veto and locked by regression tests.
  - **标签分类回归**：v3.3.3 起 tank_top、pencil_skirt、winter_coat 等常见服装/动作标签被误分到"背景"，数据集导出勾选"移除背景标签"时会悄悄删掉训练 caption 里的服装标签。已重排分类规则并用回归测试锁定。
- **Bulk tag operations skipped images**: mass remove/find-replace/cleanup committed per chunk while paging the same shrinking filter — with >500 matches roughly half were silently skipped. All bulk scopes (tags, Smart Tag, VLM batch) now snapshot matching IDs before mutating.
  - **批量标签操作漏图**：批量移除/查找替换边改边翻页，超过 500 张时约一半被静默跳过。现在所有批量范围先快照 ID 再修改。
- **Sorting scope fidelity**: Auto-Separate "Copy from Gallery", WASD manual sort, and batch-move now honor collection, folder, star-rating, has-metadata, exclude-prompts/colors, and brightness/color filters — the moved set equals what the gallery shows, and the "matches gallery" indicator is truthful.
  - **整理范围保真**：自动分流"从图库复制"、WASD 手动整理与批量移动现在完整继承合集/文件夹/星级/排除词/明暗等筛选，移动范围与图库所见一致，"与图库筛选一致"指示不再误报。
- **Job reliability overhaul**: scan progress no longer freezes when polled during startup; Dataset Maker "Tag all" attaches the real progress bar; aesthetic/artist batch crashes show errors instead of success toasts; Smart Tag and VLM batches retry transient network errors, resume after F5 (cancel reachable again), and VLM batch covers the full filtered set instead of only the loaded page; completed VLM batches no longer pop open a closed preview window.
  - **任务可靠性整顿**：扫描刚启动时轮询不再卡死；数据集制作"全部打标"接上真实进度条；美学/画师批次崩溃时如实报错而非显示成功；Smart Tag 与 VLM 批次可重试瞬时网络错误、F5 后可恢复并能取消、VLM 范围覆盖全部筛选结果而非仅已加载页；VLM 完成后不再自动弹出已关闭的预览窗。
- **One AI job at a time**: gallery tagging, Smart Tag, and VLM caption batches are now mutually exclusive under one coordinator (409 with a clear bilingual message), preventing double GPU model loads and caption double-writes.
  - **同时只跑一个 AI 任务**：图库打标、Smart Tag 与 VLM 批量描述纳入同一协调器互斥（409 + 双语提示），避免 GPU 双载模型与 caption 重复写入。
- **Censored thumbnails refresh immediately**: thumbnail URLs are now versioned by file modification time, so overwriting an image in Censor Edit updates its gallery thumbnail instead of showing the uncensored cached version for up to 24 hours.
  - **打码后缩略图立即更新**：缩略图 URL 按文件修改时间加版本号，打码覆盖保存后图库立即显示已打码图，不再被浏览器缓存 24 小时。
- **Exact prompt exclusion is exact**: excluding "cat" in exact mode no longer hides "catgirl"/"scattered".
  - **精确排除词真正精确**：exact 模式排除 "cat" 不再连 "catgirl"/"scattered" 一起隐藏。
- **Desktop UX polish**: Tools menu opens at the right position on 2K/4K auto-zoom; "Teach categories" from the preview window closes it before opening Prompt Lab; "Build prompt from this image" works for older images outside the recent-200 catalog; large model downloads no longer show a false "stalled" warning after 4 minutes; Browse button no longer triple-fires; filter summaries keep their colons and missing translations were filled in.
  - **桌面体验打磨**：2K/4K 自动缩放下 Tools 菜单定位正确；预览窗内"教分类"会先关闭预览再打开 Prompt Lab；"用此图构建 Prompt"对 200 张目录之外的旧图也有效；大模型下载不再 4 分钟后误报"卡住"；浏览按钮不再一次触发多次；筛选摘要冒号与缺失的中文翻译已补齐。

### Upgrading / 升级注意
- No database migration. Existing libraries, image files, captions, model files, tags, and ratings are untouched.
  - 不含数据库迁移。既有图库、图片文件、caption、模型文件、标签与评分不受影响。
- API note: starting a tagging/Smart-Tag/VLM job while another runs now returns 409 (previously sometimes 400).
  - API 提示：AI 任务互斥冲突现在统一返回 409（此前部分场景为 400）。

## [3.3.4] - 2026-06-10

Focused Gallery/Reader usability release after v3.3.3. The preview modal now behaves like a real inspector for continuous image reading: common metadata stays visible, the content pane keeps its scroll position when switching images, and low-frequency handoff/analysis actions no longer push the prompt out of the way. This release also finishes category/purpose copy flows and Prompt Lab image-tag recipes, with 2K viewport fixes for right-side menus.

v3.3.3 后的 Gallery / Reader 可用性修复版。预览弹窗现在更像真正的连续读图 inspector：常用元数据保持可见，切换图片时正文阅读位置不会重置，低频交接/分析按钮不会再把 Prompt 挤下去。本版同时补完分类/用途型复制与 Prompt Lab 图片标签配方，并修正 2K 视口下右侧菜单定位。

### Fixed / 修复
- **Gallery preview inspector**: fixed header + independent scroll body; Copy and Tools menus replace the always-visible action rows.
  - **图库预览 inspector**：固定头部 + 独立正文滚动；Copy 与 Tools 菜单替代常驻动作按钮行。
- **Preview scroll retention**: previous/next image navigation preserves the information-pane reading position.
  - **预览切图保留阅读位置**：上一张/下一张切换会保留信息区阅读位置。
- **2K right-edge menu placement**: Gallery context menus stay near right-side images and inside the viewport; modal Tools and close controls no longer overlap.
  - **2K 右侧菜单定位**：图库右键菜单贴近右侧图片且保持在视口内；弹窗 Tools 与关闭按钮不再重叠。
- **Purpose prompt copy**: Gallery/Reader category copy can emit clean training captions, image-search keywords, and category-specific tag prompts.
  - **用途型 Prompt 复制**：Gallery / Reader 分类复制可输出干净训练 caption、搜图关键词与按分类的 tag prompt。
- **Prompt Lab image recipe**: selected gallery images can seed a categorized prompt recipe and build a cleaned prompt with quality/meta noise removed when requested.
  - **Prompt Lab 图片配方**：可用图库图片生成分类 prompt 配方，并按需去掉质量词/元信息噪音。

### Upgrading / 升级注意
- No database migration. Existing libraries, image files, captions, model files, tags, and ratings are untouched.
  - 不含数据库迁移。既有图库、图片文件、caption、模型文件、标签与评分不受影响。

## [3.3.3] - 2026-06-09

Deep UI/UX overhaul release. The app now follows the real image workflow more closely:
Gallery / Reader → Sort → Censor Edit → Similar → Dataset, with Prompt Lab and Artist ID
behind Tools. Settings & Models is now the single door for models, sound, UI scale, and
AI defaults; preview and selection surfaces expose the next pipeline step instead of
dead-ending. Backend features that already existed but had no UI are now reachable
(star ratings, per-image score/colors/artist/caption actions, update proxy/channel,
Prompt Lab data tools, VLM provider detect and local model delete). The duplicate Gallery
AI Tag and Dataset Smart Tag entry points now share one backend coordinator, guarded by
a LoRA caption golden test so existing training captions stay stable. Post-validation QA
also tightened first-run desktop readability, desktop pipeline-nav labels, Censor Edit cursor
alignment under UI scale, filtered selection scope, Queue Manager gallery-filter scope/counts,
and VLM/Color single-image wiring.
This final pass also adds category-aware tag copying from Gallery/Reader, a Prompt Lab
category board for recategorizing tags, and smarter tagger-vocab classification so every
local tagger CSV tag has a frontend category.

深度 UI/UX 大改版。应用现在更贴近真实图片工作流：图库 / 读图 → 整理 → 打码编辑 →
相似图 → 数据集，Prompt Lab 与画师识别收进 Tools。设置与模型成为统一入口，集中管理模型、
声音、界面缩放与 AI 默认值；预览弹窗和选择面板会直接给出下一步操作，不再成功后断线。
此前后端已存在但前端没有入口的能力已接上（星级评分、单图美学/颜色/画师/描述、更新代理/通道、
Prompt Lab 数据工具、VLM provider 自动识别与本地模型删除）。Gallery AI Tag 与 Dataset Smart Tag
也改由同一个后端协调器管理，并用 LoRA caption golden test 锁住既有训练 caption 输出。
发布验证后又补强了首次桌面入口可读性、桌面流程导航文字、打码编辑光标对齐、筛选选择范围、
Queue Manager 图库筛选范围与计数，以及 VLM / 单图颜色分析的前后端接线。
最终收尾还加入了 Gallery / Reader 按分类复制标签、Prompt Lab 分类面板，以及更完整的
tagger 词库分类，让本地 tagger CSV 里的 tag 都能落到前端分类。

### Added / 新增
- **Pipeline handoffs and next-step CTAs**: preview modal handoffs now send an image to Censor Edit, Similar, Dataset Maker, Collections, Prompt Helper, or Reader; scan/tag/sort success states show persistent next-step CTAs instead of transient toasts.
  - **流程交接与下一步 CTA**：预览弹窗可把图片送到打码编辑、相似图、Dataset Maker、合集、Prompt Helper 或读图；扫描 / 打标 / 整理完成后显示持续的下一步入口，不再只靠一闪而过的 toast。
- **Settings & Models home**: the old setup entry is now a Settings door with sound mute, UI scale, AI default persistence/reset, model guidance, bulk model download, and disk usage in one place.
  - **设置与模型主页**：旧的功能准备入口改成统一设置门，集中声音静音、界面缩放、AI 默认值保存/重置、模型指引、批量模型下载与磁盘占用。
- **Previously invisible backend features now have UI**: user star ratings, per-image Score / Colors / Artist / Caption actions, VLM provider auto-detect, update proxy/channel settings, Prompt Lab recategorize/delete tools, and local Ollama VLM model delete.
  - **此前没有前端入口的后端能力已接上**：用户星级评分、单图美学 / 颜色 / 画师 / 描述、VLM provider 自动识别、更新代理/通道设置、Prompt Lab 重新分类/删除工具、本地 Ollama VLM 模型删除。
- **Category-aware tag copy**: Gallery context actions and Reader copy controls can now copy all tags or only Appearance, Clothing, Pose, Scenery, Style, Quality/Meta, or Unclassified tags.
  - **按分类复制标签**：图库右键操作与 Reader 复制控件现在可复制全部标签，或只复制外观、服装、姿势、场景、风格、质量/元信息、未分类标签。
- **Prompt Lab category board**: copied/read tags can be opened in Prompt Lab for quick category review and manual recategorization.
  - **Prompt Lab 分类面板**：复制/读取到的标签可以送进 Prompt Lab，快速检查分类并手动调整。

### Changed / 变更
- **Navigation and information architecture**: core tabs are now ordered around the pipeline, while Prompt Lab and Artist ID live under Tools. Censor naming is standardized as **Censor Edit / 打码编辑**.
  - **导航与信息架构**：核心标签按流程排序，Prompt Lab 与画师识别收进 Tools。打码功能命名统一为 **Censor Edit / 打码编辑**。
- **Unified tagging coordinator**: Gallery `/api/tag/*` and Dataset `/api/smart-tag/*` now share a `TaggingPipelineService` coordinator and cannot run two heavy tagger/VLM jobs independently at the same time.
  - **统一打标协调器**：Gallery `/api/tag/*` 与 Dataset `/api/smart-tag/*` 现在共用 `TaggingPipelineService` 协调器，避免两个重型打标 / VLM 任务各自独立并发。
- **Noise reduction via progressive disclosure**: Queue Manager filters, Dataset notices, Censor shortcut hints, caption editor secondary tools, and Gallery selection export/remove actions are collapsed until needed.
  - **渐进展开降低噪音**：Queue Manager 筛选、Dataset 提示、打码快捷键、caption 编辑器次级工具、图库选择面板的导出/移除动作都默认收起，需要时再展开。

### Fixed / 修复
- **Static asset cache-busting**: frontend JS/CSS served by the backend now carries version cache-busting/no-cache behavior so upgrades do not silently reuse stale UI files.
  - **静态资源缓存失效**：后端提供的前端 JS/CSS 现在跟随版本做缓存失效 / no-cache，升级后不会静默继续用旧 UI 文件。
- **Overlapping background progress bars**: scan/tag/reconnect/file-operation progress bars now occupy distinct slots.
  - **后台进度条不再重叠**：扫描、打标、重连、文件操作进度条现在使用不同位置。
- **Selection and handoff cleanup**: bulk handoffs clear stale gallery selection where appropriate, and selection/context-menu/Dataset handoff paths now share the same helper.
  - **选择与交接清理**：批量交接后会按需清理图库旧选择，选择面板 / 右键菜单 / Dataset 交接路径共用同一 helper。
- **Post-validation QA fixes**: Censor Edit brush cursor now stays under the pointer at UI scale 130% and canvas zoom 150%; first-run desktop entry points and the main pipeline nav labels stay readable at laptop widths; filtered selection now preserves collection, folder, metadata, user-rating, and exclusion scope; Queue Manager's "Use Gallery Filters" resolves through backend selection-token/chunk and keeps its dynamic count stable; single-image Color updates flat Gallery state; and VLM settings preserve the with-tags prompt.
  - **发布验证后的 QA 修复**：打码编辑笔刷光标在 UI 130% 与画布 150% 缩放下仍贴合指针；首次进入时「导入图片 / AI 打标签」与主流程导航文字在桌面宽度保持可读；筛选选择范围保留合集、文件夹、元数据、用户星级与排除条件；Queue Manager 的「使用图库筛选」改走后端 selection-token/chunk，动态计数不会被翻译刷新重置；单图颜色分析会即时更新图库状态；VLM 设置会保存带 tags 的 prompt。
- **Tagger CSV category coverage**: WD14, PixAI, EVA02, and Oppai Oracle local CSV vocab tags now resolve to frontend categories with zero `unknown` entries; user-made tags outside known vocab can still remain `unknown`.
  - **Tagger CSV 分类覆盖**：WD14、PixAI、EVA02 与 Oppai Oracle 本地 CSV 词库现在全部能落入前端分类，`unknown` 为 0；不在已知词库里的用户自造 tag 仍可保留为 `unknown`。

### Internal / 内部
- **LoRA caption golden gate**: added deterministic tests for Smart Tag caption assembly, Gallery tag export, Dataset export, and export preview before the tagging coordinator merge.
  - **LoRA caption golden gate**：在合并打标协调器前，为 Smart Tag caption 组装、Gallery 标签导出、Dataset 导出与导出预览加入确定性测试。
- **CSV vocabulary gate**: release tests now scan local tagger `selected_tags.csv` files and fail if any known tag falls through to `unknown`.
  - **CSV 词库闸门**：发布测试会扫描本地 tagger 的 `selected_tags.csv`，任何已知 tag 落到 `unknown` 都会失败。

### Upgrading / 升级注意
- **Zero manual steps.** No database schema change ships in v3.3.3. Preferences added in this release use browser `localStorage`; existing libraries and model files are untouched.
  - **零手动操作。** v3.3.3 不包含数据库结构变更。本次新增偏好使用浏览器 `localStorage`；既有图库与模型文件不受影响。

## [3.3.2] - 2026-06-08

Sort & Cull Workbench release. The Manual Sort tab becomes a multi-mode culling hub: it keeps
the fast WASD slot-sort and adds an **A/B 擂台 King-of-Hill** showdown plus a **留/汰 Keep-Reject**
quick-cull, both with SD-aware tooling (per-image metadata chips, a differences-only compare
strip, and synchronized pixel-peep zoom) that a generic asset manager structurally can't match.
Large libraries also feel faster — bulk delete / remove run as cancelable background jobs
(export runs in the background too), thumbnails yield to active scans, and the similarity
vector cache persists across restarts; the AI runtime guard gains concurrency groundwork
(still serialized by default). Plus an adaptive UI scale for high-res
desktops and a batch of UI/UX and bug fixes. No functionality limits were added.

Sort & Cull 工作台版本。手动分拣页升级成多模式精挑中心：保留快速 WASD 槽位分拣，新增
**A/B 擂台**（擂主对挑战者）与 **留/汰 快筛** 两种模式，都带 SD 专属工具（每图元数据芯片、
只显示差异的对比条、同步像素级缩放）——这是通用素材管理器结构上做不到的。大图库也更顺：
批量删除 / 移除改为可取消的后台任务（导出也在后台运行），缩略图在扫描时自动让路，相似度
向量缓存可跨重启保留，AI 运行守卫获得并发打底（默认仍串行）。另含高分屏自适应缩放与一批 UI/UX 与 bug 修复。
未新增任何功能上限。

### Added / 新增
- **Sort & Cull Workbench (Manual Sort redesign)**: the Manual Sort tab is now a switchable hub. The existing WASD slot-sort is preserved as one mode, and the start button and keyboard map adapt to the active mode.
  - **Sort & Cull 工作台（手动分拣重构）**：手动分拣页现在是可切换的多模式中心。原有的 WASD 槽位分拣保留为其中一种模式，开始按钮与键位会随当前模式自适应。
- **A/B 擂台 King-of-Hill showdown**: a champion image stays on screen and faces the next challenger; pick the winner with ← / → (↑ skip, Z undo, Esc exit). Each fighter shows real SD metadata chips (sampler / CFG / steps / seed / checkpoint / size / aesthetic) and a champion win-streak (👑 连胜 ×N). The winner can be routed to a Collection or Favorites — non-destructive and opt-in.
  - **A/B 擂台（擂主守擂）**：擂主留在画面上迎战下一位挑战者；用 ← / → 选出胜者（↑ 跳过、Z 撤销、Esc 退出）。每位选手显示真实 SD 元数据芯片（采样器 / CFG / 步数 / 种子 / checkpoint / 尺寸 / 美学分）与擂主连胜（👑 连胜 ×N）。胜者可收入某个合集或收藏——非破坏性、需手动开启。
- **Showdown inspector (SD moat)**: a side-by-side comparator that lists only the *differing* generation params (sampler / CFG / steps / seed / scheduler / clip / denoise / model / size) and a synchronized pixel-peep zoom that scales both images to the same point.
  - **擂台检视器（SD 护城河）**：并排比对，只列出**有差异**的生成参数（采样器 / CFG / 步数 / 种子 / 调度器 / clip / denoise / 模型 / 尺寸），并提供把两张图缩放到同一位置的同步像素级放大。
- **留/汰 Keep-Reject cull mode**: a single-image fast first pass — → keep, ← reject, ↑ skip — with a live ♥ keep / ✕ reject tally and undo / redo. On finish, kept and rejected images route to your chosen destinations (none / Favorites / a collection), all by reference (no file move unless you ask).
  - **留/汰 快筛模式**：单图快速初筛——→ 留下、← 汰除、↑ 跳过——带实时 ♥ 留 / ✕ 汰 计数与撤销 / 重做。结束时留下与汰除的图片按你选择的去向归位（无 / 收藏 / 某合集），全部按引用处理（除非你要求，否则不移动文件）。
- **Adaptive interface scaling**: on large / high-resolution desktops the UI now scales up automatically (root zoom keyed to window width; viewports ≤1920 are untouched), with a manual override, so controls stay comfortably sized on 2560-wide and 4K screens.
  - **界面自适应缩放**：在大尺寸 / 高分辨率桌面上界面会自动放大（根 zoom 按窗口宽度调整；≤1920 的视口不变），并可手动覆盖，让 2560 宽与 4K 屏幕上的控件保持舒适大小。
- **Library Navigation**: a collapsible **Folders** tree in the gallery sidebar scopes the gallery to a folder *and everything beneath it* (recursive subtree) in one click; a **Library Roots** manager lists your image-source folders with per-root Rescan / Remove; and an opt-in (default OFF) idle auto-refresh quietly quick-imports the stalest root while you are idle (never tags; no-ops during any scan).
  - **资料库导航**：图库侧栏的可折叠「文件夹」树点一下即可把图库限定到某个文件夹**及其下所有子目录**（递归子树）；「图片来源（Library Roots）」管理器列出你的来源文件夹并可逐个重扫 / 移除；可选（默认关闭）的空闲自动刷新会在你空闲时悄悄对最久未更新的来源做 quick-import（绝不打标；任何扫描进行时跳过）。
- **CLIP image tools**: pick any two images for a **CLIP cosine-similarity** compare, or jump from any image to its top-K **near-duplicates / variants** in one click (read-only similarity endpoints; pairs with the cull workbench for de-duping).
  - **CLIP 图像工具**：任选两张图做 **CLIP 余弦相似度**比对，或从任意一张图一键跳到它的 top-K **近似 / 变体**图（只读相似度接口；配合精挑工作台可去重）。
- **Dataset Maker two-box caption editor + danbooru tag colors**: booru tags and the natural-language caption are now edited in two separate boxes (a VLM sentence and the tag list no longer contaminate each other on export); each image carries its own NL caption type; every booru tag is classified into a danbooru-style category and color-coded; and the hybrid VLM parser more reliably splits tag output from prose.
  - **Dataset Maker 双框 caption 编辑器 + danbooru 标签配色**：booru 标签与自然语言描述现在分两个框编辑（导出时 VLM 句子与标签列表不再互相污染）；每张图带自己的 NL 描述类型；每个 booru 标签都归类到 danbooru 风格类别并用颜色标注；混合 VLM 解析器更可靠地把标签与散文拆开。
- **VLM proxy support (http / https / socks)**: cloud captioning honours a configured proxy; SOCKS support is bundled (`socksio`) and a missing SOCKS dependency surfaces a clear error instead of crashing.
  - **VLM 代理支持（http / https / socks）**：云端打标会遵循配置的代理；已内置 SOCKS 支持（`socksio`），缺少 SOCKS 依赖时给出明确错误而非崩溃。
- **Kaloscope (Artist ID) GPU/CPU toggle + real ModelScope routing**: the experimental Kaloscope artist identifier gains the same GPU/CPU switch as the WD14 tagger (it was the only model hard-pinned to CUDA); CPU works (~2.1× slower). The "ModelScope" mirror now genuinely routes artist / Kaloscope / SAM3 downloads to modelscope.cn, and manual model placement is detected across HuggingFace-hub cache layouts, case-insensitive folder names, and git-clone directories.
  - **Kaloscope（画师识别）GPU/CPU 切换 + 真正的 ModelScope 路由**：实验性的 Kaloscope 画师识别器获得与 WD14 打标器一致的 GPU/CPU 开关（此前是唯一被硬绑 CUDA 的模型）；CPU 可用（约慢 2.1×）。「ModelScope」镜像现在会真正把画师 / Kaloscope / SAM3 下载指向 modelscope.cn，手动放置的模型即使是 HuggingFace-hub 缓存结构、大小写不同的文件夹名或 git-clone 目录也能识别。
- **Censor native pixel masks**: the auto-detector can produce true polygon pixel masks (YOLOv8-seg / SAM3) instead of only rectangles, with a **Precise / Box** toggle and a SAM3 refine entry to tighten an existing detection.
  - **打码原生像素遮罩**：自动检测可输出真正的多边形像素遮罩（YOLOv8-seg / SAM3），而非只有矩形，并提供**精确 / 方框**切换与 SAM3 精修入口，可把已有检测收紧。

### Performance / 性能
- **Adaptive GPU OOM backoff + parallel preprocess (WD14 + OppaiOracle)**: a batch that hits genuine CUDA out-of-memory now halves the GPU sub-batch (rebuilding the GPU session between steps) and retries on the GPU before any CPU fallback, and only halves for *real* OOM (a non-OOM GPU error skips straight to CPU instead of wastefully halving 64→1). Image decode / letterbox runs on a small bounded thread pool so the GPU is not starved between batches (inference stays serialized by the runtime guard).
  - **GPU 显存不足自适应回退 + 并行预处理（WD14 + OppaiOracle）**：真正撞到 CUDA 显存不足的批量会把 GPU 子批量减半（步骤间重建 GPU 会话）并先在 GPU 上重试，之后才回退 CPU；且只对**真正的** OOM 减半（非 OOM 的 GPU 错误直接走 CPU，不再无谓地把 64 砍到 1）。图像解码 / letterbox 跑在有界小线程池上，避免 GPU 在批次间空等（推理仍由运行守卫串行化）。
- **Hardware-aware Smart Tag batching + ToriiGate KV cache**: Smart Tag starts from a VRAM / model-aware booru batch size (not a fixed 64) so an 8GB-VRAM laptop GPU starts at a size that fits, and reacts to live memory pressure mid-run; the ToriiGate captioner turns its generation KV cache on (~2–4× faster) when free VRAM is comfortable and keeps it off on a tight GPU.
  - **硬件感知的 Smart Tag 批量 + ToriiGate KV 缓存**：Smart Tag 从显存 / 模型感知的 booru 批量起步（而非固定 64），让 8GB 显存的笔记本 GPU 一开始就用得下的尺寸，并在运行中响应实时内存压力；ToriiGate 描述模型在显存充裕时开启生成 KV 缓存（约 2–4× 更快），显存紧张时保持关闭。
- **Background bulk delete / remove (+ background export)**: deleting files from disk and removing from the gallery now run as cancelable background jobs with progress bars; batch tag export also runs in the background (coarse progress, not cancelable mid-run). Large selections no longer freeze the browser (file move was already a background job in v3.3.0).
  - **批量删除 / 移除改为后台任务（导出也在后台）**：从磁盘删除、从图库移除现在是可取消、带进度条的后台任务；批量标签导出也在后台运行（粗粒度进度，运行中不可取消）。大量选择不再卡死浏览器（移动文件在 v3.3.0 已是后台任务）。
- **Scan-aware thumbnail backpressure**: while a scan is running, thumbnail generation throttles to a small bounded pool so it stops competing with metadata parsing — scans feel faster. Idle throughput is unchanged.
  - **扫描感知的缩略图背压**：扫描进行时，缩略图生成会限制在一个有界小线程池，避免与元数据解析抢资源——扫描更快；空闲时吞吐不变。
- **AI runtime guard — concurrency groundwork**: the AI runtime guard gained the plumbing for fair priority ordering, per-job VRAM estimates, and an opt-in acquire timeout. This ships as foundation for future concurrency — the default is unchanged, so all AI work (tag / censor / similarity / aesthetic) still runs fully serialized and there is no new OOM risk.
  - **AI 运行守卫——并发打底**：AI 运行守卫新增了公平优先级排序、每任务显存估算与可选获取超时的底层管线。这是为后续并发预留的基础——默认行为不变，所有 AI 工作（打标 / 打码 / 相似度 / 美学）仍完全串行，因此不引入新的显存风险。
- **Persistent similarity vector cache**: the similarity vector matrix now persists to disk, so cold-start search skips re-reading every embedding from SQLite (verified identical to the streaming path). An experimental `hnswlib` ANN top-k index also ships (`SimilarityIndex.top_k_similar`, with exact re-rank) but is **not yet wired into the default paginated search** — opt-in groundwork for very large libraries (disable with `SD_SIMILARITY_DISABLE_ANN=1`).
  - **相似度向量缓存持久化**：相似度向量矩阵现在会持久化到磁盘，冷启动搜索不必再从 SQLite 重读全部 embedding（已验证与流式路径结果一致）。另附实验性 `hnswlib` ANN top-k 索引（`SimilarityIndex.top_k_similar`，带精确重排），但**尚未接入默认的分页搜索路径**——为超大图库预留的可选打底（用 `SD_SIMILARITY_DISABLE_ANN=1` 关闭）。

### Fixed / 修复
- **Filter "select all" no longer drops images**: ticking *select all* models or LoRAs (with no search) now means "no restriction", matching ratings / generators. Previously it sent the full explicit list, which silently excluded images with a NULL checkpoint or zero LoRAs, so "select all" returned fewer images than expected.
  - **筛选「全选」不再漏图**：勾选「全选」模型或 LoRA（且无搜索）现在表示「不限制」，与评级 / 生成器一致。此前它会发送完整明确列表，悄悄排除了 checkpoint 为空或没有 LoRA 的图片，导致「全选」反而比预期少。
- **Gallery total no longer flashes "-1"**: a count-skipped sentinel could briefly render as "-1 张图片"; it is now guarded.
  - **图库总数不再闪现「-1」**：计数被跳过的哨兵值曾短暂显示为「-1 张图片」，现已加保护。
- **Antivirus false positive on launch**: the launchers no longer spawn a hidden PowerShell window to open the browser (some AV, e.g. Huorong, flagged it as a trojan); opening the browser is now done in-process.
  - **启动时杀软误报**：启动器不再用隐藏的 PowerShell 窗口打开浏览器（部分杀软如火绒会误判为木马）；改为进程内打开浏览器。
- **Favorites survive a rescan**: favorites are now path-anchored, so re-scanning or re-indexing a folder no longer loses your hearts.
  - **收藏不怕重扫**：收藏现在以路径锚定，重扫 / 重新索引文件夹不再丢失你的红心。
- **Honest SAM3 batch counts + no 500-box cap**: batch SAM3 reports the real processed / detected counts instead of an optimistic number, and the previous 500-box ceiling is gone; folder scope and the metadata radios also clear correctly on reset.
  - **诚实的 SAM3 批量计数 + 取消 500 框上限**：批量 SAM3 报告真实的处理 / 检测数量而非乐观估计，且取消了此前 500 框的上限；重置时文件夹范围与元数据单选也会正确清除。
- **Localization gaps in the zh-CN UI**: 23 strings that still showed English are now localized, sub-UI modal labels (export / save options / queue manager / reconnect, etc.) are translated, and the zh-CN folder vocabulary is normalized.
  - **zh-CN 界面本地化缺口**：修正 23 处仍显示英文的字符串，翻译了子界面弹窗标签（导出 / 保存选项 / 队列管理 / 重连等），并统一了 zh-CN 的文件夹词汇。
- **Dropped-folder scan path**: dragging a folder onto the scan input now resolves its real path before scanning, with a browse fallback.
  - **拖入文件夹的扫描路径**：把文件夹拖到扫描输入框现在会先解析真实路径再扫描，并提供浏览兜底。
- **Auto-Separate preview & progress**: the preview grid fills the available pane height instead of a fixed two rows (no more large empty space), the image count is clamped to ≥0 with reset-on-error, and the move progress bar scrolls into view with an idle grace period.
  - **Auto-Separate 预览与进度**：预览网格现在填满可用面板高度，而非固定两行（不再有大片空白）；图片计数夹紧到 ≥0 并在出错时重置；移动进度条会滚动到可见处并保留空闲宽限。
- **Wasted-space empty states**: the Reader and Prompt Lab no longer reserve large empty columns before content loads; the Prompt Lab stats copy now points to AI tagging when there are no tags yet.
  - **空状态的空白浪费**：读图与 Prompt Lab 在内容加载前不再预留大片空列；Prompt Lab 统计在尚无标签时改为提示先做 AI 打标。
- **Censor editor layout**: fixed the 769–960px range where the toolbar went off-screen (it now stacks), and hid the editing chrome (toolbar + footer bars) in the empty no-image state so only the "select an image" card shows.
  - **打码编辑器布局**：修复 769–960px 区间工具栏跑出屏幕的问题（现在改为堆叠），并在无图的空状态下隐藏编辑外壳（工具栏 + 底栏），只显示「选择一张图片」卡片。
- **Workbench resume (A/B 擂台 + 留/汰)**: a paused A/B Showdown now shows a resume banner and resumes correctly instead of failing with a 409; 留/汰 keep/reject decisions made before a reload are no longer dropped (they are rebuilt from the saved session and still route at finish); the resume banner shows mode-appropriate info (comparisons / images left) for bracket and cull instead of slot-only folder text.
  - **工作台恢复（A/B 擂台 + 留/汰）**：暂停的 A/B 擂台现在会显示恢复横幅并正确续做，而不再以 409 失败；留/汰 在刷新前做出的留/汰决定不再丢失（从已保存会话重建，结束时仍会归位）；恢复横幅会按模式显示对应信息（剩余对决 / 待筛图片），而非只适用槽位分拣的文件夹文案。
- **Metadata-diff accuracy (showdown inspector)**: the differences-only strip now reads the scheduler under each generator's key (ComfyUI `scheduler` / A1111 `schedule_type` / NovelAI `noise_schedule`) instead of only ComfyUI's, normalizes sampler names so the same sampler across generators isn't flagged as different, and shows "No SD generation metadata to compare" instead of a misleading "Same generation params" when neither image carries generation params.
  - **元数据差异更准（擂台检视器）**：只显示差异的对比条现在能读取各生成器各自的调度器键（ComfyUI `scheduler` / A1111 `schedule_type` / NovelAI `noise_schedule`），不再只认 ComfyUI；对采样器名称做归一化（同一采样器跨生成器不再误报不同）；当两张图都没有生成参数时显示「没有可对比的 SD 生成参数」，而非误导性的「生成参数相同」。
- **Synchronized pixel-peep zoom**: the A/B zoom now maps to the same picture point on both images even when they have different aspect ratios (it corrects for object-fit letterboxing) instead of drifting to a different spot on each.
  - **同步像素级放大**：A/B 缩放现在即便两图长宽比不同也会对准同一画面位置（已校正 object-fit 留白），不再各自偏到不同位置。

### Internal / 内部
- **E2E coverage for the Workbench**: added Playwright coverage for the A/B Showdown flow and the Keep-Reject cull flow, plus a WASD slot-sort regression; the batch remove / delete / export smoke mocks were repointed at the new background-job `/start` + `/progress` endpoints.
  - **工作台 E2E 覆盖**：新增 A/B 擂台流程与留/汰快筛流程的 Playwright 覆盖，以及 WASD 槽位分拣回归；批量移除 / 删除 / 导出的 smoke mock 已改指向新的后台任务 `/start` + `/progress` 接口。
- **Cull decision-map regression tests**: backend tests assert the cull payload exposes the per-image keep/reject decision map (and clears it on undo) so resume routing stays correct.
  - **留/汰 决定映射回归测试**：后端测试断言 cull 负载会暴露每图留/汰决定映射（撤销时清除），确保恢复后的归位正确。

## [3.3.1] - 2026-06-03

UI/UX + visual release. Finishes the Favorites & Collections experience whose backend
shipped in v3.3.0 (you could click the heart but had no way to *see* what you favorited):
a left-sidebar Collections section, browse-by-collection, create / rename / delete, and a
right-click "Add to collection" with multi-select. Four features now connect — similarity
search and the WASD manual sort can target a collection, Prompt Lab and the gallery
cross-link, and collections thread through the gallery filters. Plus a full "Aurora Glass"
visual refresh (indigo→cyan accent). No functionality limits added.

UI/UX + 视觉版本。把 v3.3.0 只做了后端的「收藏与合集」补成完整体验（之前能点爱心却无处
查看）：左侧栏合集区、按合集浏览、新建 / 重命名 / 删除，以及右键「加入合集」（支持多选）。
四项功能打通——相似度搜索与 WASD 手动分拣可指向某个合集、Prompt Lab 与图库互相跳转、合集
贯穿图库筛选。另含完整「Aurora Glass」视觉翻新（靛→青强调色）。未新增任何功能上限。

### Added / 新增
- **Favorites & Collections UI**: the read / browse / manage half of the feature. A new left-sidebar Collections section lists Favorites plus your named collections with live counts; click one to browse only its images. Create, rename, and delete collections inline (the Favorites collection is protected from deletion). A right-click **Add to collection** menu supports multi-select batches.
  - **收藏与合集界面**：补上「查看 / 浏览 / 管理」这一半。左侧栏新增合集区，列出收藏与你的具名合集（带实时数量）；点一下即可只浏览该合集的图片。可就地新建 / 重命名 / 删除（收藏合集受删除保护）。右键「加入合集」菜单支持多选批量。

### Changed / 变更
- **"Aurora Glass" visual refresh**: a unified indigo→cyan accent over refined dark glassmorphism, replacing the previous amber / teal palette. Token-driven, so accents, gradients, borders, glows, focus rings, and hover states move together across every view.
  - **「Aurora Glass」视觉翻新**：统一的靛→青强调色配精修的深色玻璃拟态，取代旧的琥珀 / 青绿配色。完全 token 驱动，强调色、渐变、边框、光晕、聚焦环、悬停态在所有视图一起更新。
- **Features connect further**: similarity search can be scoped to a collection or Favorites; the WASD manual sort can drop images into a collection by reference (no file move) with undo / redo; Prompt Lab and the gallery cross-link (use a built prompt's terms as a gallery filter, and jump from an image back into the Lab).
  - **功能进一步打通**：相似度搜索可限定在某个合集或收藏内；WASD 手动分拣可按引用「收入合集」（不移动文件）并支持撤销 / 重做；Prompt Lab 与图库互相跳转（把构建好的 prompt 词条当图库筛选用，或从某张图跳回 Lab）。

### Fixed / 修复
- **Collection browse total count**: browsing a collection reported the whole library's image count as the gallery total. The cursor-path count now honors the collection filter, so the reported total matches what you see.
  - **合集浏览总数**：浏览合集时图库总数显示的是整库数量。游标路径的计数现在会遵守合集筛选，显示的总数与你看到的一致。

### Internal / 内部
- **Hermetic E2E artist runtime**: the model-manager E2E suite no longer resolves the LSNet artist runtime to a developer's real `models/artist/` checkout. Both runtime resolvers skip the legacy in-repo paths when `SD_IMAGE_SORTER_DISABLE_LEGACY_MODEL_COPY=1` (set only by the test harness; production is unchanged), so local runs match clean CI.
  - **E2E 画师运行时隔离**：model-manager E2E 不再把 LSNet 画师运行时解析到开发者本机真实的 `models/artist/` 目录。两个运行时解析器在 `SD_IMAGE_SORTER_DISABLE_LEGACY_MODEL_COPY=1` 时跳过 repo legacy 路径（仅测试环境设置，生产不变），本机结果与干净 CI 一致。

## [3.3.0] - 2026-06-02

Feature + workflow release. Three user-reported pain points fixed (file moves
now show a progress bar, new-folder scans no longer "flash back" to the previous
folder, and the crowded generator filter gained select-all / clear / invert with
shift-range). Adds Favorites & Collections, a Library Checkpoints tab, exclude-by-
prompt / exclude-by-color filters, a manual-sort cooldown, a faster similarity
search, and a tiered AI runtime scheduler. No functionality limits were added.

功能 + 工作流版本。修复三个用户反馈的痛点：移动文件重新显示进度条；指定新文件夹
扫描不再「猛回头」扫回上一个文件夹；拥挤的生成器筛选新增全选 / 清除 / 反选与
Shift 范围选取。新增收藏与合集、Library Checkpoints 分页、按 Prompt / 颜色排除的
筛选、手动分拣冷却、更快的相似度搜索，以及分层 AI 运行调度器。未新增任何功能上限。

### Added / 新增
- **Favorites & Collections**: a heart toggle on every gallery card plus named collections, exposed through a new `/api/collections` API. Membership is stored as a *reference* (no image files are copied), so toggling is instant and reversible.
  - **收藏与合集**：每张图卡上新增爱心切换，加上具名合集，经由新的 `/api/collections` API 提供。成员关系以「引用」方式保存（不复制图片文件），切换即时且可逆。
- **Library Checkpoints tab**: the Library view gained a Checkpoints facet (`GET /api/checkpoints/library`) alongside Tags and LoRAs, searchable across the full indexed library.
  - **Library Checkpoints 分页**：Library 视图在 Tags / LoRAs 之外新增 Checkpoints 分页（`GET /api/checkpoints/library`），可对整个索引库搜索。
- **Exclude by prompt / color**: gallery filters can now exclude images by prompt text and by color temperature. Active prompt chips cycle include → exclude → remove on click.
  - **按 Prompt / 颜色排除**：图库筛选新增按 prompt 文本与色温排除。已选 prompt 标签点击循环 包含 → 排除 → 移除。
- **AI runtime job snapshot**: `GET /api/system/ai-jobs` reports the live scheduler state (VRAM-exclusive vs CPU-pool jobs) for diagnostics.
  - **AI 运行任务快照**：`GET /api/system/ai-jobs` 报告实时调度状态（VRAM 独占 vs CPU 池任务）以便诊断。

### Fixed / 修复
- **File moves show a progress bar again**: moving/copying a selection runs as a background job (`/api/move/start` + `/api/move/progress`) with a cancelable progress bar, so you can tell when originals have actually been moved and it is safe to proceed.
  - **移动文件重新显示进度条**：移动 / 复制选中项改为后台任务（`/api/move/start` + `/api/move/progress`），带可取消的进度条，让你清楚知道原文件何时真正被移动、何时可以安全继续。
- **Scan no longer "flashes back" to the previous folder**: starting a scan on a new folder while a previous poll was in flight could revert progress to the old folder. A poll-generation guard now bails out stale pollers, and a second concurrent scan returns a clear "already running" toast.
  - **扫描不再「猛回头」扫回上一个文件夹**：在上一轮轮询还在进行时对新文件夹开始扫描，进度可能回退到旧文件夹。新增轮询代数守卫会丢弃过期轮询，重复扫描会返回明确的「已在运行」提示。

### Changed / 变更
- **Generator filter is manageable**: the generator / rating / checkpoint / LoRA filter groups gained Select all / Clear / Invert buttons and Shift-click range selection, so a 14-checkbox list no longer needs an autoclicker.
  - **生成器筛选更好管理**：生成器 / 评级 / checkpoint / LoRA 筛选组新增 全选 / 清除 / 反选 按钮与 Shift 点击范围选取，14 个勾选框的列表不再需要连点器。
- **Manual sort (WASD) cooldown**: an optional per-action cooldown prevents an autoclicker or held key from firing several sorts at once and scattering images.
  - **手动分拣（WASD）冷却**：可选的每动作冷却，避免连点器或长按一次触发多次分拣把图片分散乱放。
- **Censor detector default explained**: the detector picker labels **Both** as the recommended option and explains that the app auto-selects the best detector you have ready (privacy YOLO + NudeNet for the widest coverage).
  - **遮挡检测器默认说明**：检测器选择器把 **Both** 标为推荐项，并说明程序会自动选择你已就绪的最佳检测器（隐私 YOLO + NudeNet 覆盖最完整）。

### Performance / 性能
- **Faster similarity search**: repeated similarity searches reuse an in-memory, L2-normalized embedding matrix instead of re-reading and re-decoding every embedding from SQLite on each query. The streaming scan remains as an automatic fallback, so results are identical and large libraries that don't fit in memory still work. Zero new dependencies (numpy only); opt out with `SD_SIMILARITY_DISABLE_VECTOR_CACHE=1`.
  - **相似度搜索更快**：重复搜索改为复用内存中的 L2 归一化嵌入矩阵，而非每次查询都从 SQLite 重新读取并解码全部嵌入。流式扫描作为自动后备保留，结果完全一致，内存放不下的超大库仍可运行。零新增依赖（仅 numpy）；可用 `SD_SIMILARITY_DISABLE_VECTOR_CACHE=1` 关闭。
- **Tiered AI runtime scheduler**: GPU/VRAM work stays mutually exclusive, but CPU-only AI work now runs on a bounded pool instead of serializing behind GPU jobs, improving throughput when mixing tagging / censor / embedding work.
  - **分层 AI 运行调度器**：GPU/VRAM 工作仍互斥，但纯 CPU 的 AI 工作改在有界线程池上运行，不再排在 GPU 任务后面串行，混合打标 / 遮挡 / 嵌入时吞吐更好。

### Security / 安全
- **VLM endpoint scheme guard**: the captioning endpoint now rejects non-`http(s)` schemes (e.g. `file://`, `gopher://`) before connecting. Local / private / loopback endpoints (Ollama, LM Studio, llama.cpp) remain first-class and are intentionally not blocked.
  - **VLM 端点协议守卫**：captioning 端点在连接前拒绝非 `http(s)` 协议（如 `file://`、`gopher://`）。本地 / 私有 / loopback 端点（Ollama、LM Studio、llama.cpp）仍是一级支持，刻意不拦截。

### Internal / 内部
- Removed a dead GPU-confirmation branch in the tagger risk check, narrowed an over-broad `except` in the artist-model downloader, and unified the gallery grid keyboard navigation onto the shared accessibility helper (no behavior change).
  - 移除打标风险检查中的死 GPU 确认分支，收窄 artist 模型下载器中过宽的 `except`，并将图库网格键盘导航统一到共享无障碍 helper（行为不变）。

## [3.2.4] - 2026-06-02

Stability + security patch. Behavior-preserving fixes from a multi-agent code
review: heavy API routes no longer block the event loop, faster filtered
queries on large libraries, a decompression-bomb guard on dataset uploads, no
raw exceptions leaked to clients, plus a round of UI accessibility / layout /
i18n polish. No functionality limits were added.

稳定性 + 安全修补。来自多 agent 代码审查的行为保持型修正：重型 API 路由不再阻塞
event loop；大图库筛选查询更快；数据集上传新增解压炸弹防护；不再向客户端泄漏原始
异常；以及一轮 UI 无障碍 / 版面 / i18n 优化。未新增任何功能上限。

### Performance / 性能
- **Event loop no longer blocks under large libraries**: ~16 synchronous API routes (tags, sorting, colors, bulk-tag, analytics/stats) were moved off the event loop into FastAPI's threadpool, so the server stays responsive while one request does heavy SQL/CPU work.
  - **大图库下 event loop 不再卡死**：约 16 个同步 API 路由（tags / sorting / colors / 批量打标 / analytics）改到 FastAPI threadpool 执行，单一重型请求不再让整个 server 卡住。
- **Faster gallery sort/filter on large libraries**: tag-count / character-count sorts use a single `LEFT JOIN ... GROUP BY` instead of per-row correlated subqueries; exclude-tag/rating filters use `NOT EXISTS` + a new `LOWER(tag)` index; new partial indexes on `aesthetic_score` / `color_saturation`. Query results are unchanged (verified against the previous SQL).
  - **大图库排序 / 筛选更快**：tag / 角色数排序改用单次 `LEFT JOIN ... GROUP BY`；排除筛选改用 `NOT EXISTS` + 新增 `LOWER(tag)` 索引；新增 `aesthetic_score` / `color_saturation` 偏索引。查询结果不变（已对照旧 SQL 验证）。
- **Thumbnail cache**: one fewer filesystem `stat()` call per cached-thumbnail request.
  - **缩图快取**：每次命中快取少一次 `stat()` 系统呼叫。

### Security / 安全
- **Decompression-bomb guard on dataset ZIP/RAR uploads**: archives are rejected before extraction if they exceed a generous entry-count / uncompressed-size cap (a malware guard, not a dataset-size limit). Complements the obfuscation-endpoint guard added in 3.2.3.
  - **数据集 ZIP/RAR 上传解压炸弹防护**：超过宽松的档案数 / 解压体积上限的压缩档会在解压前被拒（防恶意档，非数据集大小限制）。补齐 3.2.3 已加的混淆端点防护。
- **No raw exceptions leaked to clients**: dataset / obfuscation / support-log endpoints now return a generic message and log the detail server-side; status codes unchanged.
  - **不再向客户端泄漏原始异常**：dataset / 混淆 / 支援日志端点改回传通用讯息，详细错误仅记录在 server 端；状态码不变。
- **VLM API key withheld over cleartext**: the captioning API key is no longer transmitted over a non-loopback `http://` endpoint or proxy; local loopback servers (Ollama / llama.cpp / LM Studio) are unaffected.
  - **VLM API key 不走明文**：captioning API key 不再经由非 loopback 的 `http://` 端点或代理传送；本地 loopback 服务（Ollama / llama.cpp / LM Studio）不受影响。
- Several previously-swallowed exceptions (censor mask draw, similarity model probe, dataset translator fallback, temp-file cleanup) are now logged.
  - 若干先前被吞掉的异常（censor 遮罩绘制、相似度模型探测、dataset 翻译 fallback、暂存档清理）现在会记录。

### UI / 介面
- **Modal accessibility**: the Auto-Detect and Rename dialogs now have proper `role="dialog"` / focus-trap / Esc handling routed through the shared modal helpers.
  - **弹窗无障碍**：自动侦测与重命名弹窗补上 `role="dialog"` / focus-trap / Esc，统一走共用 modal helper。
- **Gallery aspect quick-toggle**: square / landscape / portrait filtering is now a one-click toggle in the gallery header (previously only inside the filter modal).
  - **图库比例快速切换**：方形 / 横向 / 纵向筛选现在是图库标题列的一键切换（以前只在筛选弹窗里）。
- **Layout / i18n polish**: unified button heights via a `--btn-h` token, no more single-CJK-character label wrapping, a cleaner Processing-Queue button grid, and the gallery sidebar summary labels + "Any" colors default are now translatable.
  - **版面 / i18n 优化**：用 `--btn-h` token 统一按钮高度、修掉单个中文字换行、整理处理队列按钮版面、图库侧栏摘要标签与「任意」颜色预设可翻译。

## [3.2.3] - 2026-05-29

Maintenance / hardening release. No user-facing feature changes; focus is
security, dependency hygiene, internal structure, and CI quality gates.

维护 / 加固版本。无新使用者功能，重点是安全性、依赖卫生、内部结构与 CI 品质闸门。

### Security / 安全
- **idna bumped 3.13 → 3.17** to clear CVE-2026-45409 (CPU-DoS on crafted hostnames). An explicit `idna>=3.15` security floor was added to the lock inputs so it cannot regress.
  - **idna 升级 3.13 → 3.17**，清除 CVE-2026-45409（恶意主机名导致的 CPU-DoS）。lockfile 加了 `idna>=3.15` 安全下限防止回退。
- **Artist model integrity verification**: the Kaloscope checkpoint and `class_mapping.csv` are now verified against pinned SHA-256 digests before use.
  - **画师模型完整性校验**：Kaloscope checkpoint 与 `class_mapping.csv` 使用前会比对固定的 SHA-256 摘要。
- **Decompression-bomb uploads** to the obfuscation endpoint now return HTTP 413 instead of failing late.
  - **解压炸弹上传**在混淆端点会回传 HTTP 413，而非延后失败。
- Additional fixes from a full-stack (backend / frontend / pipeline) security and quality review.
  - 来自全栈（后端 / 前端 / pipeline）安全与品质审查的其他修正。

### Changed / 变更
- **`database.py` split into focused modules** (`db_core`, `db_helpers`, `db_query`, `db_schema`, `db_images_read`, `db_images_write`, `db_tags`, `db_facets`, `db_collections`). `database.py` is now a thin re-export facade (4441 → 351 lines); the public import surface is unchanged.
  - **`database.py` 拆分为多个聚焦模块**，`database.py` 变成薄薄的 re-export facade（4441 → 351 行），对外 import 介面不变。
- **ruff lint is now a blocking CI gate** (`select = F, E9`). Two real undefined-name bugs and assorted dead code/unused imports were fixed as part of adopting it.
  - **ruff lint 成为阻断式 CI 闸门**。采用时顺手修了两个真正的 undefined-name bug 与一批死码 / 未用 import。
- The release SOP is now version-controlled under `docs/RELEASE_SOP.md`.
  - 发布 SOP 现纳入版本控制（`docs/RELEASE_SOP.md`）。

## [3.2.2] - 2026-05-23

### Added / 新增
- **Linux portable bundle (Phase 1 + Phase 2)** — new `sd-image-sorter-vX.X.X-linux-portable-x86_64.tar.gz` and `sd-image-sorter-vX.X.X-linux-portable-aarch64.tar.gz` release assets that ship their own [astral-sh/python-build-standalone](https://github.com/astral-sh/python-build-standalone) cpython 3.13. Same first-run flow as the Windows portable: extract, `chmod +x run-portable.sh`, run. Works on every modern Linux distro on either architecture, including ones whose system Python is 3.14 (where heavy AI wheels are not yet available) or where Python is missing entirely. The existing `linux.tar.gz` source-install variant stays available for advanced users who already manage a Python 3.12 / 3.13 toolchain. `run.sh` auto-detects an extracted portable bundle (`./python/bin/python3` + `./run-portable.sh`) and forwards there, so users who double-click `run.sh` on the portable archive still get the bundled-Python path. CI smoke job (`linux-portable-smoke`) builds BOTH arch tarballs on every push, then extracts the matching arch on a fresh `ubuntu-22.04` (x86_64) and `ubuntu-24.04-arm` (aarch64) runner respectively, runs `./run-portable.sh`, and probes `http://127.0.0.1:8499/` after first-run dependency install. Asset naming is `linux-portable-{x86_64,aarch64}.tar.gz`; the in-app updater picks the matching arch automatically via `LINUX_PORTABLE_ASSET_TEMPLATE` (formatted with the running machine's CPU arch).
  - **Linux 便携版打包（Phase 1 + Phase 2）**：新增 `sd-image-sorter-vX.X.X-linux-portable-x86_64.tar.gz` 跟 `sd-image-sorter-vX.X.X-linux-portable-aarch64.tar.gz` 两个发布 asset，都内置 cpython 3.13（用 [astral-sh/python-build-standalone](https://github.com/astral-sh/python-build-standalone)）。和 Windows 便携版一样：解压 → `chmod +x run-portable.sh` → 直接跑。任何现代 Linux 发行版都可用，无论是 x86_64（一般 PC、Steam Deck、x86 服务器）还是 aarch64（Raspberry Pi 4 / 5、ARM Linux 服务器、AWS Graviton、Apple Silicon 跑 Linux），包括系统 Python 已经是 3.14（重型 AI wheel 还没追上）或根本没装 Python 的情况。原有的 `linux.tar.gz` 源码版保留给会自己管 Python 3.12 / 3.13 工具链的进阶用户。`run.sh` 会自动侦测同目录是否有 `./python/bin/python3` + `./run-portable.sh`，有就直接转发，所以用户在便携版资料夹里不小心点 run.sh 还是会走 bundled Python 路径。CI smoke job（`linux-portable-smoke`）每次 push 都 build 两个架构的 tarball，分别在 ubuntu-22.04 x86_64 跟 ubuntu-24.04-arm aarch64 全新 runner 上解压、跑 `./run-portable.sh`、probe `http://127.0.0.1:8499/`。Asset 名为 `linux-portable-{x86_64,aarch64}.tar.gz`；in-app updater 会用 `LINUX_PORTABLE_ASSET_TEMPLATE` 加上运行中机器的 CPU 架构选对应 tarball。
- **Python 3.13 support alongside Python 3.12** (Linux source-install fix for users on Arch / Fedora 41+ / Ubuntu 25.04+ / Debian 13 where the default `python3` is 3.13): `backend/requirements-core.in` and `backend/requirements.in` now use `python_version` env markers so a single universal lockfile resolves correctly under both Python versions. 3.12 stays on numpy 1.26.4 + onnxruntime 1.20.1/1.25.0/1.19.2 (matches the existing SAM3/torch/scipy/opencv numpy-1 ABI). 3.13 picks numpy 2.4.6 + onnxruntime 1.26.0 (the newest cp313 wheels). `repair_torch_runtime.py` exposes `_numpy_sam3_constraint()` so the CUDA-torch repair pre-installs the correct numpy floor on each Python. README badge updated to `python-3.12 | 3.13`. Verified: 1526 / 6 skipped / 0 failed on Python 3.12.7 + numpy 1.26.4 (98s); same 1526 / 6 skipped / 0 failed on Python 3.13.13 + numpy 2.4.6 + torch 2.11.0+cpu + transformers 5.6.2 (561s, mostly cold-cache CPU torch). The original Linux user-bug — `pip install` source-building numpy 1.26.4 because of no cp313 wheel — is fixed. macOS Intel (x86_64) keeps `torch==2.2.2` / `torchvision==0.17.2` / `opencv-python==4.9.0.80` per-platform pins because PyTorch dropped Intel macOS wheels after 2.2.2 and opencv 4.11.0.86 only ships macOS 13+ wheels.
  - **Python 3.13 与 3.12 双轨支援**（Linux 源码安装的修复，针对 Arch / Fedora 41+ / Ubuntu 25.04+ / Debian 13 等系统预设 `python3` 是 3.13 的用户）：`backend/requirements-core.in` 和 `backend/requirements.in` 改用 `python_version` env marker，单一 universal lockfile 在两个 Python 下都能正确解析。3.12 维持 numpy 1.26.4 + onnxruntime 1.20.1/1.25.0/1.19.2（对齐现有 SAM3/torch/scipy/opencv 的 numpy-1 ABI），3.13 走 numpy 2.4.6 + onnxruntime 1.26.0（最新 cp313 wheel）。`repair_torch_runtime.py` 抽出 `_numpy_sam3_constraint()`，CUDA-torch 修复在每个 Python 下用对应 numpy floor 预装。README 徽章改为 `python-3.12 | 3.13`。验证结果：Python 3.12.7 + numpy 1.26.4 通过 1526/6 skipped/0 failed (98 秒)；同套测试在 Python 3.13.13 + numpy 2.4.6 + torch 2.11.0+cpu + transformers 5.6.2 也是 1526/6 skipped/0 failed (561 秒，主要是 CPU torch 冷启动)。报告里那位 Linux 用户遇到的 `pip install` 因 numpy 1.26.4 没 cp313 wheel 而硬编 mesonpy 失败的问题修好了。macOS Intel (x86_64) 维持 `torch==2.2.2` / `torchvision==0.17.2` / `opencv-python==4.9.0.80` 等旧版 pin，因为 PyTorch 在 2.2.2 之后就没有 Intel Mac wheel，opencv 4.11.0.86 也只支援 macOS 13+。
- **Smart Tag wizard inside Dataset Maker** (issue #5 partial / inspired by LoraHub's image studio): the `📦 Dataset Maker` tab now ships a `✨ Smart Tag (WD14 + VLM)` button that runs the local tagger (WD14 / OppaiOracle / Camie / PixAI) plus a VLM in one pipeline, with training-purpose-aware prompts (Style LoRA / Character LoRA / General / Concept), automatic noise-tag stripping (`masterpiece` / `score_9` / `anime` / `monochrome` / ...), trigger-word injection, and merge-vs-replace handling for existing captions. Backend exposes `POST /api/smart-tag/start`, `GET /api/smart-tag/progress`, `POST /api/smart-tag/cancel`. The training-purpose presets mirror LoraHub's `_SMART_CAPTION_PROMPT_STYLE / _CHARACTER / _GENERAL` exactly so results are comparable between the two tools. 38 new tests pin the noise-tag table, training-purpose alias map, and caption-assembly logic.
  - **Dataset Maker 智能标注向导**（issue #5 部分实现 / 灵感来自 LoraHub 图像工作台）：`📦 Dataset Maker` 标签页新增 `✨ 智能标注 (WD14 + VLM)` 按钮，一次跑完本地 tagger（WD14 / OppaiOracle / Camie / PixAI）+ VLM，按训练用途（风格 / 角色 / 通用 / 概念）自动选 prompt，自动剔除 `masterpiece` / `score_9` / `anime` / `monochrome` 等噪音 tag，自动注入 trigger word，可选替换或追加现有 caption。后端 `POST /api/smart-tag/start`、`GET /api/smart-tag/progress`、`POST /api/smart-tag/cancel` 三个接口。训练用途的 prompt 文案是逐字对齐 LoraHub 的 `_SMART_CAPTION_PROMPT_STYLE / _CHARACTER / _GENERAL`，所以两边出来的 caption 直接可比。新增 38 个测试覆盖噪音表、训练用途别名、caption 拼装逻辑。
- **OppaiOracle V1.1 ONNX tagger** (Grio43/OppaiOracle): a from-scratch ViT (~247M params, 19,294 general-only tags, 448x448 input) anime tagger added as a first-class option alongside WD14/Camie/PixAI. Auto-download (~947 MB) is wired through Model Manager and through the Tagger modal's first-run flow. Default threshold pinned to 0.7927 (the model's published P=R global threshold; produces 35-50 tags per image on real anime samples). Real-image verification on the user's reference corpus confirmed the output quality matches the model card (1girl, character names like `furina_(genshin_impact)` / `silver_wolf_(honkai:_star_rail)`, accessory tags, rating prediction). Backend route is a dedicated `OppaiOracleTagger` class because the model has TWO ONNX inputs (`pixel_values` + `padding_mask`) that the WD14 single-input runtime can't drive.
  - **OppaiOracle V1.1 ONNX 打标模型**（Grio43 训练）：和 WD14/Camie/PixAI 并列的新打标选项，从零训练的 ViT（约 2.47 亿参数，19,294 个通用标签，448x448 输入）。Model Manager 和 Tagger 弹窗都接好了 ~947 MB 自动下载。默认 threshold 0.7927（模型 README 给的 P=R 全局阈值，对真实动漫图像每张产出 35-50 个标签）。用本机图库的实图实测，输出质量符合模型卡描述（1girl、`furina_(genshin_impact)` / `silver_wolf_(honkai:_star_rail)` 等角色识别、配饰标签、rating 预测都对）。后端是专门的 `OppaiOracleTagger` 类，因为该模型有两个 ONNX 输入（`pixel_values` + `padding_mask`），WD14 单输入运行时跑不动。
- **Dataset Maker small-gallery workspace** (issue #5 point 5): `📁 Add from Folder` button + `POST /api/dataset/folder-scan` endpoint let you add images directly from a folder without scanning them into the main library. Local items get a negative `ds_id`-derived pseudo-id, render their thumbnail from the scan response's base64 payload, and persist their captions to localStorage keyed by absolute path so re-imports restore your edits. Hard invariant: folder-scan never touches `images.db`; verified at the service and HTTP layers + an end-to-end browser run.
  - **Dataset Maker 小图库工作区**（issue #5 第 5 点）：📁「从资料夹加入」按钮 + 新 `POST /api/dataset/folder-scan` 端点，直接拖图入 Dataset Maker 不写主图库。本地项目用 `ds_id` 派生的负数伪 ID、缩图直接用 scan 回的 base64 渲染、caption 编辑写到 localStorage（按绝对路径键），重新匯入相同资料夹会自动还原。强不变式：folder-scan 绝对不动 `images.db`，service / HTTP / 浏览器端 e2e 都验证过。
- **Dataset Maker 3-tab pipeline + optional Audit modal**: a focused 3-tab nav (Import / Workbench / Export) replaces the old single-page layout. The Workbench tab houses Organize, Tag, and Caption flows; an optional Audit modal launched from the Import toolbar runs the LoRA-readiness checks. Scoped to the Dataset Maker tab only.
  - **Dataset Maker 3-tab 管线 + 可选审计模态**：聚焦的 3-tab 导航（导入 / 工作台 / 输出）取代旧版单页布局。工作台 tab 包含 Organize / Tag / Caption 流程；从导入工具列打开的可选审计模态执行 LoRA 就绪度检查。只作用在 Dataset Maker tab 内部。
- **Dataset Maker LoRA-trainer readiness audit**: optional collapsible Audit step + `POST /api/dataset/audit` endpoint. Three independent checks (aesthetic, perceptual-hash duplicate clustering, image-side dimension), all OFF by default, every threshold optional + unbounded. Result badges click-to-filter the queue; `Download report (.json)` exports the raw report. Untagged check is unconditional.
  - **Dataset Maker 训练就绪度审计**：可选折叠的「审计」步骤 + 新 `POST /api/dataset/audit` 端点。三项独立检查（美学分、phash 重复聚类、最短边像素），预设全关、每个阈值可选不设硬上限。结果徽章可点击高亮队列、可下载 .json 报告。「未标注」无条件启用。
- **Dataset Maker tag vocabulary side panel**: collapsible panel under the queue + `POST /api/dataset/vocab` endpoint. Tags aggregated into a frequency-sorted list; click cycles each tag through neutral → common → blacklist → neutral with live two-way sync to the Step B common-tags / blacklist textareas. Search filter + count display.
  - **Dataset Maker 标签词汇侧栏**：队列下方可折叠面板 + 新 `POST /api/dataset/vocab` 端点。标签按频次排序，点一次循环：中性 → 共用 → 黑名单 → 中性，与 Step B 双向即时同步。带搜索 + 计数。
- **Dataset Maker Anime LoRA defaults on first init** (ADR-2026-05-24): a fresh session pre-fills `Common tags = masterpiece, best_quality`, `underscore_to_space = ON`, `naming preset = renumber`, trigger placeholder `your_lora_trigger`. localStorage flag persists user customisation. New `🎌 Apply Anime LoRA defaults` button in Step B re-applies in one click. AI_PRINCIPLES.md §11 three-part justification met.
  - **Dataset Maker 首次进入预填 Anime LoRA 推荐预设**（ADR-2026-05-24）：新 session 自动填 `共用标签 = masterpiece, best_quality`、`底线转空格 = 开`、`命名预设 = renumber`、trigger placeholder = `your_lora_trigger`。localStorage flag 记录使用者自订；Step B 新「🎌 套用 Anime LoRA 预设」按钮可一键重套。符合 AI_PRINCIPLES.md §11 三段式。
- **Renamed-pair export discoverability chip** (issue #5 point 6): below the output folder field, a chip shows the live filename pair (`your_lora_001.png + your_lora_001.txt`) updating as you type the trigger / change the naming preset.
  - **重命名匯出可发现性 chip**（issue #5 第 6 点）：输出资料夹下方的 chip 即时显示档名对（`your_lora_001.png + your_lora_001.txt`），随 trigger / 命名预设改变同步更新。
- **Gallery selection toolbar: 'Send to Dataset Maker' replaces 'Analyze Colors'**: the standalone color analysis button on the gallery selection panel was swapped for `📦 To Dataset Maker`. Color analysis is still reachable via the Tag Images modal's Color tab.
  - **图库选择工具列：「送至 Dataset Maker」取代「色彩分析」**：色彩分析按钮换成 `📦 送至 Dataset Maker`。色彩分析仍可在打标弹窗的「色彩分析」分页里跑。
- **Tag Images modal Smart Tag hint banner**: dismissible banner inside `#tag-modal` points returning users at Dataset Maker → Smart Tag for batch LoRA workflows. localStorage flag persists dismissal.
  - **打标弹窗 Smart Tag 引导横幅**：可关闭引导横幅指向 Dataset Maker → Smart Tag。localStorage 持久记忆关闭。
- **Caption Editor virtual scroll**: unlimited images, on-demand caption loading, keyboard shortcuts (Escape/Ctrl+Enter/Arrows), queue count badge with >1000 warning
  - **Caption 编辑器虚拟滚动**：无上限图片支持、按需加载 caption、键盘快捷键、队列计数徽章
- **Per-item exclude on filters**: filter chips cycle include → exclude → remove; works on tags, generators, ratings, checkpoints, LoRAs
  - **筛选排除**：标签/生成器/分级/模型/LoRA 支持排除（红色删除线）
- **Auto-Separate inline filter chip editing**: clear individual filter dimensions without opening the modal
  - **自动分类 inline chip 编辑**：左栏每行可直接清除或添加筛选

### Fixed / 修复
- **Smart Tag VLM gate accepts local OpenAI-compatible servers without an api_key**: `_coerce_request` previously required BOTH `endpoint` AND `api_key` for any VLM, so users with a configured local Ollama / vLLM / LM Studio endpoint hit `HTTP 400 "VLM Settings has no endpoint or API key configured"` even after saving valid settings. The gate now lets local endpoints (loopback, `*.local`, `*.lan`, `*.internal`, `host.docker.internal`, RFC1918 LAN ranges) through without an api_key, and adds a Vertex AI auth path that requires `vertex_project` instead of an api_key. Cloud providers (Anthropic, public Gemini, OpenAI cloud, OpenRouter, etc.) still get caught with a clear error when api_key is missing. 9 new tests pin local-endpoint passthrough, Vertex auth, and cloud-rejection behaviour.
  - **智能标注 VLM 配置闸门接受本地 OpenAI 兼容服务无需 api_key**：`_coerce_request` 之前强制要求 `endpoint` + `api_key` 都有，本地 Ollama / vLLM / LM Studio 用户配好端点后还是会撞到 `HTTP 400 "VLM Settings has no endpoint or API key configured"`。现在本地端点（loopback / `*.local` / `*.lan` / `*.internal` / `host.docker.internal` / RFC1918 私网段）放行不需要 api_key，Vertex AI 改要 `vertex_project`，云端服务（Anthropic / 公共 Gemini / OpenAI / OpenRouter）若没填 api_key 仍按之前的明确错误拦下。新增 9 个测试覆盖本地放行、Vertex 验证、云端拒绝路径。
- **Drag-drop folders, ZIP, and RAR archives now support same-name `.txt` beside imported copies**: Beside-image export previously only worked for Gallery and folder-path scan sources; uploaded files were marked `cache_only` and forced into the folder-export branch. Drag-drop images, dropped folders, ZIP, and (new) RAR all now write the .txt next to the imported copy in the app data directory. RAR support is opt-in via the optional `rarfile` Python package + a system `unrar` binary; the upload route returns a clear bilingual error when those are missing instead of the previous hard rejection. Existing dataset-session tests updated; a new test pins the rarfile-missing failure path.
  - **拖入文件夹 / ZIP / RAR 都支持「写同名 .txt 到原图旁边」**：之前只有 Gallery 和文件夹路径扫描支持，浏览器上传的文件被标 `cache_only` 强制走文件夹导出分支。拖图、拖入文件夹、ZIP、RAR（新增）现在都会把 .txt 写到应用数据目录的导入副本旁边。RAR 是可选支持：需要 `rarfile` Python 包和系统 `unrar` 程序，没装时上传接口会返回明确双语错误而不是之前的硬拒绝。
- **`switchView` no longer flags an unconditional gallery refresh on every nav-out**: leaving the gallery used to always set `AppState.galleryNeedsRefresh = true`, which forced a full `loadImages()` API round-trip every time the user came back. After Reader save-as-new to a path outside the indexed library, the Reader's own `_markGalleryRefreshForIndexedOverwrite` correctly skipped marking, but the upstream view-switch had already flipped the flag, so the gallery still re-fetched and the `smoke.spec.ts:942` E2E contract failed. The cached `AppState.images` array survives the round-trip; coming back to the gallery now re-renders DOM via `Gallery.setImages` without a network refetch unless an explicit caller (scan completion, batch-move, save to indexed path) requested a refresh. Full smoke spec (76 chromium tests) green.
  - **`switchView` 不再每次离开图库都无条件标记需要刷新**：之前离开图库总会把 `AppState.galleryNeedsRefresh = true`，回来时强制走一次 `loadImages()`。Reader 「另存为新档案」到图库外路径时，Reader 自己的 `_markGalleryRefreshForIndexedOverwrite` 已经正确判定不该标记，但上游的 `switchView` 已经先把 flag 翻成 true，于是图库还是会重抓，`smoke.spec.ts:942` E2E 合约因此挂掉。`AppState.images` 缓存其实跨视图保留得住；现在回到图库走 `Gallery.setImages` 用缓存重渲染 DOM，只有显式调用方（扫描完成、批量移动、写到图库内路径）请求时才真正重抓。完整 smoke spec（76 个 chromium 测试）已绿。
- **batch-move catastrophic foot-gun**: `/api/batch-move` previously moved every image in the library when no filters were specified. A 3rd-party script POSTing `{"destination_folder": ..., "operation": "move", "image_ids": [a, b, c]}` had its `image_ids` silently dropped (no such field in `BatchMoveRequest`), so the worker counted 71,251 unfiltered matches and started moving them all. Now the schema requires at least one filter; an empty filter set returns 400 with a clear error pointing to which filters are accepted.
  - **批量移动灾难性陷阱**：`/api/batch-move` 原本在没有任何 filter 时会把整个图库都搬走。第三方脚本只送 `image_ids` 时 BatchMoveRequest 把 image_ids 字段直接丢弃，剩下空 filter 等于"匹配所有图片"，worker 就开始把 71,251 张图全部搬到一个文件夹。现在 schema 强制至少指定一个 filter；空 filter 直接 400，并提示哪些字段算 filter。
- **`/api/similarity/embed` ignored body image_ids**: the handler declared `image_ids: Optional[list]` without a Pydantic body model, so FastAPI treated it as a query parameter on POST and silently embedded the entire library instead of the requested subset. Wrapped in an EmbedRequest BaseModel; 7 router tests pin every body variant.
  - **`/api/similarity/embed` 忽略 body 里的 image_ids**：handler 直接用裸 Optional[list]，FastAPI 在 POST 上把它当 query 参数，body 里的 image_ids 被静默丢弃，于是不管你指定多少张，它都给整个图库做嵌入。现在用 EmbedRequest BaseModel 包好。
- **VLM tag parser rejects markdown / prose / LaTeX noise**: real Gemma / Qwen / GPT responses leak chain-of-thought into the danbooru-tags output (markdown headers `### 1. Address...`, bullet items `*   **Character Design:**`, LaTeX `$$x = ...$$`, sentence fragments). The previous parser only checked length 2 ≤ len ≤ 100 so all of those became searchable tags and silently polluted the user's library, top tags stats, and prompt-lab seeds. New shape-based filter rejects them at the parsing layer; migration 012 retroactively cleans existing pollution from the tags table.
  - **VLM 标签解析过滤 markdown / 散文 / LaTeX 噪声**：真实 Gemma / Qwen / GPT 输出会把 chain-of-thought 漏进 danbooru-tags 输出（markdown 标题 `### 1. Address...`、bullet 列表 `*   **Character Design:**`、LaTeX `$$x = ...$$`、半截句子）。旧解析器只检查长度 2 ≤ len ≤ 100，这些通通变成可搜索标签，污染图库、`/api/stats` 顶部标签和 prompt-lab。新基于形状的过滤器在解析阶段就拒掉它们；迁移 012 一次性清理已经写入的脏数据。
- **System-info endpoint cached, ~1000× faster on repeat calls**: the tagger setup modal hits `/api/system-info` repeatedly; previously each call re-spawned `nvidia-smi` + `Get-CimInstance` + torch.cuda init (~2-4 s). Now cached for 30 s with explicit `invalidate_system_info_cache()` for tests.
  - **/api/system-info 加 30 秒缓存，重复调用快约 1000 倍**：标签器设置弹窗反复打这个接口，原本每次都重新跑 `nvidia-smi`、`Get-CimInstance`、torch.cuda 初始化（约 2-4 秒）。现在加缓存，测试通过 `invalidate_system_info_cache()` 显式清缓存。
- **OSError-vs-ImportError DLL gap**: every prepare / status flow that imported torch (aesthetic, similarity, censor, optional_dependencies._needs_install) only caught `ImportError`. Windows raises `OSError` for cudnn / cuda DLL load failures, so a system with broken torch DLLs surfaced raw `[WinError 127] cudnn_cnn64_9.dll` 500 errors at the HTTP layer instead of a clean "feature unavailable" response. All affected routes / helpers now also catch `OSError`.
  - **OSError 与 ImportError 的 DLL 鸿沟**：所有 import torch 的 prepare / status 流（aesthetic、similarity、censor、optional_dependencies._needs_install）只 catch `ImportError`。Windows 在 cudnn / cuda DLL 加载失败时抛 `OSError`，结果系统 torch DLL 损坏的用户在 HTTP 层看到的是裸的 `[WinError 127] cudnn_cnn64_9.dll` 500 错误，而不是干净的"功能暂不可用"提示。受影响的 route / helper 现在一并 catch `OSError`。
- **Purge leaked pytest fixture rows from images table**: older test runs sometimes leaked their fixture rows into `data/images.db` when test isolation was less robust on Windows / WSL or when `TMPDIR` redirected to `data/tmp/`. Migration 011 detects and removes rows whose paths combine a runtime tmp prefix with an obvious pytest fixture marker. The test now also asserts up-front that the test_db fixture actually patched DATABASE_PATH so any future regression fails loudly instead of silently leaking.
  - **清理迁入图库的测试 fixture 行**：旧的测试运行有时会把 fixture 行漏进 `data/images.db`（Windows / WSL 隔离不稳，或 `TMPDIR` 指向 `data/tmp/`）。迁移 011 识别并清掉路径同时带有运行时 tmp 前缀和 pytest fixture 标记的行。测试本身现在会先检查 `test_db` fixture 真的改了 DATABASE_PATH，未来若隔离再出问题会立刻报错而非静默污染。
- **`?offset=` parameter now rejects negative values and absurd offsets**: `/api/images?offset=-1` previously silently fell back to offset=0 returning real data; now responds 400 with a clear field-name error. Upper bound 100 M caps blatant abuse.
  - **`?offset=` 拒绝负数和超大偏移量**：`/api/images?offset=-1` 原本静默当 offset=0 返回真实数据；现在响应 400 并指出是 offset 字段。上限 100M 防滥用。
- Filter modal stat grid: all 9 chips fit one row at any width
  - 筛选弹窗 9 个 chip 全部在一行
- Stale "up to 20 images" text removed from export preview
  - 移除过时的"最多 20 张"文字
- Duplicate TestExportSelectionData test class renamed (Debt-25)
  - 修复重复测试类名

### Deep bug-hunt 2026-05 — additional fixes / 深度 bug 挖掘新增修复

- **CRITICAL — caption sidecar `.txt` no longer matches image filename when filename has parens / apostrophes / commas / brackets**: `sanitize_filename` used a strict allow-list `[\w\s\.\-]` and replaced every other character with `_`. So `my (lora char).png` produced `my _lora char_.txt`, breaking exact-basename pairing that LoRA training tools require. Two-layer fix: (a) `sanitize_filename` switched from allow-list to block-list (preserves all OS-legal chars, only strips `< > : " / \ | ? *`, control chars, null byte, `..`); (b) `_allocate_output_path` derives sidecar stem from on-disk image path, not DB filename field. The same fix automatically resolves the parallel mangling in censor-edit's save-data endpoint.
  - **关键修复 — 同名 .txt 在文件名含 `()` `'` `,` `[]` 时跟原图配不起来**：`sanitize_filename` 用严格白名单 `[\w\s\.\-]`，其他字符一律换成 `_`。所以 `my (lora char).png` 产生 `my _lora char_.txt`，LoRA 训练工具按 basename 配对就配不上。两层修复：(a) `sanitize_filename` 改成黑名单（只挡 OS 不合法字符 `< > : " / \ | ? *` 和控制字符 / null byte / `..`，其他全保留）；(b) `_allocate_output_path` 直接用磁盘上图片的 basename，不再走 DB filename 字段。Censor 保存接口同样的 mangling 自动一并修好。
- **CRITICAL — Legacy DB upgrade broken on pre-v3.2.0 schemas**: any user upgrading from a pre-v3.2.0 schema hit `OperationalError: no such column: tagged_at` during `init_db()`. Three timestamp columns (`tagged_at`, `indexed_at`, `created_at`) were in `FULL_SCHEMA` but missing from the legacy backfill list `LEGACY_IMAGE_COLUMNS`. Added them so old DBs migrate cleanly.
  - **关键修复 — 旧版 DB 升级到 v3.2.x 直接报错**：从 v3.2.0 之前的 schema 升级时，`init_db()` 抛 `OperationalError: no such column: tagged_at`。三个时间戳列（`tagged_at`、`indexed_at`、`created_at`）在 `FULL_SCHEMA` 里但漏在 `LEGACY_IMAGE_COLUMNS` 补列清单。补回去后旧 DB 能干净迁移。
- **HIGH — `/api/library-health` event-loop blocking + 12 s SQL**: the route was `async def` but called synchronous SQL aggregations (~10 SUM/COUNT scans across the whole `images` table + duplicate-filename grouping + folder grouping). On a 71k-row library cold-cache calls take 4-12 seconds. The async route blocked the event loop, so 50 concurrent reads → 16 OK + 34 timeouts. Fix: switched route to `def` (offloaded to thread pool) + added 60 s TTL cache keyed by sample_limit. After: 50/50 concurrent reads succeed.
  - **HIGH — `/api/library-health` 卡死事件循环 + SQL 慢 12 秒**：路由是 `async def` 但里面调同步 SQL（71k 行做约 10 次 SUM/COUNT + 重名分组 + 文件夹分组）。冷缓存一次 4-12 秒，async 路由卡 event loop，50 个并发读 → 16 个成功 + 34 个超时。修法：路由改 `def` 让 FastAPI 丢线程池，加 60 秒 TTL 缓存（按 `sample_limit` 分桶）。修完 50/50 并发都成功。
- **HIGH — concurrent `POST /api/scan` race condition**: three simultaneous `/api/scan` POSTs all returned 200 "Scan started" but only one was actually running. The original guard required `status == 'running' AND worker_alive`, but the worker thread isn't alive until the background task picks up; second / third callers in the race window saw `worker_alive == False` and bypassed the guard. Introduced a `'starting'` transition state set inside the lock so concurrent callers see the in-flight slot before the worker is alive.
  - **HIGH — 并发 `POST /api/scan` race condition**：三个同时打 `/api/scan` 都拿到 200 「Scan started」但实际只跑了一个。旧 guard 是 `status == 'running' AND worker_alive`，但 worker thread 要等 background_task 起来才存在；race window 里第 2、3 个 caller 看到 `worker_alive == False` 就绕过 guard。修法：加一个 `'starting'` 过渡状态在锁里就 set，并发 caller 进锁就能看到 in-flight 标记。
- **HIGH — VLM tag parser accepting markdown / prose / LaTeX**: 401 garbage rows ("### 1. Address...", "*   **Character Design:**", LaTeX `$$x = ...$$`, sentence fragments) had been silently written to the user's tags table from local Gemma / Qwen / GPT outputs. New shape-based filter rejects them at parse time; migration 012 retroactively cleans existing pollution. (Already noted above; this entry calls out the row count actually cleaned from production DBs.)
  - **HIGH — VLM 标签解析器接受 markdown / 散文 / LaTeX**：本地 Gemma / Qwen / GPT 的 chain-of-thought 漏进 danbooru 标签，已经悄悄写了 401 行垃圾标签到用户图库。新形状过滤器在解析阶段就拒；迁移 012 一次性清干净。
- **HIGH — `/api/obfuscate/preview` 500 + Python BytesIO repr leak on non-image upload**: posting a zip / HTML / empty body returned `500 Internal Server Error` with the message `cannot identify image file <_io.BytesIO object at 0x000001...>` exposing internal Python repr. Now catches `UnidentifiedImageError` + `OSError` and returns a clean 400 with sanitized message.
  - **HIGH — `/api/obfuscate/preview` 收到非图片时 500 + 泄漏 Python BytesIO 对象内存地址**：传 zip / HTML / 空 body 时回 500 + `cannot identify image file <_io.BytesIO object at 0x...>`，把内部 repr 泄给客户端。现在 `UnidentifiedImageError` + `OSError` 一并 catch，回干净的 400。
- **HIGH — `/api/images/{id}` int overflow returns 500**: 24-digit numeric IDs that overflow int64 raised `UnhandledException`. Added FastAPI Path bounds `1 ≤ id ≤ 2³¹-1` so out-of-range IDs return 422 with the field name.
  - **HIGH — `/api/images/{id}` 整数溢出回 500**：24 位的超大数字 ID 让后端抛 `UnhandledException`。加上 `1 ≤ id ≤ 2³¹-1` 的 Path bound，越界值改回 422 并带字段名。
- **HIGH — 7 nav tabs visual / a11y inconsistency**: the Reader nav tab was the only tab in the 7-tab tablist without an icon (other tabs had 🖼️ 🔳 📁 🔍 🎨 🧪). 6 of 7 tabs also lacked `id` attributes, breaking deep-linking and screen-reader consistency. Added 📖 icon for Reader (mobile too) + `id="nav-tab-{view}"` for all 7 tabs.
  - **HIGH — 7 个导航 tab 视觉 / 无障碍不一致**：Reader 是 7 个 tab 里唯一没 icon 的（其他都有 🖼️ 🔳 📁 🔍 🎨 🧪）。6 个 tab 还没 `id`，导致深层链接和 screen reader 不一致。Reader 加 📖 图标（mobile 也同步），7 个 tab 都补上 `id="nav-tab-{view}"`。
- **MEDIUM — Mass-Tag-Editor modal Escape key did NOT close**: the modal opened via private `classList.add('visible')` bypassing the global `showModal` helper. As a result Escape didn't close it, focus wasn't trapped, focus wasn't restored to the trigger button on close, and the modal lacked `role="dialog"` / `aria-modal` / `aria-labelledby`. Now delegates to `window.showModal/hideModal` and has full ARIA.
  - **MEDIUM — 批量标签编辑器 modal 按 Escape 关不掉**：modal 自己 `classList.add('visible')` 绕开了全局 `showModal`，所以 Escape 关不掉、focus 不被困在 modal 里、关闭时 focus 不会回到触发按钮，modal HTML 还少了 `role="dialog"` / `aria-modal` / `aria-labelledby`。改成走 `window.showModal/hideModal`，ARIA 也补齐。
- **MEDIUM — `/api/images?generator=nai` (singular) silently returned the entire library**: FastAPI dropped the singular form as an unknown query param, so `?generator=nai` returned 71k images instead of 2,291. Added `generator` (singular) as alias for `generators` (plural) — merged + deduped. Same fix for `tag` / `rating` / `checkpoint` / `lora` (all four had the same trap).
  - **MEDIUM — `/api/images?generator=nai`（单数）静默回整个图库**：FastAPI 把单数形式当未知 query 参数丢了，所以 `?generator=nai` 回 71k 而不是 2,291 张。新增 `generator`（单数）作为 `generators`（复数）的 alias，自动合并去重。`tag` / `rating` / `checkpoint` / `lora` 同样的陷阱也一并修。
- **MEDIUM — Empty filter result mistaken for empty library**: when a user filtered their library and got 0 results, they saw the same "No images yet — Import a folder!" onboarding card meant for brand-new empty libraries. On a 71k-image library this looks like the entire collection vanished. Added a second variant: "No images match your filters" + 🧹 "Clear all filters" CTA, with full English + Chinese translations.
  - **MEDIUM — 空筛选结果被误显示成「图库是空的」**：用户筛选 0 张图时显示的是「还没有图片，导入图片文件夹」上手卡片（本来是给空图库新用户的），71k 图库的人会以为整个图库消失了。新增第二个变体：「没有符合条件的图片」+ 🧹「清除所有筛选」按钮，中英双语。
- **MEDIUM — Reader save-as `output_path` errors**: writing into `C:\Windows\System32\` returned `500 UnhandledException` (looked like server crash). Now `PermissionError` → 403, generic `OSError` → 400 with the underlying message. Empty `format=""` is now rejected at validation.
  - **MEDIUM — Reader 另存为路径错误处理**：写到 `C:\Windows\System32\` 直接 500 + `UnhandledException`（看起来像服务器崩了）。现在 `PermissionError` → 403，其他 `OSError` → 400 带具体原因。`format=""` 空字符串现在 validation 阶段就拒掉。
- **MEDIUM — `/api/tags/bulk/cleanup` `min_confidence` accepted out-of-range values**: `>1.0` silently meant "remove all tags" (destructive when `dry_run=False`); `<0` was a silent no-op. Confidence is normalized to [0.0, 1.0], so we now bound the field with Pydantic `ge=0.0, le=1.0`.
  - **MEDIUM — `/api/tags/bulk/cleanup` `min_confidence` 接受超出范围的值**：`>1.0` 静默等于「删掉所有标签」（`dry_run=False` 时直接生效）；`<0` 是静默无操作。Confidence 范围是 [0.0, 1.0]，加 `ge=0.0, le=1.0` Pydantic 约束。
- **LOW — Artist diagnostics legacy path drift**: the artist diagnostics endpoint reported `available: false` even on installs that had the legacy `models/artist/comfyui-lsnet-runtime/` path (the actual identifier resolver looked at both paths but the diagnostics endpoint only looked at the modern one).
  - **LOW — 画师识别诊断接口路径漂移**：旧版安装路径 `models/artist/comfyui-lsnet-runtime/` 下，诊断接口报 `available: false`，但实际 identifier 是好的（identifier resolver 同时查新旧两个路径，诊断只查了新的）。
- **LOW — 424 residual stress-test pollution rows**: another batch of test-run pollution cleaned via migration 013.
  - **LOW — 424 行 stress-test 污染**：迁移 013 一次性清掉 `stress-big-scan/` 等测试残留。
- **TUNING — ToriiGate VRAM threshold retuned 48 GB → 16 GB**: matches actual hardware needs of the 0.5B model.
  - **TUNING — ToriiGate 显存阈值从 48 GB 调到 16 GB**：贴合 0.5B 模型实际需要。

## [3.2.1] - 2026-05-20

### Added / 新增
- **VLM (Vision Language Model) captioning system**: a multi-provider natural-language captioning pipeline that runs alongside the existing WD14 / Camie / PixAI / ToriiGate taggers. Supports OpenAI-compatible (OpenAI, Ollama, vLLM, LMStudio, OpenRouter, Volcengine Ark), Anthropic Claude, Google Gemini (public API and Vertex AI with service-account JSON), and any local model that exposes a chat-completions endpoint. Per-image caption stored in the existing `ai_caption` column. Concurrency-controlled batch processing with retry-on-error (configurable max retries + delay), NSFW-refusal detection with relaxed-prompt fallback, mid-batch cancel that preserves completed work, token usage and success/failed counts in the progress UI.
  - **VLM 多厂商自然语言打标系统**：多家 provider 的 NL caption 流程，跟现有 WD14 / Camie / PixAI / ToriiGate 并存。支持 OpenAI 协议（OpenAI、Ollama、vLLM、LMStudio、OpenRouter、Volcengine Ark）、Anthropic Claude、Google Gemini（公共 API + Vertex AI service-account 认证）、和任何兼容 chat completions 的本地端点。NL caption 存进既有的 `ai_caption` 字段。批量处理带并发控制、自动重试（次数/间隔可配）、NSFW 拒绝时自动用宽松 prompt 重试、可中途取消保留已完成结果、进度面板显示 token 用量和成功/失败计数。
- **HTTP / HTTPS / SOCKS proxy support for VLM providers**: paste a proxy URL in VLM Settings → all VLM API calls route through it. Useful for restricted regions where OpenAI / Anthropic / Gemini are blocked. Supports separate HTTP and HTTPS proxies, or a single SOCKS5 proxy that covers both schemes.
  - **VLM provider 支持 HTTP / HTTPS / SOCKS 代理**：在 VLM 设置里填代理 URL，所有 VLM API 请求都会走这个代理。适合 OpenAI / Anthropic / Gemini 在某些地区直连不通的场景。可以分别配 HTTP 和 HTTPS 代理，或者用一个 SOCKS5 代理同时覆盖。
- **Vertex AI Gemini support**: the Gemini provider now supports Google Cloud Vertex AI in addition to the public Gemini API. Configure with project ID, region, and a service account JSON (paste content or file path). Access tokens cached for ~50 minutes. Enables enterprise / regulated deployments where the public Gemini key isn't an option.
  - **Gemini provider 支持 Vertex AI**：除了公共 Gemini API key 模式，现在也能跑 Google Cloud Vertex AI。填入 GCP project、region、service account JSON 即可（内容直接粘贴或填本地文件路径）。OAuth token 缓存约 50 分钟。适合不能用公共 Gemini key 的企业 / 合规场景。
- **VLM-as-danbooru-tagger mode**: VLM can output structured danbooru tags instead of (or in addition to) NL captions. New `output_format` setting: `nl_caption` (default), `danbooru_tags` (parsed comma-separated list, written to the tags table), or `both` (hybrid `<NL>...</NL><TAGS>...</TAGS>` format). Two new prompt presets `vlm_danbooru` and `vlm_hybrid`. Lets users with no GPU use a hosted VLM as their primary tagger, or pair WD14 with VLM-refined tags.
  - **VLM 也可以打 danbooru 标签**：除了出 NL caption，VLM 也能输出结构化 danbooru 标签。新增 `output_format` 设置：`nl_caption`（默认）、`danbooru_tags`（解析逗号分隔列表写入 tags 表）、`both`（`<NL>...</NL><TAGS>...</TAGS>` 混合格式）。新增两个 prompt preset `vlm_danbooru` 和 `vlm_hybrid`。无 GPU 用户可以用云端 VLM 当主打标，或让 VLM 来精修 WD14 的标签。
- **One-click Ollama local model deployment**: VLM Settings shows a curated list of recommended vision models (Gemma 3 4B, Gemma 4 27B + uncensored 26B Heretic, Qwen 2.5 VL 7B/32B, Qwen3-VL 8B/32B, MiniCPM-V 4.5/4.6) with size + minimum VRAM requirements + NSFW tolerance badges. Click "Download" to fetch via Ollama with live progress; "Use This" to auto-configure the endpoint. Auto-starts Ollama if installed but not running. Detects platform-specific install instructions if Ollama is missing.
  - **一键下载部署本地 VLM**：VLM 设置显示推荐的视觉模型列表（Gemma 3 4B、Gemma 4 27B + 解锁版 26B Heretic、Qwen 2.5 VL 7B/32B、Qwen3-VL 8B/32B、MiniCPM-V 4.5/4.6），每个都标注体积、最低显存、NSFW 容忍度。点 "Download" 通过 Ollama 拉取，实时进度；"Use This" 自动填好 endpoint。Ollama 已安装但没启动会自动起服务；没装会显示对应平台的安装指引。
- **Provider auto-detection from endpoint URL**: paste any endpoint URL in VLM Settings → app auto-detects whether it's Anthropic, Gemini, Vertex, or OpenAI-compatible. No more guessing which provider option to pick.
  - **从 endpoint URL 自动识别 provider**：在 VLM 设置里填任意 endpoint，app 会自动判断是 Anthropic / Gemini / Vertex / OpenAI 兼容。不用自己猜该选哪个。
- **5 prompt presets for different LoRA training styles**: built-in system prompts tuned for general LoRA training (NL caption), Anima / FLUX-style detailed NL, short single-sentence captions, character LoRA training (skips fixed character features), and NSFW-tolerant for local models.
  - **5 个 prompt preset 对应不同 LoRA 训练风格**：内建 system prompt 模板，包括通用 LoRA 训练（NL caption）、Anima / FLUX 风格详细 NL、单句短描述、角色 LoRA（跳过固定特征）、本地模型用的 NSFW 兼容版。
- **Export template engine for LoRA training**: a new template-based export system with 7 LoRA training presets (Anima Tags+NL, Anima Tags-only, Illustrious / Pony, NoobAI, FLUX, Kohya SD1.5, Custom). Anima preset auto-converts underscores to spaces (preserving `score_N`). Tag-processing pipeline: blacklist → replace → max-N → append. 14 template variables: `{trigger}`, `{tags}`, `{tags:N}`, `{tags:filtered}`, `{nl_caption}`, `{prompt}`, `{negative}`, `{rating}`, `{count}` (auto-extracts `1girl`/`2boys`/etc.), `{characters}`, `{general}`, `{quality}`, `{safety}`, `{append}`. New `nl_caption` and `prompt_nl` content modes for simple natural-language exports. Live preview API renders captions for up to 20 sample images at once.
  - **LoRA 训练专用导出模板引擎**：新的模板化导出系统，附 7 个 LoRA 训练 preset（Anima Tags+NL、Anima 纯 Tags、Illustrious / Pony、NoobAI、FLUX、Kohya SD1.5、自定义）。Anima preset 自动把下划线换成空格（保留 `score_N`）。标签处理顺序：黑名单 → 替换 → 最多 N 个 → 附加。14 个模板变量：`{trigger}`、`{tags}`、`{tags:N}`、`{tags:filtered}`、`{nl_caption}`、`{prompt}`、`{negative}`、`{rating}`、`{count}`（自动抽取 `1girl`/`2boys` 之类）、`{characters}`、`{general}`、`{quality}`、`{safety}`、`{append}`。新增 `nl_caption` 和 `prompt_nl` 两个简单的 NL-only 导出模式。Live preview API 一次最多渲染 20 张样图。
- **Color analysis during scan + color-based gallery filter & sort**: a new color analyzer extracts dominant colors (top 5 with hex + percentage), average brightness (HSV V, 0-255), color saturation, color temperature (warm / cool / neutral), brightness histogram (16 buckets), brightness skew (third moment), and brightness distribution shape (left_heavy / right_heavy / middle_heavy / edge_heavy / balanced). Stored in 7 new indexed DB columns added by migration 010. New gallery sort options: brightness, saturation, brightness_skew (asc + desc). New filter parameters: brightness_min/max, color_temperature, brightness_distribution. Colors compute on a 64x64 thumbnail (~5-15ms per image).
  - **扫图时分析图片色彩 + 图库按色彩筛选/排序**：新增色彩分析模块，抽取主色（top 5 含 hex 和占比）、平均亮度（HSV V 通道，0-255）、饱和度、色温（暖 / 冷 / 中性）、亮度直方图（16 桶）、亮度偏度（三阶矩）、亮度分布形状（左侧重 / 右侧重 / 中间重 / 两端重 / 均衡）。这些信息存进 migration 010 新增的 7 个有索引的字段。图库新增排序选项：亮度、饱和度、亮度偏度（升 + 降）。新增筛选参数：亮度区间、色温、亮度分布。色彩在 64x64 缩略图上计算，每张约 5-15 毫秒。
- **Histogram shape classification distinguishes line art from photos**: the `edge_heavy` distribution detects images with both pure-black and pure-white concentrations (line art / sketches / B&W comic style). `middle_heavy` flags typical photos / anime cels. `left_heavy` / `right_heavy` mark dark-dominant or bright-dominant scenes. New `Sort by Dark→Bright distribution` option puts dark-heavy images first.
  - **亮度分布形状分类能把线稿和照片区分开**：`edge_heavy` 识别图片同时有大量纯黑和纯白（线稿 / 素描 / 黑白漫画风格）。`middle_heavy` 对应大部分照片 / 动画。`left_heavy` / `right_heavy` 是暗调主导或亮调主导。新增 "Dark→Bright 分布" 排序，把暗调密集的图排前面。
- **`/api/colors/analyze` batch backfill endpoint**: batch-runs color analysis on existing libraries that haven't been analyzed yet. Concurrency-controlled, cancelable, with progress polling. Use `/api/colors/missing-count` to see how many images still need analysis.
  - **`/api/colors/analyze` 批量补算接口**：给已有图库批量补算色彩信息。带并发控制、可取消、可轮询进度。`/api/colors/missing-count` 看还剩多少张没分析。
- **Mass tag editor (Tag-Master inspired)**: 4 new bulk tag operations on the DB tags table — Find & Replace (rename a tag across N images, supports remove via empty replace), Bulk Add (append tags with confidence override, dedupe vs existing), Bulk Remove (delete specified tags, case-sensitive optional), Cleanup (drop tags below min confidence + dedupe by case-insensitive tag name keeping highest-confidence copy). Each operation supports `dry_run=True` to preview affected_images count and up to 5 sample before/after pairs before committing.
  - **批量标签编辑器（参考 Tag-Master 设计）**：新增 4 个批量标签操作 — 查找替换（跨 N 张图重命名标签，replace 留空表示删除）、批量添加（追加标签并指定置信度，自动去重）、批量删除（删指定标签，可选大小写敏感）、清理（删除置信度低于阈值的标签 + 按 tag 名字去重保留最高置信度）。所有操作支持 `dry_run=True` 预览，返回影响图片数和最多 5 条修改前后对比。
- **Mass Tag Editor frontend**: the nav bar gains a 🧹 button that opens a modal for the 4 bulk-tag operations above. Scope picker (current selection vs current filter), tabbed operation panels, mandatory dry-run preview, and a confirm dialog with a 2-second delayed Apply button when scope exceeds 1,000 images. Filter scope uses the `/api/images/selection-token` + `selection-chunk` flow so even a 70k-image filter loads in ~3s. Fully bilingual (en + zh-CN), zero new dependencies.
  - **批量标签编辑器前端**：导航栏新增 🧹 入口，打开上述 4 个后端接口的统一界面。带范围选择（已选 vs 当前筛选）、Tab 切换操作面板、强制 Dry-run 预览、超过 1,000 张时二次确认弹窗（Apply 按钮有 2 秒倒计时）。筛选范围通过 `/api/images/selection-token` + `selection-chunk` 分块抓 ID，7 万张图 ~3 秒搞定。完全双语，无新增依赖。
- **VLM Settings — proxy / Vertex AI / output format frontend**: the VLM Settings modal now surfaces the proxy, Vertex AI, and output-format backend features. Output Format is a segmented control (NL caption / Danbooru tags / Both) at the top. Network Proxy is a collapsed `<details>` with HTTP / HTTPS / SOCKS fields. Vertex AI is a separate collapsed `<details>` (project / region / service-account JSON) that auto-appears only when provider is Gemini. Both sections show an "active" badge when they hold non-default values.
  - **VLM 设置 — 代理 / Vertex AI / 输出格式前端**：VLM 设置弹窗现在把代理、Vertex AI、输出格式三组后端功能全接出。Output Format 是顶部三段控件；Network Proxy 是折叠区含 HTTP / HTTPS / SOCKS 三个框；Vertex AI 是另一个折叠区（GCP project / 区域 / 服务账户 JSON），仅 provider 选 Gemini 时显示。有非默认值时显示 "已启用" 徽章。
- **Color analysis backfill UX**: a banner appears above the gallery when the user picks a color-based sort and the library has images with missing color data. Shows live missing count via `/api/colors/missing-count` with a one-click "Analyze N images" button. While running, a `[🎨 N%]` chip in the nav bar opens a bottom-right toast with progress bar, current filename, and Pause / Run-hidden actions. Banner can be dismissed for 24h via localStorage.
  - **色彩补算引导**：选色彩排序但库里还有没分析过的图时，图库上方弹引导横幅。实时显示未分析数，一键启动补算。运行时导航栏出现 `[🎨 N%]` 进度芯片，点开右下角 toast 含进度条、文件名、暂停操作。横幅可关闭 24 小时。
- **`count_images_missing_color_data()` helper**: a `SELECT COUNT(*)` helper in `database.py` that replaces the "fetch full ID list then `len()`" pattern in `/api/colors/missing-count`. Constant memory regardless of library size.
  - **`count_images_missing_color_data()` 计数辅助**：用 `SELECT COUNT(*)` 替代 `/api/colors/missing-count` 里 "拉完整 ID 列表再 len()" 的写法，常数内存。

### Changed / 變更
- **Caption Editor full-screen workbench (task #33)**: the same-name `.txt` / LoRA caption export now exposes its 3-column workbench (image queue / current caption editor / shared-tag toolbox) in a dedicated near-fullscreen modal, opened via a new `Open Editor` button next to `🔄 Refresh` in the batch-export preview header. Closing the editor returns the workbench to the inline pane with all temporary edits preserved. The workbench logic, blacklist, and image-override semantics are unchanged — this is purely about giving power users editing LoRA training captions real horizontal real estate.
  - **Caption 编辑器全屏工作台（任务 #33）**：同名 `.txt` / LoRA caption 导出的 3 栏工作台（左：图片队列；中：当前 caption 编辑；右：共同标签 + 检查 + 清理）现在可以在专用的近全屏弹窗里打开，通过批量导出预览顶栏新增的 `Open Editor` 按钮。关闭弹窗后工作台回到原来的内嵌面板，临时编辑全部保留。工作台逻辑、黑名单、image override 语义都没变 —— 这次纯粹是给在改 LoRA 训练 caption 的高强度用户更宽的编辑空间。
- **Auto-Separate 3-pane workbench redesign (task #35)**: the Auto-Separate page no longer stacks Saved Configs / Filter Criteria / Destination / Preview / File Action / Run vertically on a tall single column. It now uses a left/center/right workbench: filter editor + saved configs + scope status on the left, the preview grid (the visual focus) in the center, and Destination + Move/Copy + Run CTA on the right. The shell caps to viewport so the big Run CTA stays visible at the bottom of the action pane on every common screen size. At 1080-1280px the action pane becomes a sticky bottom bar across the full shell width; below 760px the layout stacks into a single column. Every previously locked element ID is preserved verbatim, so the existing `autosep.js` keeps working without changes — saved configs, scope intent buttons (use saved / copy from gallery / resync), filter scope independence, copy-by-default radio, `confirmBeforeMove=true` default, preview list, and the underlying `/api/batch-move` flow all continue to behave identically.
  - **自动分类 3 栏工作台重设计（任务 #35）**：自动分类页不再像长表单那样把 已保存配置 / 筛选条件 / 目标文件夹 / 预览 / 文件操作 / 执行 一路竖着叠下来。现在改成左中右三栏：左侧是 已保存配置 + 筛选条件 + 同步状态；中间是预览图网格（视觉焦点）；右侧是 目标文件夹 + 移动 / 复制 + 大执行按钮。整个外壳高度被钉到 viewport，所以右侧的大「Run」按钮在常见屏幕尺寸下永远可见。1080-1280px 时右栏会改成横跨整宽的吸底操作条；低于 760px 单列堆叠。所有原来锁定的元素 ID 都原封保留，所以现有的 `autosep.js` 不需要任何改动 —— 已保存配置、3 个筛选 scope 按钮（使用已保存 / 从图库复制 / 再次复制）、自动分类筛选与图库筛选互相独立、默认复制不移动、`confirmBeforeMove=true` 默认勾、预览列表、`/api/batch-move` 后端流程全部维持原本行为。
- **VLM batch progress now reports token usage**: progress endpoint includes `tokens_used` (sum across completed requests) and `errors` list with up to 50 entries showing `image_id`, error message, and error type for debugging.
  - **VLM 批量进度增加 token 统计**：进度接口新增 `tokens_used`（已完成请求的 token 总数）和 `errors` 列表，最多 50 条，每条含 `image_id` / 错误信息 / 错误类型，方便排查。
- **`/api/images` now returns color columns**: `dominant_colors`, `avg_brightness`, `color_temperature`, `color_saturation`, `brightness_distribution` are now in gallery/list views; detail view additionally returns `brightness_histogram` and `brightness_skew`. Previously migration-010 columns existed in SQLite but were never SELECT-ed, so color sort/filter worked but display didn't. Fix in `_IMAGE_COLUMNS_*_FIELDS` constants in `database.py`.
  - **`/api/images` 现在会返回色彩字段**：5 个用户可见色彩字段加入列表视图；详情视图还多 `brightness_histogram` 和 `brightness_skew`。之前 migration 010 字段在 SQLite 存在但 SELECT 列表遗漏，修复在 `_IMAGE_COLUMNS_*_FIELDS`。
- **Tags-bulk batch-load tags** (`routers/tags_bulk.py`): the 4 bulk-tag endpoints used to call `db.get_image_tags(id)` per image (500k round-trips at max). Now one up-front `db.get_image_tags_map(image_ids)` batched 500 IDs per query. ~500× fewer SELECTs on the read side.
  - **批量标签操作改成批读**：四个端点之前逐图查标签，现在改成一次性 `get_image_tags_map` 批量读取（每 500 ID 一批），读取阶段 SELECT 降低约 500×。
- **`asyncio.get_event_loop()` → `asyncio.create_task()` / `asyncio.get_running_loop()`** in `routers/colors.py` and `routers/vlm.py`: deprecated in Python 3.10, raises in 3.12 outside a running loop.
  - **asyncio 现代化**：`routers/colors.py` 和 `routers/vlm.py` 的 `get_event_loop()` 替换为 `create_task()` / `get_running_loop()`。
- **`db.add_tags` docstring** now warns this is `DELETE + INSERT` (replace) semantics, not append. Behaviour unchanged, only documentation.
  - **`db.add_tags` docstring**：明确说明是替换语义，不是追加。

### Fixed / 修复
- **Same-name `.txt` export converts danbooru tag underscores to spaces by default for LoRA training** (`backend/services/tag_export_service.py` + `backend/services/export_template_engine.py`): the local tagger writes danbooru identifiers like `multiple_girls`, `looking_at_viewer`, `blue_hair` — which the Anima / FLUX / general anime-NL family of LoRA trainers cannot use as caption tokens. Same-name `.txt` export now normalizes those to `multiple girls`, `looking at viewer`, `blue hair` automatically for the danbooru-tag content modes (`tags`, `caption_tags`, `caption_merged`, `tags_nl`). Pony / NoobAI quality tokens that depend on the underscore — `score_5`, `score_9_up`, etc. — are preserved by an explicit `score_*` prefix list. The user's prefix / class token text and the AI caption NL text are NOT normalized (deliberate input). Pony / NoobAI / Kohya legacy users who want raw danbooru underscores can untick the new "Convert tag underscores to spaces (preserve `score_*`)" checkbox in the export modal — the choice is persisted via `localStorage`. The live preview matches what the export will write, so users see the normalized output before clicking Export. Template mode keeps its per-preset behaviour (Anima already normalized; Pony / NoobAI / FLUX / Kohya already kept underscores) and the new override only applies if the user explicitly unticks the checkbox.
  - **同名 `.txt` 导出默认把 danbooru 标签的下划线转成空格，方便 LoRA 训练**：本地 tagger 输出的是 `multiple_girls`、`looking_at_viewer`、`blue_hair` 这种 danbooru 风格的下划线写法；但 Anima / FLUX / 主流 anime-NL 系列的 LoRA 训练器其实读不进这种 token。现在同名 `.txt` 导出在 danbooru 标签模式下（`tags` / `caption_tags` / `caption_merged` / `tags_nl`）自动把它们转成 `multiple girls`、`looking at viewer`、`blue hair`。Pony / NoobAI 依赖的 `score_5`、`score_9_up` 这种品质 token 会被显式地保留（按 `score_*` 前缀名单识别）。用户填的 Class Token / 前缀和 AI 自然语言 caption 不会被改（那都是用户自己的输入）。如果你跑的是 Pony / NoobAI / 老 Kohya 工作流，想保留原汁原味的下划线，可以在导出弹窗里取消「把标签的下划线转成空格（保留 `score_*`）」勾选，选择会保存在 `localStorage`。Live preview 跟实际导出走同一份逻辑，先勾再看一眼再点 Export。Template 模式保持各 preset 自己的行为（Anima 本来就是空格、Pony / NoobAI / FLUX / Kohya 本来就保留下划线），只有当你明确取消勾选时才会强制覆盖。
- **Same-name `.txt` export no longer produces LoRA-incompatible `123.json.txt` sidecars** (`backend/services/tag_export_service.py`): when two indexed images shared a basename but had different source extensions (e.g. `123.png` and `123.json`, or `sample.jpg` and `sample.gif`), the collision-disambiguation fallback used to write the second sidecar as `{full_filename}.txt` — for example `123.json.txt` or `sample.gif.txt`. LoRA training pipelines pair captions with images by basename match, so those dual-extension sidecars were silently ignored at training time and the model never saw the captions. The allocator now uses a clean numeric suffix (`123.txt` first, `123_1.txt`, `123_2.txt`, ...) for collisions, which every LoRA trainer accepts. Existing single-image-per-basename exports are unaffected (still write `image_001.txt`). Regression coverage in `test_export_batch_keeps_lora_friendly_sidecar_for_dotted_filenames` reproduces the original `123.json.txt` failure mode and asserts the fix holds for `photo.bak.png` (which still uses `photo.bak.txt`, the LoRA-correct stem) and the `sample.jpg` / `sample.gif` collision case.
  - **同名 `.txt` 导出不再生成 LoRA 不兼容的 `123.json.txt`**：之前如果图库里有 basename 相同但副档名不同的两张图（例如 `123.png` 和 `123.json`，或 `sample.jpg` 和 `sample.gif`），第二张图的 sidecar fallback 会用 `{完整原文件名}.txt` 命名 —— 实际写出 `123.json.txt` / `sample.gif.txt` 这样的双副档名文件。LoRA 训练脚本以 basename 配对 caption 和图片，这种文件训练时会被静默忽略，模型根本看不到 caption。现在第二张图改用纯数字后缀（首张 `123.txt`，冲突的 `123_1.txt`、`123_2.txt`），任何 LoRA 训练器都能识别。单 basename 单图的常规导出不受影响（依然写 `image_001.txt`）。
- **PyPI + CUDA PyTorch downloads both auto-pick the fastest mirror**: the launcher (`run.bat` / `run.sh`) now probes Tsinghua TUNA, Aliyun, USTC, and the official PyPI host with a stdlib-only probe BEFORE `pip install -r requirements.txt`, then passes `--index-url <fastest> --extra-index-url https://pypi.org/simple` to every pip call. The same probe runs again for the CUDA torch wheel reinstall in `repair_torch_runtime.py`, choosing between SJTU and the official PyTorch host. Both probes hit the real PEP 503 path (`<base>/pip/` and `<base>/cu128/torch/`) so portal-page mirrors that 200 on `/` but 404 on the actual index are detected at probe time. The httpx-based selector caches its answer in `data/state/mirror_cache.json` for 30 minutes; the launcher's pre-install probe is stdlib-only (no httpx dep, since httpx is being installed by the very call we are accelerating). Power users can force a specific mirror with `SD_IMAGE_SORTER_PYPI_MIRROR=tuna|aliyun|ustc|official|<url>` and `SD_IMAGE_SORTER_TORCH_CUDA_MIRROR=sjtu|official|<url>`. Before this fix `_resolve_pypi_fallback_index()` already referenced a `mirror_selector` module that had never been committed — every call silently fell back to `pypi.org/simple` and the CUDA torch wheel was never routed through any mirror selection at all. On a Chinese broadband line that means the previously slow ~1.5 GB `requirements.txt` install (10–25 minutes on Fastly) plus the 2.5 GB CUDA torch wheel (30–60 minutes) now both fall to minutes via Tuna / SJTU.
  - **PyPI 和 CUDA PyTorch 下载都自动选最快镜像**：启动脚本（`run.bat` / `run.sh`）在 `pip install -r requirements.txt` **之前**用纯 stdlib 探测清华 TUNA、阿里云、中科大、官方 PyPI 源，挑最快的传给每个 pip 调用 `--index-url <fastest> --extra-index-url https://pypi.org/simple`。CUDA torch wheel 在 `repair_torch_runtime.py` 里再探一次，在 SJTU 和官方 PyTorch 源之间挑。两个 probe 都打真正的 PEP 503 路径（`<base>/pip/` 和 `<base>/cu128/torch/`），所以"`/` 返回 200 但实际 index 404"的门户页假镜像在探测阶段就会被识破。httpx 版的选择器把结果缓存到 `data/state/mirror_cache.json` 保 30 分钟；启动脚本里那一步是 stdlib-only（不能用 httpx，因为 httpx 正是它要装的东西）。可用 `SD_IMAGE_SORTER_PYPI_MIRROR=tuna|aliyun|ustc|official|<url>` 和 `SD_IMAGE_SORTER_TORCH_CUDA_MIRROR=sjtu|official|<url>` 强制指定。修复前 `_resolve_pypi_fallback_index()` 已经引用了一个从未提交过的 `mirror_selector` 模块 —— 每次调用都静默回退到 `pypi.org/simple`，而 CUDA torch wheel 主路径压根没接入任何镜像选择。对中国宽带用户来说，原来慢的 ~1.5 GB `requirements.txt`（Fastly 上 10–25 分钟）加上 2.5 GB CUDA torch wheel（30–60 分钟），现在通过 Tuna / SJTU 都能降到几分钟。
- **Thumbnail cache temp-path collision** (`thumbnail_cache.py`): two writers in the same process+thread that both finished in the same `time.time_ns()` window could collide on the `.tmp` path. Path now combines PID + TID + nanosecond + process-local counter + 8 hex chars of OS randomness. Verified by the previously-failing regression test `test_thumbnail_cache_temp_paths_are_unique_for_same_cache_key`.
  - **缩略图缓存临时路径冲突**：同进程同线程两个写入者落在同一 `time.time_ns()` 窗口会撞到相同 `.tmp` 路径。现在路径组合 PID + TID + 纳秒戳 + 单调计数 + 8 个随机十六进制字符。
- **Windows browser no longer opens before server is ready** — launcher now probes the port in a background PowerShell process and only opens the browser once the server responds (up to 15 s timeout). Eliminates the `ERR_CONNECTION_REFUSED` page on first launch.
  - **Windows 浏览器不再在 server 就绪前打开** —— 启动器现在用后台 PowerShell 探测端口，server 响应后才开浏览器（最多等 15 秒）。
- **macOS source-clone no longer rejected by `run.sh`** — the Darwin check now only fires inside release tarballs (detected via `update/package-manifest.json`). Users cloning from source on macOS can run `./run.sh` directly.
  - **macOS 从源码 clone 不再被 `run.sh` 拒绝** —— Darwin 检查现在只在 release tarball 内触发。
- **Onboarding tour auto-starts on true first-run** — when the gallery has never loaded images (fresh install), the interactive guided tour starts automatically. A "Tour" button in the Guide modal lets users restart it anytime.
  - **首次启动自动开始引导导览** —— 空图库时自动启动互动导览；Guide 弹窗里有「Tour」按钮可随时重启。
- **Model download polling has a 4-minute timeout** — if the backend silently stalls, the UI shows a warning and re-enables the Prepare button instead of spinning forever.
  - **模型下载轮询有 4 分钟超时** —— 后端静默卡住时 UI 会提示并恢复按钮。
- **Cancel button for in-progress model downloads** — users can abort a download without closing the modal or refreshing the page.
  - **模型下载可取消** —— 下载中出现 Cancel 按钮，不用关弹窗或刷新页面。
- **Feature Setup button pulses on first visit** — an orange ring animation draws attention to the setup entry point until the user clicks it once.
  - **Feature Setup 按钮首次访问有脉冲动画** —— 橘色光环提示新用户注意。
- **Feature availability notice now lists Color Analysis, LoRA Export, and VLM captioning** — the "Ready" and "Needs Prepare" cards in Feature Setup are more complete.
  - **功能可用性说明补全** —— 现在列出色彩分析、LoRA 导出、VLM 打标。

### Notes / 注意事項
- Vertex AI requires the `google-auth` Python package; the app shows a helpful error message if it's missing. Run `pip install google-auth` to enable.
  - Vertex AI 需要 `google-auth` 包，没装会有提示。`pip install google-auth` 装上即可。
- SOCKS proxy requires `httpx[socks]` extra. The provider falls back to direct connection with a log warning if not installed.
  - SOCKS 代理需要 `httpx[socks]`，没装的话会自动降级直连并记录警告。
- Color analysis is opt-in for existing libraries; run via `/api/colors/analyze` or use the new backfill banner to backfill. New scans automatically populate color data.
  - 色彩分析对老图库是按需执行；用 `/api/colors/analyze` 或新的补算引导横幅来补算。新扫的图会自动填好。
- All 1,112 backend tests pass after the changes.
  - 改完后 1,112 个后端测试全部通过。
- The Mass Tag Editor confirm-dialog threshold (1,000 images) is the trip-wire for the 2-second delayed Apply button. Below that, the operation runs immediately on click.
  - Mass Tag Editor 二次确认阈值是 1,000 张（超过才会出现倒计时 Apply 按钮），少于该数量直接执行。

### UX Polish (pre-release sweep) / 体验抛光（发版前最后一轮）
- **i18n stays fresh after upgrade without `Ctrl+Shift+R`**: every `<script>` and `<link>` tag served by `GET /` now gets a `?v=APP_VERSION` cache-bust query, so a normal browser F5 after upgrading the backend pulls the new `lang/*.js` instead of silently re-using the cached old language pack. The Help modal also gains a "🔄 Refresh translations / 🔄 重新载入界面文字" button that re-fetches the language packs in place — gallery filters, scan progress, selection state, and `localStorage` survive the swap.
  - **升级后 i18n 不再需要硬刷**：服务端在每个 `<script>` 和 `<link>` 上自动加 `?v=APP_VERSION`，浏览器普通 F5 就能拉到新版 `lang/*.js`，不会再静默用旧语言包。Help 弹窗也加了「🔄 重新载入界面文字」按钮，原地重抓语言包，**图库筛选 / 扫描进度 / 选择 / `localStorage` 都会保留**，不会丢资料。
- **Help "?" reachable at every viewport**: at ≤768px the desktop nav row is hidden by CSS; we now expose a `mobile-btn-help` inside the hamburger overlay that opens the same Guide modal. Verified by Playwright on 1920 / 1366 / 1024 / 800 / 768 / 600 / 480.
  - **❓ 在任何视口都能找到**：768px 以下桌面导航被 CSS 隐藏，现在 hamburger 菜单里加了 `mobile-btn-help`，进同一个 Guide 弹窗。Playwright 实际点过 7 种视口都没问题。
- **Scan modal feels less cramped in zh-CN**: the import modal moves from `modal-small` (400px) to `modal-medium` (500px), giving folder path input + Browse button visible breathing room.
  - **扫描弹窗中文版不再挤**：导入图片对话框从 400px 改到 500px，路径输入框和 Browse 按钮都有空间了。
- **Tagger modal split into 3 tabs**: the single "AI Auto Tagging" panel now has Local Tagger / Natural Language / Aesthetic Score tabs. The model dropdown is filtered per tab (Local: WD14 / Camie / PixAI / Custom; Natural Language: ToriiGate + VLM API; Aesthetic: dedicated panel). VLM mode banner and ToriiGate setup card live inside Natural Language. Aesthetic gets its own Score / Set up CTA.
  - **打标弹窗拆成 3 个 tab**：原来一锅烩的"AI 自动打标"现在分本地打标 / 自然语言 / 美学评分三个标签页。每个 tab 自动过滤模型下拉（本地：WD14 / Camie / PixAI / Custom；自然语言：ToriiGate + VLM API；美学：独立面板）。VLM banner、ToriiGate 安装卡片归到自然语言；美学评分独立有自己的 Score / 安装 CTA。
- **"Set up Aesthetic / ToriiGate" deep-links into Setup**: the Setup CTA in the new Tagger tabs closes the tagger modal, opens Model Manager, scrolls the matching card into view, and pulses a 2-second highlight so you know exactly where to click.
  - **「美学 / ToriiGate 安装」直接跳到 Setup**：Tagger 里的安装按钮会自动关掉打标弹窗、打开 Model Manager、滚到对应模型卡片、做 2 秒的高亮闪烁，让你不用自己找。
- **Model Manager card buttons readable in zh-CN at 1366×768**: prepare/repair buttons go from `btn-small` (32px tall) to default `btn` (40px tall, 132px wide minimum) so "立即准备" / "重新检查" never get clipped. Bulk download button gets the same treatment.
  - **Model Manager 卡片按钮中文版可读**：「立即准备」「重新检查」不再被截断 — 按钮从 32px 改到 40px 高、最少 132px 宽。批量下载按钮同样处理。
- **Export modal becomes the unified per-image preview/edit hub**: the batch-export modal's preview pane is now visible for **every** content mode (was template-only before), and gains two new output destinations alongside sidecar files: "📋 Copy combined to clipboard" and "⬇️ Download single file". Per-image edit applies to the combined paths too — your text overrides survive into the clipboard / download blob.
  - **导出弹窗变成统一的逐图预览/编辑中心**：原来只有 template 模式才显示的 preview 区，现在所有内容格式都显示。新增两个输出目的地：「📋 合并复制到剪贴板」「⬇️ 下载成单一文件」，跟原来的 sidecar 一起放在 segmented control 里。逐图编辑对合并路径同样生效，你的文字覆盖会原样写进剪贴板 / 下载文件。
- **Gallery auto-refreshes after tagging / VLM completion**: tagging done path dispatches a `taggingCompleted` event, VLM batch completion now dispatches `vlmBatchCompleted` and also calls `loadImages()` + `loadStats()` directly, so freshly tagged images surface their new tag chips and counts without you having to switch tabs.
  - **打标 / VLM 完成后图库自动刷新**：打标完成除了原本的 `loadImages` 还会派发 `taggingCompleted` 事件；VLM 批量完成会派发 `vlmBatchCompleted` 并直接调 `loadImages()` + `loadStats()`，刚打完的图标签和计数会自动出现在图库，不用切 tab 再切回来。

## [3.2.0] - 2026-05-16

### Added / 新增
- **Detect more generators**: Fooocus, sd-webui-reForge, Easy Diffusion, InvokeAI (v3 `invokeai_metadata`, v3 `invokeai_graph`, v2 `sd-metadata`, legacy `Dream`), SwarmUI / StableSwarmUI (`sui_image_params`), Draw Things (XMP `exif:UserComment`), Gemini / nano-banana (Software/Make/Description regex + C2PA byte-scan), and OpenAI gpt-image / ChatGPT / DALL-E (Software/Make/Description regex + C2PA byte-scan). All show their actual generator name in the gallery now instead of "Unknown" or generic "Others".
  - **识别更多 generator**：Fooocus、sd-webui-reForge、Easy Diffusion、InvokeAI（v3 `invokeai_metadata`、v3 `invokeai_graph`、v2 `sd-metadata`、旧版 `Dream`）、SwarmUI / StableSwarmUI（`sui_image_params`）、Draw Things（XMP `exif:UserComment`）、Gemini / nano-banana（Software/Make/Description 关键字 + C2PA 字节扫描）、OpenAI gpt-image / ChatGPT / DALL-E（Software/Make/Description 关键字 + C2PA 字节扫描）。这些图现在在图库里都会显示真实的生成器名字，不再统一归到"Unknown"或笼统的"Others"。
- **C2PA Content Credentials byte-scan**: when a Gemini or gpt-image image has its EXIF tags stripped by hosting platforms (Twitter / Discord / Pixiv re-encode), the parser now scans the first 512 KiB of the file for a C2PA / JUMBF manifest anchor and the provider's `claim_generator_info`. Anchor-required guard prevents false positives where an SD prompt happens to mention "openai-style" or "imagen-style".
  - **C2PA Content Credentials 字节扫描**：图片被平台重新转存导致 EXIF 被清掉时，本版本会去文件前 512 KiB 找 C2PA / JUMBF manifest 锚点和 `claim_generator_info`，从而仍然识别出 Gemini 和 gpt-image。需要锚点 + 厂商关键字同时命中才算数，避免提示词中提到 "openai" 类似词被误判。
- **Filter Criteria modal expanded**: the filter modal now lists all 14 generators (ComfyUI / NovelAI / WebUI / Forge / reForge / Fooocus / InvokeAI / SwarmUI / Easy Diffusion / Draw Things / Gemini / gpt-image / Unknown / Others) so users can isolate exactly the generator they want. The top-level gallery tab bar stays compact at 5 primary tabs + 1 "Others" bucket.
  - **筛选条件弹窗扩充**：筛选弹窗现在列出全部 14 个 generator，可以精确单选某一个。最上方的图库分类列保持紧凑，仍然是 5 个主分类 + 1 个 "其他" 合集。
- **"Others" tab bundles uncommon generators**: clicking the "Others" gallery tab queries the union of `others / fooocus / reforge / easy-diffusion / invokeai / swarmui / drawthings / gemini / gpt-image`, and the badge count sums them.
  - **"其他" 分类合并罕见 generator**：点击 "其他" 分类会一次性显示罕见 generator 全部，徽标数字也是合计。
- **"Download all recommended models" button in Feature Setup**: one click to fetch every recommended model in one go (default WD14 swinv2 / NudeNet / CLIP / Aesthetic / Artist ID / SAM 3). Confirmation dialog shows total disk space needed, per-model size, which models will be downloaded vs already ready, and which models are intentionally skipped (Wenaka Privacy YOLO and ToriiGate). Downloads run sequentially with progress; the dialog can be closed to leave the download running in the background.
  - **功能准备新增 "一键下载推荐模型"**：一次性下载所有推荐模型（默认 WD14 swinv2、NudeNet、CLIP、美学评分、画师识别、SAM 3）。确认窗会显示所需磁盘空间总量、每个模型体积、哪些会下载、哪些已就绪，以及为什么跳过 Wenaka Privacy YOLO 和 ToriiGate。多个模型按顺序下载，可关掉窗口让它在后台继续。
- **Closed-source AI provider notice in image-detail modal**: when the user opens a Gemini or gpt-image image, an inline note now explains that the source was identified via Content Credentials / EXIF metadata and that the in-pixel invisible watermark (SynthID for Gemini, OpenAI's pixel signal for gpt-image) is NOT yet checked by the app. Tracked as a TODO for a future opt-in detector.
  - **图片详情弹窗对闭源 AI 厂商图片增加提示**：打开 Gemini 或 gpt-image 图片时会显示一行提示，说明本图通过 Content Credentials / EXIF 元数据识别，App 暂时还没检测像素层的隐形水印（Gemini 的 SynthID、OpenAI 的内嵌信号）。已记入 TODO，未来作为可选功能加入。
- **Batch Tag Export: "Save next to each image" mode**: a new segmented control above "Output Folder" in the Batch Tag Export modal lets the user choose between writing every sidecar into one shared folder (legacy flat output) or writing each `.txt` / `.json` into the same directory as its source image. The new mode preserves subfolder structure for libraries spread across many directories and matches the convention of per-folder training tools that look for `foo.png` + `foo.txt` side by side. New API field `output_mode: "folder" | "beside_image"`. UI defaults to `beside_image`; the `output_folder` field is greyed out and skipped when that mode is selected. Rows whose source folder no longer exists are reported as per-row errors instead of crashing the whole export.
  - **批量打标导出新增 "存到每张图所在的资料夹" 模式**：批量打标导出弹窗里"输出文件夹"上方新增一组单选，可选"存到每张图所在的资料夹"或"统一存到一个资料夹"。新模式会把每个 `.txt` / `.json` 写到对应来源图的同一个资料夹，保留子资料夹结构，适合图库分散在多个子资料夹或依赖 `foo.png` + `foo.txt` 同位的训练工具。API 新增 `output_mode: "folder" | "beside_image"` 字段，UI 默认 `beside_image`，此时输出文件夹输入框会自动禁用。来源资料夹已不存在的图片会按行报错，不会让整批导出崩掉。

### Changed / 變更
- **Setup moved to the nav bar**: the global "Setup" button now lives in the top nav bar, reachable from any view (Reader, Censor, Sorting, Library Health) instead of being hidden in the gallery toolbar.
  - **Setup 移到主導航**：全域用的 "Setup" 按鈕現在在最上方導航列，從任何頁面都可以打開，不再藏在 Gallery 工具列裡。
- **Clear Gallery moved into the gallery toolbar**: the destructive "Clear Gallery" action moved out of the global nav bar and into the gallery toolbar, where its scope is visible.
  - **Clear Gallery 移到 Gallery 工具列**：破壞性的 "Clear Gallery" 按鈕從全域導航列移到 Gallery 自己的工具列，在 UI 上明確只影響當前 gallery。
- **Setup added to the mobile menu**: a "Setup" entry was added to the mobile navigation panel.
  - **手機選單新增 Setup 入口**：手機版選單也能直接打開 Setup。
- **Generator filter and tab list now expose "Others"**: gallery generator tabs, the filter modal, and gallery counts now include an "Others" category alongside ComfyUI / NovelAI / WebUI / Forge / Unknown.
  - **Generator 分類與篩選新增 "Others"**：分類列、篩選彈窗、計數都多了 "Others" 一欄。
- **Auto-Separate and Manual Sort default to copy (not move)**: the file-action mode for both batch sorting flows now defaults to "Copy and keep originals" out of the box. The Move radio is still available and the user's last choice is persisted to localStorage, so power users only flip once. This is the safer default for first-time users who might click Start before reading the radio labels and end up moving thousands of files into the wrong folders. Locked by `docs/AI_PRINCIPLES.md` Principle #11 + a regression test that asserts the radio markup and JS fallbacks resolve to copy.
  - **Auto-Separate 与 Manual Sort 默认改为复制而不是移动**：两套批量分类流程的文件操作默认值都改成"复制并保留原图"。移动选项仍在，用户上次的选择会保存到 localStorage，重度用户切换一次就行。新默认对第一次使用、还没看清单选按钮就点 Start 的用户更安全，避免一不小心把成千上万的文件搬到错的资料夹。`docs/AI_PRINCIPLES.md` Principle #11 加上回归测试一起锁住该默认值。
- **Default scan brings back the count-first pass**: scan progress now walks the folder once for a precise total, then runs the import + metadata pipeline with a real `current/total` denominator. The phase order is `counting → counted → importing` and every import heartbeat shows `processed=14800/48062` (instead of `processed=14800/?` like before). On a local SSD the count walk is ~1–2 seconds for 50 K files, which is dwarfed by the metadata-parse phase that follows. Callers that legitimately need to skip the count walk (e.g. multi-million-file network shares) can opt out with `precise_total=False`.
  - **默认扫描恢复"先点数再导入"两阶段**：扫描进度现在会先走一遍资料夹算出精确总数，再跑导入和 metadata 流程，进度条和心跳都会显示真正的 `current/total`。阶段顺序是 `counting → counted → importing`，每次心跳显示 `processed=14800/48062` 而不是原本的 `processed=14800/?`。本地 SSD 上 5 万张图的点数大约 1–2 秒，相比后面的 metadata 解析微不足道。确实需要跳过点数（例如几百万张图的网路硬碟）的调用方可以传 `precise_total=False` 选择 streaming 模式。

### Fixed / 修复
- **JPEG / WEBP / GIF files saved with `.png` extension now import (no more "Invalid PNG signature" errors)**: real-world libraries are full of JPEGs renamed to `.png` by Civitai, Discord, browsers, and content-management tools. Browsers and Windows Explorer render them fine because they sniff format from content magic bytes, but the parser was strict-trusting the extension and rejecting the file with `Invalid PNG signature` — flagging hundreds of perfectly valid images as "unreadable" and hiding them from the gallery. Fixed by falling through to Pillow's content-sniff path whenever the PNG fast-path's magic-byte check fails. Pillow detects format from content regardless of file extension, so a `.png`-extension JPEG is parsed as JPEG. Genuine PNG corruption (truncated chunks, bad IEND, etc.) still surfaces as a parse failure — the fallback only kicks in for the magic-bytes-don't-match-extension case.
  - **`.png` 后缀但实际是 JPEG / WEBP / GIF 的图片不再被报为不可读**：Civitai、Discord、浏览器等工具经常会在上传/下载时把 JPEG 改成 `.png` 后缀。浏览器和 Windows 资源管理器能渲染是因为它们看魔术字节嗅探格式，但 metadata 解析器以前完全相信扩展名，看到首 8 字节不是 PNG 签名就直接报 `Invalid PNG signature`，导致成百上千张正常的图被当成"损坏"藏起来。修复方法：PNG 快速路径校验失败时回退到 Pillow 的内容嗅探路径。Pillow 完全按内容识别格式，所以 `.png` 后缀的 JPEG 会被当 JPEG 正常解析。真正的 PNG 损坏（chunk 截断、IEND 错误等）仍会按错误处理——回退只针对"魔术字节与扩展名不一致"这一种情况。
- **Dataset Audit panel layout fixed**: the score ring inside the Dataset Audit (Setup → Dataset Audit) was using `display: grid; place-items: center` plus per-child `margin-top` overrides (8 px on the score, 52 px on the label) that pushed the "Health Score" label completely outside the inner dark donut hole and onto the conic-gradient ring, where it was nearly unreadable. The "Read-only library audit" eyebrow heading was also styled as a tiny uppercase label that visually disappeared under the subtitle, and the hero baseline-aligned the subtitle with the Refresh button — pushing the eyebrow off the top of the modal-content scroll area on common viewport heights. All three issues fixed: the score ring now uses a proper flex column with sane font sizes; the eyebrow is rendered as the actual section heading (1.05 rem bold); and opening the audit details now scrolls the section's top into view so the eyebrow is always visible.
  - **资料集体检面板排版修复**：体检里的分数环之前用 `display: grid; place-items: center` 加上每个子元素的 `margin-top`（数字 8px、标签 52px）硬撑，结果 "健康评分" 标签整个被挤出内圈深色甜甜圈，落在外层渐变圈上几乎看不清。"只读图库体检" 这行 eyebrow 还被做成很小的大写标签，视觉上完全藏在副标题下面；hero 区还用 baseline 对齐让副标题和"重新体检"按钮排在同一基准线，把 eyebrow 推到 modal 滚动区上方裁掉。三处都修了：分数环改用正常的 flex 纵向排列加合理字号；eyebrow 改成真正的小标题（1.05rem 粗体）；展开体检时会自动把整段顶端滚到可见位置，eyebrow 一定看得到。
- **Fresh Windows portable: SAM3 now survives a flaky CUDA-index download (release blocker)**: when `repair_torch_runtime.py` ran on first SAM3 prepare and the cu126 wheel download hit an `IncompleteRead` or DNS hiccup mid-transfer, the fallback loop tried cu124 / cu121 in order. Each fallback used `--extra-index-url https://pypi.org/simple` plus a plain `torch==X.Y.Z` requirement, which let pip silently satisfy the requirement from PyPI's CPU torch wheel instead of the cu-specific index. The install reported success, but `torch.version.cuda` was empty and SAM3 refused to load with the confusing message "this app's Python has CPU-only PyTorch; SAM3 needs a CUDA-enabled Torch build". The user had no clear path forward. Fixed by (1) pinning the explicit `+cuXXX` local-version label on the torch and torchvision requirements so PyPI's no-suffix CPU wheel cannot match, (2) dropping `--extra-index-url` from the cu-index pip call so the cu-specific index is the only source, and (3) installing the `numpy<2.0` constraint in a separate up-front pip call from PyPI (numpy never lives on download.pytorch.org). A new regression test `test_cuda_install_pins_local_version_label_so_pypi_cannot_satisfy` locks the behaviour.
  - **Windows 便携版首次启动 SAM3 在 CUDA 索引网路抖动下也能装好（发布阻断 bug）**：第一次准备 SAM3 时如果 cu126 wheel 下载中途断流（`IncompleteRead`、DNS 解析失败等），原本的回退会接着试 cu124 / cu121，每次重试都带 `--extra-index-url https://pypi.org/simple` + 普通 `torch==X.Y.Z`，结果 pip 在 cu 索引断流时悄悄从 PyPI 拉到 CPU 版 torch wheel，安装报成功但 `torch.version.cuda` 是空的，SAM3 报 "Python 是 CPU-only PyTorch，SAM3 需要 CUDA 版" 让人摸不着头脑。修复方法：(1) 给 torch / torchvision 加上明确的 `+cuXXX` local version 标签，PyPI 上没后缀的 CPU wheel 没法对上；(2) 从 cu 索引那次 pip 调用中移除 `--extra-index-url`，让 cu 专属索引成为唯一来源；(3) 把 `numpy<2.0` 这个约束改成单独一次 pip 调用从 PyPI 装，因为 numpy 从来不放在 download.pytorch.org。新增回归测试 `test_cuda_install_pins_local_version_label_so_pypi_cannot_satisfy` 锁住新行为。
- **Fresh Windows portable: ONNX Runtime now installs on first launch (release blocker)**: when `repair_onnxruntime.py` ran on a freshly-extracted Windows portable with NO onnxruntime variant installed at all (`onnxruntime`, `onnxruntime-gpu`, `onnxruntime-directml` all missing), it would report "No repair needed" and exit cleanly. The next WD14 / NudeNet / CLIP model download then failed with `No module named 'onnxruntime'`. The repair function only handled the cases where at least one variant was already present (CPU+GPU coexisting, CPU-only-with-GPU-detected, both GPU runtimes installed, mismatched vendor). The empty-state case fell through every branch. Fixed by adding Step 0: when nothing is installed, install the runtime that matches the detected GPU vendor (NVIDIA → `onnxruntime-gpu[cuda,cudnn]`, AMD/Intel → `onnxruntime-directml`, no vendor detected → CPU `onnxruntime`). Two new regression tests (`test_repair_installs_runtime_when_nothing_present_with_nvidia_vendor` and `test_repair_falls_back_to_cpu_runtime_when_nothing_present_and_no_gpu_detected`) lock the behaviour.
  - **Windows 便携版首次启动 ONNX Runtime 自动安装（发布阻断 bug）**：刚解压的 Windows 便携版本来一个 onnxruntime 变体都没装的情况下，`repair_onnxruntime.py` 会报 "No repair needed" 然后正常退出。之后第一次下载 WD14 / NudeNet / CLIP 模型就会因为 `No module named 'onnxruntime'` 失败。修复方法是给 repair 函数加 Step 0：当所有 onnxruntime 变体都不存在时，按检测到的 GPU 厂商安装匹配版本（NVIDIA→`onnxruntime-gpu[cuda,cudnn]`、AMD/Intel→`onnxruntime-directml`、未检测到 GPU→CPU 版 `onnxruntime`）。新增两个回归测试锁住新行为。
- **Real Fooocus output now classifies as Fooocus, not NAI**: upstream lllyasviel/Fooocus writes its `Comment` PNG chunk with lowercase `prompt` + `negative_prompt` keys plus Fooocus-specific siblings (`base_model`, `performance`, `metadata_scheme`). Earlier drafts of the parser saw the lowercase `prompt` key and classified the image as NovelAI. The parser now disambiguates Fooocus vs NovelAI by looking for sibling keys (or `negative_prompt` without `uc`) before claiming the block.
  - **真实 Fooocus 输出现在归到 Fooocus，不再归到 NAI**：上游 lllyasviel/Fooocus 写到 PNG `Comment` 里的 JSON 用的是小写 `prompt` + `negative_prompt`，加上 Fooocus 自己的 sibling key（`base_model`、`performance`、`metadata_scheme`）。之前看到小写 `prompt` 就直接当 NovelAI 处理。现在 parser 会先用 sibling key（或 `negative_prompt` 但没有 `uc`）来区分 Fooocus 与 NovelAI。
- **Chinese UI: navbar emoji icons no longer clipped**: a global text-truncation rule (`overflow:hidden; text-overflow:ellipsis`) on `.nav-actions .btn span:last-child` was clipping the emoji glyph (the ONLY child) on icon-only buttons (🧰 Setup / 📚 Library / 🌐 Language / ⬆️ Update / ❓ Help) by ~24px. Fixed by scoping the rule to `:not(.btn-icon-only)` and adding an explicit unclipped rule for `.btn-icon-only span[aria-hidden]`. Visual symptom was most obvious in Chinese because longer translations made the navbar layout tighter.
  - **中文 UI：导航栏 emoji 图标不再被裁切**：导航栏图标按钮（🧰 Setup / 📚 Library / 🌐 Language / ⬆️ Update / ❓ Help）的 emoji 图标因为一条全局的文本省略规则（`overflow:hidden; text-overflow:ellipsis`）被裁掉了大约 24px。修复方式是把规则限制在非 icon-only 按钮上。中文模式下因为标签更长、布局更紧，问题最明显。
- **Filter modal generator labels alignment**: the order-sensitive `_setCheckboxTexts` translation list was binding 6 keys to the 14 new checkboxes, causing reForge / Fooocus to render as "其他" / "未知" in zh-CN. List updated to match the new HTML order.
  - **筛选弹窗 generator 标签错位**：旧的 `_setCheckboxTexts` 只传了 6 个翻译 key 给新加的 14 个 checkbox，导致 reForge / Fooocus 在简中模式下显示成 "其他" / "未知"。已按新 HTML 顺序补齐 14 个 key。
- **Metadata parser no longer silently buckets recognizable images into "Unknown"**: PNG / JPEG / WebP rows that carry a real prompt, negative prompt, checkpoint, or LoRA list but whose generator string is not ComfyUI / NovelAI / WebUI / Forge are now classified as `others` instead of `unknown`.
  - **Metadata parser 不再把有 metadata 的圖默默歸成 "Unknown"**：有真實 prompt / negative prompt / checkpoint / LoRA、但 generator 字串不在已知列表內的 PNG / JPEG / WebP 現在歸到 `others`，不再混進 `unknown`。

### Notes / 備註
- No database migration. Drop-in replacement for v3.1.6.
  - 不需要資料庫遷移，可以直接替換 v3.1.6。
- Existing rows whose generator is `unknown` keep that value; new scans, reparses, and Reader / clipboard uploads use the new generator labels when applicable.
  - 升級後 `unknown` 的舊 row 保留原值；新掃描、reparse、Reader / 剪貼簿上傳的新圖在合適情況下會用上新的 generator 標籤。
- Detection uses metadata only — see the in-app notice on Gemini / gpt-image images for the limitation. Tracked as `Debt-23` in `docs/TECHNICAL_DEBT_NOTES.md` (pixel-level SynthID detection deferred to opt-in feature).
  - 识别只读元数据 —— Gemini / gpt-image 图片的弹窗里有提示。已记录在 `docs/TECHNICAL_DEBT_NOTES.md` 的 `Debt-23`（像素级 SynthID 检测延后做为可选功能）。

## [3.1.6] - 2026-05-13

### Fixed / 修复
- **Tagger threshold race condition**: concurrent tagging requests no longer corrupt each other's confidence thresholds.
  - **标签器阈值竞态条件**：并发标签请求不再互相覆盖置信度阈值。
- **Graceful shutdown on update**: update apply now uses SIGINT instead of os._exit(0), allowing proper cleanup of DB connections and pending writes.
  - **更新时优雅关闭**：更新应用现在使用 SIGINT 而非 os._exit(0)，确保数据库连接和待写入数据正确清理。
- **Similarity progress race**: embedding progress dict is now updated under its lock, preventing partial reads.
  - **相似度进度竞态**：嵌入进度字典现在在锁内更新，防止读取到不完整状态。
- **Censor resize listener leak**: resize handler is now debounced (150ms) and removed when leaving censor view.
  - **打码编辑器 resize 泄漏**：resize 处理器现在有 150ms 防抖，离开打码视图时移除。
- **JPEG prompt metadata scanning**: `.jpg` / `.jpeg` images are now parsed for SD metadata in EXIF `UserComment` and APP1 XMP, including UTF-16 `UNICODE` UserComment blocks. Existing JPEG rows parsed by older parser versions will reparse on normal folder scan.
  - **JPEG 提示词元数据扫描**：现在会从 `.jpg` / `.jpeg` 的 EXIF `UserComment` 和 APP1 XMP 里解析 SD 元数据，包括 UTF-16 `UNICODE` UserComment。旧解析版本扫过的 JPEG 行会在普通文件夹扫描时自动重扫。
- **Broader bounded metadata harvesting**: TIFF/TIF images, GIF comments, WebP XMP chunks, and small same-name `.txt` / `.json` / `.xmp` sidecars can now feed Gallery metadata when embedded fields are missing. Sidecars are size-capped and fallback-only to avoid slowing normal scans.
  - **更广但有边界的元数据收集**：TIFF/TIF、GIF comment、WebP XMP chunk，以及小体积同名 `.txt` / `.json` / `.xmp` sidecar 现在可以在图片内嵌字段缺失时补充 Gallery 元数据。Sidecar 有大小限制且只作兜底，避免拖慢普通扫描。

### Improved / 优化
- **Pagination performance**: COUNT query automatically skipped on cursor-paginated pages (saves 200-500ms per page on large libraries).
  - **翻页性能**：游标翻页时自动跳过 COUNT 查询（大图库每页节省 200-500ms）。
- **Query efficiency**: removed unnecessary SELECT DISTINCT on non-JOIN queries (10-30% faster for simple filters).
  - **查询效率**：非 JOIN 查询移除不必要的 SELECT DISTINCT（简单过滤快 10-30%）。
- **Generator facet cache**: get_all_generators() now cached with 60s TTL (saves 10-50ms per gallery load).
  - **生成器缓存**：get_all_generators() 现在有 60 秒 TTL 缓存（每次加载图库节省 10-50ms）。
- **Prompt Lab memory**: image picker no longer loads entire library into memory; uses server-side search with 200-image initial page.
  - **Prompt Lab 内存**：图片选择器不再将整个图库加载到内存；使用服务端搜索，初始只加载 200 张。
- **WD14 GPU runtime repair**: Windows portable startup and WD14 Prepare / Recheck now run ONNX Runtime repair before tagger code loads. Supported NVIDIA hardware is repaired to `onnxruntime-gpu==1.21.0` plus CUDA/cuDNN runtime DLLs; AMD/Intel hardware is repaired to `onnxruntime-directml==1.21.0`; CPU-only or undetected hardware keeps the small CPU runtime. Repair also downgrades incompatible newer installs, force-reinstalls the pinned runtime when the `onnxruntime` import surface is corrupt, and uses no-deps/pip-safe locked constraints so first launch does not reinstall GPU runtime twice or drift shared pins such as NumPy.
  - **WD14 GPU 运行库修复**：Windows 便携版启动、WD14 Prepare / Recheck 现在都会在 tagger 代码加载前运行 ONNX Runtime 修复。检测到 NVIDIA 时修复到 `onnxruntime-gpu==1.21.0` 并补 CUDA/cuDNN runtime DLL；检测到 AMD/Intel 时修复到 `onnxruntime-directml==1.21.0`；纯 CPU 或未可靠检测到 GPU 时保留轻量 CPU runtime。修复也会把不兼容的新版本降回发布 pin，在 `onnxruntime` 导入表面损坏时强制重装发布 pin，并用 no-deps/锁定 constraints 避免首启重复重装 GPU runtime 或把 NumPy 等共享依赖漂到未锁版本。

## [3.1.5] - 2026-05-12

### Changed / 改进
- **Prompt Lab fixed tags**: Generate / Randomize now supports fixed beginning and ending tags with automatic duplicate removal. Presets save and restore these fields, and the UI explains the behavior in beginner-readable copy.
  - **Prompt Lab 固定标签**：生成 / 随机生成现在支持固定加开头和固定加结尾，并自动去重。Preset 会保存 / 恢复这些字段，界面文案也改成新手能直接看懂。
- **Export scope clarity**: Combined Export and same-name `.txt` export now explicitly say they only affect the currently selected Gallery images, so users can add training caption prefixes/blacklists to just one selected batch.
  - **导出范围更清楚**：Combined Export 和同名 `.txt` 导出现在明确说明只影响当前在图库里选中的图片，方便只给某一批训练 caption 加前缀 / 黑名单。
- **Censor model clarity**: Auto Censor now shows the actual local YOLO file being used near the detector selector, instead of hiding it inside the advanced picker only.
  - **打码模型更清楚**：自动打码现在会在检测器选择器附近显示实际使用的本地 YOLO 文件，不再只藏在高级选择器里。
- **Optional AI dependency predictability**: Feature Setup optional Python installs now prefer the exact versions already pinned in `backend/requirements.txt` when preparing feature groups, reducing surprise resolver drift.
  - **可选 AI 依赖更可预测**：Feature Setup 准备可选功能时，会优先使用 `backend/requirements.txt` 里已经锁定的精确版本，减少 pip 临场解析漂移。
- **Security lock refresh**: `urllib3` is pinned to `2.7.0` in the full/dev runtime locks to clear the current pip-audit CVE report.
  - **安全锁定更新**：full/dev runtime lock 中的 `urllib3` 已升到 `2.7.0`，解决当前 pip-audit 报告的 CVE。

### Fixed / 修复
- **Portable launcher runtime check**: The portable launcher dependency probe now checks only startup-critical packages (`fastapi`, `PIL`, `numpy`, `onnxruntime`). Optional heavy AI packages no longer force repeated `pip install` on every startup.
  - **Portable 启动依赖检查**：便携版启动器现在只检查启动必需包（`fastapi`、`PIL`、`numpy`、`onnxruntime`）。可选重型 AI 包不会再导致每次启动都重跑 `pip install`。


## [3.1.4] - 2026-05-10

### Fixed / 修复
- **Artist ID / Kaloscope availability**: `triton` is no longer a hard blocker for Artist ID on Windows. The health check now treats triton as informational instead of blocking `available=True`. Feature Setup Prepare now also installs `triton-windows` (Windows) or `triton` (Linux) as a best-effort soft dependency — if the install fails, core Artist ID still works with the PyTorch fallback.
  - **画师识别 / Kaloscope 可用性**：`triton` 不再是 Windows 上画师识别的硬性阻断条件。健康检查现在把 triton 视为信息提示而非阻止 `available=True`。Feature Setup 的 Prepare 现在也会尝试安装 `triton-windows`（Windows）或 `triton`（Linux）作为 best-effort 软依赖——如果安装失败，核心画师识别仍然可以通过 PyTorch fallback 正常工作。
- **Prompt filter duplicate bug**: Clicking a prompt suggestion in the filter modal now normalizes underscores to spaces before checking for duplicates, matching the existing Enter-key handler behavior. Previously, clicking a suggestion could add a duplicate prompt if the existing filter used spaces while the suggestion used underscores (or vice versa).
  - **Prompt 过滤器重复 bug**：在过滤器弹窗中点击 prompt 建议现在会在检查重复前将下划线正规化为空格，与已有的回车键处理逻辑一致。之前点击建议可能会添加重复的 prompt（如果现有过滤器用空格而建议用下划线，或反之）。

## [3.1.3] - 2026-05-09

### Fixed / 修复
- Large folder scans are now safer for 80k+ metadata-heavy libraries: metadata parsing uses bounded process workers by default, timed-out metadata reads are skipped instead of freezing the whole scan, expected corrupt-image metadata failures stay out of normal console noise, and scan progress exposes stalled-state diagnostics with support log access. This does not mean every filesystem wait can be killed; network/cloud drives, antivirus, SQLite/disk I/O, or OS directory enumeration can still be slow, but the UI now tells users what is happening and how to collect support information.
  - 大图库扫描现在对 8 万+ 带 metadata 的图片更安全：metadata 解析默认走有上限的进程 worker，单图 metadata 超时会跳过而不是拖死整个扫描，常见坏图 metadata 错误不会刷爆普通终端，并且扫描进度会暴露卡住诊断和支持日志入口。这不代表所有文件系统等待都能被强杀；网络盘/云盘、杀毒软件、SQLite/磁盘 I/O、系统枚举目录仍可能很慢，但 UI 会明确告诉用户当前情况和如何收集支持信息。
- Metadata storage compaction now covers old and new write paths: scans, reparses, copied images, direct DB upserts, and favorites/collection snapshots are normalized to compact `_compact` / `_parsed` payloads instead of re-copying legacy raw EXIF/XMP/ComfyUI workflow blobs back into `images.db`. Migration 009 also catches raw-only metadata rows that an already-run v8 migration could have missed.
  - metadata 存储瘦身现在覆盖旧库和新写入口：扫描、重新解析、复制图片、直接 DB upsert、收藏/collection 快照都会统一写入 compact 的 `_compact` / `_parsed`，不会把旧 raw EXIF/XMP/ComfyUI workflow 大块数据重新塞回 `images.db`；新增迁移 009 会补压已经跑过 v8 但漏掉的 raw-only metadata 行。
- Feature Setup now keeps first launch lightweight: the default launcher installs only core dependencies, heavy AI Python packages move behind Prepare, system Python is protected from accidental optional installs, and old full-AI installs can schedule a next-start lightweight runtime rebuild without deleting `data/`, `images.db`, settings, caches, or downloaded models.
  - Feature Setup 现在让首次启动保持轻量：默认启动器只装核心依赖，重型 AI Python 包改为按需 Prepare，system Python 默认不会被误装 optional 包；旧的 full-AI 安装可以安排下次启动重建轻量运行环境，而且不会删除 `data/`、`images.db`、设置、缓存或已下载模型。
- Thumbnail cache now has a default 500 MB cap, can be disabled with a `0` limit, and explains the disk-vs-CPU/IO trade-off in Disk Usage.
  - 缩略图缓存现在默认上限为 500 MB，可用 `0` 关闭持久缓存，并在 Disk Usage 里明确说明省空间与重建缩略图 CPU/IO 开销之间的取舍。
- Feature Setup / Disk Usage no longer advertises externally redirected temp/cache/thumbnail paths as one-click safe cleanup targets. The cleanup list is app-owned `data/` cache only, symlinked safe-cache roots are refused, symlink targets are not counted as reclaimable bytes, and external package/model/runtime cache locations remain visible as informational/preserved rows.
  - Feature Setup / 磁盘占用不再把被环境变量重定向到外部的临时/缓存/缩略图路径显示成“一键安全清理”。可清理列表只包含 app 自己 `data/` 下的缓存，symlink 形式的可清理根目录会被拒绝，symlink 指向的外部目标不会被算成可回收空间，外部包/模型/运行时缓存会作为信息展示/保留。
- Feature Setup / Disk Usage asks for a second confirmation before cleaning any selected cache whose size could not be fully scanned, and the manual setup guide keeps keyboard focus inside the dialog.
  - Feature Setup / 磁盘占用现在会在清理大小未完整扫描的缓存前二次确认，并且手动设置引导弹窗会把键盘焦点留在弹窗内。
- ToriiGate optional setup now requires a Transformers version new enough for the Qwen3.5 classes it imports, and Linux full-AI launcher installs no longer repeat because of a temporary filtered requirements hash.
  - ToriiGate optional setup 现在要求足够新的 Transformers 版本来匹配实际导入的 Qwen3.5 类；Linux full-AI 启动器也不会再因为临时过滤后的 requirements hash 反复安装。
- Thumbnail cache writes are now atomic (write-then-rename), preventing corrupt partial thumbnails when concurrent requests or crashes overlap.
  - 缩略图缓存写入现在是原子操作（先写临时文件再 rename），避免并发请求或崩溃导致半写损坏的缩略图。
- Stale `.tmp` files left in the thumbnail cache by interrupted writes are now cleaned up automatically during periodic cache maintenance.
  - 被中断写入遗留在缩略图缓存里的 `.tmp` 文件现在会在定期缓存维护时自动清理。
- Artist ID optional dependency group now declares the same Transformers version floor as SAM3 and ToriiGate, preventing version drift across feature groups.
  - Artist ID 的 optional dependency group 现在和 SAM3、ToriiGate 声明相同的 Transformers 最低版本，防止 feature group 之间版本漂移。
- File-rename collision loops in sidecar export and image move/copy operations now have a safety cap, preventing theoretical infinite loops when a destination folder contains an extreme number of identically-named files.
  - sidecar 导出和图片 move/copy 的文件名冲突重试循环现在有安全上限，防止目标目录中存在极端数量同名文件时的理论死循环。

### Release Notes / 发布注意
- Existing users who still see large Python runtime usage should open **Feature Setup → Disk Usage → Python runtime environment → Rebuild lightweight runtime on next start**, then close and restart the app.
  - 旧用户如果 Python runtime 占用仍然很大，请进入 **Feature Setup → Disk Usage → Python 运行环境 → 下次启动重建轻量运行环境**，然后关闭并重启 app。
- The first launch after upgrading an old metadata-heavy `images.db` may spend time compacting metadata and running `VACUUM`; very large databases need temporary free disk space while SQLite rewrites the file.
  - 旧的大 metadata `images.db` 升级后首次启动可能会花时间压缩 metadata 并执行 `VACUUM`；超大数据库在 SQLite 重写文件时需要临时空闲磁盘空间。
- Lower thumbnail cache limits save disk, but large-gallery scrolling may regenerate thumbnails more often and use more CPU / disk I/O.
  - 缩略图缓存上限调低会省磁盘，但大图库滚动时可能更频繁重建缩略图，占用更多 CPU / 磁盘 IO。

### Validation / 验证
- Added regression coverage for scan diagnostics contracts, metadata compaction write paths and migrations, Disk Usage cleanup safety, runtime rebuild, optional dependency install guards, and release packaging launcher behavior.
  - 新增回归覆盖扫描诊断契约、metadata compact 写入口和迁移、Disk Usage 清理安全、runtime rebuild、optional dependency 安装保护，以及发布包启动器行为。

## [3.1.2] - 2026-05-08

### Added / 新增
- Added `update.bat` as an external rescue updater so users can check, download, verify, and apply updates even when the web UI cannot open.
  - 新增 `update.bat` 外部救援更新入口：即使网页进不去，也能检查、下载、校验并应用更新。
- Added `fix.bat` as a rare diagnostics/repair tool for runtime packages, port diagnostics, and startup readiness snapshots. It does not start the app and is not the normal port fallback path.
  - 新增 `fix.bat` 作为少数情况下使用的诊断/修复工具，用于 runtime 包修复、端口诊断和启动就绪快照；它不会启动 app，也不是普通端口兜底入口。

### Fixed / 修复
- Facet search now searches the full indexed library before applying display limits, so typing partial terms like `blue` can find lower-frequency tags such as `nagisa_(blue_archive)` instead of only searching the first preloaded slice.
  - Facet 搜索现在会先查完整索引库，再应用显示数量限制；输入 `blue` 这类局部词时，可以找到低频标签（例如 `nagisa_(blue_archive)`），不再只搜前端预载的前几百/一千项。
- Manual Sort now starts from a JSON request body instead of packing large tag/checkpoint/LoRA/prompt scopes into the URL, while keeping the legacy query-string API compatible. Large filter scopes no longer fail because of arbitrary query-length limits.
  - Manual Sort 现在通过 JSON 请求体启动，不再把大量 tag / checkpoint / LoRA / prompt 筛选条件塞进 URL，同时保留旧 query-string API 兼容；大型筛选范围不会再因为随意的查询字符串长度限制失败。
- Custom ONNX tagging now treats explicit local model and metadata paths as hard user contracts: missing files fail loudly, profile-specific metadata is validated, and user-supplied ONNX files are never deleted or replaced by the built-in model repair/download path.
  - Custom ONNX 标注现在把用户显式填写的本地模型和 metadata 路径当成硬契约：文件不存在会明确失败，metadata 会按 profile 校验，并且绝不会删除或替换用户提供的本地 ONNX。
- Custom Local Model now supports explicit WD14-compatible, PixAI, and Camie ONNX profiles while rejecting ToriiGate as a fake Custom ONNX path because ToriiGate uses the separate VLM/PyTorch backend.
  - Custom Local Model 现在支持明确选择 WD14-compatible、PixAI、Camie ONNX profile；ToriiGate 会被拒绝伪装成 Custom ONNX，因为它走的是独立 VLM/PyTorch 后端。
- Windows launchers now preflight the localhost port before opening the browser. If the default `8487` is refused by a Windows reserved/excluded TCP range, the launcher automatically uses the next safe localhost port and starts the backend on that same port; explicit `SD_IMAGE_SORTER_PORT` values still fail loudly instead of being silently changed.
  - Windows 启动器现在会先检查 localhost 端口再打开浏览器。如果默认 `8487` 被 Windows 保留/排除端口段拒绝，会自动改用下一个安全的本机端口，并让后端绑定同一个端口；用户显式设置的 `SD_IMAGE_SORTER_PORT` 仍然会明确报错，不会偷偷改掉。
- The selected launcher port is now written back into the backend environment before startup so runtime diagnostics and browser URL agree with the actual bind port.
  - 启动器选出的端口现在会写回后端环境，确保运行时诊断、浏览器 URL 和实际绑定端口一致。
- Artist identification single-image requests now run model loading/inference off the FastAPI event loop, so a slow Kaloscope load no longer freezes unrelated UI/API requests.
  - 画师识别的单图请求现在会在线程池中执行模型加载/推理；Kaloscope 加载很慢时，不再冻结其它 UI/API 请求。
- Tagging cancel issued before the worker process is spawned is no longer silently swallowed: `cancel_tagging` now finalizes the `cancelled` state and invalidates the pending run id so the queued background task aborts when it finally executes, instead of clobbering progress back to `running` and starting an unkillable batch.
  - 标记任务在 worker 子进程起来之前就被取消时，不再被静默吃掉：`cancel_tagging` 现在会在锁内直接落地「已取消」状态并废弃排队中的 run id，让 FastAPI 后台任务真正执行时主动放弃，而不是把进度回写成 `running` 并启动一个无法取消的批次。
- The rescue updater (`update.bat` / `backend/update_cli.py`) now probes the configured localhost port and refuses to apply an update while another SD Image Sorter instance is still running. Without this guard, the in-process apply + relaunch would race the existing window for the same port and leave the user with two instances on different ports. `--force` overrides the guard when the existing window is hung.
  - 救援更新器（`update.bat` / `backend/update_cli.py`）现在会先探测配置的本机端口，如果还有 SD Image Sorter 实例在运行就拒绝直接覆盖；不加这层守护，就会出现 in-process apply + relaunch 和旧窗口抢同一个端口、最终两个实例占两个端口的情况。`--force` 可在旧窗口卡死时强制覆盖。
- PixAI tagger now applies sigmoid to ONNX logits before thresholding, matching the v3.1.1 fix that landed for Camie. Without this, runtime logs showed ~940 of ~9000 scores per image discarded as out-of-range and the threshold compared against meaningless confidence values; the v3.1.1 fix accidentally only patched Camie's config.
  - PixAI tagger 现在会在比对阈值前对 ONNX logits 套用 sigmoid，对齐 v3.1.1 给 Camie 的修复。之前 v3.1.1 漏改 PixAI 的 config，导致每张图运行日志会丢掉 ~940/9000 分数为越界、并用毫无意义的 confidence 跟阈值比较。

### Validation / 验证
- Added regression coverage for Custom ONNX profile selection, explicit path failures, metadata validation, user-file safety, artist request threadpool dispatch, and deterministic E2E tag/artist persistence without live WD14 or Kaloscope loads.
  - 新增 Custom ONNX profile 选择、显式路径失败、metadata 校验、用户文件安全、画师识别线程池派发，以及不依赖在线 WD14 或 Kaloscope 加载的确定性 E2E 标签/画师持久化覆盖。
- Added launcher port-selection, rescue updater, external PID-free update application, and release packaging regression coverage so portable builds keep `run` self-healing plus `fix.bat` / `update.bat`.
  - 新增启动端口选择、救援更新器、外部无 PID 更新应用和发布打包回归测试，确保 portable 包保留 `run` 自愈以及 `fix.bat` / `update.bat`。
- Added regression coverage for the tagging cancel-vs-spawn race: cancellations issued before the worker process spawns finalize cleanly and invalidate the pending background task instead of being clobbered back into a running state.
  - 新增标记取消与 worker 启动竞态的回归测试：worker 子进程起来之前按下取消能落地「已取消」并废弃排队中的后台任务，不会被回写成 running。
- Added regression coverage for the rescue updater's running-instance guard, covering the abort path with a clear error message, the `--force` bypass for hung windows, and the read-only `--check-only` exemption.
  - 新增救援更新器「实例运行中」守护的回归测试，覆盖中止路径并提示明确错误信息、`--force` 在旧窗口卡死时的绕过，以及只读 `--check-only` 不受守护影响。
- Added a contract regression test asserting both PixAI and Camie declare `output_activation=sigmoid`, so future v3.x changes cannot silently drop the activation again.
  - 新增 PixAI / Camie 的 `output_activation=sigmoid` 契约回归测试，未来 v3.x 修改不会再悄悄漏掉激活函数。

## [3.1.1] - 2026-05-08

### Fixed / 修复
- Fixed Custom ONNX tagger layout detection so WD14-compatible NCHW models (`[B,3,H,W]`) no longer crash with width/channel shape errors.
  - 修复 Custom ONNX tagger 的输入布局判断，WD14 兼容的 NCHW 模型（`[B,3,H,W]`）不会再因为宽度/通道维度反了而崩。
- Fixed Camie tagger score handling by applying sigmoid to logits before threshold filtering.
  - 修复 Camie tagger 分数语义：先把 logits 过 sigmoid，再按阈值过滤。
- Hardened tag filtering so NaN/Inf/out-of-range model scores are rejected instead of becoming random-looking tags.
  - 加固标签过滤：NaN / Inf / 越界分数直接丢弃，不再变成看起来随机的标签。
- Fixed PixAI fallback rating/category handling so it only uses tags that already passed the configured thresholds.
  - 修复 PixAI fallback rating / 分类逻辑，只使用已经通过阈值的标签。
- Clarified Custom model UX/docs: Custom is for WD14-compatible ONNX only; Camie, PixAI, and ToriiGate must use their built-in entries.
  - 明确 Custom 模型的边界：Custom 只支持 WD14 兼容 ONNX；Camie、PixAI、ToriiGate 必须走内建模型选项。

### Security / 安全
- Updated `python-multipart` to `0.0.27` in backend runtime/dev lockfiles.
  - 后端 runtime/dev lockfile 将 `python-multipart` 升到 `0.0.27`。

### Validation / 验证
- Added regression coverage for strict thresholds, invalid-score rejection, Camie sigmoid confidence, Custom NCHW ONNX input layout, PixAI thresholded fallback, and ToriiGate long-caption output handling.
  - 新增回归测试覆盖严格阈值、非法分数拒绝、Camie sigmoid 置信度、Custom NCHW ONNX 输入布局、PixAI 阈值 fallback，以及 ToriiGate 长 caption 输出处理。

## [3.1.0] - 2026-05-04

### About This Release / 关于这一版
v3.1.0 was driven by real user feedback and a focused tech-debt pass. Almost every fix below either resolves a concrete issue reported by users running the portable build on real hardware, or pays down accumulated complexity that was making the app harder to use and harder to ship safely. **A huge thank you to everyone who shared logs, screenshots, and step-by-step reproductions — this release exists because of you.**

v3.1.0 完全由真实用户反馈和一轮聚焦的技术债务清理推动。下面几乎每一项修复，要么是来自用户在真机上跑 portable 包时报告的具体问题，要么是在偿还过去积累下来的复杂度——那些让 app 越来越难用、越来越难安全发版的东西。**衷心感谢每一位分享日志、截图、复现步骤的用户——这一版完全是因为你们才存在的。**

### Added / 新增
- Reader is no longer just for viewing. Users can now edit prompt, negative prompt, seed, sampler, steps, CFG, size, model, and LoRA fields, then save the result as a new image directly from the app.
  - Reader 不再只是看图。现在可以直接在 app 里编辑 prompt、负面 prompt、seed、采样器、步数、CFG、尺寸、模型、LoRA 等字段，改完直接另存成新图。
- Reader save now lets users choose the output format (`png` / `webp` / `jpg`) and save location more directly, including images that were uploaded through the browser.
  - Reader 保存时可以选输出格式（`png` / `webp` / `jpg`）和保存位置，浏览器上传进来的图也能存。
- Folder scan now becomes usable earlier: the library can appear first, while the remaining images and metadata continue loading in the background. (commit `d818029`, `5f38955`)
  - 资料夹扫描更早可用：图库会先显示出来，剩下的图片和 metadata 继续在后台加载，不用傻等。
- **Reconnect-missing flow** for libraries whose images were moved or renamed. The app can now match missing rows against new locations and re-link them without re-importing. (commit `d818029`)
  - **重新连接遗失文件流程**：图库里的图被移动或改名后，新的「重连」流程可以扫描新位置并重新对上，不用整个重新导入。
- **Disk Usage panel** in Feature Setup modal — see how much space `tmp` / `pip_cache` / `thumbnails` / `cache` take up, with safe-cleanup checkboxes. Read-only sizes for protected directories (`models`, `hf_cache`, `torch_runtime`, `favorites`, `config`) so users never accidentally wipe model data. Backed by a strict whitelist + path-containment service. (commit `d3178ea`)
  - **Feature Setup 模态框里新增「磁盘占用」面板**：看 tmp / pip 缓存 / 缩略图 / 通用缓存各占多少、勾选可安全清理；模型、HF 缓存、Torch runtime、favorites、设置等只读显示，避免误删模型数据。后端走严格白名单 + 路径包含检查。
- **Auto-Separate cooperative cancellation** — batch move/copy can be cancelled mid-flight and stops cleanly instead of running to completion. (commit `667212c`)
  - **自动分类批量移动/复制可中途取消**，按下取消会立刻停下来，不会硬跑完。
- **Aesthetic + artist filters wired through the sorting backend**, so they actually compose with the rest of the gallery filter pipeline instead of living off to the side. (commits `5426926`, `23651f7`)
  - **美学分数与画师筛选接入后端排序通道**，可以和图库其他筛选条件正常叠用，不再是孤岛。
- **Larger libraries supported.** identify-batch / obfuscation per-request ceilings raised from 10,000 to 50,000 (so users with >10k images can run a single pass), with a 5,000,000 backend ceiling for `image_ids`. (commits `0d059fe`, `cdac6e2`)
  - **支持更大的图库**：identify-batch / obfuscation 单次上限从 1 万提到 5 万（17k 图库的用户可以一次跑完），后端 `image_ids` 总上限拉到 500 万。
- **SAM3 Pro Segmentation** is available as an experimental option in the censor editor, alongside the existing Wenaka / NudeNet privacy detectors. (commits `c85f38a`, `452629e`, `95305d6`)
  - **SAM3 Pro 文字 prompt 分割（实验性）**，跟原本的 Wenaka / NudeNet 隐私检测器并存。
- **Privacy YOLO setup guidance dialog** — Civitai login wall now produces a structured 409 with manual fallback steps instead of a silent failure. (commit `6b82134`)
  - **Privacy YOLO 设置引导对话框**：Civitai 登录墙改成结构化 409 响应 + 手动下载步骤指引，不会再静默失败。
- WD14 tagger picker now lists Camie and PixAI tagger options alongside the default WD14/EVA02 set. (model registry update + credit doc)
  - WD14 tagger 选单新增 Camie、PixAI 选项，跟原本的 WD14/EVA02 并列。
- Lazy-human / lazy-release QA harnesses for repeatable manual-style smoke runs (developer tooling, no user-visible UI). (commits `a3f82a5`, `ed5944b`)
  - 增加 lazy-human / lazy-release 自动化 QA 跑测脚本（开发者工具，没有用户可见 UI）。

### Changed / 变更
- **SAM3 backend switched from `sam3==0.1.3` to `transformers.Sam3Model`.** The original Meta `sam3` PyPI package is no longer maintained; we now load checkpoints via `Sam3Model.from_pretrained(directory)` which expects a directory layout (`config.json` + `model.safetensors` + tokenizer files). ModelScope downloads deliver the correct shape automatically. (commit `c85f38a`)
  - **SAM3 后端从 `sam3==0.1.3` 套件换到 `transformers.Sam3Model`**：Meta 那个 PyPI 套件已经停更，新方案用 `Sam3Model.from_pretrained(目录)`，需要目录结构（`config.json` + `model.safetensors` + tokenizer 档）。从 ModelScope 下载的就是正确格式。
- Bundled portable Python embed bumped from 3.11.9 to 3.12.8 to match `requirements.txt`'s `python_requires`. (commit `5624f9a`)
  - Portable 内建 Python embed 从 3.11.9 升到 3.12.8，对齐 `requirements.txt` 的 python_requires。
- Service layer extracted **domain exceptions** (`ServiceError`, `ImageFileNotFoundError`) from raw `HTTPException`, so router-vs-service responsibilities are clean. (commit `5624f9a`)
  - Service 层从 raw `HTTPException` 抽出 **domain exceptions**（`ServiceError`、`ImageFileNotFoundError`），router 与 service 的职责分开。

### Fixed / 修复
- Reader overwrite is now safer and less annoying. If the user saves to the same path, the app asks first instead of failing once before asking. (commit `0e6faf9`)
  - Reader 覆盖保存更顺：保存到同一路径时会先问你要不要覆盖，而不是先报错一次再问。
- Reader confirmation text no longer gets overwritten while the dialog is open.
  - Reader 确认对话框开着的时候，文字不会再被动态覆写。
- Desktop navigation no longer hides the Reader tab too aggressively on normal desktop screens.
  - 桌面端导航不会再在正常桌面尺寸下把 Reader 页签藏起来。
- WSL / Linux runs now handle old Windows drive paths (`L:\...`) properly, so affected libraries no longer lose thumbnails just because the backend is running in WSL.
  - 在 WSL / Linux 跑后端时，旧的 Windows 路径（`L:\...`）也能正常处理，受影响的图库缩略图不会再因此消失。
- Scan progress is clearer during large imports. Users now see that the app is still importing in the background instead of feeling like the scan froze. (commit `5f38955`)
  - 大型扫描进度更清楚：后台还在继续导入时，画面会明确告诉你「还在跑」，不会再像卡死。
- JPG / WebP warnings now explain the metadata limitations honestly instead of implying they behave like PNG.
  - JPG / WebP 的提示会诚实告诉你 metadata 限制，不会再让人以为它们和 PNG 一样能塞所有信息。
- **Critical correctness fixes in core flows** (commit `fa93a23`):
  - Clear gallery no longer throws `ReferenceError: _scanProgressTimer is not defined` — Clear DB button works again. Scan/tag/aesthetic progress now probed in parallel via `Promise.allSettled`.
  - Auto move with copy no longer freezes at 0% for minutes — the up-front pixel-decode pass moved into the per-image loop, so progress shows up on the first iteration. Truncated-PNG protection preserved.
  - Tagging "Collecting image list", batch tag export, and delete-selected switched from per-id `db.get_image_by_id` loops to batched `db.get_images_by_ids` / `db.get_image_tags_map` (already chunks at 500 ids).
  - Similarity progress no longer gets stuck on `step="embedding"` after a crash — surfaces `step="error"` with the failure message; cancellation writes `step="cancelled"` instead of the success message.
  - Manual sort undo: file-op failures now return HTTP 500 with the session state rolled back (history/redo_stack restored).
  - **核心流程关键正确性修复**：Clear gallery 不再 ReferenceError，自动移动复制不再 0% 卡死，批量打标/导出/删除走批量 DB 查询，相似度进度死锁时正确报错并支持取消，手动分类撤销失败时回滚 session 状态。
- Aesthetic scores no longer become invisible after stop. Sort-by was being forced back to `newest` when the predictor went unavailable, hiding existing scored images behind unscored recent imports. (commit `0d059fe`)
  - 美学分数不再因为「停止」就消失。之前预测器不可用时前端会强制把排序拉回 newest，把已经打分的图盖在没打分的新图后面。
- 4 user-reported portable-testing bugs fixed: large-library 10k ceiling, aesthetic visibility, missing-folder rename UX, and a Bug 4 surface fix. (commit `0d059fe`)
  - 真机 portable 测试发现的 4 个用户回报 bug 全部修好（大图库上限、美学可见性、目录改名 UX、Bug 4 表层）。
- Embedded Python sibling import resolution + `nvidia-smi` CUDA-version parser fix. The launcher's CUDA detection no longer misreads driver version as CUDA version, and the embedded interpreter can find sibling backend modules during repair. (commit `17fd80a`)
  - 内嵌 Python 兄弟模块导入修复，加 `nvidia-smi` 解析 CUDA 版本不再误读成驱动版本。Launcher 修复脚本能正确找到 backend 模块，CUDA 选择更准。
- Aesthetic background task errors now surface to the UI; `ImageFileNotFoundError` raised by the service layer correctly maps to HTTP 404 instead of generic 500. (commit `dbeffc7`)
  - 美学后台任务错误会上抛到前端；`ImageFileNotFoundError` 走 404 而不是 500。
- Heavy AI runtime no longer crashes the server on certain edge cases (timing-related model loading guards). (commit `14a2800`)
  - 重型 AI 模块加载时序导致的 server 崩溃修复。
- Kaloscope artist runtime no longer hits `UnboundLocalError` on missing modules — explicit raise with diagnostic message instead. (commit `89389c9`)
  - Kaloscope 画师识别 runtime 缺模块时不再 `UnboundLocalError`，改成明确抛出诊断错误。
- Tag import writes unified into a single transactional path; Reader overwrite now refreshes derived state correctly. (commit `0e6faf9`)
  - 标签导入写入统一为一条事务路径；Reader 覆盖保存正确刷新派生状态。
- **Pagination cursor stability** — opaque cursors no longer break across edits/deletes during a paginated session. (commit `0e3d470`)
  - **分页 cursor 稳定性修复**：不透明 cursor 在编辑/删除时不会再失效。
- Cross-platform runtime dependency lock fixed — Linux / Windows / macOS all resolve to the correct PyTorch / ONNX / opencv variants. (commit `d5fa92c`)
  - 跨平台 runtime 依赖 lock 修好：Linux / Windows / macOS 都能正确解析到对应的 PyTorch / ONNX / OpenCV 版本。
- Selection token + migration review bugs (selection state desync after page changes; migration safety checks). (commit `4eec3e0`)
  - 选取 token 与 migration review 多个 bug 修好（页面变化时选取状态不同步、migration 安全检查）。
- Gallery batch actions + manual sort resume guard fixed. (commit `ba06d08`)
  - 图库批量操作 + 手动分类恢复 session 守卫修复。
- Smoke-test UX regressions (release-package smoke blockers). (commits `26bd20b`, `8607219`)
  - Release smoke 测试的 UX 回归与发布阻塞问题修好。
- Filter contracts + runtime invariants hardened — filter store mutations go through proper commits instead of side-channel writes. (commit `5426926`)
  - 筛选 contract 与 runtime invariant 收紧：筛选 store 变更走正规 commit，不允许 side-channel 写入。
- **6 verified tech-debt streams** (commit `5624f9a`): styles.css `:root` block corruption (modal-color rules misplaced), `censor-v2.css` hardcoded `60px` → `var(--nav-height)`, broken `aria-labelledby="nav-tab-gallery"` reference, 19 duplicate `promptlab.*` keys in zh-CN.js + 21 in en.js removed, dead `RedoStack` from manual-sort.js, `finishSorting()` raw `fetch` → API layer, minimap thumbnail capped at 1000 images (OOM cap), 64 MB PNG-chunk size limit + 64 MB zlib-decompression limit in metadata_parser, `aesthetic_service` DB connection unified to `get_db()` context manager.
  - **6 条已验证的技术债流**：CSS root 块错位、硬编码导航高度、aria-labelledby 引用错、200 个重复 i18n 键移除、dead code 清理、原生 fetch 换成 API 层、minimap 1000 图上限防 OOM、metadata parser 64 MB PNG/zlib 限制、aesthetic 服务统一 DB context manager。
- Service lifecycle hardening — clean shutdown paths and release-time safety checks. (commit `48793ff`)
  - Service 生命周期收紧：明确的关闭路径与发布期安全检查。
- SAM3 Pro censor no longer paints a giant box over the whole image when a prompt isn't actually present. A presence-probability gate plus a max-mask-area cap rejects the whole-body false-positive collapse. Concepts that genuinely *are* present (breasts, nipples, buttocks) keep working and recover small detections that the old score-only threshold accidentally filtered out. (commit `d800da4`)
  - SAM3 Pro 打码不再在 prompt 实际不存在时画整张图框。新的 presence-probability 门控加 mask 最大面积上限挡掉全身框误判，真的存在的概念（breasts、nipples、buttocks）继续正常工作，旧的纯分数阈值误过滤掉的小区域救回来了。
- SAM3 launcher / build robustness: tokenizer vocab provisioned from `open_clip` on first SAM3 load, `torch.load weights_only=False` forced during build, dead SAM3 runtime patch + orphan similarity helpers removed. (commits `452629e`, `95305d6`, `d6d1add`)
  - SAM3 启动 / 打包鲁棒性：第一次加载从 `open_clip` 取 tokenizer 词表、build 时强制 `torch.load weights_only=False`、清理 SAM3 runtime 死代码与相似度孤儿函数。
- SAM3 popup close handling fixed — modal can be dismissed cleanly. (commit `6b82134`)
  - SAM3 弹窗关闭逻辑修复，可以正常退出。
- Windows first launch no longer misreads a freshly installed CUDA PyTorch wheel through the old already-imported CPU `torch` module. Adds `--no-deps` to the CUDA torch reinstall to kill the multi-GB transitive cascade noise. (commits `0ef4fe1`, `17fd80a`)
  - Windows 第一次启动不再透过已经 import 进 process 的旧 CPU `torch` 看刚装好的 CUDA wheel；CUDA torch 重装加 `--no-deps`，避免几 GB 的 transitive 依赖瀑布噪音。
- Artist (Kaloscope) generic `torch.load` fallback now passes `weights_only=False` so the load actually succeeds. (commit `d921c5a`)
  - 画师识别（Kaloscope）的 `torch.load` 通用回退路径补 `weights_only=False`，加载真的能成功。
- Lockfile hash now normalizes line endings before computing sha256 — a stamp written on Windows (CRLF) now validates on Linux CI (LF), so lock-freshness checks are stable across platforms. (commit `4f806c7`)
  - Lockfile 哈希在算 sha256 前先 normalize 换行符——Windows（CRLF）写的 stamp 在 Linux CI（LF）也验得过，跨平台 lockfile freshness 检查不再误报 stale。

### Security / 安全
- File-protocol model downloads (`file://` URLs) are now refused unless the explicit test-only env var `SD_IMAGE_SORTER_TEST_ALLOW_FILE_DOWNLOADS=1` is set. Closes a small attack surface where a misconfigured `SD_IMAGE_SORTER_*_URL` could redirect to a local path. (commit `0a563af`)
  - `file://` 协议的模型下载默认全部拒绝，除非显式设置测试用 env var `SD_IMAGE_SORTER_TEST_ALLOW_FILE_DOWNLOADS=1`。封住一个 misconfigured `SD_IMAGE_SORTER_*_URL` 可能指向本地路径的小攻击面。

### Documentation / 文档
- README now states realistic first-launch disk-space and network-traffic budgets, including CUDA runtimes, pip cache, and on-demand AI model sizes.
  - README 现在写出真实的首次启动磁盘空间和网络流量预算，包含 CUDA runtime、pip cache、按需下载的 AI 模型大小。
- Special thanks / credits expanded with all currently-used model and tool authors: Camie, PixAI, ToriiGate, NudeNet, SAM3, ModelScope (heathcliff01), LAION aesthetic predictor, OpenCLIP, 大番茄 / 小番茄 obfuscation. Self-references removed.
  - 鸣谢 / 致谢表更新，把当前用到的所有模型和工具作者都列出来：Camie、PixAI、ToriiGate、NudeNet、SAM3、ModelScope（heathcliff01）、LAION 美学预测器、OpenCLIP、大番茄 / 小番茄 obfuscation。移除了自我引用。
- New `docs/AI_PRINCIPLES.md` and `docs/TECHNICAL_DEBT_NOTES.md` capturing AI-assisted development governance and the ongoing tech-debt log.
  - 新增 `docs/AI_PRINCIPLES.md` 与 `docs/TECHNICAL_DEBT_NOTES.md`，记录 AI 协作开发治理与持续追踪的技术债。

### Known Limitations / 已知限制
- **SAM3 Pro Segmentation is experimental.** The text-prompted detection path is significantly weaker than its ComfyUI counterpart (which uses box-prompted refinement). Recall on anime/SD images is low and bounding boxes are often coarse. **Recommended workflow: keep NudeNet (default) or Wenaka YOLOv8 for primary censoring.** SAM3 is best treated as an opt-in experiment until a future release lands a hybrid NudeNet→SAM3 refine pipeline.
  - **SAM3 Pro 文字 prompt 分割是实验性的。** 它的文字 prompt 路线明显比 ComfyUI 上的 box-prompt refine 用法弱：在动漫/SD 图上的召回率低、bounding box 也常常粗糙。**建议工作流：主打码请继续用 NudeNet（默认）或 Wenaka YOLOv8，把 SAM3 当成需要时再开的实验功能。** 我们下个版本会做 NudeNet→SAM3 的混合 refine 流程，到时候 SAM3 才会真正发挥价值。

### Validation / 验证
- 749+ backend pytest, 0 failures (pre-`5624f9a` measurement); the v3.1.0 release commit also passes the full `python scripts/run_ci.py` pipeline (lockfile freshness, security audit, frontend JS syntax, backend pytest, Playwright E2E) on Linux + Windows.
  - 后端 pytest 749+ 项全过零失败；v3.1.0 发布 commit 在 Linux + Windows 双平台 `python scripts/run_ci.py` 全套（lockfile / security / frontend JS / backend pytest / Playwright E2E）通过。
- Reader save / overwrite flow passed real browser validation end-to-end.
  - Reader 保存 / 覆盖流程在真实浏览器里走完整 E2E 通过。
- Scan + metadata regression suite passed after the v3.1.0 scan-experience updates.
  - 扫描与 metadata regression 套件在 v3.1.0 扫描体验更新后通过。
- SAM3 presence-gate verified on real anime/SD test images (no whole-body false positives on absent prompts; small-region recall preserved).
  - SAM3 presence-gate 在真实动漫/SD 测试图上验证：prompt 不存在时不会出全身框、原本会被误过滤的小区域保留下来了。
- Reconnect-missing flow verified on a library where files were renamed/moved out-of-band.
  - 重连流程在真实「文件被改名/移动」的图库上验证可用。

## [3.0.6] - 2026-04-20

### Fixed
- ComfyUI prompt extraction now follows `SamplerCustomAdvanced → CFGGuider` chains, `JoinStringMulti` nodes, and capital-`S` `String` nodes.
- Aesthetic scoring no longer freezes the system at ~1000 images. Added periodic `torch.cuda.empty_cache()` + `gc.collect()`, explicit PIL image closing, and batched commits.
- Disabled LoRAs (`on: false`) in rgthree Power Lora Loader are now excluded from the LoRA list and filter.
- Censor save as JPG/WebP now preserves SD metadata by converting PNG text chunks to EXIF UserComment. Parser also reads ComfyUI JSON back from EXIF UserComment in JPEG/WebP files.
- Gallery empty state no longer shows a duplicate camera-icon message alongside the styled card.
- Artist ID progress bar no longer stuck on "Starting..." — removed blocking overlay and fixed `data-i18n` attribute that kept overwriting dynamic progress text.
- Artist confidence threshold value no longer disappears after language refresh.
- Manual Sort now shows a confirmation dialog before starting a sort session.

### Added
- LoRA weights (`strength_model` / `strength_clip`) are now extracted and displayed next to each LoRA name in the image detail modal.
- VAE and CLIP/Text Encoder models are now extracted from ComfyUI workflows and shown in the Model Assets section.
- Version strings synced to `3.0.6`.

## [3.0.5] - 2026-04-20

### Fixed
- Removed the stale "launch-time GPU confirmation" product semantics from the tagger flow. The UI and E2E suite now match the real behaviour: automatic hardware clamps stay active without a separate confirmation modal.
- Tightened the Censor workspace sidebar sizing so the queue header and Queue Manager button stay readable without squeezing the canvas workspace.
- Folder scan now performs a real two-pass streaming walk: one cheap count pass for truthful progress totals, then a second processing pass without materializing the full file list in memory.
- Synced release-facing version strings to `3.0.5` across the API metadata, README download links, and the model-download User-Agent.
- Playwright startup paths now fall back across Windows and POSIX virtualenv layouts instead of hardcoding one platform-specific Python path.

## [3.0.4] - 2026-04-19

### Fixed
- Reader clipboard capture now tells the truth: clipboard images may lose SD PNG metadata in the browser, the button arms the `Ctrl+V` capture flow instead of relying on `navigator.clipboard.read()`, and metadata-lost clipboard results no longer silently look like successful parses.
- `POST /api/models/prepare` for `censor-legacy` now returns a structured `409 Conflict` auth-wall response instead of a generic `500`. The payload includes `error`, `type`, `message`, `manual_steps`, and `provider`, and the model manager renders the result as a warning instead of a server crash.
- `POST /api/models/prepare` for `censor-legacy` now also returns a structured non-500 `ModelPreparationFailed` response when Civitai serves a bad archive or extraction fails, instead of leaking `BadZipFile` / generic server-crash semantics.
- Folder scan now performs a real image decode verification, so corrupt and truncated files are reported as errors, named in scan progress, and kept out of manual sort / tagging / similarity flows.
- Single-image move now re-validates file readability, so truncated images are rejected instead of being treated as successful moves just because the file still exists.
- Similarity embedding progress now reports `skipped`, `unreadable`, and `failed` separately, including recent filenames / image ids instead of a vague `1 failed`, and similarity search / duplicate results now exclude rows already marked unreadable.

## [3.0.3] - 2026-04-18

### Fixed
- `run-portable.bat`, `run.bat`, and `run.sh` now honour `SD_IMAGE_SORTER_PORT` when printing the "Open browser" URL and when auto-opening the browser. Previously the launchers hardcoded `http://localhost:8487`, so users who overrode the port were silently routed to the wrong URL while the server bound the correct one.
- `/api/models/prepare` for `censor-legacy` no longer 500s on fresh installs. Two fixes: (1) Civitai metadata + archive requests now use a realistic browser `User-Agent` header (the old default `Python-urllib/x.y` was rejected with HTTP 403), target the new `civitai.red` domain, and fall back to a pinned direct-download URL when the API path misbehaves. (2) Civitai additionally gates NSFW model downloads behind account login; unauthenticated requests get an HTML sign-in page instead of the zip, which used to surface as a cryptic `BadZipFile`. The backend now detects the sign-in page (Content-Type `text/html` or invalid zip) and raises a clear manual-download guide pointing at the Civitai page and the local `models/yolo/` directory. The app cannot bypass Civitai's auth wall — this is a Civitai policy change.
- `/api/artists/diagnostics` now reports `available:true` when the HuggingFace / ModelScope fallback has already loaded a working artist model at runtime, matching the behaviour of `/api/artists/identify`. Adds `runtime_loaded`, `runtime_backend`, and `runtime_error` fields so the UI can distinguish "Kaloscope files missing but fallback loaded" from "nothing loaded".

### Added
- ToriiGate first-use now emits an explicit `~5 GB from HuggingFace` progress message before the model download starts, so users on slow or metered connections are not surprised by a silent multi-gigabyte fetch. Subsequent runs show a short "Loading ToriiGate on GPU/CPU" message instead.

## [3.0.2] - 2026-04-18

### Fixed
- NVIDIA VRAM total is no longer clamped at 4095 MB on Windows when `torch.cuda` is unavailable. `hardware_monitor.py` now overlays `nvidia-smi --query-gpu` results on top of WMI's 32-bit `AdapterRAM` readout.
- Dual-NVIDIA rigs match each card to its own VRAM by device name instead of by enumeration index, so WMI PnP order and nvidia-smi NVML order disagreeing no longer swaps VRAM between cards.
- Tagger batch-size recommendation now reflects actual VRAM (e.g., RTX 3090 picks batch size 32 instead of 8).

### Added
- Regression tests in `backend/tests/test_hardware_monitor.py` covering the WMI cap override, the degraded fallback when nvidia-smi is unavailable, dual-NVIDIA name-match ordering, and the guarantee that Intel/AMD devices never receive nvidia-smi overlays.

## [2.1.0] - 2026-04-04

### Added
- Local model readiness reporting in the launcher and browser UI
- Portable release packaging script with core-model, artist-runtime, and split large-model assets
- User-facing release and model setup guides
- Artist diagnostics endpoint and Similar CLIP status endpoint

### Changed
- Default artist backend switched from `cafe_style` to `Kaloscope2.0`
- Censor Edit now auto-selects the recommended Wenaka privacy model when it exists locally
- Legacy YOLO support now distinguishes privacy-part models from general compatibility models
- README and third-party model policy rewritten around the real verified model pipeline

### Fixed
- Kaloscope runtime path now works with `comfyui-lsnet` / `lsnet-test` layouts
- Local CLIP model path is preferred correctly for similarity search
- NudeNet box normalization is corrected for frontend/backend integration
- General YOLO `.onnx` / `.pt` compatibility is validated instead of assuming Wenaka-only outputs

## [2.0.0] - 2024-03-XX

### Added
- **Favorites Workflow**: New favorites gallery with copy-to-favorites functionality
- **Upgraded Gallery Preview**: Improved image preview with keyboard navigation
- **SAM3 Mask Refinement**: Pixel-precise segmentation for censoring
- **CLIP Similarity Search**: Find similar images and detect duplicates
- **Prompt Lab**: Intelligent prompt generation with tag categorization
- **Artist Identification**: Experimental artist/style classification (LSNet-based)
- **Thumbnail Cache**: Persistent disk-based thumbnail cache with WebP compression
- **Service Layer Refactoring**: Dependency injection pattern for all routers
- **Path Validation Security**: Comprehensive directory traversal prevention

### Changed
- Refactored all routers to use service layer pattern
- Improved metadata parser to handle more ComfyUI workflow variations
- Enhanced thumbnail generation with configurable sizes
- Updated UI with glassmorphism design improvements

### Fixed
- SQL injection prevention in all database queries
- Path traversal vulnerabilities in file operations
- Memory leaks in AI model loading
- Race conditions in background tasks

### Security
- Added `utils/path_validation.py` for comprehensive path security
- Parameterized all SQL queries
- Added input validation at API layer

## [1.5.0] - 2024-02-XX

### Added
- YOLOv8 detection for NSFW content
- NudeNet integration for body part detection
- Manual sort session with WASD keyboard controls
- Auto-separate feature for batch image organization
- WebP metadata extraction support

### Changed
- Improved ComfyUI workflow parsing
- Enhanced tag import/export functionality

### Fixed
- Unicode handling in prompts
- Memory usage with large image libraries
- Database locking issues

## [1.4.0] - 2024-01-XX

### Added
- WD14 tagger integration (ONNX Runtime)
- Multiple tagger model support (EVA02, ViT, Swin, ConvNeXt)
- Tag confidence filtering
- Batch tagging with progress tracking

### Changed
- Migrated to ONNX Runtime for AI models
- Improved database schema with indexes

## [1.3.0] - 2023-12-XX

### Added
- Forge generator detection
- NovelAI metadata parsing
- ComfyUI workflow extraction
- WebUI/A1111 parameter parsing

### Changed
- Unified metadata parser architecture

## [1.2.0] - 2023-11-XX

### Added
- Gallery view with generator tabs
- Advanced filtering (generator, tags, dimensions)
- Image detail modal with metadata display

### Changed
- Redesigned frontend with glassmorphism theme

## [1.1.0] - 2023-10-XX

### Added
- SQLite database for image metadata
- Folder scanning with metadata extraction
- Basic image grid view

### Changed
- Initial FastAPI backend structure

## [1.0.0] - 2023-09-XX

### Added
- Initial release
- Basic image serving
- Simple HTML frontend
