export type PuzzleLanguage = 'java' | 'cpp' | 'python';
export type LobbyPhase = 'lobby' | 'starting' | 'inRound' | 'results';
export type PlayerRole = 'specHolder' | 'programmer';
export type AssignedRole = 'host' | PlayerRole;
export type RoundOutcome = 'defused' | 'detonated' | 'abandoned' | null;
export type OutcomeReason = 'all_solved' | 'time_expired' | 'chances_exhausted' | 'disconnect_timeout' | null;
export type RoundPanelState = 'active' | 'solved';
export type CheckCategory = 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure' | 'timeout_rejected';
export type LobbyErrorCode =
  | 'bad_request' | 'unauthorized' | 'wrong_role' | 'room_full' | 'stale_round'
  | 'not_joinable' | 'rate_limited' | 'check_busy' | 'round_terminal' | 'round_paused'
  | 'unsupported_edit' | 'invalid_resume_token' | 'payload_too_large';

export interface Envelope<T = unknown> {
  v: 1;
  id: string;
  type: string;
  roomId: string;
  roundNo: number;
  payload: T;
}

export interface RoundPanelSummary {
  panelId: string;
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
  state: RoundPanelState;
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

export interface LobbyState {
  roomId: string;
  joinCode: string;
  joinUrl: string;
  phase: LobbyPhase;
  participants: Array<{
    participantId: string;
    displayName: string;
    slot: 'host' | 'player';
    role: AssignedRole | null;
    connection: 'connected' | 'reconnecting' | 'disconnected';
    ready: boolean;
  }>;
  config: { durationSec: number; panelCount: number; language: PuzzleLanguage };
  canStart: boolean;
  startBlockedReason: string | null;
  snapshotRevision?: number;
  round: RoundPublicState | null;
}

// Public panel metadata plus the fields a given role is allowed to receive.
// A union keeps the two private shapes distinct without importing server data.
export interface PublicPanelView {
  panelId: string;
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
}

export interface SpecHolderPanelView extends PublicPanelView {
  brief: string;
  checklist: string[];
}

export interface SpecHolderManualEntry {
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
  brief: string;
  checklist: string[];
}

export interface ProgrammerSlotView {
  slotId: string;
  grammar: string;
  grammarSummary: string;
  initialEdit: string;
}

export interface ProgrammerPanelView extends PublicPanelView {
  template: string;
  slots: ProgrammerSlotView[];
}

export type PanelView = PublicPanelView | SpecHolderPanelView | ProgrammerPanelView;

export interface RoundResultExplanation {
  panelId: string;
  manualId: string;
  title: string;
  explanation: string;
}

export interface RoundResults {
  roundNo: number;
  outcome: Exclude<RoundOutcome, null>;
  outcomeReason: Exclude<OutcomeReason, null>;
  chancesLeft: number;
  panels: RoundPanelSummary[];
  explanations?: RoundResultExplanation[];
}

export interface RoleView {
  role: AssignedRole;
  title: string;
  instructions: string[];
  // Empty in the lobby; populated privately for the role while in a round.
  panels: PanelView[];
  manualEntries?: SpecHolderManualEntry[];
  results?: RoundResults;
}

// Private, correlated result of one submit_check.
export interface CheckResult {
  panelId: string;
  checkId: string;
  checkRoundNo?: number;
  requestId: string;
  category: CheckCategory;
  normalizedMessage: string;
  chanceConsumed: boolean;
}

export interface CheckStatusReply {
  checkRoundNo: number;
  panelId: string;
  checkId: string;
  status: 'pending' | 'completed' | 'cancelled' | 'not_found' | 'unavailable';
  verdict?: {
    category: CheckCategory;
    normalizedMessage: string;
    chanceConsumed: boolean;
  };
  cancelReason?: string;
}

export interface LobbyError {
  code: LobbyErrorCode | 'connection_failed' | 'request_timeout';
  message: string;
  retryable: boolean;
  requestId?: string;
}

export interface LobbyView {
  state: LobbyState | null;
  roleView: RoleView | null;
  participantId: string | null;
  status: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  error: LobbyError | null;
  resumed: boolean;
  lastCheckResult: CheckResult | null;
}

export interface LobbySession {
  resumeToken: string;
  endpoint: string;
  displayName: string;
  participantId?: string;
}
