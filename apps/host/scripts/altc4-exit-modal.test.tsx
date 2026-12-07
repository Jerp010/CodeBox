// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../../shared/player-qr.js', () => ({ mountPlayerQr: () => () => {} }));
let listeners: any[];
const emit = (name: string, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));
const room = { gameMode: 'AltC4', roomCode: 'ABC123', maxPlayers: 2 };
beforeEach(async () => {
    vi.useFakeTimers(); vi.resetModules();
    document.body.innerHTML = readFileSync('apps/host/index.html', 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/)![1];
    listeners = [];
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((...args: any[]) => { listeners.push(args); add(...args); });
    await import('./altc4-lobby.js'); emit('codebox:room-created', room);
});
afterEach(() => { for (const args of listeners || []) document.removeEventListener(args[0], args[1], args[2]); vi.restoreAllMocks(); vi.useRealTimers(); delete (window as any).codeboxRoom; });
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
it.each(['round', 'results'])('opens the shared modal from the %s button, once', phase => {
    document.querySelector<HTMLElement>('#lobby-altc4')!.hidden = true;
    const ended = vi.fn(); document.addEventListener('codebox:end-room-request', ended);
    emit('codebox:altc4-exit-modal-request', { roomCode: room.roomCode, phase }); emit('codebox:altc4-exit-modal-request', { roomCode: room.roomCode });
    expect(document.querySelectorAll('#tb-exit-modal')).toHaveLength(1);
    document.querySelector<HTMLButtonElement>('#tb-exit-resume-btn')!.click(); expect(ended).not.toHaveBeenCalled();
});
it('Escape opens and closes during gameplay without a native confirmation or end request', () => {
    document.querySelector<HTMLElement>('#lobby-altc4')!.hidden = true;
    const confirm = vi.spyOn(window, 'confirm'), ended = vi.fn(); document.addEventListener('codebox:end-room-request', ended);
    escape(); expect(document.querySelector('#tb-exit-modal')).not.toBeNull(); escape();
    expect(document.querySelector('#tb-exit-modal')).toBeNull(); expect(confirm).not.toHaveBeenCalled(); expect(ended).not.toHaveBeenCalled();
});
it('confirms once, handles an end error, and allows another usable exit attempt', () => {
    const ended = vi.fn(); document.addEventListener('codebox:end-room-request', ended);
    emit('codebox:altc4-exit-modal-request', { roomCode: room.roomCode }); document.querySelector<HTMLButtonElement>('#tb-exit-confirm-btn')!.click();
    escape(); expect(document.querySelector('#tb-exit-modal')).toBeNull(); expect(ended).toHaveBeenCalledOnce();
    emit('codebox:room-end-error', { roomCode: room.roomCode, code: 'SERVER_UNAVAILABLE' });
    expect(document.querySelector('#altc4-host-status')!.textContent).toMatch(/unable|connection|could not/i);
    escape(); expect(document.querySelector('#tb-exit-modal')).not.toBeNull();
});
it('restores focus to the invoking button on Resume', () => {
    const button = document.querySelector<HTMLButtonElement>('#altc4-return-menu')!; button.focus(); button.click();
    document.querySelector<HTMLButtonElement>('#tb-exit-resume-btn')!.click(); expect(document.activeElement).toBe(button);
});
it('uses Escape to cancel loading and never displays the modal', () => {
    const cancel = vi.fn(); document.addEventListener('codebox:loading-cancel-request', cancel);
    emit('codebox:altc4-loading'); escape(); expect(cancel).toHaveBeenCalledOnce(); expect(document.querySelector('#tb-exit-modal')).toBeNull();
});
it('leaves an open settings dialog in charge of Escape', () => {
    document.querySelector<HTMLDialogElement>('#altc4-settings-dialog')!.setAttribute('open', ''); escape(); expect(document.querySelector('#tb-exit-modal')).toBeNull();
});
