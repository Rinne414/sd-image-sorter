'use strict';

// Unsaved work when the main window goes away (src/leaving.js), with a stand-in for the window.

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');

const { LeaveGuard } = require('../src/leaving');

const ANSWER_MS = 20;

/** Closes like an Electron window: the page may hold it back, `destroy` never asks. */
function fakeWindow({ hasUnsaved = false, isHung = false } = {}) {
    const win = new EventEmitter();
    win.webContents = new EventEmitter();
    win.isDestroyed = false;
    win.destroy = () => {
        win.isDestroyed = true;
        win.emit('closed');
    };
    win.close = () => setImmediate(() => {
        if (isHung) return;
        let mayGo = !hasUnsaved;
        if (hasUnsaved) win.webContents.emit('will-prevent-unload', { preventDefault: () => { mayGo = true; } });
        if (mayGo) win.destroy();
    });
    return win;
}

function guarded(options, answer) {
    const win = fakeWindow(options);
    const asked = [];
    const guard = new LeaveGuard({ win, answerMs: ANSWER_MS, ask: (shown) => { asked.push(shown); return answer; } });
    return { win, asked, guard };
}

test('a window without unsaved work closes and nobody is asked', async () => {
    const { win, asked, guard } = guarded({}, false);
    assert.equal(await guard.close(), true);
    assert.equal(win.isDestroyed, true);
    assert.equal(asked.length, 0);
    assert.equal(guard.isClosing, false);
});

test('unsaved work: the user is asked, and staying keeps the window', async () => {
    const { win, asked, guard } = guarded({ hasUnsaved: true }, false);
    assert.equal(await guard.close(), false);
    assert.equal(win.isDestroyed, false);
    assert.deepEqual(asked, [win]);
    assert.equal(guard.isClosing, false);
});

test('unsaved work: leaving without saving closes the window', async () => {
    const { win, asked, guard } = guarded({ hasUnsaved: true }, true);
    assert.equal(await guard.close(), true);
    assert.equal(win.isDestroyed, true);
    assert.equal(asked.length, 1);
});

test('a hidden window closed for its memory stays with unsaved work, without a question', async () => {
    const { win, asked, guard } = guarded({ hasUnsaved: true }, true);
    assert.equal(await guard.close({ isQuiet: true }), false);
    assert.equal(win.isDestroyed, false);
    assert.equal(asked.length, 0);
});

test('a page that does not answer is closed when the user quits, and left alone otherwise', async () => {
    const quitting = guarded({ isHung: true }, false);
    assert.equal(await quitting.guard.close(), true);
    assert.equal(quitting.win.isDestroyed, true);
    const hidden = guarded({ isHung: true }, false);
    assert.equal(await hidden.guard.close({ isQuiet: true }), false);
    assert.equal(hidden.win.isDestroyed, false);
});

test('a reload that would lose work is asked about too', () => {
    const { win, asked } = guarded({}, true);
    let isLeft = false;
    win.webContents.emit('will-prevent-unload', { preventDefault: () => { isLeft = true; } });
    assert.equal(asked.length, 1);
    assert.equal(isLeft, true);
});
