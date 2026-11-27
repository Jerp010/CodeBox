import type { PuzzleLanguage } from './lobby';

// Server-only round engine: one monotonic deadline, the bomb's three shared
// chances, panel progress, pause/recovery ordering and the accepted-check
// ledger. It never calls the checker itself; the transport passes in a verdict
// and this module decides whether that verdict may still be applied.
//
// Ordering rules that make the rest of the file readable:
// 1. Every state-changing entry point first calls `advance()`, which compares the
//    injected monotonic clock with the deadline. Expiry therefore wins over any
//    late submission, pause request, reconnect or queued disconnect.
// 2. A logical check is admitted (and recorded as pending) before asynchronous
//    checking can yield, so ticks, snapshots and reconnects can never lose it.
// 3. Only a checked `incorrect` verdict spends one of the three chances. Every
//    other outcome — unsupported edit, checker failure, duplicate, solved or late
//    submission, timeout rejection — is free.
// 4. A record is settled at most once; later callers receive the stored verdict
//    instead of a new side effect.

export type RoundOutcome = 'defused' | 'detonated' | 'abandoned' | null;
export type OutcomeReason = 'all_solved' | 'time_expired' | 'chances_exhausted' | 'disconnect_timeout' | null;
export type PanelState = 'active' | 'solved';
export type CheckStatus = 'pending' | 'completed' | 'cancelled';
// `timeout_rejected` is a settled verdict: the check was accepted but the round
// deadline passed before its result could be applied.
export type CheckCategory = 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure' | 'timeout_rejected';

export interface RoundPanelSummary {
  panelId: string;
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
  state: PanelState;
}

// The public shape of `LobbyState.round`. Time is server-owned; clients render
// `remainingMs` but never author it.
export interface RoundPublicState {
  roundNo: number;
  remainingMs: number;
  chancesLeft: number;
  paused: boolean;
  manualPaused: boolean;
  disconnectedParticipantIds: string[];
  recoveryRemainingMs: number | null;
  selectedPanelId: string | null;
  checkingPanelId: string | null;
  panels: RoundPanelSummary[];
  outcome: RoundOutcome;
  outcomeReason: OutcomeReason;
}

export interface CheckVerdict {
  category: CheckCategory;
  normalizedMessage: string;
  chanceConsumed: boolean;
}

// A settled check as delivered to its owner. `requestId` is transport
// correlation only; `checkId` is the logical identity that settles once.
export interface SettledCheckEvent {
  checkRoundNo: number;
  panelId: string;
  checkId: string;
  requestId: string;
  participantId: string;
  verdict: CheckVerdict;
}

// Private get_check_status record. A cancelled record deliberately has no
// verdict: cancellation means no verdict was ever applied.
export interface CheckRecordSnapshot {
  checkRoundNo: number;
  panelId: string;
  checkId: string;
  requestId: string;
  status: CheckStatus;
  verdict?: CheckVerdict;
  cancelReason?: string;
}

// Terminal, aggregate-only summary shared with every station. Individual bug
// explanations stay on the room's private panel objects.
export interface RoundAggregateResult {
  roundNo: number;
  outcome: Exclude<RoundOutcome, null>;
  outcomeReason: Exclude<OutcomeReason, null>;
  chancesLeft: number;
  panels: Array<{
    panelId: string;
    manualId: string;
    title: string;
    language: PuzzleLanguage;
    difficulty: 'easy' | 'moderate';
    state: PanelState;
  }>;
}

export interface AdmitCheckInput {
  checkId: string;
  participantId: string;
  panelId: string;
  requestId: string;
  edits: Readonly<Record<string, string>>;
}

export type SettlementOutcome =
  // The verdict was applied and should be delivered now.
  | { status: 'settled'; event: SettledCheckEvent }
  // The round is paused, so the verdict waits for a valid resume.
  | { status: 'buffered' }
  // A terminal transition already queued this verdict for private delivery.
  // The direct caller must stay silent so expiry cannot deliver it twice.
  | { status: 'queued' }
  // No such pending record; nothing may be applied.
  | { status: 'none' };

