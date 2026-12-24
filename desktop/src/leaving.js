'use strict';

/**
 * Work that is not saved yet when the main window goes away: a cover drawn on a
 * picture, descriptions typed for a training set. The page says so by answering
 * `beforeunload`. A browser asks the user then; Electron does not: it silently
 * keeps the window open, and `destroy()` throws the work away. Here the user is
 * asked, and a window that is only closed to give its memory back stays.
 */

const ANSWER_MS = 3000;

class LeaveGuard {
    /** ask(win) shows the question and returns true when the user leaves without saving. */
    constructor({ win, ask, answerMs = ANSWER_MS }) {
        this.win = win;
        this.ask = ask;
        this.answerMs = answerMs;
        this.attempt = null;
        win.webContents.on('will-prevent-unload', (event) => this.onUnsaved(event));
        win.on('closed', () => this.end(true));
    }

    get isClosing() {
        return this.attempt !== null;
    }

    onUnsaved(event) {
        if (this.attempt) clearTimeout(this.attempt.timer);
        const isLeaving = !this.attempt?.isQuiet && this.ask(this.win);
        // Named the other way round by Electron: this lets the page go.
        if (isLeaving) event.preventDefault();
        else this.end(false);
    }

    end(isClosed) {
        const attempt = this.attempt;
        this.attempt = null;
        if (!attempt) return;
        clearTimeout(attempt.timer);
        attempt.resolve(isClosed);
    }

    /**
     * Close the window; false when it stays because of unsaved work. With
     * isQuiet nobody is asked and such a window simply stays. A page that does
     * not answer at all is closed anyway when the user wants to go.
     */
    close({ isQuiet = false } = {}) {
        this.end(false);
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                if (isQuiet) this.end(false);
                else this.win.destroy();
            }, this.answerMs);
            this.attempt = { isQuiet, resolve, timer };
            this.win.close();
        });
    }
}

module.exports = { LeaveGuard };
