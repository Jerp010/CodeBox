import { Fragment, useEffect, useRef, useState } from 'react';
import { BombBoard, BOMB_ASSETS, normalizePanelCount, PANEL_GEO } from './BombBoard';
import type {
  CheckResult,
  CheckStatusReply,
  LobbyError,
  LobbyState,
  ProgrammerPanelView,
  RoundPanelSummary,
} from './lobbyProtocol';
import { formatCountdown, PauseBanner, SharedHearts } from './RoundHud';

interface ProgrammerRoundViewProps {
  state: LobbyState;
  panels: readonly ProgrammerPanelView[];
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  resumed: boolean;
  lastCheckResult: CheckResult | null;
  actionError: LobbyError | null;
  onSelectPanel: (panelId: string | null) => Promise<void>;
  onSubmitCheck: (panelId: string, edits: Record<string, string>, checkId: string) => Promise<void>;
  onReconcileCheck: (checkRoundNo: number, panelId: string, checkId: string) => Promise<CheckStatusReply>;
  createCheckId: () => string;
}

type PendingCheck = {
  roundNo: number;
  panelId: string;
  checkId: string;
};

type DraftsByRound = Record<number, Record<string, Record<string, string>>>;

export function ProgrammerRoundView({
  state,
  panels,
  connectionStatus,
  resumed,
  lastCheckResult,
  actionError,
  onSelectPanel,
  onSubmitCheck,
  onReconcileCheck,
  createCheckId,
}: ProgrammerRoundViewProps) {
  const round = state.round;
  const roundNo = round?.roundNo ?? 0;

  const [localSelectedPanelId, setLocalSelectedPanelId] = useState<string | null>(null);
  const [draftsByRound, setDraftsByRound] = useState<DraftsByRound>({});
  const [pendingCheck, setPendingCheck] = useState<PendingCheck | null>(null);
  const [reconciledResult, setReconciledResult] = useState<CheckResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const firstSlotRef = useRef<HTMLInputElement | null>(null);

  const selectedPanelId = localSelectedPanelId;
  const selectedIndex = selectedPanelId ? panels.findIndex((p) => p.panelId === selectedPanelId) : -1;
  const selectedPanel = selectedIndex >= 0 ? panels[selectedIndex] : null;
  const selectedSummary: RoundPanelSummary | undefined = selectedPanel
    ? round?.panels.find((p) => p.panelId === selectedPanel.panelId)
    : undefined;

  // Reset per-round drafts, selection, and pending state when a new round begins.
  useEffect(() => {
    setLocalSelectedPanelId(round?.selectedPanelId ?? null);
    setPendingCheck(null);
    setReconciledResult(null);
    setLocalNotice(null);
    setDraftsByRound((prev) => (roundNo in prev ? { [roundNo]: prev[roundNo] } : {}));
  }, [roundNo]);

  // Focus the first editable slot when zooming into an unsolved panel.
  useEffect(() => {
    if (selectedPanel && selectedSummary?.state !== 'solved') {
      firstSlotRef.current?.focus();
    }
  }, [selectedPanel?.panelId]);

  // Clear pendingCheck once a matching check_result arrives.
  useEffect(() => {
    if (!lastCheckResult || !pendingCheck) return;
    if (lastCheckResult.checkId === pendingCheck.checkId) {
      setPendingCheck(null);
      setSubmitting(false);
      setLocalNotice(null);
    }
  }, [lastCheckResult, pendingCheck]);

  // Reconcile an uncertain/interrupted check via get_check_status when connected/resumed.
  useEffect(() => {
    if (!pendingCheck || connectionStatus !== 'connected') return;
    if (!resumed && actionError?.code !== 'request_timeout') return;

    let cancelled = false;
    void onReconcileCheck(pendingCheck.roundNo, pendingCheck.panelId, pendingCheck.checkId)
      .then((reply) => {
        if (cancelled) return;
        if (reply.status === 'completed' && reply.verdict) {
          setReconciledResult({
            panelId: reply.panelId,
            checkId: reply.checkId,
            checkRoundNo: reply.checkRoundNo,
            requestId: reply.checkId,
            category: reply.verdict.category,
            normalizedMessage: reply.verdict.normalizedMessage,
            chanceConsumed: reply.verdict.chanceConsumed,
          });
          setPendingCheck(null);
          setSubmitting(false);
          setLocalNotice(null);
        } else if (reply.status === 'cancelled' || reply.status === 'not_found') {
          setPendingCheck(null);
          setSubmitting(false);
          setLocalNotice(reply.cancelReason ? `Previous check cancelled (${reply.cancelReason.replaceAll('_', ' ')}).` : null);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [pendingCheck, connectionStatus, resumed, actionError, onReconcileCheck]);

  if (!round) return null;

  const solvedCount = round.panels.filter((p) => p.state === 'solved').length;
  const totalCount = round.panels.length;

  const currentEdits = (panel: ProgrammerPanelView): Record<string, string> => {
    const saved = draftsByRound[roundNo]?.[panel.panelId];
    const edits: Record<string, string> = {};
    for (const slot of panel.slots) {
      edits[slot.slotId] = saved && slot.slotId in saved ? saved[slot.slotId] : slot.initialEdit;
    }
    return edits;
  };

  const updateSlotDraft = (panelId: string, slotId: string, value: string) => {
    setDraftsByRound((prev) => ({
      ...prev,
      [roundNo]: {
        ...(prev[roundNo] ?? {}),
        [panelId]: {
          ...(prev[roundNo]?.[panelId] ?? {}),
          [slotId]: value,
        },
      },
    }));
  };

  const handleSelectPanel = async (panelId: string | null) => {
    setLocalSelectedPanelId(panelId);
    setLocalNotice(null);
    await onSelectPanel(panelId).catch(() => undefined);
  };

  const handleCheck = async () => {
    if (!selectedPanel || selectedSummary?.state === 'solved') return;
    if (round.paused || round.checkingPanelId !== null || submitting) return;

    const edits = currentEdits(selectedPanel);
    const checkId = pendingCheck && pendingCheck.panelId === selectedPanel.panelId
      ? pendingCheck.checkId
      : createCheckId();

    setPendingCheck({ roundNo, panelId: selectedPanel.panelId, checkId });
    setSubmitting(true);
    setLocalNotice(null);
    try {
      await onSubmitCheck(selectedPanel.panelId, edits, checkId);
    } catch (err) {
      const lobbyErr = err as LobbyError | undefined;
      const code = lobbyErr?.code;
      if (code === 'request_timeout' || code === 'connection_failed') {
        setLocalNotice('Connection interrupted while checking. Reconciling status automatically…');
      } else {
        setPendingCheck(null);
        setLocalNotice(lobbyErr?.message ? `Check not sent: ${lobbyErr.message.replaceAll('_', ' ')}.` : 'Check could not be sent.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeResult =
    reconciledResult && reconciledResult.checkRoundNo === roundNo
      ? reconciledResult
      : lastCheckResult && (lastCheckResult.checkRoundNo === undefined || lastCheckResult.checkRoundNo === roundNo)
        ? lastCheckResult
        : null;

  const isCheckingNow = submitting || round.checkingPanelId !== null || pendingCheck !== null;
  const feedback = describeFeedback({
    isChecking: isCheckingNow,
    paused: round.paused,
    solved: selectedSummary?.state === 'solved',
    result: activeResult,
    localNotice,
    selectedPanelId: selectedPanel?.panelId ?? null,
  });

  const count = normalizePanelCount(panels.length);
  const cropRect = selectedIndex >= 0 ? PANEL_GEO[count][selectedIndex] : null;

  return (
    <section
      className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-4"
      data-testid="programmer-round-view"
    >
      <PauseBanner round={round} />

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 mb-4 border-2 border-[#18241f] bg-[#fffaf0] shadow-[3px_3px_#18241f]">
        <div className="flex items-center gap-3 min-w-0">
          {selectedPanel ? (
            <>
              <span
                className="px-2.5 py-1 bg-[#184b3a] text-[#fffaf0] border-2 border-[#18241f] font-mono text-sm font-bold"
                data-testid="editor-manual-id"
              >
                {selectedPanel.manualId}
              </span>
              <div className="min-w-0">
                <h1 className="m-0 text-base sm:text-lg font-bold truncate">{selectedPanel.title}</h1>
                <p className="m-0 text-xs text-[#6e7c70] font-mono uppercase">
                  Read manual ID aloud · {selectedPanel.language}
                </p>
              </div>
            </>
          ) : (
            <div>
              <h1 className="m-0 text-base sm:text-lg font-bold">Choose a panel to repair</h1>
              <p className="m-0 text-xs sm:text-sm text-[#6e7c70]">
                Select any physical panel on the bomb to open its code editor.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <output
            data-testid="programmer-timer"
            className="font-mono text-xl sm:text-2xl font-bold tabular-nums px-2.5 py-1 border border-[#18241f] bg-[#f2ead7]"
          >
            {formatCountdown(round.remainingMs)}
          </output>
          <SharedHearts chancesLeft={round.chancesLeft} size="md" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-5 items-start">
        <div className="min-w-0 border-2 border-[#18241f] bg-[#fffaf0] shadow-[4px_4px_#18241f] p-3 sm:p-5">
          {!selectedPanel ? (
            <div className="w-full max-w-[600px] mx-auto">
              <BombBoard
                panels={round.panels}
                remainingMs={round.remainingMs}
                interactive={true}
                onSelectPanel={(panelId) => void handleSelectPanel(panelId)}
              />
            </div>
          ) : (
            <div className="space-y-4" data-testid="programmer-zoomed-editor">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="editor-back-button"
                  onClick={() => void handleSelectPanel(null)}
                  className="min-h-[40px] px-3 py-2 border-2 border-[#18241f] bg-[#f2ead7] hover:bg-[#e5dcc7] text-[#18241f] font-mono text-xs font-bold uppercase cursor-pointer"
                >
                  ← Back to panels
                </button>
                <span className="font-mono text-xs text-[#6e7c70] uppercase">
                  {selectedSummary?.state === 'solved' ? '✓ Panel solved (read-only)' : 'Locked code · Edit highlighted slot'}
                </span>
              </div>

              <div className="relative overflow-hidden border-2 border-[#18241f] bg-[#1d2b27] p-3 sm:p-4">
                {cropRect && (
                  <div
                    aria-hidden="true"
                    className="hidden sm:block absolute inset-0 opacity-20 pointer-events-none overflow-hidden"
                  >
                    <img
                      src={BOMB_ASSETS[count]}
                      alt=""
                      style={{
                        position: 'absolute',
                        maxWidth: 'none',
                        width: `${10000 / cropRect[2]}%`,
                        left: `${(-cropRect[0] * 100) / cropRect[2]}%`,
                        top: `${(-cropRect[1] * 100) / cropRect[3]}%`,
                        imageRendering: 'pixelated',
                      }}
                    />
                  </div>
                )}

                <div className="relative z-10 border-2 border-[#18241f] bg-[#fff7df] text-[#18241f] p-3 sm:p-5 overflow-x-auto">
                  <TemplateEditor
                    panel={selectedPanel}
                    edits={currentEdits(selectedPanel)}
                    readOnly={selectedSummary?.state === 'solved' || round.paused || isCheckingNow}
                    firstSlotRef={firstSlotRef}
                    onChangeSlot={(slotId, value) => updateSlotDraft(selectedPanel.panelId, slotId, value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                {selectedPanel.slots.map((slot) => (
                  <p key={slot.slotId} className="m-0 text-sm text-[#425c44] font-mono">
                    Allowed in <code className="px-1 bg-[#f2ead7] border border-[#d7cdb7]">{slot.slotId}</code>:{' '}
                    {slot.grammarSummary}
                  </p>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#d7cdb7]">
                <p className="m-0 text-sm text-[#6e7c70]">
                  Only the highlighted slot is editable. The Spec Holder has the rule for <strong>{selectedPanel.manualId}</strong>.
                </p>
                <button
                  type="button"
                  data-testid="editor-submit-check"
                  disabled={selectedSummary?.state === 'solved' || round.paused || isCheckingNow}
                  onClick={() => void handleCheck()}
                  className="min-h-[46px] px-5 py-2.5 border-2 border-[#18241f] bg-[#184b3a] hover:bg-[#205d48] disabled:bg-[#d2ddbf] disabled:text-[#425c44] text-[#fffaf0] font-mono text-sm font-bold uppercase shadow-[3px_3px_#18241f] cursor-pointer disabled:cursor-default shrink-0"
                >
                  {selectedSummary?.state === 'solved'
                    ? 'Panel Solved'
                    : isCheckingNow
                      ? 'Checking…'
                      : 'Check patch'}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside
          aria-label="Round progress and private feedback"
          className="border-2 border-[#18241f] bg-[#173c2d] text-[#fff4d3] p-4 sm:p-5 shadow-[4px_4px_#18241f] space-y-5"
        >
          <div>
            <h2 className="m-0 mb-2 font-mono text-xs uppercase tracking-wider text-[#b9e45e]">Round progress</h2>
            <p className="m-0 font-mono text-xl font-bold" data-testid="programmer-progress">
              {solvedCount} / {totalCount} <span className="text-sm font-normal">solved</span>
            </p>
            <div className="flex gap-1.5 mt-3" aria-hidden="true">
              {round.panels.map((p) => (
                <span
                  key={p.panelId}
                  className={`h-2.5 flex-1 border border-[#fff4d3] ${
                    p.state === 'solved' ? 'bg-[#72dc8a]' : 'bg-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#4b6859]">
            <h2 className="m-0 mb-2 font-mono text-xs uppercase tracking-wider text-[#b9e45e]">Shared lives</h2>
            <SharedHearts chancesLeft={round.chancesLeft} size="md" tone="light" />
            <p className="m-0 mt-2 text-xs text-[#d7cdb7]">
              Only a checked incorrect patch spends a heart.
            </p>
          </div>

          <div
            className="pt-4 border-t border-[#4b6859]"
            role="status"
            aria-live="polite"
            data-testid="programmer-feedback"
          >
            <h2 className={`m-0 mb-1.5 font-mono text-sm font-bold uppercase ${feedback.toneClass}`}>
              {feedback.title}
            </h2>
            <p className="m-0 text-sm leading-relaxed text-[#fff4d3]">{feedback.detail}</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

function TemplateEditor({
  panel,
  edits,
  readOnly,
  firstSlotRef,
  onChangeSlot,
}: {
  panel: ProgrammerPanelView;
  edits: Record<string, string>;
  readOnly: boolean;
  firstSlotRef: React.RefObject<HTMLInputElement | null>;
  onChangeSlot: (slotId: string, value: string) => void;
}) {
  const lines = panel.template.split('\n');
  let seenFirstSlot = false;

  return (
    <pre className="m-0 font-mono text-[14px] sm:text-[15px] leading-8 min-w-max">
      {lines.map((line, lineIndex) => {
        const parts = line.split(/(\[\[[^[\]]+\]\])/g);
        return (
          <div key={lineIndex} className="flex items-center whitespace-pre">
            <span
              aria-hidden="true"
              className="inline-block w-7 shrink-0 text-right pr-3 text-[#697252] select-none"
            >
              {lineIndex + 1}
            </span>
            <span>
              {parts.map((part, partIndex) => {
                const match = part.match(/^\[\[([^\]]+)\]\]$/);
                if (!match) return <Fragment key={partIndex}>{part}</Fragment>;
                const slotId = match[1];
                const slot = panel.slots.find((s) => s.slotId === slotId);
                if (!slot) return <Fragment key={partIndex}>{part}</Fragment>;
                const isFirst = !seenFirstSlot;
                seenFirstSlot = true;
                const value = edits[slotId] ?? slot.initialEdit;
                const widthCh = Math.max(4, Math.min(28, value.length + 2));
                return (
                  <input
                    key={slotId}
                    ref={isFirst ? firstSlotRef : undefined}
                    type="text"
                    aria-label={`Editable slot ${slotId}`}
                    data-testid={`slot-input-${slotId}`}
                    value={value}
                    readOnly={readOnly}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    style={{ width: `${widthCh}ch` }}
                    onChange={(event) => onChangeSlot(slotId, event.target.value)}
                    className={`inline-block mx-1 px-2 py-0.5 border-2 border-[#18241f] font-mono text-[14px] sm:text-[15px] font-bold text-center text-[#18241f] ${
                      readOnly ? 'bg-[#d0e7b6]' : 'bg-[#f7c37b] focus:bg-[#fffaf0]'
                    }`}
                  />
                );
              })}
            </span>
          </div>
        );
      })}
    </pre>
  );
}

function describeFeedback({
  isChecking,
  paused,
  solved,
  result,
  localNotice,
  selectedPanelId,
}: {
  isChecking: boolean;
  paused: boolean;
  solved: boolean;
  result: CheckResult | null;
  localNotice: string | null;
  selectedPanelId: string | null;
}): { title: string; detail: string; toneClass: string } {
  if (localNotice) {
    return { title: 'Reconciling', detail: localNotice, toneClass: 'text-[#ffd094]' };
  }
  if (isChecking) {
    return {
      title: 'Checking patch',
      detail: 'Server is evaluating your edit. The clock continues running.',
      toneClass: 'text-[#ffd094]',
    };
  }
  if (paused) {
    return {
      title: 'Round paused',
      detail: 'Submissions are paused until all players are connected.',
      toneClass: 'text-[#ffb39b]',
    };
  }
  if (solved) {
    return {
      title: 'Panel solved',
      detail: 'This panel is sealed. Go back to select another panel.',
      toneClass: 'text-[#89eca0]',
    };
  }
  if (result && (!selectedPanelId || result.panelId === selectedPanelId)) {
    switch (result.category) {
      case 'correct':
        return {
          title: 'Panel solved',
          detail: 'Server confirmed your patch. Select the next panel.',
          toneClass: 'text-[#89eca0]',
        };
      case 'incorrect':
        return {
          title: 'Incorrect (-1 heart)',
          detail: 'That edit did not pass all specification checks. Ask your Spec Holder to verify the rule.',
          toneClass: 'text-[#ffb39b]',
        };
      case 'unsupported_edit':
        return {
          title: 'Unsupported edit (no heart lost)',
          detail: `Syntax outside this slot's allowed grammar (${result.normalizedMessage.replace('unsupported_edit:', '')}).`,
          toneClass: 'text-[#ffd094]',
        };
      case 'timeout_rejected':
        return {
          title: 'Time expired',
          detail: 'The round ended before this check could settle.',
          toneClass: 'text-[#ffb39b]',
        };
      case 'checker_failure':
        return {
          title: 'Checker error (no heart lost)',
          detail: 'The server could not evaluate that check. No life was spent.',
          toneClass: 'text-[#ffb39b]',
        };
    }
  }
  return {
    title: 'Ready',
    detail: selectedPanelId
      ? 'Read the manual ID aloud, agree on the fix, and click Check patch.'
      : 'Pick a panel on the bomb to inspect and repair its code.',
    toneClass: 'text-[#ffd094]',
  };
}
