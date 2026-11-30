import type { PuzzleLanguage } from './lobby';
export type RoundOutcome = 'defused' | 'detonated' | 'abandoned' | null;
export type OutcomeReason = 'all_solved' | 'time_expired' | 'chances_exhausted' | 'disconnect_timeout' | null;
export type PanelState = 'active' | 'solved';
export type CheckStatus = 'pending' | 'completed' | 'cancelled';
export type CheckCategory = 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure' | 'timeout_rejected';
export interface RoundPanelSummary {
    panelId: string;
    manualId: string;
    title: string;
    language: PuzzleLanguage;
    difficulty: 'easy' | 'moderate';
    state: PanelState;
}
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
export interface SettledCheckEvent {
    checkRoundNo: number;
    panelId: string;
    checkId: string;
    requestId: string;
    participantId: string;
    verdict: CheckVerdict;
}
export interface CheckRecordSnapshot {
    checkRoundNo: number;
    panelId: string;
    checkId: string;
    requestId: string;
    status: CheckStatus;
    verdict?: CheckVerdict;
    cancelReason?: string;
}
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
export type SettlementOutcome = {
    status: 'settled';
    event: SettledCheckEvent;
} | {
    status: 'buffered';
} | {
    status: 'queued';
} | {
    status: 'none';
};
export type AdmitCheckResult = {
    kind: 'accepted';
} | {
    kind: 'waiting';
} | {
    kind: 'replay';
    event: SettledCheckEvent;
} | {
    kind: 'solved';
    event: SettledCheckEvent;
};
export declare class RoundError extends Error {
    readonly code: string;
    readonly retryable: boolean;
    constructor(code: string, message: string, retryable?: boolean);
}
export interface AltRoundOptions {
    roundNo: number;
    durationMs: number;
    panels: ReadonlyArray<Omit<RoundPanelSummary, 'state'>>;
    clock: () => number;
    recoveryMs?: number;
    maxChecks?: number;
}
export declare function fingerprintEdits(edits: Readonly<Record<string, string>>): string;
/** One round of the bomb. All mutation happens here; callers read snapshots. */
export declare class AltRound {
    readonly roundNo: number;
    private readonly clock;
    private readonly recoveryMs;
    private readonly maxChecks;
    private readonly panels;
    private readonly checks;
    private readonly undelivered;
    private deadlineAt;
    private frozenRemainingMs;
    private manualPaused;
    private readonly disconnected;
    private recoveryDeadlineAt;
    private chancesLeft;
    private selectedPanelId;
    private checkingPanelId;
    private terminalOutcome;
    private terminalReason;
    private finished;
    constructor(options: AltRoundOptions);
    get terminal(): boolean;
    get outcome(): RoundOutcome;
    get paused(): boolean;
    get isManuallyPaused(): boolean;
    hasPanel(panelId: string): boolean;
    isPanelSolved(panelId: string): boolean;
    hasAcceptedCheck(checkId: string): boolean;
    snapshot(): RoundPublicState;
    advance(): number;
    admitCheck(input: AdmitCheckInput): AdmitCheckResult;
    settleCheck(checkId: string, incoming: {
        category: Exclude<CheckCategory, 'timeout_rejected'>;
        normalizedMessage: string;
    }): SettlementOutcome;
    lookupCheck(input: {
        checkId: string;
        participantId: string;
        panelId: string;
    }): CheckRecordSnapshot | null;
    selectPanel(panelId: string | null): void;
    pauseManually(): void;
    resumeManually(): void;
    noteDisconnected(participantId: string): void;
    noteConnected(participantId: string): void;
    takeUndelivered(): SettledCheckEvent[];
    aggregate(): RoundAggregateResult | null;
    private commit;
    private flushBuffered;
    private applyVerdict;
    private applyTerminalGates;
    private finish;
    private refreshPause;
    private eventFor;
}