export type AdmitCheckResult =
  // Fresh logical check accepted and now recorded as pending.
  | { kind: 'accepted' }
  // Identical retry of an accepted check that has not settled yet: stay silent,
  // the original completion still owns the reply.
  | { kind: 'waiting' }
  // Identical retry of a settled check: replay the stored verdict, no new effect.
  | { kind: 'replay'; event: SettledCheckEvent }
  // Panel already solved: idempotent no-op with no chance cost.
  | { kind: 'solved'; event: SettledCheckEvent };

// Round-level rejections carry the same protocol codes as the lobby registry so
// the transport can translate both with one `instanceof` fallback.
export class RoundError extends Error {
  constructor(readonly code: string, message: string, readonly retryable = false) {
    super(message);
    this.name = 'RoundError';
  }
}

interface StoredCheck {
  checkId: string;
  participantId: string;
  panelId: string;
  requestId: string;
  // Immutable copy of the accepted payload. Later local drafts, retries with a
  // different transport ID or snapshot updates must not rewrite this.
  edits: Readonly<Record<string, string>>;
  fingerprint: string;
  status: CheckStatus;
  verdict: CheckVerdict | null;
  // True once this record's verdict was pushed onto `undelivered`. The queued
  // event then owns delivery and a late checker result must not reply directly.
  queued: boolean;
  // A checker result that completed during pause. It is applied only when the
  // round actually resumes; expiry and abandonment discard it.
  buffered: { category: Exclude<CheckCategory, 'timeout_rejected'>; normalizedMessage: string } | null;
  cancelReason?: string;
}

interface MutablePanel extends RoundPanelSummary {
  solved: boolean;
}

export interface AltRoundOptions {
  roundNo: number;
  durationMs: number;
  panels: ReadonlyArray<Omit<RoundPanelSummary, 'state'>>;
  clock: () => number;
  recoveryMs?: number;
  maxChecks?: number;
}

const DEFAULT_RECOVERY_MS = 45_000;
const DEFAULT_MAX_CHECKS = 256;
const SHARED_CHANCES = 3;

// Order keys so two identical payloads produce the same fingerprint regardless
// of the order the client serialized them in.
export function fingerprintEdits(edits: Readonly<Record<string, string>>): string {
  const keys = Object.keys(edits).sort();
  return JSON.stringify(keys.map((key) => [key, edits[key]]));
}

/** One round of the bomb. All mutation happens here; callers read snapshots. */
export class AltRound {
  readonly roundNo: number;
  private readonly clock: () => number;
  private readonly recoveryMs: number;
  private readonly maxChecks: number;
  private readonly panels: MutablePanel[];
  private readonly checks = new Map<string, StoredCheck>();
  // Events settled by an internal transition (expiry/abandonment) that the
  // transport has not delivered yet. A check settled through `settleCheck` is
  // returned to its caller instead and never queued here.
  private readonly undelivered: SettledCheckEvent[] = [];

  private deadlineAt: number;
  // Frozen remaining time while paused; null whenever the clock is running.
  private frozenRemainingMs: number | null = null;
  private manualPaused = false;
  private readonly disconnected = new Set<string>();
  private recoveryDeadlineAt: number | null = null;
  private chancesLeft = SHARED_CHANCES;
  private selectedPanelId: string | null = null;
  private checkingPanelId: string | null = null;
  private terminalOutcome: RoundOutcome = null;
  private terminalReason: OutcomeReason = null;
  private finished = false;

  constructor(options: AltRoundOptions) {
    this.roundNo = options.roundNo;
    this.clock = options.clock;
    this.recoveryMs = options.recoveryMs ?? DEFAULT_RECOVERY_MS;
    this.maxChecks = options.maxChecks ?? DEFAULT_MAX_CHECKS;
    this.panels = options.panels.map((panel) => ({ ...panel, state: 'active', solved: false }));
    this.deadlineAt = this.clock() + Math.max(0, options.durationMs);
  }

  get terminal(): boolean {
    return this.finished;
  }

  get outcome(): RoundOutcome {
    return this.terminalOutcome;
  }

