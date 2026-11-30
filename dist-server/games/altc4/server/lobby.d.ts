import type { PuzzleDefinition } from '../data/types';
import { type ProgrammerPanelView, type PublicPanelView, type SpecHolderManualEntry, type SpecHolderPanelView } from './puzzles';
import { type AdmitCheckInput, type AdmitCheckResult, type CheckVerdict, type RoundAggregateResult, type RoundPublicState, type SettledCheckEvent, type SettlementOutcome } from './round';
export type PuzzleLanguage = 'java' | 'cpp' | 'python';
export type Slot = 'host' | 'player';
export type Role = 'host' | 'specHolder' | 'programmer';
export type Connection = 'connected' | 'reconnecting' | 'disconnected';
export type Phase = 'lobby' | 'starting' | 'inRound' | 'results';
export interface LobbyConfig {
    durationSec: number;
    panelCount: number;
    language: PuzzleLanguage;
}
export interface Participant {
    participantId: string;
    displayName: string;
    slot: Slot;
    role: Role | null;
    connection: Connection;
    ready: boolean;
}
export interface LobbyState {
    roomId: string;
    joinCode: string;
    joinUrl: string;
    phase: Phase;
    participants: Participant[];
    config: LobbyConfig;
    canStart: boolean;
    startBlockedReason: string | null;
    snapshotRevision: number;
    round: RoundPublicState | null;
}
export interface LobbyFactories {
    roomId(): string;
    participantId(): string;
    joinCode(): string;
    resumeToken(): string;
    choosePlayerRoles(): ['specHolder', 'programmer'] | ['programmer', 'specHolder'];
    baseUrl: string;
    maxRooms?: number;
    random?: () => number;
    catalog?: readonly PuzzleDefinition[];
    clock?: () => number;
    recoveryMs?: number;
    resumeReplayMs?: number;
    seatRetentionMs?: number;
    maxChecksPerRound?: number;
}
export interface PrivateParticipant {
    roomId: string;
    joinCode: string;
    joinUrl: string;
    participantId: string;
    resumeToken: string;
    role: Role;
    lobbyState: LobbyState;
}
export interface CheckLookupReply {
    status: 'pending' | 'completed' | 'cancelled' | 'not_found' | 'unavailable';
    verdict?: CheckVerdict;
    cancelReason?: string;
}
export interface RoomAdvance {
    state: LobbyState;
    settled: SettledCheckEvent[];
    justEnded: boolean;
}
export interface RetirementSweep<SocketRef> {
    changedRoomIds: string[];
    sockets: SocketRef[];
}
export declare class LobbyError extends Error {
    readonly code: string;
    readonly retryable: boolean;
    constructor(code: string, message: string, retryable?: boolean);
}
/** In-memory room, identity, permission, round and settlement state. */
export declare class LobbyRegistry<SocketRef = unknown> {
    private readonly rooms;
    private readonly roomByCode;
    private readonly tokens;
    private readonly tokenReplays;
    private readonly replayByParticipant;
    private readonly sockets;
    private readonly absentSince;
    private readonly factories;
    private readonly clock;
    private readonly resumeReplayMs;
    private readonly seatRetentionMs;
    constructor(factories: LobbyFactories);
    setBaseUrl(baseUrl: string): void;
    createRoom(displayName: unknown): PrivateParticipant;
    joinRoom(joinCode: unknown, displayName: unknown): PrivateParticipant;
    resume(token: unknown): {
        participant: PrivateParticipant;
        displacedSocket?: SocketRef;
    };
    private claimSeat;
    bindSocket(participantId: string, socket: SocketRef): void;
    isCurrentSocket(participantId: string, socket: SocketRef): boolean;
    disconnect(participantId: string, socket: SocketRef): LobbyState | null;
    setConnection(participantId: string, connection: Connection): LobbyState | null;
    noteConnection(participantId: string, connection: Connection): LobbyState | null;
    setConfig(participantId: string, patch: unknown): LobbyState;
    setReady(participantId: string, ready: unknown): LobbyState;
    startRound(participantId: string): LobbyState;
    panelContentFor(participantId: string): Array<PublicPanelView | SpecHolderPanelView | ProgrammerPanelView> | null;
    manualEntriesFor(participantId: string): SpecHolderManualEntry[];
    resultFor(participantId: string): {
        aggregate: RoundAggregateResult;
        explanations: Array<{
            panelId: string;
            manualId: string;
            title: string;
            explanation: string;
        }>;
    } | null;
    findRoundPanel(roomId: string, roundNo: number, panelId: string, checkId?: string): PuzzleDefinition;
    admitCheck(participantId: string, roundNo: number, input: AdmitCheckInput): AdmitCheckResult;
    settleCheck(roomId: string, roundNo: number, checkId: string, verdict: {
        category: 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure';
        normalizedMessage: string;
    }): SettlementOutcome;
    lookupCheck(participantId: string, checkRoundNo: number, panelId: string, checkId: string): CheckLookupReply;
    selectPanel(participantId: string, panelId: unknown): LobbyState;
    pauseRound(participantId: string): LobbyState;
    resumeRound(participantId: string): LobbyState;
    returnToLobby(participantId: string): LobbyState;
    closeSession(participantId: string): SocketRef[];
    leaveRoom(participantId: string, beforeRemove?: (roomId: string) => void): {
        roomId: string;
        roomDeleted: boolean;
        sockets: SocketRef[];
    };
    sweepRetired(now?: number, beforeDelete?: (roomId: string) => void): RetirementSweep<SocketRef>;
    swapRoles(participantId: string): LobbyState;
    advanceRoom(roomId: string): RoomAdvance | null;
    activeRoomIds(): string[];
    getState(roomId: string): LobbyState | null;
    getRoomForCode(joinCode: string): LobbyState | null;
    private requireBoundParticipant;
    private requireHost;
    private findParticipant;
    private touch;
    private state;
    private newParticipant;
    private issueToken;
    private rememberReplay;
    private dropReplay;
    private pruneExpiredReplays;
    private removeParticipant;
    private deleteRoom;
    private revokeParticipant;
    private uniqueRoomId;
    private uniqueJoinCode;
}
