// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../../games/altc4/ui/SharedRound.tsx', () => ({ mountSharedAltC4: vi.fn() }));
let socket, listeners, media;
class Socket extends EventTarget {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 0; sent = [];
    constructor() { super(); socket = this; }
    send(value) { this.sent.push(JSON.parse(value)); }
    open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
    reply(data) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
}
async function setup(state = 0) {
    vi.stubGlobal('WebSocket', Socket);
    media = [];
    vi.stubGlobal('Audio', class { paused = true; play = vi.fn(() => Promise.resolve()); pause = vi.fn(); constructor() { media.push(this); } });
    document.body.innerHTML = `<div id="main-menu"><button class="folder-trigger" data-mode="AltC4"><img></button><button class="folder-trigger" data-mode="TypeByte"></button></div><p id="room-creation-status" hidden></p>`;
    listeners = [];
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((type, fn, options) => { listeners.push([type, fn, options]); add(type, fn, options); });
    await import('./main-menu.js');
    socket.readyState = state;
}
const click = mode => document.querySelector(`[data-mode="${mode}"]`).click();
const cancel = mode => document.dispatchEvent(new CustomEvent('codebox:loading-cancel-request', { detail: { gameMode: mode } }));
const room = mode => ({ type: 'ROOM_CREATED', gameMode: mode, roomCode: 'ABC123', roomId: 'r1' });
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); });
afterEach(() => { for (const args of listeners || []) document.removeEventListener(...args); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('captures one selected mode and sends nothing after cancel-before-open', async () => {
    await setup(); click('AltC4'); click('TypeByte'); cancel('AltC4'); socket.open();
    expect(socket.sent).toEqual([]);
});
it('ignores another activation while connecting and sends the original mode once', async () => {
    await setup(); click('AltC4'); click('TypeByte'); socket.open();
    expect(socket.sent).toEqual([{ type: 'CREATE_ROOM', gameMode: 'AltC4' }]);
});
it.each(['error', 'close'])('recovers loading when the connecting socket emits %s', async type => {
    await setup(); const done = vi.fn(); document.addEventListener('codebox:loading-cancelled', done);
    click('TypeByte'); socket.dispatchEvent(new Event(type));
    expect(done).toHaveBeenCalledOnce(); expect(document.querySelector('#main-menu').hidden).toBe(false);
    socket.open(); expect(socket.sent).toEqual([]);
});
it('shows immediate recovery for a closed socket', async () => {
    await setup(3); const loading = vi.fn(); document.addEventListener('codebox:typebyte-loading', loading);
    click('TypeByte'); expect(loading).not.toHaveBeenCalled();
    expect(document.querySelector('#room-creation-status').textContent).toMatch(/connect|refresh/i);
});
it('times out at ten seconds and ends a late room without presenting it', async () => {
    await setup(1); const shown = vi.fn(); document.addEventListener('codebox:room-created', shown);
    click('TypeByte'); vi.advanceTimersByTime(10000); socket.reply(room('TypeByte'));
    expect(shown).not.toHaveBeenCalled();
    expect(socket.sent.at(-1)).toEqual({ type: 'END_ROOM', roomCode: 'ABC123' });
    expect(document.querySelector('#room-creation-status').textContent).toMatch(/timed out/i);
});
it('cleans up cancelled creation acknowledgements without ending a newer room', async () => {
    await setup(1); const ended = vi.fn(); document.addEventListener('codebox:room-ended', ended);
    click('AltC4'); cancel('AltC4'); socket.reply(room('AltC4'));
    click('TypeByte'); socket.reply({ type: 'ROOM_ENDED', roomCode: 'ABC123' });
    expect(ended).not.toHaveBeenCalled();
    expect(socket.sent.filter(r => r.type === 'CREATE_ROOM').map(r => r.gameMode)).toEqual(['AltC4', 'TypeByte']);
});
it.each(['CREATE_ROOM_ERROR', 'REQUEST_ERROR'])('recovers from %s while creating', async type => {
    await setup(1); click('TypeByte'); const done = vi.fn(); document.addEventListener('codebox:loading-cancelled', done);
    socket.reply({ type, code: 'FAILED' }); expect(done).toHaveBeenCalledOnce();
});
it('can cancel after ROOM_CREATED before the loading minimum finishes', async () => {
    await setup(1); click('AltC4'); socket.reply(room('AltC4')); cancel('AltC4');
    expect(socket.sent.at(-1)).toEqual({ type: 'END_ROOM', roomCode: 'ABC123' });
});

it('ignores a benign folder AbortError without logging or retrying it', async () => {
    await setup(1); const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    media[1].play.mockRejectedValueOnce(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
    const button = document.querySelector('[data-mode="AltC4"]');
    const transition = new Event('transitionrun'); Object.defineProperty(transition, 'propertyName', { value: 'transform' });
    button.dispatchEvent(transition); await Promise.resolve(); await Promise.resolve();
    button.querySelector('img').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(errors).not.toHaveBeenCalled(); expect(media[1].play).toHaveBeenCalledOnce();
});
it('retries blocked audio on a child gesture once, suppressing its transition sound', async () => {
    await setup(1);
    media[1].play.mockRejectedValueOnce(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    const button = document.querySelector('[data-mode="AltC4"]');
    const transition = () => { const event = new Event('transitionrun'); Object.defineProperty(event, 'propertyName', { value: 'transform' }); button.dispatchEvent(event); };
    transition(); await Promise.resolve(); await Promise.resolve();
    button.querySelector('img').dispatchEvent(new Event('pointerdown', { bubbles: true })); transition();
    expect(media[1].play).toHaveBeenCalledTimes(2);
});
