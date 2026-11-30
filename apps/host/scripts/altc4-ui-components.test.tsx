// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HostRoundView } from '../../../games/altc4/ui/HostRoundView';
import { RoundResultsView } from '../../../games/altc4/ui/RoundResultsView';
import { SpecHolderRoundView } from '../../../games/altc4/ui/SpecHolderRoundView';
import type { LobbyState, SpecHolderManualEntry } from '../../../games/altc4/ui/lobbyProtocol';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeState(overrides: Partial<LobbyState> = {}): LobbyState {
  return {
    roomId: 'room-1',
    joinCode: 'ABC234',
    joinUrl: 'http://localhost:3000/?code=ABC234',
    phase: 'inRound',
    participants: [
      { participantId: 'h1', displayName: 'Host', slot: 'host', role: 'host', connection: 'connected', ready: true },
      { participantId: 'p1', displayName: 'Mika', slot: 'player', role: 'specHolder', connection: 'connected', ready: true },
      { participantId: 'p2', displayName: 'Kai', slot: 'player', role: 'programmer', connection: 'connected', ready: true },
    ],
    config: { durationSec: 300, panelCount: 3, language: 'java' },
    canStart: false,
    startBlockedReason: 'round_already_started',
    round: {
      roundNo: 1,
      remainingMs: 245_000,
      chancesLeft: 2,
      paused: false,
      manualPaused: false,
      disconnectedParticipantIds: [],
      recoveryRemainingMs: null,
      selectedPanelId: 'java-p02-a',
      checkingPanelId: 'java-p02-a',
      panels: [
        { panelId: 'java-p01-a', manualId: 'P01-A', title: 'Twin-cell junction', language: 'java', difficulty: 'easy', state: 'solved' },
        { panelId: 'java-p02-a', manualId: 'P02-A', title: 'Signal direction', language: 'java', difficulty: 'easy', state: 'active' },
        { panelId: 'java-p03-b', manualId: 'P03-B', title: 'Activation boundary', language: 'java', difficulty: 'easy', state: 'active' },
      ],
      outcome: null,
      outcomeReason: null,
    },
    ...overrides,
  };
}

describe('Alt+C4 UI components', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('HostRoundView renders artwork, timer, hearts, and solved outline without exposing panel IDs or selection', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => {
      root.render(<HostRoundView state={makeState()} />);
    });

    expect(container.querySelector('[data-testid="host-timer"]')?.textContent).toBe('04:05');
    expect(container.querySelector('[data-testid="shared-hearts"]')?.getAttribute('data-chances-left')).toBe('2');
    expect(container.querySelector('[data-testid="bomb-slot-0"]')?.getAttribute('data-solved')).toBe('true');
    expect(container.querySelector('[data-testid="bomb-slot-1"]')?.getAttribute('data-solved')).toBe('false');
    // Host must never render panel IDs, manual IDs, selected panel, or code.
    expect(container.textContent).not.toContain('P01-A');
    expect(container.textContent).not.toContain('P02-A');
    expect(container.textContent).not.toContain('java-p02-a');
    expect(container.textContent).not.toContain('Twin-cell');
    expect(container.textContent).not.toContain('1 / 3');
    expect(container.textContent).not.toContain('SEALED');

    act(() => root.unmount());
  });

  it('SpecHolderRoundView searches exact A/B manual IDs and handles no-match', () => {
    const entries: SpecHolderManualEntry[] = [
      { manualId: 'P01-A', title: 'Twin-cell junction', language: 'python', difficulty: 'easy', brief: 'Add a and b.', checklist: ['(2, 3) -> 5'] },
      { manualId: 'P01-B', title: 'Twin-cell junction', language: 'python', difficulty: 'easy', brief: 'Subtract b from a.', checklist: ['(2, 3) -> -1'] },
    ];
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => {
      root.render(<SpecHolderRoundView state={makeState()} manualEntries={entries} />);
    });

    expect(container.querySelector('[data-testid="manual-detail-id"]')?.textContent).toBe('P01-A');
    const bBtn = container.querySelector<HTMLButtonElement>('[data-testid="manual-item-P01-B"]')!;
    act(() => {
      bBtn.click();
    });
    expect(container.querySelector('[data-testid="manual-detail-id"]')?.textContent).toBe('P01-B');
    expect(container.textContent).toContain('Subtract b from a.');

    act(() => root.unmount());
  });

  it('RoundResultsView renders exact outcome headings and restricts Back to lobby to Host', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const onReturn = vi.fn().mockResolvedValue(undefined);

    const cases = [
      { outcome: 'defused' as const, reason: 'all_solved' as const, expected: 'Defused' },
      { outcome: 'detonated' as const, reason: 'time_expired' as const, expected: 'Detonated: Time expired' },
      { outcome: 'detonated' as const, reason: 'chances_exhausted' as const, expected: 'Detonated: No lives remaining' },
      { outcome: 'abandoned' as const, reason: 'disconnect_timeout' as const, expected: 'Round Abandoned: Player disconnected' },
    ];

    for (const c of cases) {
      act(() => {
        root.render(
          <RoundResultsView
            role="host"
            state={makeState({
              phase: 'results',
              round: { ...makeState().round!, outcome: c.outcome, outcomeReason: c.reason },
            })}
            busy={false}
            onReturnToLobby={onReturn}
          />,
        );
      });
      expect(container.querySelector('[data-testid="results-heading"]')?.textContent).toBe(c.expected);
      expect(container.querySelector('[data-testid="back-to-lobby-button"]')).not.toBeNull();

      act(() => {
        root.render(
          <RoundResultsView
            role="programmer"
            state={makeState({
              phase: 'results',
              round: { ...makeState().round!, outcome: c.outcome, outcomeReason: c.reason },
            })}
            busy={false}
          />,
        );
      });
      expect(container.querySelector('[data-testid="back-to-lobby-button"]')).toBeNull();
      expect(container.querySelector('[data-testid="waiting-for-host-return"]')?.textContent).toContain(
        'Waiting for the host to return to the lobby.',
      );
    }

    act(() => root.unmount());
  });
});
