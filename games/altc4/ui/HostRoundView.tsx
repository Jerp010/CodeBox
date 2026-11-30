import { BombBoard } from './BombBoard';
import type { LobbyState } from './lobbyProtocol';
import { formatCountdown, PauseBanner, SharedHearts } from './RoundHud';

interface HostRoundViewProps {
  state: LobbyState;
}

/**
 * Shared Host display during a live round.
 * Shows only the bomb artwork, server countdown, shared hearts beside the timer,
 * pause notice if paused, and outlines on server-confirmed solved panels.
 */
export function HostRoundView({ state }: HostRoundViewProps) {
  const round = state.round;
  if (!round) return null;

  return (
    <section
      className="altc4-host w-full max-w-5xl mx-auto px-3 sm:px-6 py-4"
      data-testid="host-round-view"
      aria-label="Shared bomb display"
    >
      <PauseBanner round={round} />

      <div className="border-2 border-[#18241f] bg-[#fffaf0] shadow-[4px_4px_#18241f] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 pb-4 mb-4 border-b-2 border-[#d7cdb7]">
          <output
            data-testid="host-timer"
            aria-label={`Time remaining ${formatCountdown(round.remainingMs)}`}
            className={`font-mono text-3xl sm:text-4xl font-bold tabular-nums tracking-tight px-3 py-1 border-2 border-[#18241f] bg-[#25332c] ${
              round.remainingMs <= 30_000 ? 'text-[#ffb39b]' : 'text-[#d9ef9e]'
            }`}
          >
            {formatCountdown(round.remainingMs)}
          </output>
          <SharedHearts chancesLeft={round.chancesLeft} size="lg" tone="dark" />
        </div>

        <div className="w-full max-w-[min(86vw,540px)] mx-auto">
          <BombBoard
            panels={round.panels}
            remainingMs={round.remainingMs}
            interactive={false}
          />
        </div>
      </div>
    </section>
  );
}
