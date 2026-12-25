/**
 * modules/utils/refusals-zh.js - what the program refuses, in Chinese.
 *
 * The server says why it cannot do something in English. Here is the same
 * sentence in Chinese for every refusal a person can meet; what only a wrong
 * caller of the API gets ("min_width must be ...") is not here. `$1` is the
 * part the server filled in. `pickUiLanguageHalf` (errors.js) looks here, so
 * messages, panels and notes all say it.
 *
 * Classic script, loaded before errors.js. backend/tests/test_refusals_zh.py
 * fails for a sentence nobody sends any more and for a new one without Chinese.
 */
(function () {
    'use strict';

    const SAID = {
        // An answer without a reason of its own
        'Internal server error': '程序内部出错了，请再试一次。',
        'Invalid request parameters': '填的内容不对，请检查后再试。',
        'Number too large': '数字太大了。',
        'Request failed': '没有成功，请再试一次。',
        'Request failed ($1). Please try again.': '没有成功（$1），请再试一次。',
        'Invalid request. Please check your input and try again.': '填的内容不对，请检查后再试。',
        'Authentication required. Please refresh the page.': '需要重新验证，请刷新页面。',
        'Access denied. You do not have permission for this action.': '没有权限做这件事。',
        'The requested resource was not found.': '找不到要的内容。',
        'This operation conflicts with an existing one. Please wait and try again.': '和正在进行的工作冲突，请等一会儿再试。',
        'Invalid data provided. Please check your input.': '填的内容不对，请检查后再试。',
        'Too many requests. Please wait a moment and try again.': '请求太多了，请等一会儿再试。',
        'Server error. Please try again later or check the logs.': '程序内部出错了，请再试一次。',
        'Server is temporarily unavailable. Please try again.': '程序暂时没有响应，请再试一次。',
        'Service unavailable. The server may be starting up.': '程序可能还在启动，请等一会儿再试。',

        // Files and folders
        'Image not found': '找不到这张图片。',
        'Image $1 not found': '找不到编号 $1 的图片。',
        'One or both images not found': '两张图片里至少有一张找不到了。',
        'One or more Library images were not found.': '有些图片已经不在图库里了。',
        'Image file not found on disk': '硬盘上找不到这张图片的文件。',
        'Image $1 was not found.': '找不到编号 $1 的图片。',
        'Image $1 is not in the library.': '编号 $1 的图片已经不在图库里了。',
        'The file of image $1 is missing.': '硬盘上找不到编号 $1 的图片文件。',
        'Image file not found: $1': '硬盘上找不到这张图片的文件。',
        'Image with ID $1 not found': '找不到编号 $1 的图片。',
        'Source image missing on disk: $1': '硬盘上找不到原文件。',
        'The picture before this edit is no longer kept': '改动之前的那张图已经没有留着了。',
        'Video not found': '找不到这个视频。',
        'The video file is not on disk': '硬盘上找不到这个视频文件。',
        'No converted preview yet': '预览还没有准备好。',
        'Image $1 file is missing': '硬盘上找不到编号 $1 的图片文件。',
        'The original file is missing on disk': '硬盘上找不到原文件。',
        'The found file no longer exists on disk': '找到的那个文件已经不在硬盘上了。',
        'Image path is not readable': '这个图片文件读不了。',
        'Image $1 is not readable.': '图片 $1 读不了。',
        'File not found': '找不到这个文件。',
        'File type is not allowed': '不支持这种文件。',
        'Library root not found': '找不到这个图库文件夹。',
        'The folder cannot be used.': '这个文件夹不能用。',
        'Invalid folder': '这个文件夹不能用。',
        'Invalid destination folder': '这个目标文件夹不能用。',
        'Invalid output folder': '这个输出文件夹不能用。',
        'Invalid output directory': '这个输出文件夹不能用。',
        'Folder does not exist': '这个文件夹不存在。',
        'Cannot access scan root: $1': '打不开这个文件夹：$1',
        'Refusing to scan a symbolic link or Windows junction folder': '不能导入快捷链接形式的文件夹，请选择它指向的真正文件夹。',
        'No permission to write to this folder': '没有权限写进这个文件夹。',
        'Invalid destination: $1': '这个目标文件夹不能用。',
        'No free file name is left for this picture in the output folder.': '输出文件夹里同名的文件太多，放不下这张图了。',
        'Could not find an available filename after 10000 attempts': '目标文件夹里同名的文件太多，放不下了。',
        'Output path contains invalid or suspicious characters': '输出路径里有不能用的字符。',
        'Output path contains invalid filename characters': '输出的文件名里有 Windows 不允许的字符。',
        'Unsupported output format. Use PNG, JPG/JPEG, or WebP': '只能存成 PNG、JPG 或 WebP。',
        'Output parent directory does not exist': '输出文件夹不存在。',
        'Output parent path is not a directory': '输出位置不是文件夹。',
        'Output parent directory cannot be a symlink': '输出文件夹不能是快捷链接。',
        'Output file cannot be a symlink': '输出的文件不能是快捷链接。',
        'Output path points to a directory, not a file': '输出位置是文件夹，不是文件。',
        'Output path is outside the allowed directory': '输出位置不在选好的文件夹里。',
        'Cannot read directory: $1': '读不了这个文件夹：$1',
        'Could not create destination folder: $1': '没能新建目标文件夹：$1',
        'Cannot create output folder: $1': '没能新建输出文件夹：$1',
        'Could not create the staging folder: $1': '没能新建临时文件夹：$1',
        'Cannot create folder for key \'$1\': $2': '没能为 $1 键新建文件夹：$2',
        'Cannot write to output path: $1': '写不进输出位置：$1',
        'Output path cannot be empty': '请选择输出文件夹。',
        'Failed to open folder: $1': '没能打开文件夹：$1',
        'No file manager is available on this computer.': '这台电脑上没有可用的文件管理器。',
        'Only files saved by this program in this session can be shown.': '只能显示程序这次打开之后保存的文件。',
        'Scan root cannot be a symbolic link or Windows junction. Choose the real target folder.': '不能导入快捷链接形式的文件夹，请选择它指向的真正文件夹。',
        'Path is not part of an active Dataset Maker session. Scan the folder or upload the file first.': '这个文件不在当前的数据集里，请先扫描它的文件夹或上传它。',
        'Support log file is disabled': '支持日志已经关闭。',
        'Failed to open support log file.': '没能打开支持日志。',

        'Path cannot be empty': '请填写路径。',
        'Path does not exist': '这个文件夹不存在。请选择已有的文件夹，或先创建它。',
        'Path is not a directory': '这个路径是文件，不是文件夹。',
        'That path is a file, not a folder.': '这个路径是文件，不是文件夹。',
        'Ancestor path \'$1\' is not a directory': '路径里的 $1 是文件，不是文件夹。',
        'Drive or root path does not exist': '找不到这个磁盘，请看看它是否还连着。',
        'Path contains invalid or suspicious characters': '路径里有不能用的字符。',
        'Path contains invalid filename characters': '路径里有 Windows 不允许的字符，请去掉 < > : " | ? * 这类字符。',
        'Path exceeds maximum length of $1 characters': '路径太长（最多 $1 个字符）。',
        'Resolved path exceeds maximum length of $1 characters': '路径太长（最多 $1 个字符）。',
        'Path depth exceeds maximum of $1': '文件夹套得太深（最多 $1 层）。',
        'Invalid path format: $1': '这个路径不能用。',
        'Cannot resolve path: $1': '这个路径不能用。',
        'File does not exist': '找不到这个文件。',
        'Path is not a file': '这个路径是文件夹，不是文件。',
        'File extension \'$1\' not allowed': '不支持 $1 文件。',
        'Invalid path: $1': '这个路径不能用。',
        'Invalid filename results in path escape': '这个文件名不能用。',
        'Resolved path escapes target directory': '这个位置不在选好的文件夹里。',
        'Output path exceeds maximum length of $1 characters': '输出的路径太长（最多 $1 个字符）。',
        'Output path depth exceeds maximum of $1': '输出文件夹套得太深（最多 $1 层）。',
        'Cannot resolve symlink target': '找不到这个快捷链接指向的地方。',
        'Symlink target does not exist': '这个快捷链接指向的地方已经不在了。',
        'Symlink target is not a file': '这个快捷链接指向的不是文件。',
        'Path is outside allowed directory': '这个位置不在允许的文件夹里。',
        'Symlink target is outside allowed directory': '这个快捷链接指向允许范围以外的地方，请选择真正的文件夹。',
        'Symlink paths are not allowed': '这里不能用快捷链接形式的文件夹，请选择真正的文件夹。',
        'Choose a full folder path, for example D:/SD outputs.': '请填完整的文件夹路径，例如 D:/图片/输出。',
        'Invalid folder path': '这个文件夹路径不能用。',
        'Invalid folder path for key \'$1\'': '$1 键的文件夹路径不能用。',
        'Invalid image path': '这个图片路径不能用。',
        'Invalid source image path': '原图的路径不能用。',
        'Invalid output path': '这个输出位置不能用。',
        'Invalid output filename': '输出的文件名不能用。',
        'Invalid sticker path': '这个贴图的路径不能用。',
        'Permission denied writing to output path: $1': '没有权限写进输出文件夹。',
        'The library entry does not contain a source image path.': '图库里没有这张图的原图位置，请重新扫描它的文件夹。',
        '$1 source file is missing on disk. $2 needs the original file, but the library still points to: $3. The file was probably moved, deleted, or its drive/folder is not available. Reconnect it and rescan that folder.': '原图已经不在原来的位置。移动过图片的话，请用“找回搬走的图”；在外接硬盘上的话，请先接好硬盘。',

        // Pictures handed in
        'No file uploaded': '没有收到文件。',
        'No files uploaded.': '没有收到文件。',
        'Empty file uploaded': '收到的文件是空的。',
        'The upload has no picture in it': '收到的内容里没有图片。',
        'The upload is not a readable picture': '收到的文件不是能读的图片。',
        'Upload is not a readable image.': '收到的文件不是能读的图片。',
        'Upload is not a recognizable image file (PNG / JPEG / WebP).': '收到的文件不是 PNG、JPEG 或 WebP 图片。',
        'Image file is corrupt or truncated.': '图片文件损坏或不完整。',
        'Invalid or unreadable image file: $1': '这个图片文件读不了：$1',
        'Invalid image data': '图片内容读不了。',
        'Invalid source image': '原图读不了。',
        'Image file is too large.': '图片文件太大了。',
        'Image is too large to process safely.': '图片太大，处理不了。',
        'Uploaded image is too large to parse (max 64MB)': '图片太大，读不了（最多 64 MB）。',
        'File too large (max 50MB)': '文件太大（最多 50 MB）。',
        'File too large (max $1 MB)': '文件太大（最多 $1 MB）。',
        'Invalid image file. Upload a readable PNG, JPG, or WebP image.': '这个图片文件读不了，请换一张 PNG、JPG 或 WebP。',
        'The file is not a readable image': '这个文件不是能读的图片。',
        'Image file too large (max $1MB)': '图片文件太大（最多 $1 MB）。',
        'Failed to parse image metadata: $1': '没能读出图片里的信息：$1',
        'Failed to reparse metadata': '没能重新读出图片里的信息。',
        'Failed to generate thumbnail': '没能生成缩略图。',
        'Failed to generate preview': '没能生成预览。',
        'Preview failed': '没能生成预览。',
        'Preview processing failed.': '没能生成预览。',

        // Another job is in the way, or the one meant is over
        'Batch move already in progress': '正在移动图片，等它结束再试。',
        'A move is already in progress': '正在移动图片，等它结束再试。',
        'A delete is already in progress': '正在删除图片，等它结束再试。',
        'A remove is already in progress': '正在移除图片，等它结束再试。',
        'Scan already in progress': '正在导入图片，等它结束再试。',
        'Previous scan is in a stale state. Call /api/scan/reset first.': '上一次导入没有正常结束，请重新打开程序再试。',
        'The identified scan has not reached a terminal state. Wait for done, cancelled, or error before acknowledging it.': '这次导入还没有结束，请等一会儿。',
        'Tagging already in progress': '正在打标，等它结束再试。',
        'Batch captioning already in progress': '正在批量写描述，等它结束再试。',
        'Batch identification already in progress': '正在识别画师，等它结束再试。',
        'Color analysis already in progress': '正在分析颜色，等它结束再试。',
        'Auto-mask batch already in progress': '正在自动制作遮罩，等它结束再试。',
        'CCIP model download already in progress': '正在下载 CCIP 模型，等它结束再试。',
        'Character-purity analysis already in progress': '正在检查角色，等它结束再试。',
        'Dataset export already in progress': '正在导出数据集，等它结束再试。',
        'An export is already in progress': '正在导出标签，等它结束再试。',
        'Missing-file reconnect already in progress': '正在找回移动过的文件，等它结束再试。',
        'There is no such sort run to undo': '找不到这次移动的记录。',
        'This sort run was already undone': '这次移动已经撤销过了。',
        'A duplicate scan is already running': '已经在找重复的图了，等它结束再试。',
        'A metadata re-parse is already running': '已经在重新读取图片信息了，等它结束再试。',
        'An Eagle import is already running.': '已经在从 Eagle 导入了，等它结束再试。',
        'Another bulk tag operation is already running. Wait for it to finish.': '另一次批量改标签还在进行，等它结束再试。',
        'A missing-file reconnect run is in progress. Try again once it finishes.': '正在找回移动过的文件，等它结束再试。',
        '$1; wait for it to finish before clearing predictions': '$1，等它结束后再清除识别结果。',
        'Already pulling: $1': '正在下载：$1',
        'Cannot reset batch move while it is still running': '移动还在进行，不能重置。',
        'Cannot reset move while it is still running': '移动还在进行，不能重置。',
        'Cannot reset delete while it is still running': '删除还在进行，不能重置。',
        'Cannot reset remove while it is still running': '移除还在进行，不能重置。',
        'Cannot reset the tag export while it is still running': '标签导出还在进行，不能重置。',
        'Cannot clear Gallery while background image jobs are active or queued. Stop or cancel them first.': '还有图片工作在进行或排队，请先停下它们再清空图库。',
        'Could not verify $1 state, so Gallery was not cleared: $2': '没能确认别的工作是否还在进行，所以没有清空图库：$2',
        'A manual scan result is waiting to be acknowledged. Acknowledge that result before starting a library refresh.': '上一次导入的结果还没有看过，先关掉那个结果再刷新图库。',
        'The identified scan is no longer active. Fetch current progress before trying to cancel again.': '这次导入已经结束了。',
        'Scan progress changed before $1. Fetch the current progress and retry with that scan identity.': '已经换成另一次导入了，请看现在的进度再试。',
        'No analysis in progress': '现在没有在分析。',
        'No batch in progress': '现在没有批量工作在进行。',
        'No active Smart Tag job to cancel.': '现在没有智能打标在进行。',
        'This Smart Tag run is no longer running or queued.': '这次智能打标已经结束了。',
        'Smart Tag job not found.': '找不到这次智能打标。',
        'smart-tag start failed: $1': '没能开始智能打标：$1',
        'Character-purity job not found': '找不到这次角色检查。',
        'Bulk job not found': '找不到这次批量工作。',
        'Unknown job.': '找不到这次工作。',
        'Unknown bulk operation id': '找不到这次批量操作。',

        // Sorting by hand
        'An unfinished manual sort session already exists. Resume it or explicitly start a new session.': '还有一次没做完的手动排序，请接着做，或者选择重新开始。',
        'No active sort session': '现在没有进行中的手动排序。',
        'Could not undo last action: $1': '没能撤销上一步：$1',
        'Collection $1 for slot \'$2\' does not exist': '$2 键对应的合集已经不在了。',
        'Folder $1 is not configured': '$1 键还没有选文件夹。',
        'Slot $1 is not assigned to a collection': '$1 键还没有选合集。',
        'Failed to add image to collection': '没能放进合集。',
        'Bracket already complete': '这轮比较已经结束了。',
        'Cull already complete': '这轮挑选已经结束了。',

        // Collections, words, presets
        'Collection not found': '找不到这个合集。',
        'This collection cannot be brought back any more.': '这个合集没法恢复了。',
        'Preset not found': '找不到这个预设。',
        'Category \'$1\' not found': '找不到分类“$1”。',
        'Tag set \'$1\' not found': '找不到标签集“$1”。',
        'Exclusion rule \'$1\' not found': '找不到排除规则“$1”。',
        'The main library cannot be deleted. Clear it instead.': '主图库不能删除，可以清空它。',
        'find string cannot be empty': '请填写要查找的文字。',
        'tags list cannot be empty': '请至少填一个标签。',
        'Invalid regex: $1': '正则表达式不对：$1',
        'Invalid regex replacement: $1': '替换用的正则表达式不对：$1',
        'Stored scores are floored at $1; thresholds below that cannot be reproduced from the score table. Re-tag with a lower SD_IMAGE_SORTER_TAG_SCORES_FLOOR instead.': '保存的分数最低只到 $1，更低的阈值需要重新打标。',

        // Tagging, descriptions, models
        'Tagger not initialized': '打标模型还没有准备好。',
        'Unknown tagger model: $1': '没有这个打标模型：$1',
        'Model $1 is not available in the current build.': '这个版本的程序里没有模型 $1。',
        '$1 is a captioner, not a tagger. Use Smart Tag (natural-language mode) for captions.': '$1 是写描述的模型，不是打标模型。写描述请用智能打标的自然语言模式。',
        'Custom tags/metadata path for $1 is invalid: $2.': '$1 的标签文件路径不对：$2。',
        'Custom tags/metadata file for $1 must be $2.': '$1 的标签文件必须是 $2。',
        'Consensus mode needs an explicit threshold (no single model default applies).': '多个模型一起打标时，请自己设一个阈值。',
        'Custom ONNX tagger model path is invalid: $1.': '自定义打标模型的路径不对：$1。',
        'ToriiGate is not an ONNX tagger. Use the built-in ToriiGate entry for auto-download, or add a dedicated local ToriiGate directory profile instead of the Custom ONNX path.': 'ToriiGate 不是 ONNX 打标模型。请直接选列表里的 ToriiGate，不要填在自定义 ONNX 模型里。',
        'Unsupported custom tagger profile: $1': '不支持这种自定义打标模型：$1',
        'ToriiGate GPU mode is blocked on this hardware. Minimum: $1 GB RAM and $2 GB VRAM. Detected: $3. Reason: $4.': '这台电脑跑不了 ToriiGate 的显卡模式。至少要 $1 GB 内存和 $2 GB 显存，现在是：$3。',
        'ToriiGate CPU mode is blocked on this hardware. Minimum: $1 GB RAM. Detected: $2. Reason: $3.': '这台电脑跑不了 ToriiGate 的处理器模式。至少要 $1 GB 内存，现在是：$2。',
        'The tagger returned an unusable result for this image.': '打标模型对这张图给出的结果不能用。',
        'This image could not be tagged: $1': '没能给这张图打标：$1',
        'Failed to delete model': '没能删除模型。',
        'Aesthetic predictor dependencies not installed': '美学评分的组件还没有安装，请到模型中心准备。',
        'Aesthetic predictor dependencies not installed or runtime is broken': '美学评分的组件没有安装或已经损坏，请到模型中心准备。',
        'Color analysis failed': '颜色分析没有成功。',
        'Image $1 has no embedding yet. Generate embeddings first.': '这张图还没有建相似索引，请先建索引。',
        'The similarity index is empty. Build it on the Similar page first.': '还没有相似索引，请先在“相似”页建立。',
        'The picture has no usable style vector': '这张图没有算出能用的画风数据。',
        'The model returned no usable style vector': '模型没有算出能用的画风数据。',
        'NudeNet is not installed yet. Prepare the NudeNet detector in the Model Center, then try again.': 'NudeNet 还没有安装。请到模型中心准备好再试。',
        'Video support (ffmpeg) is not installed': '视频支持（ffmpeg）还没有安装。',
        'Video censoring needs ffmpeg: install video support (one download that also plays videos in the library)': '给视频打码需要 ffmpeg，请先安装视频支持（下载一次，图库里也就能播放视频）。',
        'Artist name is required': '请填写画师的名字。',
        'The address did not answer with a model list. Check the address (it usually ends in /v1).': '这个地址没有给出模型列表。请检查地址，结尾通常是 /v1。',
        'Request timed out': '等太久没有回答，请再试一次。',
        'The service did not accept the key: $1': '服务不接受这个密钥。',
        'Connection failed: $1': '连不上这个服务。',
        'Invalid endpoint URL: $1': '服务的地址不对。',
        'Endpoint URL is missing a host. Set a full http(s):// endpoint.': '服务的地址不完整，请从 http:// 或 https:// 开始写。',
        'Unsupported endpoint scheme \'$1\'. Use http:// or https://.': '服务的地址要以 http:// 或 https:// 开头。',
        'CLIP could not read this image': 'CLIP 读不了这张图片。',
        'Image $1 is not in the similarity index and CLIP is not installed yet. Install CLIP in Model Center, or build the similarity index.': '这张图还没有建相似索引，CLIP 也还没有安装。请到模型中心安装 CLIP，或者先建索引。',
        'External translation failed': '翻译服务没有成功。',
        '$1 for translation. Open VLM Settings.': '翻译还不能用：$1。请打开 VLM 设置。',
        'Translation provider returned an empty translation': '翻译服务没有给出译文。',

        // The assistant
        'This run is gone. Send the message again.': '这次对话已经中断，请再发一次。',
        'Enter the address of a model service first.': '请先填写模型服务的地址。',
        'This confirmation is no longer waiting.': '这个确认已经过期了。',
        'The assistant has no model service yet.': '助手还没有设置模型服务。',

        // Covering pictures, disguise, saving
        'None of these files is a GIF or a video.': '这些文件里没有 GIF 或视频。',
        'Choose a folder or some files to censor.': '请选择要打码的文件夹或文件。',
        'This folder has no GIFs or videos.': '这个文件夹里没有 GIF 或视频。',
        'That file has no output yet.': '这个文件还没有结果。',
        'No local legacy YOLO model was found in models/yolo. Download one there or switch to NudeNet.': 'models/yolo 里没有 YOLO 模型。请放一个进去，或者改用 NudeNet。',
        'Both detection engines failed for image_id=$1. $2': '两种检测都没有成功：$2',
        'Text segmentation failed': '没能按文字找出区域。',
        'Mask refinement failed': '没能修整遮罩。',
        'Background removal failed': '没能去除背景。',
        'SAM3 module unavailable': 'SAM3 还不能用，请到模型中心准备。',
        'Cached mask not found': '这个遮罩已经过期，请重新检测。',
        'Cached mask file no longer exists': '这个遮罩已经过期，请重新检测。',
        'No mask stored for image $1': '这张图还没有遮罩。',
        'Save failed': '没能保存。',
        'Save original failed': '没能保存原图。',
        'Save data failed': '没能保存。',
        'Save operations failed': '没能保存修改。',
        'Unsupported output format': '不支持这种输出格式。',
        'Canvas image data is too large to save (max 40MB)': '图片太大，存不了（最多 40 MB）。',
        'Image dimensions are too large for canvas save (max 40 megapixels)': '图片太大，存不了（最多 4000 万像素）。',
        'Censored image is too large (max 40 megapixels)': '打码后的图片太大（最多 4000 万像素）。',
        'Source image is too large for server-side edit saving. Export a smaller version first.': '原图太大，改动存不了。请先导出一张小一点的。',
        'Too many edit operations to save safely': '改动太多，存不了。请先保存一次再接着改。',
        'Too many brush points to save safely ($1 > $2)': '画笔的笔画太多，存不了。请先保存一次再接着画。',
        'Too many polygon points to save safely ($1 > $2)': '套索的点太多，存不了。请先保存一次再接着画。',
        'Edit masks are too large to save inline. Re-run mask refinement so cached mask refs are used.': '遮罩太大，存不了。请重新修整一次遮罩再保存。',
        'Inline edit mask is too large. Use cached mask refs for large masks.': '遮罩太大，存不了。请重新修整一次遮罩再保存。',
        'Full-image filters are too large for server-side saving on this image. Disable the filter or export a smaller version.': '这张图太大，整张的滤镜存不了。请关掉滤镜，或者先导出一张小一点的。',
        'This picture is not a disguise image.': '这张图不是伪装图。',
        'That disguise image is no longer available.': '这张伪装图已经不在了。',
        'Add at least one picture.': '请至少加一张图片。',
        'No default cover saved.': '还没有保存默认的封面。',
        'Copying files needs Windows; open the output folder instead.': '复制文件只能在 Windows 上用，请直接打开输出文件夹。',
        'Another program is using the clipboard; try again.': '别的程序正在用剪贴板，请再试一次。',
        'The clipboard is in use by another program': '别的程序正在用剪贴板，请再试一次。',
        'The hidden picture is damaged and cannot be read.': '藏在里面的图片坏了，读不出来。',
        'Preview limited to 500 images at a time': '一次最多预览 500 张图片。',
        'The picture has $1 pixels; a censored copy may have at most $2 (the decompression-bomb limit).': '图片有 $1 个像素，太大了，打码后的图最多 $2 个。',
        'Batch failed: $1': '这一批没有成功：$1',

        // Repairing moved files
        'Repair review not found': '找不到这一条。',
        'This repair review has already been resolved': '这一条已经处理过了。',
        '$1 is already indexed as image $2; nothing was relinked.': '找到的文件已经在图库里了，所以没有改动。',
        'The picture to compare with was not found': '找不到用来比较的那张图片。',

        // Training sets
        'Dataset project was not found.': '找不到这个数据集项目。',
        'An active Dataset project already uses this name.': '已经有一个同名的数据集项目了。',
        'Dataset project changed since it was loaded. Reload it before saving.': '这个数据集项目在别处改过了，请重新打开后再保存。',
        'Dataset project changed since it was loaded. Reload it before deleting.': '这个数据集项目在别处改过了，请重新打开后再删除。',
        'The Dataset project changed since it was loaded. Reload it before changing annotations.': '这个数据集项目在别处改过了，请重新打开后再改标注。',
        'Local project source $1 is invalid: $2.': '数据集里的本机文件 $1 不能用：$2。',
        'Annotation subject was not found.': '找不到这一条标注。',
        'Annotation revision was not found.': '找不到这个标注版本。',
        'The annotation changed since it was loaded. Reload it before saving.': '这条标注在别处改过了，请重新打开后再保存。',
        'Some captions changed or can no longer be edited since they were read; nothing was written.': '有些标注在别处改过了，所以什么都没有写入。请重新打开后再试。',
        'Dataset annotation selection conflict: $1. Reload the Dataset Project and run readiness again.': '标注和项目对不上了，请重新打开数据集项目，再检查一次。',
        'Dataset export has no images after exclusions.': '排除之后没有图片可以导出了。',
        'The batch changed since it was loaded. Reload it before saving.': '这个批次在别处改过了，请重新打开后再保存。',
        'Some images have no censored copy. Censor them, or choose to skip them or to export their originals.': '有些图片还没有打码。请先打码，或者选择跳过它们、导出原图。',
        'A dataset batch\'s images are edited through its dataset project (PUT /api/dataset/projects/{id}).': '这个批次属于数据集项目，请在那个项目里改图片。',
        'Combined export not found': '找不到这份合并导出的文件。',

        // Sets
        'The set\'s folder is gone': '这套图的文件夹已经不在了。',
        'Animated pictures cannot go into a set': '动图不能放进套图。',
        'A covered area lies outside the picture': '有一处打码在图片外面。',
    };

    const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /** Whole sentences only: a part of another sentence is not this one. */
    const patternOf = (english) => new RegExp(`^${english.split(/\$(?=\d)/).map((part, index) => escaped(index ? part.slice(1) : part)).join('(.+)')}$`, 'is');

    const exact = new Map();
    const filled = [];
    Object.entries(SAID).forEach(([english, chinese]) => {
        if (/\$\d/.test(english)) filled.push([patternOf(english), chinese]);
        else exact.set(english.toLowerCase(), chinese);
    });

    const INSIDES = /[A-Za-z]:[\\/]|https?:|\/api\/|Traceback|\w+Error\b/;
    /** What the server filled in: a reason in Chinese where it is known, and nothing where it is only for a log. */
    function partInChinese(part) {
        const said = window.fileCauseText?.(part) || part;
        return INSIDES.test(said) ? '' : said.replace(/[.。]$/, '');
    }

    /** The Chinese sentence, or '' for one that is not known. */
    function refusalInChinese(text) {
        const said = String(text ?? '').trim();
        const known = exact.get(said.toLowerCase());
        if (known) return known;
        const [pattern, chinese] = filled.find(([one]) => one.test(said)) || [];
        if (!pattern) return '';
        const parts = pattern.exec(said).slice(1).map(partInChinese);
        return chinese
            .replace(/\$(\d)/g, (_whole, number) => parts[Number(number) - 1] ?? '')
            .replace(/：。?$/, '。')
            .replace(/[\u4e00-\u9fff]$/, '$&。');
    }

    window.refusalInChinese = refusalInChinese;
})();
