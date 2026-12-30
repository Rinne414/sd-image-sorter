/**
 * @fileoverview User-friendly error message utilities
 * @module utils/errors
 */

/**
 * Map technical error messages to user-friendly messages
 * @constant {Object.<string, string>}
 */
function isZhCn() {
    return window.I18n?.getLang?.() === 'zh-CN';
}

function localizeErrorText(enText, zhText) {
    return isZhCn() ? zhText : enText;
}

// Backend sentences arrive as "<English> / <中文>", some the other way round, so
// either interface can show them; it shows its own half. Anything else comes back
// unchanged: an English line that only names a Chinese folder, or a Chinese
// line that mentions "Linux / macOS", is not split. A quoted name (a file, a
// folder) says nothing about the language of the sentence around it.
const BILINGUAL_SEPARATOR = ' / ';
const BILINGUAL_MIN_CJK = 3;
const BILINGUAL_LETTERS_PER_CJK = 3;
const BILINGUAL_MIN_WORDS = 3;
const CJK = /[\u3400-\u9fff]/g;
const QUOTED_NAME = /'[^']*'|"[^"]*"|“[^”]*”/g;

// What the server says when nothing better is known.
const INSIDE_THE_PROGRAM = 'Internal server error';
const INSIDE_THE_PROGRAM_EN = 'Something went wrong inside the program. Please try again.';

const countOf = (text, what) => (text.match(what) || []).length;

function halvesEnglishFirst(value, unnamed) {
    const cut = unnamed.lastIndexOf(BILINGUAL_SEPARATOR, unnamed.search(CJK));
    if (cut <= 0) return null;
    const cjk = countOf(unnamed.slice(cut), CJK);
    const isChinese = cjk >= BILINGUAL_MIN_CJK
        && cjk * BILINGUAL_LETTERS_PER_CJK >= countOf(unnamed.slice(cut), /[A-Za-z]/g);
    if (!/[A-Za-z]/.test(value.slice(0, cut)) || !isChinese) return null;
    return { english: value.slice(0, cut), chinese: value.slice(cut + BILINGUAL_SEPARATOR.length) };
}

function halvesChineseFirst(value, unnamed) {
    let cut = unnamed.indexOf(BILINGUAL_SEPARATOR);
    for (; cut > 0; cut = unnamed.indexOf(BILINGUAL_SEPARATOR, cut + 1)) {
        const words = countOf(unnamed.slice(cut), /[A-Za-z]{2,}/g);
        const isEnglish = words >= BILINGUAL_MIN_WORDS && words >= countOf(unnamed.slice(cut), CJK);
        if (isEnglish && countOf(unnamed.slice(0, cut), CJK) >= BILINGUAL_MIN_CJK) {
            return { english: value.slice(cut + BILINGUAL_SEPARATOR.length), chinese: value.slice(0, cut) };
        }
    }
    return null;
}

function pickUiLanguageHalf(text) {
    const value = String(text ?? '');
    const refusal = isZhCn() && window.refusalInChinese?.(value);
    if (refusal) return refusal;
    if (value === INSIDE_THE_PROGRAM) return INSIDE_THE_PROGRAM_EN;
    const unnamed = value.replace(QUOTED_NAME, (name) => '_'.repeat(name.length));
    if (unnamed.search(CJK) < 0) return value;
    const halves = halvesEnglishFirst(value, unnamed) || halvesChineseFirst(value, unnamed);
    if (!halves) return value;
    return (isZhCn() ? halves.chinese : halves.english).trim();
}

// Why one file could not be moved, copied or read: Python and Windows word it in
// English, or in the language of Windows, but the number is always the same.
const FILE_CAUSES_ZH = [
    [/\[WinError (?:32|33)\]|used by another process/i, '另一个程序正在使用这个文件，请先关掉它再试。'],
    [/\[WinError (?:39|112)\]|\[Errno 28\]|No space left/i, '磁盘空间不够。'],
    [/\[WinError (?:21|55|59|64|67|1117|1167)\]|\[Errno 5\]/i, '磁盘没有响应，请看看它是否还连着。'],
    [/\[WinError 206\]|\[Errno (?:36|63)\]/i, '路径太长。'],
    [/\[WinError (?:5|19)\]|\[Errno (?:1|13|30)\]|Permission denied|Access is denied/i, '没有权限读写这个文件或文件夹。'],
    [/\[WinError [23]\]|\[Errno 2\]|^(?:Image )?file not found(?: on disk)?$/i, '找不到这个文件或文件夹。'],
    [/cannot identify image file|image file is truncated|broken data stream|broken PNG|^Unreadable image$/i, '图片文件已损坏或不完整，打不开。'],
];
const FILE_CAUSE_PREAMBLE = /^(?:Failed to (?:move|copy) (?:image|file): )+/i;

