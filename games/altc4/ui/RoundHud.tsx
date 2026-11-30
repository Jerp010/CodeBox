import type { OutcomeReason, RoundOutcome, RoundPublicState } from './lobbyProtocol';

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function SharedHearts({
  chancesLeft,
  size = 'md',
  tone = 'dark',
}: {
  chancesLeft: number;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'dark' | 'light';
}) {
  const sizeClass = size === 'lg' ? 'w-7 h-7 sm:w-8 sm:h-8' : size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  const stroke = tone === 'light' ? '#fffaf0' : '#18241f';
  const filled = tone === 'light' ? '#e9783f' : '#ed7225';

  return (
    <span
      className="inline-flex items-center gap-1.5"
      role="img"
      aria-label={`${chancesLeft} of 3 shared lives remaining`}
      data-testid="shared-hearts"
      data-chances-left={chancesLeft}
    >
      {[0, 1, 2].map((index) => {
        const active = index < chancesLeft;
        return (
          <svg
            key={index}
            viewBox="-1 -1 18 18"
            aria-hidden="true"
            className={`${sizeClass} shrink-0 [shape-rendering:crispEdges]`}
          >
            <path
              d="M2 2H6V4H10V2H14V4H16V8H14V10H12V12H10V14H6V12H4V10H2V8H0V4H2Z"
              fill={active ? filled : 'none'}
              stroke={stroke}
              strokeWidth="1.4"
              strokeDasharray={active ? undefined : '2 1.5'}
            />
          </svg>
        );
      })}
    </span>
  );
}

export function PauseBanner({ round }: { round: RoundPublicState }) {
  if (!round.paused) return null;
  const hasDisconnect = round.disconnectedParticipantIds.length > 0;
  const recoveryText =
    round.recoveryRemainingMs !== null ? ` (${formatCountdown(round.recoveryRemainingMs)} grace remaining)` : '';

  return (
    <div
      role="status"
      data-testid="round-paused-banner"
      className="flex items-center gap-3 px-4 py-3 mb-4 border-2 border-[#18241f] bg-[#f8e8e3] text-[#682e2a] shadow-[3px_3px_#18241f]"
    >
      <span className="inline-grid place-items-center w-7 h-7 shrink-0 bg-[#c84d44] text-[#fffaf0] font-mono font-bold text-sm">
        Ⅱ
      </span>
      <div className="min-w-0">
        <strong className="block font-mono text-xs tracking-wider uppercase">ROUND PAUSED</strong>
        <p className="m-0 text-sm leading-snug">
          {hasDisconnect
            ? `A player disconnected. Timer is frozen while waiting for reconnect${recoveryText}.`
            : 'The round is paused by the host. Timer is frozen.'}
        </p>
      </div>
    </div>
  );
}

export function outcomeHeading(outcome: Exclude<RoundOutcome, null>, reason: Exclude<OutcomeReason, null>): {
  title: string;
  subtitle: string;
  toneClass: string;
} {
  if (outcome === 'defused') {
    return {
      title: 'Defused',
      subtitle: 'All panels were repaired before the timer ran out.',
      toneClass: 'border-[#184b3a] bg-[#e9f2df] text-[#184b3a]',
    };
  }
  if (outcome === 'abandoned' || reason === 'disconnect_timeout') {
    return {
      title: 'Round Abandoned: Player disconnected',
      subtitle: 'A disconnected player did not return before the recovery window expired.',
      toneClass: 'border-[#8a2326] bg-[#f8e8e3] text-[#682e2a]',
    };
  }
  if (reason === 'chances_exhausted') {
    return {
      title: 'Detonated: No lives remaining',
      subtitle: 'All three shared bomb lives were spent.',
      toneClass: 'border-[#8a2326] bg-[#f8e8e3] text-[#682e2a]',
    };
  }
  return {
    title: 'Detonated: Time expired',
    subtitle: 'The countdown reached 00:00 before all panels were repaired.',
    toneClass: 'border-[#8a2326] bg-[#f8e8e3] text-[#682e2a]',
  };
}
