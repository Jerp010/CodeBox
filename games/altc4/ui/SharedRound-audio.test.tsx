// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ audio: { update: vi.fn(), setMuted: vi.fn(), unlock: vi.fn(), startLoading: vi.fn(), buttonClicked: vi.fn(), finishLoading: vi.fn(), suspend: vi.fn(), exit: vi.fn() } }));
vi.mock('./roundAudio', () => ({ RoundAudio: class { constructor() { return mocks.audio; } } }));
vi.mock('./lobbyClient', () => ({ LobbyClient: class { subscribe() { return () => {}; } attachSharedSocket() {} forgetSharedRoom() {} stop() {} } }));
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render() {}, unmount() {} }) }));
import { mountSharedAltC4 } from './SharedRound';
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); });
it('removes actual audio callbacks on pagehide, and remounts without duplicate callbacks', () => {
  const socket = { url: 'ws://localhost:3000' } as WebSocket;
  mountSharedAltC4(socket, 'host');
  document.dispatchEvent(new Event('codebox:audio-suspend')); expect(mocks.audio.suspend).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event('pagehide')); const exits = mocks.audio.exit.mock.calls.length;
  document.dispatchEvent(new Event('codebox:audio-suspend')); document.dispatchEvent(new Event('codebox:room-ended'));
  expect(mocks.audio.suspend).toHaveBeenCalledOnce(); expect(mocks.audio.exit).toHaveBeenCalledTimes(exits);
  mountSharedAltC4(socket, 'host'); document.dispatchEvent(new Event('codebox:audio-suspend'));
  expect(mocks.audio.suspend).toHaveBeenCalledTimes(2); window.dispatchEvent(new Event('pagehide'));
});