/** The reason as a Chinese sentence, or null when it is not one of the known ones. */
function chineseFileCause(text) {
    return FILE_CAUSES_ZH.find(([pattern]) => pattern.test(text))?.[1] || null;
}

/** Why one file could not be moved, copied or read, in the language of the page; an unknown reason stays as it came. */
function fileCauseText(text) {
    const cause = pickUiLanguageHalf(text).replace(FILE_CAUSE_PREAMBLE, '');
    return (isZhCn() && chineseFileCause(cause)) || cause;
}

function getErrorMessageMap() {
    return {
        // Network errors
        'Failed to fetch': localizeErrorText('The program is not answering. Check that it is still running.', '程序没有响应。请看看它是否还在运行。'),
        'NetworkError': localizeErrorText('The program is not answering. Check that it is still running.', '程序没有响应。请看看它是否还在运行。'),
        'Network request failed': localizeErrorText('Network request failed. Please try again.', '网络请求失败，请重试。'),

        // Server errors
        [INSIDE_THE_PROGRAM]: localizeErrorText(INSIDE_THE_PROGRAM_EN, '程序内部出错了，请再试一次。'),
        'Internal Server Error': localizeErrorText('Server encountered an error. Please try again later.', '服务器发生错误，请稍后重试。'),
        'Service Unavailable': localizeErrorText('Service temporarily unavailable. Please wait and try again.', '服务暂时不可用，请稍后再试。'),
        'Bad Gateway': localizeErrorText('Server is temporarily unavailable. Please try again.', '服务器暂时不可用，请重试。'),
        'Gateway Timeout': localizeErrorText('Server response timed out. Please try again.', '服务器响应超时，请重试。'),

        // Client errors
        'Unauthorized': localizeErrorText('Authentication required. Please refresh the page.', '需要重新验证，请刷新页面。'),
        'Forbidden': localizeErrorText('Access denied. You do not have permission for this action.', '访问被拒绝，你没有执行此操作的权限。'),
        'Not Found': localizeErrorText('The requested resource was not found.', '找不到请求的资源。'),
        'Bad Request': localizeErrorText('Invalid request. Please check your input.', '请求无效，请检查输入内容。'),

        // File operations
        'ENOENT': localizeErrorText('File or folder not found.', '找不到文件或文件夹。'),
        'EACCES': localizeErrorText('Permission denied. Please check folder permissions.', '权限不足，请检查文件夹权限。'),
        'EPERM': localizeErrorText('Operation not permitted. Please check permissions.', '当前操作不被允许，请检查权限。'),
        'ENOSPC': localizeErrorText('Not enough disk space for this operation.', '磁盘空间不足，无法完成此操作。'),
        'EMFILE': localizeErrorText('Too many files open. Please close other applications.', '当前打开的文件过多，请先关闭其他程序。'),

        // Image operations
        'Invalid image': localizeErrorText('The image file is invalid or corrupted.', '图片文件无效或已损坏。'),
        'Image too large': localizeErrorText('The image is too large to process.', '图片过大，暂时无法处理。'),
        'Unsupported format': localizeErrorText('This image format is not supported.', '当前图片格式不受支持。'),

        // Tagging/AI operations
        'Model not loaded': localizeErrorText('AI model is not loaded. Please wait for initialization.', 'AI 模型还没加载完成，请稍等。'),
        'Model loading': localizeErrorText('AI model is loading. Please wait.', 'AI 模型正在加载，请稍等。'),
        'CUDA out of memory': localizeErrorText('Not enough GPU memory. Try closing other applications.', 'GPU 显存不足，建议先关闭其他程序再试。'),
        'Out of memory': localizeErrorText('Not enough memory. Try closing other applications.', '内存不足，建议先关闭其他程序再试。'),

        // Generic
        'timeout': localizeErrorText('Operation timed out. Please try again.', '操作超时，请重试。'),
        'cancelled': localizeErrorText('Operation was cancelled.', '操作已取消。'),
        'abort': localizeErrorText('Operation was cancelled.', '操作已取消。'),
    };
}

/**
 * Patterns to match error messages and map to user-friendly versions
 * @constant {Array.<{pattern: RegExp, message: string}>}
 */
