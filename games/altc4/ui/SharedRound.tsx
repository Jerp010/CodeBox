import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorNotice } from './LobbyScreens';
import { LobbyClient } from './lobbyClient';
import type { LobbyView, ProgrammerPanelView } from './lobbyProtocol';
import { HostRoundView } from './HostRoundView';
import { ProgrammerRoundView } from './ProgrammerRoundView';
import { SpecHolderRoundView } from './SpecHolderRoundView';
import { RoundResultsView } from './RoundResultsView';
import { RoundAudio } from './roundAudio';
import { audioSources } from './audioSources';
import { AudioControls } from './AudioControls';
import './mockup.css';
import './gameplay.css';

const emptyView: LobbyView = { state: null, roleView: null, participantId: null, status: 'idle', error: null, resumed: false, lastCheckResult: null };

function SharedRound({ client, audio }: { client: LobbyClient; audio: RoundAudio }) {
  const [view, setView] = useState(emptyView);
  const [busy, setBusy] = useState(false);
  useEffect(() => client.subscribe(setView), [client]);
  const { state, roleView } = view;
  if (!state || state.phase === 'lobby') return null;
  return <main onClickCapture={event => {
    const button = (event.target as Element).closest('button');
    if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true') audio.buttonClicked();
  }} className={`altc4-shell altc4-lobby-shell altc4-gameplay ${roleView?.role === 'specHolder' && state.phase !== 'results' ? 'altc4-manual-shell' : ''}`}>
    <header className="altc4-topbar"><span className="altc4-brand"><span className="altc4-brand-mark">C4</span><span>CODEBOX <small>ALT+C4 / {roleView?.role === 'host' ? 'HOST STATION' : 'PLAYER STATION'}</small></span></span><div className="altc4-toolbar"><AudioControls audio={audio} host={roleView?.role === 'host'} /><span role="status" className="altc4-game-connection">{view.status === 'connected' ? '' : view.status}</span>{roleView?.role === 'host' && <button
      type="button"
      className="altc4-button altc4-return-menu"
      data-testid="host-return-main-menu"
      disabled={view.status !== 'connected'}
      title="End this room and return to the main menu"
      onClick={() => {
        const request = new CustomEvent('codebox:altc4-exit-modal-request', {
          detail: { roomCode: state.joinCode },
          cancelable: true,
        });
        const handledByModal = !document.dispatchEvent(request);
        if (!handledByModal && window.confirm('End this session and return to the main menu? All connected players will be disconnected.')) {
          document.dispatchEvent(new CustomEvent('codebox:end-room-request', { detail: { roomCode: state.joinCode } }));
        }
      }}
    >Return to main menu</button>}</div></header>
    <ErrorNotice error={view.error} />
    {state.phase === 'results'
      ? <RoundResultsView role={roleView?.role || 'host'} state={state} results={roleView?.results} busy={busy}
          onReturnToLobby={roleView?.role === 'host' ? async () => {
            setBusy(true);
            try { await client.returnToLobby(); } catch { /* Client publishes the server error. */ }
            finally { setBusy(false); }
          } : undefined} />
      : roleView?.role === 'host' ? <HostRoundView state={state} />
      : roleView?.role === 'programmer' ? <ProgrammerRoundView
          state={state} panels={roleView.panels as ProgrammerPanelView[]}
          connectionStatus={view.status} resumed={view.resumed} lastCheckResult={view.lastCheckResult} actionError={view.error}
          onSelectPanel={id => client.selectPanel(id)}
          onSubmitCheck={(id, edits, checkId) => client.submitCheck(id, edits, checkId)}
          onReconcileCheck={(roundNo, id, checkId) => client.getCheckStatus(roundNo, id, checkId)}
          createCheckId={() => client.createCheckId()} />
      : <SpecHolderRoundView state={state} manualEntries={roleView?.manualEntries} />}
  </main>;
}

