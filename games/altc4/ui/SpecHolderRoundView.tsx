import { useEffect, useMemo, useState } from 'react';
import type { LobbyState, SpecHolderManualEntry } from './lobbyProtocol';
import { formatCountdown, PauseBanner, SharedHearts } from './RoundHud';

interface SpecHolderRoundViewProps {
  state: LobbyState;
  manualEntries?: readonly SpecHolderManualEntry[];
}

export function SpecHolderRoundView({ state, manualEntries }: SpecHolderRoundViewProps) {
  const round = state.round;
  const [query, setQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'easy' | 'moderate'>('all');
  const [selectedManualId, setSelectedManualId] = useState<string>('');
  const [checkedItemsByEntry, setCheckedItemsByEntry] = useState<Record<string, Record<number, boolean>>>({});

  const entries = manualEntries ?? [];

  const filteredEntries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (difficultyFilter !== 'all' && entry.difficulty !== difficultyFilter) return false;
      if (!normalized) return true;
      return (
        entry.manualId.toLowerCase().includes(normalized) ||
        entry.title.toLowerCase().includes(normalized) ||
        entry.brief.toLowerCase().includes(normalized)
      );
    });
  }, [entries, query, difficultyFilter]);

  useEffect(() => {
    if (!entries.length) {
      setSelectedManualId('');
      return;
    }
    if (!selectedManualId || !entries.some((entry) => entry.manualId === selectedManualId)) {
      setSelectedManualId(entries[0].manualId);
    }
  }, [entries, selectedManualId]);

  if (!round) return null;

  const selectedEntry = entries.find((entry) => entry.manualId === selectedManualId) ?? null;

  const toggleChecklistItem = (manualId: string, idx: number) => {
    setCheckedItemsByEntry((prev) => ({
      ...prev,
      [manualId]: {
        ...(prev[manualId] ?? {}),
        [idx]: !prev[manualId]?.[idx],
      },
    }));
  };

  return (
    <section
      className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-4"
      data-testid="spec-holder-round-view"
    >
      <PauseBanner round={round} />

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 mb-4 border-2 border-[#18241f] bg-[#fffaf0] shadow-[3px_3px_#18241f]">
        <div>
          <h1 className="m-0 text-base sm:text-lg font-bold">Field Manual · {state.config.language.toUpperCase()}</h1>
          <p className="m-0 text-xs sm:text-sm text-[#6e7c70]">
            Ask your Programmer for the panel ID (e.g. P01-A) and read the specification aloud.
          </p>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <output
            data-testid="spec-holder-timer"
            className="font-mono text-xl sm:text-2xl font-bold tabular-nums px-2.5 py-1 border border-[#18241f] bg-[#f2ead7]"
          >
            {formatCountdown(round.remainingMs)}
          </output>
          <SharedHearts chancesLeft={round.chancesLeft} size="md" />
        </div>
      </div>

      {!entries.length ? (
        <div
          className="border-2 border-[#18241f] bg-[#fffaf0] p-6 text-center shadow-[4px_4px_#18241f]"
          data-testid="manual-loading"
        >
          <p className="m-0 text-sm font-mono text-[#6e7c70]">Loading specification manual…</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4 items-start">
          <aside className="border-2 border-[#18241f] bg-[#faf2dc] p-3 sm:p-4 shadow-[4px_4px_#18241f] flex flex-col gap-3">
            <label className="block">
              <span className="block font-mono text-xs font-bold uppercase text-[#18241f] mb-1">
                Search manual ID or title
              </span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. P01-A, P12-B, boundary"
                data-testid="manual-search-input"
                className="w-full min-h-[42px] px-3 py-2 border-2 border-[#18241f] bg-[#fffaf0] text-[#18241f] font-mono text-sm"
              />
            </label>

            <div className="flex gap-1.5" role="group" aria-label="Filter by difficulty">
              {(['all', 'easy', 'moderate'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficultyFilter(level)}
                  className={`flex-1 py-1.5 px-2 border border-[#18241f] font-mono text-xs uppercase cursor-pointer ${
                    difficultyFilter === level
                      ? 'bg-[#184b3a] text-[#fffaf0] font-bold'
                      : 'bg-[#fffaf0] text-[#18241f]'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>

            <div className="font-mono text-xs text-[#6e7c70]" data-testid="manual-match-count">
              Showing {filteredEntries.length} of {entries.length} sheets
            </div>

            <div
              className="max-h-[320px] lg:max-h-[520px] overflow-y-auto space-y-1.5 pr-1"
              data-testid="manual-entry-list"
            >
              {filteredEntries.length === 0 ? (
                <div
                  className="p-4 border border-[#d7cdb7] bg-[#fffaf0] text-center space-y-2"
                  data-testid="manual-no-match"
                >
                  <p className="m-0 text-sm text-[#6e7c70]">No spec sheets match “{query.trim()}”.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setDifficultyFilter('all');
                    }}
                    className="px-3 py-1.5 border border-[#18241f] bg-[#f2ead7] font-mono text-xs font-bold uppercase cursor-pointer"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const active = entry.manualId === selectedEntry?.manualId;
                  return (
                    <button
                      key={entry.manualId}
                      type="button"
                      data-testid={`manual-item-${entry.manualId}`}
                      onClick={() => setSelectedManualId(entry.manualId)}
                      aria-pressed={active}
                      className={`w-full text-left px-3 py-2.5 border-2 border-[#18241f] cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#d0e7b6] font-bold'
                          : 'bg-[#fffaf0] hover:bg-[#f2ead7]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#184b3a]">{entry.manualId}</span>
                        <span className="font-mono text-[11px] uppercase px-1.5 py-0.5 bg-[#f2ead7] border border-[#d7cdb7] text-[#425c44]">
                          {entry.difficulty}
                        </span>
                      </div>
                      <div className="text-sm text-[#18241f] truncate mt-0.5">{entry.title}</div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <article
            className="border-2 border-[#18241f] bg-[#fffaf0] p-4 sm:p-6 shadow-[4px_4px_#18241f] min-w-0"
            data-testid="manual-detail-card"
          >
            {selectedEntry ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-[#d7cdb7]">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="px-2.5 py-1 bg-[#184b3a] text-[#fffaf0] border-2 border-[#18241f] font-mono text-sm font-bold"
                        data-testid="manual-detail-id"
                      >
                        {selectedEntry.manualId}
                      </span>
                      <span className="px-2 py-1 bg-[#e4efd9] text-[#184b3a] font-mono text-xs uppercase">
                        {selectedEntry.language}
                      </span>
                      <span className="px-2 py-1 bg-[#f2ead7] border border-[#d7cdb7] text-[#425c44] font-mono text-xs uppercase">
                        {selectedEntry.difficulty}
                      </span>
                    </div>
                    <h2 className="m-0 mt-2 text-xl sm:text-2xl font-bold break-words">
                      {selectedEntry.title}
                    </h2>
                  </div>
                </div>

                <div>
                  <h3 className="m-0 mb-1.5 font-mono text-xs uppercase tracking-wider text-[#6e7c70]">
                    Expected behavior
                  </h3>
                  <p className="m-0 text-base leading-relaxed font-medium text-[#18241f] break-words">
                    {selectedEntry.brief}
                  </p>
                </div>

                {selectedEntry.checklist.length > 0 && (
                  <div className="p-4 bg-[#f5f0e2] border border-[#d7cdb7] space-y-3">
                    <h3 className="m-0 font-mono text-xs uppercase tracking-wider text-[#6e7c70]">
                      Examples, constraints &amp; checklist
                    </h3>
                    <div className="space-y-2.5">
                      {selectedEntry.checklist.map((item, idx) => (
                        <label
                          key={`${selectedEntry.manualId}-${idx}`}
                          className="flex items-start gap-2.5 text-sm leading-relaxed text-[#18241f] cursor-pointer break-words"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(checkedItemsByEntry[selectedEntry.manualId]?.[idx])}
                            onChange={() => toggleChecklistItem(selectedEntry.manualId, idx)}
                            className="mt-1 shrink-0 accent-[#184b3a]"
                          />
                          <span>{item}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <p className="m-0 pt-3 border-t border-[#e3dac6] text-sm text-[#6e7c70]">
                  Explain the rule and examples aloud without seeing the Programmer&apos;s code.
                </p>
              </div>
            ) : (
              <p className="m-0 text-sm text-[#6e7c70]">Select an entry from the manual index.</p>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
