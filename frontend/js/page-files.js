/**
 * page-files.js - a file of the page that was lost on its way is fetched again, and never missing without a word.
 *
 * When the network of the computer changes (a VPN switches on, a virtual card
 * wakes up) the browser drops every request that still waits for a connection,
 * also those to this computer. A page that was just opening then stood there
 * without some of its scripts or styles: buttons that did nothing, no word.
 * So the losses are noted while the page opens. Can the files be had now, a
 * stylesheet is put back in its place, and for a script the page opens itself
 * again, once; if not, error-fallback.js names them.
 *
 * Classic script, the first thing in <head>: it has to hear of the stylesheets, too. window.PageFiles.
 */
(function () {
    'use strict';

    const OPENED_AGAIN_KEY = 'sd-page-opened-again';
    const NOT_AGAIN_WITHIN_MS = 60000;
    const ASK_AFTER_MS = [0, 500, 2000];
    const NAMED_AT_MOST = 3;

    const lost = new Map(); // address -> the node that asked for it
    let isSettled = false;

    /** The address of a script or a stylesheet, '' for anything else. */
    function fileOf(node) {
        if (node instanceof HTMLScriptElement) return node.src;
        if (node instanceof HTMLLinkElement && node.rel === 'stylesheet') return node.href;
        return '';
    }

    function noteLoss(event) {
        const file = fileOf(event.target);
        if (file) lost.set(file, event.target);
    }

    async function canBeHad(file) {
        for (const pause of ASK_AFTER_MS) {
            await new Promise((resolve) => { window.setTimeout(resolve, pause); });
            try {
                return (await fetch(file, { cache: 'reload' })).ok;
            } catch (_noAnswer) { /* asked again after the next pause */ }
        }
        return false;
    }

    /** A stylesheet at the same place again: which one counts goes by their order. Says whether it came. */
    const putBack = ([file, old]) => new Promise((resolve) => {
        const fresh = old.cloneNode();
        const address = new URL(file);
        // For the same address the browser gives out the failure of the first one again.
        address.searchParams.set('again', String(Date.now()));
        fresh.href = address.href;
        fresh.addEventListener('load', () => { old.remove(); resolve(true); }, { once: true });
        fresh.addEventListener('error', () => { fresh.remove(); resolve(false); }, { once: true });
        old.after(fresh);
    });

    /** Without a script the page has to start again; without a stylesheet it only looks wrong, and somebody may be at work in it. */
    async function mend() {
        const nodes = [...lost.values()];
        if (!nodes.every((node) => node instanceof HTMLLinkElement && node.isConnected)) return false;
        if (!(await Promise.all([...lost].map(putBack))).every(Boolean)) return false;
        // Sizes that were measured without it are measured again.
        window.dispatchEvent(new Event('resize'));
        return true;
    }

    /** Whether the page may open itself now: not when it has just done so. */
    function mayOpenAgain() {
        try {
            const before = Number(sessionStorage.getItem(OPENED_AGAIN_KEY)) || 0;
            if (Date.now() - before < NOT_AGAIN_WITHIN_MS) return false;
            sessionStorage.setItem(OPENED_AGAIN_KEY, String(Date.now()));
            return true;
        } catch (_noStorage) {
            return false; // nothing would stop it from opening itself for ever
        }
    }

    function nameThem(files) {
        const names = files.map((file) => new URL(file).pathname.split('/').pop());
        const more = names.length - NAMED_AT_MOST;
        window.AppErrorFallback?.showLostFiles(names.slice(0, NAMED_AT_MOST).join(', ') + (more > 0 ? ` +${more}` : ''));
    }

    async function settle() {
        window.removeEventListener('error', noteLoss, true);
        const files = [...lost.keys()];
        if (files.length) {
            const answers = await Promise.all(files.map(canBeHad));
            const areThere = answers.every(Boolean);
            if (areThere && await mend()) {
                isSettled = true;
                return;
            }
            if (areThere && mayOpenAgain()) {
                console.warn('The page opens itself again: files were lost on their way.', files);
                window.location.reload();
                return;
            }
        }
        isSettled = true;
        if (files.length) nameThem(files);
    }

    // The error of a script or a stylesheet does not bubble.
    window.addEventListener('error', noteLoss, true);
    window.addEventListener('load', () => { void settle(); }, { once: true });

    // What fails meanwhile fails because of the lost files: they are the news, not their echo.
    window.PageFiles = { isIncomplete: () => lost.size > 0 && !isSettled };
})();