  get paused(): boolean {
    return this.manualPaused || this.disconnected.size > 0;
  }

  get isManuallyPaused(): boolean {
    return this.manualPaused;
  }

  hasPanel(panelId: string): boolean {
    return this.panels.some((panel) => panel.panelId === panelId);
  }

  isPanelSolved(panelId: string): boolean {
    return this.panels.find((panel) => panel.panelId === panelId)?.solved === true;
  }

  // True when this logical check was already accepted, settled or cancelled.
  // The transport uses this to recognize a replay before phase validation, so a
  // finished round can still answer with its stored verdict.
  hasAcceptedCheck(checkId: string): boolean {
    return this.checks.has(checkId);
  }

  // Public snapshot. Also performs the expiry check, so a tick that has not run
  // yet cannot make a stale round look alive.
  snapshot(): RoundPublicState {
    // One clock sample decides the terminal transition and the remaining time it
    // publishes, so an expired round cannot report a live phase with zero time.
    const now = this.advance();
    const remainingMs = this.finished
      ? this.frozenRemainingMs ?? 0
      : this.paused
        ? this.frozenRemainingMs ?? 0
        : Math.max(0, this.deadlineAt - now);
    return {
      roundNo: this.roundNo,
      remainingMs,
      chancesLeft: this.chancesLeft,
      paused: !this.finished && this.paused,
      manualPaused: this.manualPaused,
      disconnectedParticipantIds: [...this.disconnected].sort(),
      recoveryRemainingMs:
        this.finished || this.recoveryDeadlineAt === null
          ? null
          : Math.max(0, this.recoveryDeadlineAt - now),
      selectedPanelId: this.selectedPanelId,
      checkingPanelId: this.checkingPanelId,
      panels: this.panels.map((panel) => ({
        panelId: panel.panelId,
        manualId: panel.manualId,
        title: panel.title,
        language: panel.language,
        difficulty: panel.difficulty,
        state: panel.solved ? 'solved' : 'active',
      })),
      outcome: this.terminalOutcome,
      outcomeReason: this.terminalReason,
    };
  }

  // Advance to the sampled monotonic time and apply any terminal transition.
  // Every mutating method calls this first so the deadline is never extended by
  // a late action. Returns the sample it judged, for callers that also publish
  // remaining time.
  advance(): number {
    const now = this.clock();
    if (this.finished) return now;
    if (this.paused) {
      // Manual pause freezes the round clock, so only the one recovery window can
      // abandon the round while time is frozen. It still expires under manual
      // pause: manual pause must not renew or suspend the detected-disconnect
      // deadline.
      if (this.recoveryDeadlineAt !== null && now >= this.recoveryDeadlineAt) {
        this.finish('abandoned', 'disconnect_timeout', now);
      }
      return now;
    }
    if (now >= this.deadlineAt) this.finish('detonated', 'time_expired', now);
    return now;
  }

  // Admit, replay or reject a logical check. The record is written before the
  // caller can yield to asynchronous checking.
  admitCheck(input: AdmitCheckInput): AdmitCheckResult {
    this.advance();
    const fingerprint = fingerprintEdits(input.edits);
    const existing = this.checks.get(input.checkId);
    if (existing) {
      // An accepted ID is bound to its room/round/participant/panel/content.
      if (
        existing.participantId !== input.participantId ||
        existing.panelId !== input.panelId ||
        existing.fingerprint !== fingerprint
      ) {
        throw new RoundError('bad_request', 'check_id_conflict');
      }
      if (existing.status === 'pending') return { kind: 'waiting' };
      if (existing.status === 'cancelled') throw new RoundError('round_terminal', existing.cancelReason === 'disconnect_timeout' ? 'round_abandoned' : 'round_has_ended');
      return { kind: 'replay', event: this.eventFor(existing) };
    }

    if (this.finished) throw new RoundError('round_terminal', 'round_has_ended');
    if (this.paused) throw new RoundError('round_paused', 'round_is_paused', true);
    const panel = this.panels.find((candidate) => candidate.panelId === input.panelId);
    if (!panel) throw new RoundError('bad_request', 'unknown_panel');
    if (panel.solved) {
      return {
        kind: 'solved',
        event: {
          checkRoundNo: this.roundNo,
          panelId: panel.panelId,
          checkId: input.checkId,
          requestId: input.requestId,
          participantId: input.participantId,
          verdict: { category: 'correct', normalizedMessage: 'correct:already_solved', chanceConsumed: false },
        },
      };
    }
    if (this.checkingPanelId !== null) throw new RoundError('check_busy', 'check_already_running', true);
    // Refuse new admissions before any effect when storage is exhausted instead
    // of evicting records the active round may still need to settle.
    if (this.checks.size >= this.maxChecks) throw new RoundError('check_busy', 'check_ledger_full', true);

    this.checks.set(input.checkId, {
      checkId: input.checkId,
      participantId: input.participantId,
      panelId: input.panelId,
      requestId: input.requestId,
      edits: Object.freeze({ ...input.edits }),
      fingerprint,
      status: 'pending',
      verdict: null,
      queued: false,
      buffered: null,
    });
    this.checkingPanelId = input.panelId;
    return { kind: 'accepted' };
  }

