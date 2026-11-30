// [CodeBlock] Thin host bridge wiring CodeBox room events to games/codeblock/host/index.js

import { mountCodeBlockHost } from "../../../games/codeblock/host/index.js";
import { setExitModalOpen } from "./exit-modal.js";

const PREVIEW_PLAYERS = [
    { playerId: "p1", playerName: "Jeff", role: "lobby_host" },
    { playerId: "p2", playerName: "Anson", role: "player" },
    { playerId: "p3", playerName: "Lars", role: "player" },
    { playerId: "p4", playerName: "Jhervis", role: "player" },
    { playerId: "p5", playerName: "Nathan", role: "player" },
    { playerId: "p6", playerName: "Josh", role: "player" },
    { playerId: "p7", playerName: "Amira", role: "player" },
    { playerId: "p8", playerName: "Lorraine", role: "player" },
];

function initializeCodeBlockLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const placeholderLobby = document.querySelector("#lobby-placeholder");
    const lobbySection = document.querySelector("#lobby-cdblck");

    if (!lobbySection) return;

    let controller = null;
    let loadingHandle = null;
    let pendingRoomReady = false;
    let exitModalOpen = false;

    // Audio lifecycle: suspend tears down the controller, resume is no-op (room-ended already tears down)
    document.addEventListener("codebox:audio-suspend", () => {
        if (controller) {
            closeLobby();
        }
    });
    document.addEventListener("codebox:audio-resume", () => { /* no-op */ });

    function closeExitModal() {
        exitModalOpen = false;
        setExitModalOpen(false);
    }

    function openExitModal(roomCode = window.codeboxRoom?.roomCode) {
        if (exitModalOpen) return;
        exitModalOpen = true;
        setExitModalOpen(true, {
            onResume() {
                exitModalOpen = false;
            },
            onExit() {
                exitModalOpen = false;
                if (!roomCode) {
                    window.codeboxRoom = null;
                    closeLobby();
                    return;
                }
                document.dispatchEvent(
                    new CustomEvent("codebox:end-room-request", {
                        detail: { roomCode },
                    })
                );
            },
        }, "CodeBlock");
    }

    function ensureMounted() {
        if (controller) return controller;
        controller = mountCodeBlockHost(lobbySection, {
            onCancelLoading: () => {
                // [CodeBlock] Allow host to return to Main Menu if server connection stalls during loading
                document.dispatchEvent(new CustomEvent("codebox:loading-cancel-request", { detail: { gameMode: "CodeBlock" } }));
                const activeCode = window.codeboxRoom?.roomCode;
                loadingHandle = null;
                pendingRoomReady = false;
                if (activeCode) {
                    document.dispatchEvent(
                        new CustomEvent("codebox:end-room-request", {
                            detail: { roomCode: activeCode },
                        })
                    );
                }
                window.codeboxRoom = null;
                closeLobby();
            },
            onEndSession: (roomCode) => {
                if (!roomCode) return;
                openExitModal(roomCode);
            },
            onSettingsChange: (settings) => {
                if (!window.codeboxRoom) return;
                window.codeboxRoom.settings = settings;
                if (window.codeboxRoom.roomCode) {
                    document.dispatchEvent(
                        new CustomEvent("codebox:update-settings-request", {
                            detail: {
                                roomCode: window.codeboxRoom.roomCode,
                                settings,
                            },
                        })
                    );
                }
            },
            // [CodeBlock] Return Host & Players back to Lobby (or preview lobby offline)
            onReturnToLobby: (roomCode) => {
                if (roomCode && window.codeboxRoom?.roomCode) {
                    document.dispatchEvent(
                        new CustomEvent("codebox:return-to-lobby-request", {
                            detail: { roomCode },
                        })
                    );
                }
                if (window.codeboxRoom) {
                    openLobby({
                        roomCode: window.codeboxRoom.roomCode || "E93K01",
                        maxPlayers: window.codeboxRoom.maxPlayers || 8,
                        players: window.codeboxRoom.players || [],
                        settings: window.codeboxRoom.settings,
                    });
                }
            },
        });
        return controller;
    }

    function openLoading(options = {}) {
        if (mainMenu) mainMenu.hidden = true;
        if (placeholderLobby) placeholderLobby.hidden = true;
        lobbySection.hidden = false;
        pendingRoomReady = false;
        loadingHandle = ensureMounted().renderLoading(options);
    }

    function openLobby(state) {
        if (mainMenu) mainMenu.hidden = true;
        if (placeholderLobby) placeholderLobby.hidden = true;
        lobbySection.hidden = false;
        loadingHandle = null;
        pendingRoomReady = false;
        document.dispatchEvent(new CustomEvent("codebox:codeblock-loading-complete"));
        ensureMounted().renderLobby({
            ...state,
            playerUrl: window.codeboxRoom?.playerUrl,
        });
    }

    // [CodeBlock] Show a non-lobby CodeBlock phase (instructions, round_intro)
    function openPhase(view) {
        if (mainMenu) mainMenu.hidden = true;
        if (placeholderLobby) placeholderLobby.hidden = true;
        lobbySection.hidden = false;
        loadingHandle = null;
        pendingRoomReady = false;
        ensureMounted().renderPhase(view);
    }

    function closeLobby() {
        if (exitModalOpen) closeExitModal();
        loadingHandle = null;
        pendingRoomReady = false;
        if (controller) {
            controller.unmount();
            controller = null;
        }
        lobbySection.hidden = true;
        if (mainMenu) mainMenu.hidden = false;
    }

    // [CodeBlock] Enter CodeBlock Loading Screen immediately on folder click
    document.addEventListener("codebox:codeblock-loading", () => {
        if (loadingHandle) return;
        openLoading({ minDurationMs: 2200 });
    });

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (loadingHandle) return;
        if (window.codeboxRoom?.gameMode !== "CodeBlock" || lobbySection.hidden) return;
        if (lobbySection.querySelector(".cb-modal-backdrop")) return;

        event.preventDefault();
        if (exitModalOpen) closeExitModal();
        else openExitModal();
    });

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;
        if (room?.gameMode !== "CodeBlock") return;

        window.codeboxRoom = { ...room, players: [] };

        // [CodeBlock] Hold transfer until the loading screen finishes its animation
        if (loadingHandle) {
            if (pendingRoomReady) return;
            pendingRoomReady = true;
            const activeHandle = loadingHandle;
            activeHandle.finish(() => {
                if (loadingHandle !== activeHandle || window.codeboxRoom?.gameMode !== "CodeBlock") {
                    return;
                }
                openLobby({
                    roomCode: window.codeboxRoom.roomCode,
                    maxPlayers: window.codeboxRoom.maxPlayers || 8,
                    players: window.codeboxRoom.players || [],
                    settings: window.codeboxRoom.settings,
                });
            });
            return;
        }

        openLobby({
            roomCode: room.roomCode,
            maxPlayers: room.maxPlayers || 8,
            players: [],
        });
    });

    document.addEventListener("codebox:player-joined", (event) => {
        if (window.codeboxRoom?.gameMode !== "CodeBlock") return;

        const update = event.detail;
        const players = Array.isArray(update.players) ? update.players : [];
        window.codeboxRoom.players = players;

        // Keep loading screen uninterrupted if a player joins before transition completes
        if (loadingHandle) return;

        openLobby({
            roomCode: window.codeboxRoom.roomCode,
            maxPlayers: update.maxPlayers || window.codeboxRoom.maxPlayers || 8,
            players,
        });
    });

    // [CodeBlock] Remove departed player block and update ready/leader state when a player leaves Lobby
    document.addEventListener("codebox:player-left", (event) => {
        if (window.codeboxRoom?.gameMode !== "CodeBlock") return;

        const update = event.detail;
        const players = Array.isArray(update.players) ? update.players : [];
        window.codeboxRoom.players = players;

        if (loadingHandle) return;

        openLobby({
            roomCode: window.codeboxRoom.roomCode,
            maxPlayers: update.maxPlayers || window.codeboxRoom.maxPlayers || 8,
            players,
        });
    });

    // [CodeBlock] Live-update Host Lobby when any player toggles READY
    document.addEventListener("codebox:player-ready-updated", (event) => {
        if (window.codeboxRoom?.gameMode !== "CodeBlock") return;

        const update = event.detail;
        const players = Array.isArray(update.players) ? update.players : [];
        window.codeboxRoom.players = players;

        if (loadingHandle) return;

        openLobby({
            roomCode: window.codeboxRoom.roomCode,
            maxPlayers: update.maxPlayers || window.codeboxRoom.maxPlayers || 8,
            players,
        });
    });

    // [CodeBlock] Handle live CodeBlock phase transitions (instructions, round_intro, question_active, question_reveal, lobby)
    document.addEventListener("codebox:codeblock-phase", (event) => {
        if (window.codeboxRoom?.gameMode !== "CodeBlock") return;
        const view = event.detail;
        if (Array.isArray(view.players)) {
            window.codeboxRoom.players = view.players;
        }
        if (view.settings) {
            window.codeboxRoom.settings = view.settings;
        }
        openPhase(view);
    });

    // [CodeBlock] Update live answered counter in-place on Host Question screen
    document.addEventListener("codebox:codeblock-answer-count", (event) => {
        if (window.codeboxRoom?.gameMode !== "CodeBlock" || !controller) return;
        const { answeredCount, totalConnected } = event.detail || {};
        controller.updateAnswerCount(answeredCount || 0, totalConnected || 1);
    });

    document.addEventListener("codebox:room-ended", () => {
        if (window.codeboxRoom?.gameMode === "CodeBlock" || !lobbySection.hidden) {
            window.codeboxRoom = null;
            closeLobby();
        }
    });

    document.addEventListener("codebox:loading-cancelled", event => {
        if (event.detail.gameMode === "CodeBlock") closeLobby();
    });

    // [CodeBlock] Offline visual previews:
    //   ?preview=codeblock-lobby&players=0..8&ready=0..7
    //   ?preview=codeblock-instructions
    //   ?preview=codeblock-round&round=1|2|3
    const params = new URLSearchParams(window.location.search);
    const previewMode = params.get("preview");
    if (previewMode === "codeblock-loading") {
        // [CodeBlock] Offline Host Loading Screen preview
        openLoading({ minDurationMs: 2200, previewLoop: true });
    } else if (previewMode === "codeblock-lobby") {
        const countParam = params.get("players");
        const parsedCount =
            countParam === null ? PREVIEW_PLAYERS.length : Number.parseInt(countParam, 10);
        const count = Number.isNaN(parsedCount)
            ? PREVIEW_PLAYERS.length
            : Math.max(0, Math.min(8, parsedCount));
        const readyParam = params.get("ready");
        const parsedReady =
            readyParam === null ? 0 : Number.parseInt(readyParam, 10);
        const readyCount = Number.isNaN(parsedReady) ? 0 : Math.max(0, parsedReady);

        let markedReady = 0;
        const previewPlayers = PREVIEW_PLAYERS.slice(0, count).map((player) => {
            if (player.role !== "lobby_host" && markedReady < readyCount) {
                markedReady += 1;
                return { ...player, ready: true };
            }
            return { ...player, ready: false };
        });

        window.codeboxRoom = {
            roomCode: "E93K01",
            gameMode: "CodeBlock",
            maxPlayers: 8,
            players: previewPlayers,
        };
        openLobby({
            roomCode: "E93K01",
            maxPlayers: 8,
            players: previewPlayers,
        });
    } else if (previewMode === "codeblock-instructions") {
        window.codeboxRoom = {
            roomCode: "E93K01",
            gameMode: "CodeBlock",
            maxPlayers: 8,
            players: PREVIEW_PLAYERS,
        };
        openPhase({
            phase: "instructions",
            roomCode: "E93K01",
            durationMs: 12000,
            startedAt: Date.now(),
        });
    } else if (previewMode === "codeblock-round") {
        const roundParam = Number.parseInt(params.get("round") || "1", 10);
        const round = Number.isNaN(roundParam) ? 1 : Math.max(1, Math.min(3, roundParam));
        window.codeboxRoom = {
            roomCode: "E93K01",
            gameMode: "CodeBlock",
            maxPlayers: 8,
            players: PREVIEW_PLAYERS,
        };
        openPhase({
            phase: "round_intro",
            roomCode: "E93K01",
            round,
            durationMs: 8000,
            startedAt: Date.now(),
        });
    } else if (previewMode === "codeblock-question" || previewMode === "codeblock-reveal") {
        // [CodeBlock] Offline Host Question / Reveal preview (Figma 25:2, supports &lang=python|javascript|java)
        const isReveal = previewMode === "codeblock-reveal";
        const rawLang = params.get("lang") || "python";
        const lang = ["python", "javascript", "java"].includes(rawLang) ? rawLang : "python";
        const PREVIEW_QUESTIONS = {
            python: {
                id: "py-e01",
                language: "python",
                difficulty: "easy",
                lines: [
                    "def add_bonus(score, bonus):",
                    "    total = 0",
                    "    if bonus > 0:",
                    "        {{blank}}",
                    "    return total",
                ],
                options: [
                    { id: "A", text: "total = score + bonus" },
                    { id: "B", text: "total == score + bonus" },
                    { id: "C", text: "total += score - bonus" },
                    { id: "D", text: 'total = "score + bonus"' },
                ],
                correctText: "total = score + bonus",
                explanation: "Use = to assign the sum of score and bonus to total.",
            },
            javascript: {
                id: "js-h01",
                language: "javascript",
                difficulty: "hard",
                lines: [
                    "function uniqueValues(items) {",
                    "  if (!Array.isArray(items)) {",
                    "    return [];",
                    "  }",
                    "  {{blank}}",
                ],
                options: [
                    { id: "A", text: "return [...new Set(items)];" },
                    { id: "B", text: "return [new Set(items)];" },
                    { id: "C", text: "return Set.from(items);" },
                    { id: "D", text: "return items.unique();" },
                ],
                correctText: "return [...new Set(items)];",
                explanation: "Spreading new Set(items) into an array removes duplicates cleanly.",
            },
            java: {
                id: "java-h03",
                language: "java",
                difficulty: "hard",
                lines: [
                    "Map<Character, Integer> countChars(String s) {",
                    "    Map<Character, Integer> map = new HashMap<>();",
                    "    for (char c : s.toCharArray()) {",
                    "        {{blank}}",
                    "    } return map;",
                ],
                options: [
                    { id: "A", text: "map.put(c, map.getOrDefault(c, 0) + 1);" },
                    { id: "B", text: "map.set(c, map.get(c) + 1);" },
                    { id: "C", text: "map.add(c, 1);" },
                    { id: "D", text: "map[c] = map[c] + 1;" },
                ],
                correctText: "map.put(c, map.getOrDefault(c, 0) + 1);",
                explanation: "HashMap uses .put() and .getOrDefault(key, 0) to safely increment counts.",
            },
        };
        const sampleQuestion = PREVIEW_QUESTIONS[lang];
        window.codeboxRoom = {
            roomCode: "E93K01",
            gameMode: "CodeBlock",
            maxPlayers: 8,
            players: PREVIEW_PLAYERS,
        };
        openPhase({
            phase: isReveal ? "question_reveal" : "question_active",
            roomCode: "E93K01",
            round: 1,
            twist: "standard",
            questionIndex: 1,
            questionsPerRound: 5,
            durationMs: isReveal ? 6000 : 20000,
            startedAt: Date.now(),
            answeredCount: 3,
            totalConnected: 8,
            question: sampleQuestion,
            reveal: isReveal
                ? {
                      correctOptionId: "A",
                      correctText: sampleQuestion.correctText,
                      explanation: sampleQuestion.explanation,
                      choiceCounts: { A: 5, B: 1, C: 2, D: 0 },
                      topScorer: { playerName: "Lorraine", totalDelta: 560 },
                      transfers: [],
                  }
                : null,
        });
    } else if (previewMode === "codeblock-tally" || previewMode === "codeblock-leaderboard") {
        // [CodeBlock] Offline Host Round Tally (Figma 33:2) & Final Leaderboard (Figma 32:2) previews
        const sampleStandings = [
            { playerId: "p1", playerName: "Jeff", rank: 1, totalScore: 980 },
            { playerId: "p2", playerName: "Anson", rank: 2, totalScore: 920 },
            { playerId: "p3", playerName: "Lars", rank: 3, totalScore: 860 },
            { playerId: "p4", playerName: "Jhervis", rank: 4, totalScore: 790 },
            { playerId: "p5", playerName: "Nathan", rank: 5, totalScore: 740 },
            { playerId: "p6", playerName: "Josh", rank: 6, totalScore: 680 },
            { playerId: "p7", playerName: "Amira", rank: 7, totalScore: 610 },
            { playerId: "p8", playerName: "Lorraine", rank: 8, totalScore: 540 },
        ];
        window.codeboxRoom = {
            roomCode: "E93K01",
            gameMode: "CodeBlock",
            maxPlayers: 8,
            players: PREVIEW_PLAYERS,
        };
        openPhase(
            previewMode === "codeblock-tally"
                ? {
                      phase: "round_tally",
                      roomCode: "E93K01",
                      round: 1,
                      badgeLabel: "ROUND 1 COMPLETE",
                      upNextText: "UP NEXT: ROUND 2 — DOUBLE",
                      durationMs: 5000,
                      startedAt: Date.now(),
                      standings: sampleStandings,
                  }
                : {
                      phase: "game_over",
                      roomCode: "E93K01",
                      standings: sampleStandings,
                  }
        );
    }
}

initializeCodeBlockLobby();
