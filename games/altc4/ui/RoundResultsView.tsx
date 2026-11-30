import { BombBoard } from './BombBoard';
import type { AssignedRole, LobbyState, RoundResults } from './lobbyProtocol';
import { formatCountdown, outcomeHeading, SharedHearts } from './RoundHud';

interface RoundResultsViewProps {
  role: AssignedRole;
  state: LobbyState;
  results?: RoundResults;
  busy: boolean;
  onReturnToLobby?: () => Promise<void>;
}

export function RoundResultsView({
  role,
  state,
  results,
  busy,
  onReturnToLobby,
}: RoundResultsViewProps) {
  const round = state.round;
  const outcome = results?.outcome ?? round?.outcome ?? 'detonated';
  const reason = results?.outcomeReason ?? round?.outcomeReason ?? 'time_expired';
  const panels = results?.panels ?? round?.panels ?? [];
  const chancesLeft = results?.chancesLeft ?? round?.chancesLeft ?? 0;
  const remainingMs = round?.remainingMs ?? 0;
  const solvedCount = panels.filter((p) => p.state === 'solved').length;
  const heading = outcomeHeading(outcome, reason);
  const isHost = role === 'host';

  return (
    <section
      className="altc4-results w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 space-y-5"
      data-testid="round-results-view"
      data-outcome={outcome}
      data-reason={reason}
    >
      <div className={`border-2 p-5 sm:p-6 shadow-[4px_4px_#18241f] ${heading.toneClass}`}>
        <span className="block font-mono text-xs uppercase tracking-widest mb-1">
          Round {results?.roundNo ?? round?.roundNo ?? 1} Results
        </span>
        <h1 className="m-0 text-2xl sm:text-3xl font-bold" data-testid="results-heading">
          {heading.title}
        </h1>
        <p className="m-0 mt-1.5 text-sm sm:text-base">{heading.subtitle}</p>
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_280px] gap-5 items-start">
          <div className="border-2 border-[#18241f] bg-[#fffaf0] p-4 shadow-[4px_4px_#18241f]">
            <div className="w-full max-w-[440px] mx-auto">
              <BombBoard panels={panels} remainingMs={remainingMs} interactive={false} />
            </div>
          </div>

          <aside className="border-2 border-[#18241f] bg-[#fffaf0] p-5 shadow-[4px_4px_#18241f] space-y-4">
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70]">Panels solved</span>
              <strong className="font-mono text-2xl" data-testid="results-solved-count">
                {solvedCount} / {panels.length}
              </strong>
            </div>
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70] mb-1">Lives remaining</span>
              <SharedHearts chancesLeft={chancesLeft} size="md" />
            </div>
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70]">Time remaining</span>
              <strong className="font-mono text-xl tabular-nums">{formatCountdown(remainingMs)}</strong>
            </div>

            <button
              type="button"
              data-testid="back-to-lobby-button"
              disabled={busy}
              onClick={() => void onReturnToLobby?.()}
              className="w-full min-h-[46px] px-4 py-2.5 border-2 border-[#18241f] bg-[#184b3a] hover:bg-[#205d48] disabled:opacity-60 text-[#fffaf0] font-mono text-sm font-bold uppercase shadow-[3px_3px_#18241f] cursor-pointer"
            >
              {busy ? 'Returning…' : 'Back to lobby'}
            </button>
          </aside>
        </div>
      ) : (
        <div className="border-2 border-[#18241f] bg-[#fffaf0] p-5 sm:p-6 shadow-[4px_4px_#18241f] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#d7cdb7]">
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70]">Panels solved</span>
              <strong className="font-mono text-2xl" data-testid="results-solved-count">
                {solvedCount} / {panels.length}
              </strong>
            </div>
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70] mb-1">Lives remaining</span>
              <SharedHearts chancesLeft={chancesLeft} size="md" />
            </div>
            <div>
              <span className="block font-mono text-xs uppercase text-[#6e7c70]">Time remaining</span>
              <strong className="font-mono text-xl tabular-nums">{formatCountdown(remainingMs)}</strong>
            </div>
          </div>

          {results?.explanations && results.explanations.length > 0 && (
            <div className="space-y-3">
              <h2 className="m-0 font-mono text-xs uppercase tracking-wider text-[#6e7c70]">
                Panel breakdown
              </h2>
              <div className="space-y-2.5">
                {results.explanations.map((item) => {
                  const summary = panels.find((p) => p.panelId === item.panelId);
                  const solved = summary?.state === 'solved';
                  return (
                    <div
                      key={item.panelId}
                      className="p-3 border border-[#d7cdb7] bg-[#faf2dc] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#184b3a]">
                          {item.manualId} · {item.title}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold uppercase px-2 py-0.5 border ${
                            solved
                              ? 'border-[#184b3a] bg-[#e9f2df] text-[#184b3a]'
                              : 'border-[#8a2326] bg-[#f8e8e3] text-[#682e2a]'
                          }`}
                        >
                          {solved ? 'Solved' : 'Unsolved'}
                        </span>
                      </div>
                      <p className="m-0 text-sm text-[#425c44]">{item.explanation}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p
            className="m-0 pt-3 border-t border-[#d7cdb7] font-mono text-sm text-[#425c44]"
            data-testid="waiting-for-host-return"
          >
            Waiting for the host to return to the lobby.
          </p>
        </div>
      )}
    </section>
  );
}