// Keep dev's lobby DOM and shared socket. Only live gameplay belongs to React here.
export function mountSharedAltC4(socket: WebSocket, station: 'host' | 'player', onReplacement?: (socket: WebSocket) => void) {
  const client = new LobbyClient();
  const audio = new RoundAudio(audioSources);
  try { audio.setMuted(localStorage.getItem('altc4.audio.muted') === 'true'); } catch { /* Storage is optional. */ }
  client.subscribe(view => audio.update(view));
  const unlockAudio = () => audio.unlock();
  const startLoadingAudio = () => {
    audio.startLoading();
    audio.buttonClicked();
  };
  const finishLoadingAudio = () => audio.finishLoading();
  const cancelLoadingAudio = () => audio.stop();
  const suspendAudio = () => audio.suspend();
  document.addEventListener('pointerdown', unlockAudio);
  document.addEventListener('keydown', unlockAudio);
  document.addEventListener('codebox:altc4-loading', startLoadingAudio);
  document.addEventListener('codebox:altc4-loading-complete', finishLoadingAudio);
  document.addEventListener('codebox:altc4-loading-cancelled', cancelLoadingAudio);
  // Audio lifecycle: suspend is non-terminal, exit is terminal
  document.addEventListener('codebox:audio-suspend', suspendAudio);
  const endpoint = new URL(socket.url);
  endpoint.protocol = endpoint.protocol === 'wss:' ? 'https:' : 'http:';
  client.attachSharedSocket(socket, endpoint.origin, onReplacement, station === 'player');
  const container = document.createElement('div');
  container.id = 'altc4-shared-round';
  if (station === 'host') container.className = 'altc4-host-overlay';
  container.hidden = true;
  document.body.append(container);
  const onRoomEnded = () => {
    audio.exit();
    container.hidden = true;
  };
  document.addEventListener('codebox:room-ended', onRoomEnded);
  window.addEventListener('pagehide', () => {
    audio.exit();
    document.removeEventListener('pointerdown', unlockAudio);
    document.removeEventListener('keydown', unlockAudio);
    document.removeEventListener('codebox:altc4-loading', startLoadingAudio);
    document.removeEventListener('codebox:altc4-loading-complete', finishLoadingAudio);
    document.removeEventListener('codebox:altc4-loading-cancelled', cancelLoadingAudio);
    document.removeEventListener('codebox:audio-suspend', suspendAudio);
    document.removeEventListener('codebox:room-ended', onRoomEnded);
  });
  const root = createRoot(container);
  root.render(<SharedRound client={client} audio={audio} />);
  let current = emptyView;
  const readyButton = document.querySelector<HTMLButtonElement>('#altc4-player-ready');
  const startButton = document.querySelector<HTMLButtonElement>('#altc4-start');
  const leaveButton = document.querySelector<HTMLButtonElement>('#altc4-player-leave');
  let leaving = false;
  leaveButton?.addEventListener('click', () => {
    if (leaving) return;
    leaving = true;
    leaveButton.disabled = true;
    void client.leaveRoom().then(() => window.location.reload()).catch(() => {
      leaving = false;
      leaveButton.disabled = current.status !== 'connected';
    });
  });
  const status = document.querySelector<HTMLElement>(station === 'host' ? '#altc4-host-status' : '#altc4-player-status');
  const text = (selector: string, value: string) => {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  };
  const run = (action: () => Promise<void>) => { void action().catch(() => undefined); };
  readyButton?.addEventListener('click', () => run(() => client.setReady(!current.state?.participants.find(p => p.participantId === current.participantId)?.ready)));
  startButton?.addEventListener('click', () => run(() => client.startRound()));
  document.addEventListener('codebox:apply-altc4-settings', event => {
    const { roomCode, settings } = (event as CustomEvent).detail;
    if (station !== 'host' || roomCode !== current.state?.joinCode) return;
    void client.setConfig({ durationSec: settings.durationMinutes * 60, panelCount: settings.panels, language: settings.language })
      .then(() => document.dispatchEvent(new CustomEvent('codebox:altc4-settings-shared', { detail: { roomCode } })))
      .catch(error => document.dispatchEvent(new CustomEvent('codebox:altc4-settings-error', { detail: { roomCode, code: error.code } })));
  });
  document.querySelector('#altc4-configure')?.addEventListener('click', () => {
    document.querySelector<HTMLDialogElement>('#altc4-settings-dialog')?.showModal();
  });
  client.subscribe(view => {
    current = view;
    const state = view.state;
    if (!state) return;
    const lobby = state.phase === 'lobby';
    const connected = view.status === 'connected';
    container.hidden = lobby;
    const sharedLobby = document.querySelector<HTMLElement>(station === 'host' ? '#lobby-altc4' : '#browser-lobby');
    if (sharedLobby) sharedLobby.hidden = !lobby;
    if (station === 'player') {
      const join = document.querySelector<HTMLElement>('.page-wrapper');
      if (join) { join.hidden = true; join.style.display = 'none'; }
      const screen = document.querySelector<HTMLElement>('#browser-lobby-altc4');
      if (screen) screen.hidden = false;
    }
    const players = state.participants.filter(p => p.slot === 'player');
    const me = players.find(p => p.participantId === view.participantId);
    text('#altc4-player-room', `Room ${state.joinCode}`);
    text('#altc4-assigned-role', me?.role === 'programmer' ? 'Programmer' : 'Spec Holder');
    text('#altc4-player-config', `${state.config.language.toUpperCase()} · ${state.config.panelCount} panels · ${state.config.durationSec / 60} minutes`);
    if (readyButton) {
      readyButton.textContent = me?.ready ? 'Unready' : 'Ready';
      readyButton.disabled = !lobby || !connected;
    }
    if (leaveButton) leaveButton.disabled = leaving || !lobby || !connected;
    if (startButton) startButton.disabled = !lobby || !connected || !state.canStart;
    if (status) status.textContent = view.error?.message || (!connected ? 'Connection lost.' : `${players.filter(p => p.ready).length}/2 Ready. ${state.canStart ? 'The desktop Host can start.' : 'Waiting for both players to be Ready.'}`);
    if (!lobby) document.querySelector<HTMLDialogElement>('#altc4-settings-dialog')?.close();
  });
}
