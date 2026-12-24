'use strict';

/**
 * The main window (the program's own web UI), the small always-on-top
 * Quick collect window and the always-on-top reference windows. Closing the main window hides it to the tray; after
 * HIDDEN_RELEASE_MS hidden, the page is released to give its memory back
 * and is loaded again on the next open, unless it holds unsaved work (leaving.js).
 */

const path = require('node:path');
const { BrowserWindow, shell } = require('electron');

const { LeaveGuard } = require('./leaving');
const { isBackendUrl, isStatusPageUrl } = require('./paths');

const HIDDEN_RELEASE_MS = 10 * 60 * 1000;
const BACKGROUND = '#0E0E0F';
const PRELOAD = path.join(__dirname, 'preload.js');
const STATUS_PAGE = path.join(__dirname, 'pages', 'status.html');

function webPreferences() {
    return { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
}

/** Links that leave the program open in the user's browser, never inside the shell. */
function guardNavigation(win, getPort) {
    const contents = win.webContents;
    contents.setWindowOpenHandler(({ url }) => {
        if (isBackendUrl(url, getPort())) return { action: 'allow' };
        if (/^https?:\/\//iu.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    // A picture dropped on the window outside a drop zone would navigate to its
    // file: URL; only the bundled start-up page may be a file: page here.
    contents.on('will-navigate', (event, url) => {
        if (isStatusPageUrl(url, STATUS_PAGE) || isBackendUrl(url, getPort())) return;
        event.preventDefault();
        if (/^https?:\/\//iu.test(url)) shell.openExternal(url);
    });
}

class WindowManager {
    constructor({ icon, getPort, shouldHideOnClose, onHiddenFirstTime, askToLeave }) {
        this.icon = icon;
        this.getPort = getPort;
        this.shouldHideOnClose = shouldHideOnClose;
        this.onHiddenFirstTime = onHiddenFirstTime;
        this.askToLeave = askToLeave;
        this.main = null;
        this.guard = null;
        this.quick = null;
        this.references = new Map();
        this.quitting = false;
        this.releaseTimer = null;
        this.lastLoad = null;
    }

    createMain(show) {
        const win = new BrowserWindow({
            width: 1440, height: 900, minWidth: 1100, minHeight: 640,
            show: false, backgroundColor: BACKGROUND, icon: this.icon,
            title: 'SD Image Sorter', webPreferences: webPreferences(),
        });
        win.removeMenu();
        guardNavigation(win, this.getPort);
        this.guard = new LeaveGuard({ win, ask: this.askToLeave });
        win.once('ready-to-show', () => { if (show) win.show(); });
        win.on('close', (event) => this.handleClose(event, win));
        win.on('show', () => this.cancelRelease());
        win.on('closed', () => { if (this.main === win) this.main = null; });
        this.main = win;
        return win;
    }

    handleClose(event, win) {
        if (this.quitting || this.guard.isClosing || !this.shouldHideOnClose()) return;
        event.preventDefault();
        win.hide();
        this.onHiddenFirstTime();
        this.releaseLater(win);
    }

    /** Give the page's memory back when it stays hidden; with unsaved work it is kept and looked at again later. */
    releaseLater(win) {
        this.cancelRelease();
        this.releaseTimer = setTimeout(async () => {
            if (this.main !== win || win.isVisible()) return;
            if (!(await this.guard.close({ isQuiet: true })) && this.main === win && !win.isVisible()) this.releaseLater(win);
        }, HIDDEN_RELEASE_MS);
    }

    cancelRelease() {
        if (this.releaseTimer) clearTimeout(this.releaseTimer);
        this.releaseTimer = null;
    }

    /** Load the program's page, or the start-up/status page, into the main window. */
    load(target) {
        this.lastLoad = target;
        const win = this.main || this.createMain(target.show !== false);
        if (target.url) return win.loadURL(target.url);
        return win.loadFile(STATUS_PAGE, { query: target.query || {} });
    }

    /** Bring the window up, re-creating it when it was released while hidden. */
    showMain() {
        if (!this.main && this.lastLoad) this.load({ ...this.lastLoad, show: true });
        const win = this.main;
        if (!win) return null;
        if (win.isMinimized()) win.restore();
        if (!win.isVisible()) win.show();
        win.focus();
        return win;
    }

    openQuickCollect(url) {
        if (this.quick && !this.quick.isDestroyed()) {
            this.quick.show();
            this.quick.focus();
            return this.quick;
        }
        const win = new BrowserWindow({
            width: 380, height: 480, minWidth: 300, minHeight: 360,
            alwaysOnTop: true, minimizable: false, maximizable: false, fullscreenable: false,
            backgroundColor: BACKGROUND, icon: this.icon, title: 'Quick collect', webPreferences: webPreferences(),
        });
        win.removeMenu();
        guardNavigation(win, this.getPort);
        win.on('closed', () => { this.quick = null; });
        win.loadURL(url);
        this.quick = win;
        return win;
    }

    /**
     * A small always-on-top window showing one picture, to keep beside other
     * work. One window per picture: asking for the same picture again brings
     * its window forward.
     */
    openReference(imageId, url) {
        const open = this.references.get(imageId);
        if (open && !open.isDestroyed()) {
            open.show();
            open.focus();
            return open;
        }
        const win = new BrowserWindow({
            width: 420, height: 560, minWidth: 160, minHeight: 160,
            alwaysOnTop: true, maximizable: false, fullscreenable: false,
            backgroundColor: BACKGROUND, icon: this.icon, title: 'Reference', webPreferences: webPreferences(),
        });
        win.removeMenu();
        guardNavigation(win, this.getPort);
        win.on('closed', () => { if (this.references.get(imageId) === win) this.references.delete(imageId); });
        win.loadURL(url);
        this.references.set(imageId, win);
        return win;
    }

    /** Close every window for good; false when the user stays because of unsaved work. */
    async closeAll() {
        if (this.main && !(await this.guard.close())) return false;
        this.quitting = true;
        this.cancelRelease();
        for (const win of BrowserWindow.getAllWindows()) win.destroy();
        return true;
    }
}

module.exports = { WindowManager };