function getErrorPatterns() {
    return [
        { pattern: /Failed to fetch|NetworkError/i, message: localizeErrorText('The program is not answering. Check that it is still running.', '程序没有响应。请看看它是否还在运行。') },
        { pattern: /ENOENT.*no such file/i, message: localizeErrorText('File or folder not found.', '找不到文件或文件夹。') },
        { pattern: /EACCES|EPERM/i, message: localizeErrorText('Permission denied. Please check folder permissions.', '权限不足，请检查文件夹权限。') },
        { pattern: /ENOSPC/i, message: localizeErrorText('Not enough disk space for this operation.', '磁盘空间不足，无法完成此操作。') },
        { pattern: /CUDA.*memory|out of memory/i, message: localizeErrorText('Not enough memory. Try closing other applications.', '内存不足，建议先关闭其他程序再试。') },
        { pattern: /timeout/i, message: localizeErrorText('Operation timed out. Please try again.', '操作超时，请重试。') },
        { pattern: /abort|cancelled/i, message: localizeErrorText('Operation was cancelled.', '操作已取消。') },
        { pattern: /source file is missing on disk/i, message: localizeErrorText('The original image file is no longer there. Use Find Moved Files if you moved it, or reconnect the drive/folder.', '原始图片文件已经不在原位置。如果你移动过图片，请用「找回搬走的图」；如果在外置盘，请先重新连接磁盘。') },
        { pattern: /library entry does not contain a source image path/i, message: localizeErrorText('This gallery item has no usable original-file path. Scan the folder again to rebuild it.', '这个图库项目没有可用的原图路径。请重新扫描文件夹来重建它。') },
        { pattern: /Choose a full folder path/i, message: localizeErrorText('Choose a full folder path, for example D:/SD outputs.', '请填完整的文件夹路径，例如 D:/图片/输出。') },
        { pattern: /path is a file, not a folder|Path is not a directory/i, message: localizeErrorText('That path is a file, not a folder.', '这个路径是文件，不是文件夹。') },
        { pattern: /Symlink paths are not allowed/i, message: localizeErrorText('Shortcut-style folders (symlinks or junctions) cannot be used here. Pick the real folder.', '这里不能用快捷方式式的文件夹（符号链接或联接点），请选择真实的文件夹。') },
        { pattern: /invalid filename characters|invalid.*filename/i, message: localizeErrorText('The path contains characters Windows cannot use in a file or folder name. Remove characters like < > : " / \ | ? * and try again.', '路径里有 Windows 不允许用于文件名的字符。请删除 < > : " / \ | ? * 这类字符后再试。') },
        { pattern: /invalid.*path/i, message: localizeErrorText('This path cannot be used. Check that the folder exists and the name does not contain invalid characters.', '这个路径不能用。请确认文件夹存在，并且名称里没有非法字符。') },
        { pattern: /path.*not.*exist|folder.*not.*exist/i, message: localizeErrorText('That folder does not exist. Choose an existing folder, or create it first.', '这个文件夹不存在。请选择已有文件夹，或先创建它。') },
        { pattern: /trash|recycle bin|send2trash/i, message: localizeErrorText('The file was not moved to Trash. It may be on a drive or system where Trash is unavailable, so the program did not permanently delete it.', '没有成功移到回收站。这个磁盘或系统可能不支持回收站，所以程序没有永久删除文件。') },
        { pattern: /No module named ['"]torch|torch/i, message: localizeErrorText('The AI runtime is not ready. Open Model Center and prepare the model you want to use.', 'AI 运行环境还没准备好。请打开模型中心，准备好要用的模型后再试。') },
        { pattern: /WD14|onnxruntime|ONNX/i, message: localizeErrorText('WD14 tagging is not ready yet. Open Model Center and prepare the tagging model.', 'WD14 自动打标还没准备好。请打开模型中心，准备好打标模型后再试。') },
        { pattern: /connection.*refused/i, message: localizeErrorText('Cannot connect to server. Please ensure the server is running.', '无法连接到服务器。请确认程序已经启动。') },
    ];
}

/**
 * Convert technical error to user-friendly message
 * @param {Error|string} error - The error object or message
 * @param {string} [context] - Context for the error (e.g., 'loading images')
 * @returns {string} User-friendly error message
 */
function formatUserError(error, context = '') {
    // Get error message string
    const errorMsg = error instanceof Error ? error.message : String(error);
    const errorMessageMap = getErrorMessageMap();
    const errorPatterns = getErrorPatterns();

    // Prefix the caller's context, but drop it when the resolved message already
    // equals the context label — otherwise a backend "Detection failed" under a
    // "Detection failed" context read as "Detection failed: Detection failed".
    const withContext = (msg) => {
        if (!context) return msg;
        if (String(msg).trim().toLowerCase() === String(context).trim().toLowerCase()) return String(msg);
        // A context that is a sentence of its own is followed by the next one.
        if (/[.!?。！？]$/.test(context)) return `${context}${isZhCn() ? '' : ' '}${msg}`;
        return `${context}${isZhCn() ? '：' : ': '}${msg}`;
    };

    // A busy AI runtime is answered from its own structured 409 payload, before
    // the pattern list can reach it. Those patterns match on model NAMES, so
    // "WD14 tagging is using the AI runtime" hit the /WD14|ONNX/ rule and came
    // out as "WD14 tagging is not ready yet - open Model setup": false, since
    // the model is loaded and working, and pointing at the wrong screen.
    if (window.AiBusy?.isBusyError?.(error)) {
        const explained = window.AiBusy.explain(error.apiData);
        if (explained) return withContext(explained);
    }

    // A model that was used from a trusted folder (ComfyUI, a cache) is gone or
    // changed there: "<name>: <English> / <中文>". Retrying cannot help, so the
    // sentence is shown as written, in the UI language, whatever words it
    // contains (the patterns below match on model names). No part may hold a
    // path separator or a colon in the name, so a wrapped error that carries
    // a file path never passes through here.
    const sentAs = typeof error?.apiData?.detail === 'string' ? error.apiData.detail : errorMsg;
    const missingCopy = /^([^\\/:\n]+?): (The file in [^\\/\n]+? is gone or changed\. Rescan in Model Center[^\\/]*?) \/ ([^\\/]+)$/.exec(sentAs);
    if (missingCopy) {
        return withContext(`${missingCopy[1]}: ${isZhCn() ? missingCopy[3] : missingCopy[2]}`);
    }

    // Check for exact match first
    if (errorMessageMap[errorMsg]) {
        return withContext(errorMessageMap[errorMsg]);
    }

    const refusal = isZhCn() && window.refusalInChinese?.(errorMsg);
    if (refusal) return withContext(refusal);

    const fileCause = isZhCn() && chineseFileCause(pickUiLanguageHalf(errorMsg).replace(FILE_CAUSE_PREAMBLE, ''));
    if (fileCause) return withContext(fileCause);

    // Check patterns
    for (const { pattern, message } of errorPatterns) {
        if (pattern.test(errorMsg)) {
            return withContext(message);
        }
    }

    // Preserve short, human-readable backend messages instead of collapsing them
    const shown = pickUiLanguageHalf(errorMsg);
    const hasTechnicalJargon = /(?:\b(?:ENOENT|EACCES|EPERM|ENOSPC|CUDA|undefined|null|TypeError|ReferenceError|SyntaxError)\b|https?:\/\/|\/api\/|[A-Za-z]:\\| at .+\(|stack trace)/i.test(shown);

    if (!hasTechnicalJargon && shown.length < 180) {
        return withContext(shown);
    }
    
    // Return generic message with context
    if (context) {
        const normalizedContext = String(context).trim();
        if (isZhCn()) {
            return `${normalizedContext}。请重试。`;
        }
        const prefix = /^failed to\b/i.test(normalizedContext)
            ? normalizedContext
            : `Failed to ${normalizedContext}`;
        return `${prefix}. Please try again.`;
    }

    return localizeErrorText('An unexpected error occurred. Please try again.', '发生了未预期的错误，请重试。');
}

/**
 * Check if error is a cancellation/abort error
 * @param {Error} error - Error to check
 * @returns {boolean} True if error is cancellation
 */
function isCancellationError(error) {
    if (!error) return false;
    const name = error.name || '';
    const message = error.message || '';
    return name === 'AbortError' || 
           name === 'CancellationError' ||
           message.toLowerCase().includes('abort') ||
           message.toLowerCase().includes('cancel');
}

/**
 * Show user-friendly error toast
 * @param {Error|string} error - The error
 * @param {string} [context] - Context for the error
 * @param {Function} [showToast] - Toast function to use (defaults to window.showToast)
 */
function showUserError(error, context = '', showToast = null) {
    // Don't show toast for cancellation errors
    if (isCancellationError(error)) {
        return;
    }
    
    const message = formatUserError(error, context);
    const toastFn = showToast || window.showToast;
    
    if (typeof toastFn === 'function') {
        toastFn(message, 'error');
    } else {
        console.error('[Error]', context, error);
    }
}

// Export to global namespace
if (typeof window !== 'undefined') {
    window.formatUserError = formatUserError;
    window.pickUiLanguageHalf = pickUiLanguageHalf;
    window.fileCauseText = fileCauseText;
    window.showUserError = showUserError;
    window.isCancellationError = isCancellationError;
    window.ERROR_MESSAGE_MAP = getErrorMessageMap();
    window.ERROR_PATTERNS = getErrorPatterns();
    window.errorUtils = {
        formatUserError,
        showUserError,
        isCancellationError,
        getErrorMessageMap,
        getErrorPatterns,
    };

    document.addEventListener('languageChanged', () => {
        window.ERROR_MESSAGE_MAP = getErrorMessageMap();
        window.ERROR_PATTERNS = getErrorPatterns();
    });
}
