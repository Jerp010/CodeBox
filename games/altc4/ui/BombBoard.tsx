import bomb3Png from './assets/3panels.png';
import bomb4Png from './assets/4panels.png';
import bomb5Png from './assets/5panels.png';
import type { RoundPanelSummary } from './lobbyProtocol';
import { formatCountdown } from './RoundHud';

export type PanelSlotRect = readonly [leftPct: number, topPct: number, widthPct: number, heightPct: number];

export const BOMB_ASSETS: Record<3 | 4 | 5, string> = {
  3: bomb3Png,
  4: bomb4Png,
  5: bomb5Png,
};

export const PANEL_GEO: Record<3 | 4 | 5, readonly PanelSlotRect[]> = {
  3: [
    [6, 33, 24, 33],
    [38, 33, 24, 33],
    [70, 33, 24, 33],
  ],
  4: [
    [5, 19, 27, 31],
    [37, 19, 26, 31],
    [68, 19, 27, 31],
    [37, 51, 26, 31],
  ],
  5: [
    [5, 19, 27, 31],
    [37, 19, 26, 31],
    [68, 19, 27, 31],
    [5, 51, 27, 31],
    [68, 51, 27, 31],
  ],
};

export const TIMER_POSITIONS: Record<3 | 4 | 5, PanelSlotRect> = {
  3: [60, 68, 20, 10],
  4: [69, 61, 25, 14],
  5: [38, 59, 24, 14],
};

export function normalizePanelCount(count: number): 3 | 4 | 5 {
  if (count === 4) return 4;
  if (count === 5) return 5;
  return 3;
}

interface BombBoardProps {
  panels: readonly RoundPanelSummary[];
  remainingMs: number;
  interactive: boolean;
  onSelectPanel?: (panelId: string) => void;
  className?: string;
}

/**
 * Shared aspect-ratio-preserving bomb chassis for Host, Programmer Workshop, and Results.
 * In non-interactive mode (Host/Results), panel IDs, active selection, and private state are never rendered.
 */
export function BombBoard({ panels, remainingMs, interactive, onSelectPanel, className = '' }: BombBoardProps) {
  const count = normalizePanelCount(panels.length);
  const slots = PANEL_GEO[count];
  const timerRect = TIMER_POSITIONS[count];
  const urgent = remainingMs > 0 && remainingMs <= 30_000;

  return (
    <div
      className={`relative w-full aspect-square [container-type:inline-size] select-none ${className}`}
      aria-label={`${count}-panel bomb`}
      data-testid="bomb-board"
      data-panel-count={count}
    >
      <img
        src={BOMB_ASSETS[count]}
        alt={`${count}-panel bomb chassis`}
        className="absolute inset-0 w-full h-full object-contain [image-rendering:pixelated] pointer-events-none"
      />

      {slots.map((rect, index) => {
        const panel = panels[index];
        const isSolved = panel?.state === 'solved';
        const style = {
          left: `${rect[0]}%`,
          top: `${rect[1]}%`,
          width: `${rect[2]}%`,
          height: `${rect[3]}%`,
        };

        const solvedClasses = isSolved
          ? 'border-[4px] border-[#53dc74] ring-2 ring-[#143823] bg-[#184b3a]/35'
          : 'border-2 border-dashed border-[#f5edcf]/80';

        if (!interactive || !panel) {
          return (
            <div
              key={panel ? `host-slot-${index}` : `empty-slot-${index}`}
              style={style}
              data-testid={`bomb-slot-${index}`}
              data-solved={isSolved ? 'true' : 'false'}
              className={`absolute flex items-center justify-center transition-colors ${solvedClasses}`}
            >
              {isSolved && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-1 bg-[#143823] text-[#d9ef9e] border-2 border-[#53dc74] font-mono text-[11px] font-bold tracking-wider uppercase shadow-sm"
                  aria-label="Panel solved"
                >
                  <span aria-hidden="true">✓</span>
                  <span className="hidden sm:inline">SEALED</span>
                </span>
              )}
            </div>
          );
        }

        return (
          <button
            key={panel.panelId}
            type="button"
            style={style}
            data-testid={`workshop-panel-${panel.manualId}`}
            data-solved={isSolved ? 'true' : 'false'}
            onClick={() => onSelectPanel?.(panel.panelId)}
            aria-label={`${panel.manualId} ${panel.title}${isSolved ? ', solved (click to review)' : ', open editor'}`}
            className={`group absolute flex flex-col items-center justify-center gap-1 p-1.5 cursor-pointer touch-manipulation transition-transform focus-visible:outline-4 focus-visible:outline-[#e9783f] focus-visible:outline-offset-2 ${
              isSolved
                ? 'border-[4px] border-[#53dc74] ring-2 ring-[#143823] bg-[#184b3a]/45 hover:bg-[#184b3a]/55'
                : 'border-2 border-[#f5edcf] bg-[#18241f]/25 hover:bg-[#e9783f]/30 hover:border-[#fffaf0]'
            }`}
          >
            <span className="px-2 py-1 bg-[#18241f] text-[#fffaf0] border border-[#f5edcf] font-mono text-[clamp(11px,3cqw,16px)] font-bold leading-none">
              {panel.manualId}
            </span>
            {isSolved ? (
              <span className="px-1.5 py-0.5 bg-[#143823] text-[#b9e45e] border border-[#53dc74] font-mono text-[clamp(9px,2.2cqw,11px)] font-bold uppercase">
                ✓ Solved
              </span>
            ) : (
              <span className="px-1.5 py-0.5 bg-[#fffaf0]/95 text-[#18241f] border border-[#18241f] font-mono text-[clamp(9px,2.2cqw,11px)] font-semibold uppercase group-hover:bg-[#f3792e] group-hover:text-[#18241f]">
                Open
              </span>
            )}
          </button>
        );
      })}

      <output
        style={{
          left: `${timerRect[0]}%`,
          top: `${timerRect[1]}%`,
          width: `${timerRect[2]}%`,
          height: `${timerRect[3]}%`,
        }}
        aria-label={`Time remaining ${formatCountdown(remainingMs)}`}
        data-testid="bomb-lcd-timer"
        className={`absolute flex items-center justify-center pointer-events-none font-mono font-bold tabular-nums leading-none tracking-tight ${
          count === 3 ? 'text-[clamp(13px,4.8cqw,28px)]' : 'text-[clamp(14px,5.5cqw,32px)]'
        } ${urgent ? 'text-[#8a1e18]' : 'text-[#142810]'}`}
      >
        {formatCountdown(remainingMs)}
      </output>
    </div>
  );
}