  // Apply one checker verdict to a pending record, at most once. A finished
  // round turns a late verdict into `timeout_rejected` with no chance cost, and
  // an already-settled record simply returns its stored verdict.
  settleCheck(
    checkId: string,
    incoming: { category: Exclude<CheckCategory, 'timeout_rejected'>; normalizedMessage: string },
  ): SettlementOutcome {
    const record = this.checks.get(checkId);
    if (!record) return { status: 'none' };
    this.advance();
    // Abandonment already cancelled this check; a late checker result must not
    // manufacture a verdict for a round that no longer accepts effects.
    if (record.status === 'cancelled') return { status: 'none' };
    if (record.status !== 'pending') {
      // A terminal transition already queued this record. Its event is delivered
      // by the tick loop, so returning it here would send the same settlement
      // through both paths.
      return record.queued ? { status: 'queued' } : { status: 'settled', event: this.eventFor(record) };
    }
    // A finished round is judged first: a terminal round never buffers, even if a
    // participant is still missing from it.
    if (this.finished) return { status: 'settled', event: this.commit(record, incoming) };

    // A paused round does not apply effects. The result is held against this one
    // record and replayed on resume, so ticks, reconnects and public snapshot
    // revisions cannot cancel it.
    if (this.paused) {
      record.buffered = incoming;
      return { status: 'buffered' };
    }
    return { status: 'settled', event: this.commit(record, incoming) };
  }

  // Read one accepted record. Returns null for another participant's check so a
  // lookup cannot reveal that someone else submitted it.
  lookupCheck(input: { checkId: string; participantId: string; panelId: string }): CheckRecordSnapshot | null {
    const record = this.checks.get(input.checkId);
    if (!record) return null;
    if (record.participantId !== input.participantId) return null;
    if (record.panelId !== input.panelId) return null;
    return {
      checkRoundNo: this.roundNo,
      panelId: record.panelId,
      checkId: record.checkId,
      requestId: record.requestId,
      status: record.status,
      ...(record.verdict ? { verdict: record.verdict } : {}),
      ...(record.cancelReason ? { cancelReason: record.cancelReason } : {}),
    };
  }

  // Selection only opens the zoomed view; it never unlocks or locks panels.
  selectPanel(panelId: string | null): void {
    this.advance();
    if (this.finished) throw new RoundError('round_terminal', 'round_has_ended');
    if (panelId !== null && !this.hasPanel(panelId)) throw new RoundError('bad_request', 'unknown_panel');
    this.selectedPanelId = panelId;
  }

  // Host pause. Manual pause survives reconnection until the host resumes.
  pauseManually(): void {
    const now = this.advance();
    if (this.finished) throw new RoundError('round_terminal', 'round_has_ended');
    this.manualPaused = true;
    this.refreshPause(now);
  }

  // Clearing manual pause does not resume play while participants are missing:
  // the recovery window then governs the frozen clock.
  resumeManually(): void {
    const now = this.advance();
    if (this.finished) return;
    this.manualPaused = false;
    this.refreshPause(now);
  }

