// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ sequence: vi.fn(() => ({ cancel: vi.fn(), promise: Promise.resolve(false) })), mount: vi.fn(), players: vi.fn(), qr: vi.fn(() => vi.fn()), audio: { stopAll: vi.fn(), playLoop: vi.fn(), stop: vi.fn() } }));
vi.mock('../../../games/typebyte/host/lobby.js', () => ({ mountLobby: mocks.mount, renderPlayers: mocks.players, playStartingSequence: mocks.sequence }));
vi.mock('../../../games/typebyte/host/host-screen.js', () => ({ mountHostScreen: vi.fn(), fadeInHostScreen: vi.fn(), clearHostTimers: vi.fn(), setBossHealth: vi.fn(), setTimer: vi.fn(), setCooldown: vi.fn(), showPhaseBanner: vi.fn(), setPlayerDefeated: vi.fn(), setPlayerDisconnected: vi.fn(), showResults: vi.fn(), setExitModalOpen: vi.fn(), triggerPlayerAttack: vi.fn(), triggerBossAttack: vi.fn() }));
vi.mock('../../../games/typebyte/shared/audio.js', () => ({ createTypeByteAudio: () => mocks.audio }));
vi.mock('./exit-modal.js', () => ({ setExitModalOpen: vi.fn() }));
vi.mock('../../../shared/player-qr.js', () => ({ mountPlayerQr: mocks.qr }));
let listeners;
const emit = (name, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));
const room = { gameMode: 'TypeByte', roomCode: 'ABC123', maxPlayers: 8, playerUrl: 'https://join.example' };
beforeEach(async () => {
    vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers();
    document.body.innerHTML = '<div id="main-menu"></div><div id="lobby-typbyt" hidden></div><div id="host-screen-typbyt" hidden></div>';
    window.codeboxRoom = null; listeners = [];
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((...args) => { listeners.push(args); add(...args); });
    await import('./typebyte-lobby.js');
});
afterEach(() => { for (const args of listeners) document.removeEventListener(...args); vi.restoreAllMocks(); vi.useRealTimers(); });
it('waits for the minimum duration before mounting the lobby, QR, and audio', () => {
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    expect(mocks.mount).not.toHaveBeenCalled(); expect(mocks.qr).not.toHaveBeenCalled(); expect(mocks.audio.playLoop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2199); expect(mocks.mount).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(mocks.mount).toHaveBeenCalledOnce();
    expect(mocks.qr).toHaveBeenCalledWith(expect.anything(), room.playerUrl, room.roomCode, 'typebyte');
    expect(mocks.audio.playLoop).toHaveBeenCalledWith('lobbyLoop', .55);
});
it('buffers join, language, and leave snapshots during loading', () => {
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    emit('codebox:player-joined', { players: [{ playerId: 'p1' }], maxPlayers: 8 });
    emit('typebyte:player-language-updated', { players: [{ playerId: 'p1', language: 'java' }], maxPlayers: 8 });
    expect(mocks.players).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2200);
    expect(mocks.players).toHaveBeenLastCalledWith(expect.anything(), [{ playerId: 'p1', language: 'java' }], 8);
    expect(window.codeboxRoom.players[0].language).toBe('java');
});
it.each(['codebox:loading-cancelled', 'codebox:room-ended'])('never mounts after %s', name => {
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    emit(name, { gameMode: 'TypeByte', roomCode: room.roomCode }); vi.advanceTimersByTime(5000);
    expect(mocks.mount).not.toHaveBeenCalled(); expect(mocks.qr).not.toHaveBeenCalled();
});
it('mounts immediately without a loading sequence', () => { emit('codebox:room-created', room); expect(mocks.mount).toHaveBeenCalledOnce(); });
it('Escape during loading requests cancellation without opening a modal', () => {
    const cancel = vi.fn(); document.addEventListener('codebox:loading-cancel-request', cancel);
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); expect(cancel).toHaveBeenCalledOnce();
});

it('buffers a start payload received before lobby mounting and applies it once', () => {
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    emit('codebox:game-started', { roomCode: room.roomCode, gameMode: 'TypeByte', phase: 'INTRO' });
    expect(mocks.sequence).not.toHaveBeenCalled(); vi.advanceTimersByTime(2200);
    expect(mocks.sequence).toHaveBeenCalledOnce();
});
it('drops a buffered start when loading is cancelled', () => {
    emit('codebox:typebyte-loading'); emit('codebox:room-created', room);
    emit('codebox:game-started', { roomCode: room.roomCode, phase: 'INTRO' });
    emit('codebox:loading-cancelled', { gameMode: 'TypeByte' }); vi.advanceTimersByTime(2200);
    expect(mocks.sequence).not.toHaveBeenCalled();
});
