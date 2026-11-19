export type PuzzleLanguage = 'java' | 'cpp' | 'python';
export type LobbyPhase = 'lobby' | 'starting' | 'inRound' | 'results';
export type PlayerRole = 'specHolder' | 'programmer';
export type AssignedRole = 'host' | PlayerRole;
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
  round: { roundNo: number; outcome: 'defused' | 'detonated' | null } | null;
}

// Public panel metadata plus the fields a given role is allowed to receive.
// A union keeps the two private shapes distinct without importing server data.
export interface PublicPanelView {
  panelId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
}

export interface SpecHolderPanelView extends PublicPanelView {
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

export interface RoleView {
  role: AssignedRole;
  title: string;
  instructions: string[];
  // Empty in the lobby; populated privately for the role while in a round.
  panels: PanelView[];
}

// Private, correlated result of one submit_check. Phase 3 never spends a chance.
export interface CheckResult {
  panelId: string;
  checkId: string;
  requestId: string;
  category: 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure';
  normalizedMessage: string;
  chanceConsumed: boolean;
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