  // A disconnect detected before expiry freezes the remaining time and starts
  // the single 45-second recovery window. At/after expiry nothing is frozen and
  // no recovery window is created: expiry already won.
  noteDisconnected(participantId: string): void {
    const now = this.advance();
    if (this.finished) return;
    this.disconnected.add(participantId);
    this.refreshPause(now);
  }

  // Returning participants shrink the recovery window; play resumes
  // automatically only when nobody is missing and manual pause is off.
  noteConnected(participantId: string): void {
    const now = this.advance();
    if (this.finished) return;
    this.disconnected.delete(participantId);
    this.refreshPause(now);
  }

  // Recover events settled by internal transitions since the last call.
  takeUndelivered(): SettledCheckEvent[] {
    return this.undelivered.splice(0, this.undelivered.length);
  }

  aggregate(): RoundAggregateResult | null {
    if (!this.finished || this.terminalOutcome === null || this.terminalReason === null) return null;
    return {
      roundNo: this.roundNo,
      outcome: this.terminalOutcome,
      outcomeReason: this.terminalReason,
      chancesLeft: this.chancesLeft,
      panels: this.panels.map((panel) => ({
        panelId: panel.panelId,
        manualId: panel.manualId,
        title: panel.title,
        language: panel.language,
        difficulty: panel.difficulty,
        state: panel.solved ? 'solved' : 'active',
      })),
    };
  }

  // Apply one record's verdict exactly once and queue the effect.
  private commit(
    record: StoredCheck,
    incoming: { category: Exclude<CheckCategory, 'timeout_rejected'>; normalizedMessage: string },
  ): SettledCheckEvent {
    const verdict: CheckVerdict = this.finished
      ? { category: 'timeout_rejected', normalizedMessage: 'timeout_rejected:round_expired', chanceConsumed: false }
      : this.applyVerdict(record.panelId, incoming);

    // Write the record before finishing, so the terminal sweep sees it settled
    // and cannot overwrite this verdict.
    record.status = 'completed';
    record.verdict = verdict;
    record.buffered = null;
    if (this.checkingPanelId === record.panelId) this.checkingPanelId = null;
    this.applyTerminalGates();
    return this.eventFor(record);
  }

  // Deadline and abandonment discard buffered work; a valid resume applies it.
  private flushBuffered(): void {
    if (this.finished) return;
    for (const record of this.checks.values()) {
      if (record.status !== 'pending' || !record.buffered) continue;
      record.queued = true;
      this.undelivered.push(this.commit(record, record.buffered));
      if (this.finished) return;
    }
  }

  // Chance and progress effects. Split out so `commit` can write the record
  // before the terminal gates run.
  private applyVerdict(
    panelId: string,
    incoming: { category: Exclude<CheckCategory, 'timeout_rejected'>; normalizedMessage: string },
  ): CheckVerdict {
    const panel = this.panels.find((candidate) => candidate.panelId === panelId);
    if (incoming.category === 'correct') {
      // A solved panel is read-only: replaying a correct verdict is free.
      if (!panel || panel.solved) {
        return { category: 'correct', normalizedMessage: 'correct:already_solved', chanceConsumed: false };
      }
      panel.solved = true;
      return { category: 'correct', normalizedMessage: incoming.normalizedMessage, chanceConsumed: false };
    }
    if (incoming.category === 'incorrect') {
      if (!panel || panel.solved) {
        return { category: 'incorrect', normalizedMessage: incoming.normalizedMessage, chanceConsumed: false };
      }
      this.chancesLeft = Math.max(0, this.chancesLeft - 1);
      return { category: 'incorrect', normalizedMessage: incoming.normalizedMessage, chanceConsumed: true };
    }
    // unsupported_edit / checker_failure never spend a chance or solve a panel.
    return { category: incoming.category, normalizedMessage: incoming.normalizedMessage, chanceConsumed: false };
  }

