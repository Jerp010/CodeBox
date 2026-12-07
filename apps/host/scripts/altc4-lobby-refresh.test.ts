// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { LobbyClient, LOBBY_SESSION_KEY } from '../../../games/altc4/ui/lobbyClient';

afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

it('restores a saved player identity over the shared socket when it opens', () => {
  sessionStorage.setItem(LOBBY_SESSION_KEY, JSON.stringify({ endpoint: 'http://localhost:3000', resumeToken: 'saved-credential', displayName: 'Alpha' }));
  const socket = Object.assign(new EventTarget(), { readyState: 0, send: vi.fn(), close: vi.fn() });
  vi.stubGlobal('WebSocket', { OPEN: 1, CLOSED: 3 });
  const client = new LobbyClient();
  client.attachSharedSocket(socket as unknown as WebSocket, 'http://localhost:3000', undefined, true);
  socket.readyState = 1;
  socket.dispatchEvent(new Event('open'));
  expect(socket.send).toHaveBeenCalledOnce();
  expect(JSON.parse(socket.send.mock.calls[0][0])).toMatchObject({ type: 'resume', roomId: '', payload: { resumeToken: 'saved-credential' } });
  client.stop();
});

it('forgets the saved identity only after the server confirms Leave room', async () => {
  sessionStorage.setItem(LOBBY_SESSION_KEY, JSON.stringify({ endpoint: 'http://localhost:3000', resumeToken: 'saved-credential' }));
  const socket = Object.assign(new EventTarget(), { readyState: 1, send: vi.fn(), close: vi.fn() });
  vi.stubGlobal('WebSocket', { OPEN: 1, CLOSED: 3 });
  const client = new LobbyClient();
  client.attachSharedSocket(socket as unknown as WebSocket, 'http://localhost:3000');
  const leaving = client.leaveRoom();
  expect(sessionStorage.getItem(LOBBY_SESSION_KEY)).not.toBeNull();
  const sent = JSON.parse(socket.send.mock.calls[0][0]);
  expect(sent.type).toBe('leave_room');
  socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ v: 1, id: sent.id, type: 'left_room', payload: { requestId: sent.id } }) }));
  await leaving;
  expect(sessionStorage.getItem(LOBBY_SESSION_KEY)).toBeNull();
  client.stop();
});

it('forgets a cancelled shared room without closing the transport or reconnecting to it', () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal('WebSocket', { OPEN: 1, CLOSED: 3 });
    const socket = Object.assign(new EventTarget(), { url: 'ws://localhost:3000', readyState: 1, send: vi.fn(), close: vi.fn() });
    const replacement = vi.fn(), snapshots: any[] = [];
    const client = new LobbyClient(); client.subscribe(view => snapshots.push(view));
    client.attachSharedSocket(socket as unknown as WebSocket, 'http://localhost:3000', replacement);
    socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ v: 1, type: 'created', roomId: 'retired', payload: {
      participantId: 'host', resumeToken: 'old-token', roleView: { role: 'host' },
      lobbyState: { roomId: 'retired', joinCode: 'ABC123', phase: 'lobby', participants: [] },
    } }) }));
    expect(snapshots.at(-1).state.roomId).toBe('retired');
    client.forgetSharedRoom();
    expect(socket.close).not.toHaveBeenCalled();
    socket.readyState = 3; socket.dispatchEvent(new Event('close')); vi.advanceTimersByTime(30000);
    expect(snapshots.at(-1).state).toBeNull(); expect(snapshots.at(-1).participantId).toBeNull();
    expect(sessionStorage.getItem(LOBBY_SESSION_KEY)).toBeNull(); expect(replacement).not.toHaveBeenCalled();
    expect(socket.send.mock.calls.filter(([raw]) => JSON.parse(raw).type === 'resume')).toHaveLength(0);
    client.stop();
  } finally { vi.useRealTimers(); }
});