  private applyTerminalGates(): void {
    if (this.finished) return;
    const now = this.clock();
    if (this.panels.every((panel) => panel.solved)) {
      // Only reachable while time was running and before the deadline: advance()
      // already detonated an expired round.
      this.finish('defused', 'all_solved', now);
      return;
    }
    if (this.chancesLeft <= 0) this.finish('detonated', 'chances_exhausted', now);
  }

  // Single terminal transition. Pending checks are settled here: expiry records
  // `timeout_rejected` (no chance cost) and abandonment cancels without a
  // verdict. Both are queued for private delivery where applicable.
  private finish(outcome: Exclude<RoundOutcome, null>, reason: Exclude<OutcomeReason, null>, now: number): void {
    if (this.finished) return;
    const remaining = outcome === 'detonated' && reason === 'time_expired'
      ? 0
      : this.paused
        ? this.frozenRemainingMs ?? Math.max(0, this.deadlineAt - now)
        : Math.max(0, this.deadlineAt - now);
    this.finished = true;
    this.terminalOutcome = outcome;
    this.terminalReason = reason;
    this.frozenRemainingMs = remaining;
    this.recoveryDeadlineAt = null;

    for (const record of this.checks.values()) {
      if (record.status !== 'pending') continue;
      if (reason === 'time_expired') {
        record.status = 'completed';
        record.verdict = {
          category: 'timeout_rejected',
          normalizedMessage: 'timeout_rejected:round_expired',
          chanceConsumed: false,
        };
        this.checkingPanelId = null;
        record.queued = true;
        this.undelivered.push(this.eventFor(record));
      } else {
        // Abandonment cancels unapplied work: no verdict, no chance cost. The
        // owner reconciles through get_check_status instead of a fake result.
        record.status = 'cancelled';
        record.cancelReason = reason;
        record.buffered = null;
        this.checkingPanelId = null;
      }
    }
  }

  // Recompute pause/freeze state from manual pause + missing participants.
  // The detected-disconnect window is armed exactly once and is never cleared,
  // extended or restarted by manual pause/resume; only a reconnect ends it.
  // `now` is the sample that already judged expiry in `advance()`. Reusing it is
  // what keeps a disconnect from punching through the deadline: freezing and
  // recovery must reflect the same instant that decided the round was alive.
  private refreshPause(now: number): void {
    if (this.finished) return;
    if (this.disconnected.size > 0) {
      // Freeze the running clock once and arm the single recovery window the
      // first time the absence is observed. Manual pause may already be active;
      // it adds frozen play state but does not postpone this deadline.
      if (this.frozenRemainingMs === null) {
        const remaining = this.deadlineAt - now;
        // The sampled instant is at or past the deadline: expiry wins and no
        // recovery window opens, so the round is never parked at zero time.
        if (remaining <= 0) {
          this.finish('detonated', 'time_expired', now);
          return;
        }
        this.frozenRemainingMs = remaining;
      }
      if (this.recoveryDeadlineAt === null) this.recoveryDeadlineAt = now + this.recoveryMs;
      return;
    }
    // Everyone is back, so the recovery window ends here. A manual pause still
    // keeps play frozen until the host explicitly resumes.
    this.recoveryDeadlineAt = null;
    if (this.manualPaused) {
      if (this.frozenRemainingMs === null) this.frozenRemainingMs = Math.max(0, this.deadlineAt - now);
      return;
    }
    // Play is running again: restart from the exact frozen remainder and apply
    // any held results against the restored clock.
    if (this.frozenRemainingMs !== null) {
      this.deadlineAt = now + this.frozenRemainingMs;
      this.frozenRemainingMs = null;
    }
    this.flushBuffered();
  }

  private eventFor(record: StoredCheck): SettledCheckEvent {
    return {
      checkRoundNo: this.roundNo,
      panelId: record.panelId,
      checkId: record.checkId,
      requestId: record.requestId,
      participantId: record.participantId,
      // A cancelled record has no verdict; callers must not fabricate one.
      // Only settled records reach here (finished or completed), so a verdict
      // always exists.
      verdict: record.verdict ?? {
        category: 'timeout_rejected',
        normalizedMessage: 'timeout_rejected:round_expired',
        chanceConsumed: false,
      },
    };
  }
}
