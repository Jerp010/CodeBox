const joinForm = document.querySelector("#join-form");
const nicknameInput = document.querySelector("#player-nickname");
const roomCodeInput = document.querySelector("#room-code");

const joinButton = document.querySelector("#join-button");
const joinStatus = document.querySelector("#join-status");

// [CodeBlock] Player Lobby mount container, mid-game reconnect storage, and bridge state
const pageWrapper = document.querySelector(".page-wrapper");
const codeblockRoot = document.querySelector("#codeblock-player-root");
const ACTIVE_MATCH_STORAGE_KEY = "codebox_active_match";
let codeblockController = null;
let pendingCodeBlockPhase = null;

function readActiveMatchSession() {
    try {
        const raw = window.sessionStorage?.getItem(ACTIVE_MATCH_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed?.roomCode && parsed?.playerId) return parsed;
    } catch {
        // Ignore storage access errors
    }
    return null;
}

function saveActiveMatchSession(session) {
    if (!session?.roomCode || !session?.playerId) return;
    try {
        window.sessionStorage?.setItem(
            ACTIVE_MATCH_STORAGE_KEY,
            JSON.stringify({
                roomCode: session.roomCode,
                playerId: session.playerId,
                playerName: session.playerName || "",
                gameMode: session.gameMode || "CodeBlock",
            })
        );
    } catch {
        // Ignore storage access errors
    }
}

function clearActiveMatchSession() {
    try {
        window.sessionStorage?.removeItem(ACTIVE_MATCH_STORAGE_KEY);
    } catch {
        // Ignore storage access errors
    }
}

let sessionEnded = false;

/*WEBSOCKET CONNECTION*/

// Local development: PWA runs separately, backend is on port 3000.
// Production/ngrok: PWA and backend share the same domain.

const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

// [CodeBlock] Use local/LAN WebSocket on localhost or private Wi-Fi IPs, ngrok otherwise
const isPrivateLan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
    window.location.hostname
);
const wsUrl = isLocalhost
    ? "ws://localhost:3000"
    : isPrivateLan
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`
      : "wss://gecko-uphold-timothy.ngrok-free.dev";

let ws;

function connectToServer() {
    updateStatus("Connecting to CodeBox server...");

    joinButton.disabled = true;

    ws = new WebSocket(wsUrl);

    ws.addEventListener("open", () => {
        console.log("Connected to CodeBox server.");

        // [CodeBlock] Hybrid auto-rejoin: resume active match if player accidentally refreshed mid-game
        const savedMatch = readActiveMatchSession();
        if (savedMatch) {
            updateStatus("Reconnecting to your match...");
            joinButton.disabled = true;
            ws.send(
                JSON.stringify({
                    type: "CODEBLOCK_REJOIN",
                    roomCode: savedMatch.roomCode,
                    playerId: savedMatch.playerId,
                })
            );
            return;
        }

        updateStatus("Connected! Enter your room details.");
        joinButton.disabled = false;
    });

    ws.addEventListener("message", (event) => {
        let response;

        try {
            response = JSON.parse(event.data);
        } catch (error) {
            // The backend currently sends a plain-text welcome message.
            console.log("Server message:", event.data);
            return;
        }

        console.log("Server response:", response);

        handleServerResponse(response);
    });

    ws.addEventListener("close", () => {
        console.log("Disconnected from CodeBox server.");

        if (!sessionEnded) {
            updateStatus("Connection lost. Please refresh the page.");
        }

        joinButton.disabled = true;
    });

    ws.addEventListener("error", (error) => {
        console.error("WebSocket connection error:", error);

        updateStatus("Unable to connect to CodeBox server.");
        joinButton.disabled = true;
    });
}


/* FORM SUBMISSION */

joinForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const playerName = nicknameInput.value.trim();
    const roomCode = roomCodeInput.value.trim().toUpperCase();

    if (!playerName || !roomCode) {
        updateStatus("Please complete both fields.");
        return;
    }

    if (roomCode.length !== 6) {
        updateStatus("Room code must contain 6 characters.");
        return;
    }

    if (!ws || ws.readyState !== WebSocket.OPEN) {
        updateStatus("Not connected to the server. Please refresh.");
        return;
    }

    const joinRequest = {
        type: "JOIN_ROOM",
        roomCode: roomCode,
        playerName: playerName
    };

    ws.send(JSON.stringify(joinRequest));

    joinButton.disabled = true;
    joinButton.querySelector("span:first-child").textContent = "JOINING...";

    updateStatus("Checking room details...");
});


/* SERVER RESPONSE HANDLER */

function handleServerResponse(response) {

    if (response.type === "JOIN_SUCCESS") {
        handleJoinSuccess(response);
    }

    else if (response.type === "JOIN_ERROR") {
        handleJoinError(response);
    }

    else if (response.type === "ROOM_CLOSED") {
        handleRoomClosed(response);
    }

    // [CodeBlock] Clear stale mid-game session if rejoin expired or match returned to lobby
    else if (response.type === "REJOIN_ERROR") {
        clearActiveMatchSession();
        pendingCodeBlockPhase = null;
        updateStatus("Connected! Enter your room details.");
        joinButton.disabled = false;
        joinButton.querySelector("span:first-child").textContent = "JOIN ROOM";
    }

    // [CodeBlock] Live-update CodeBlock Player Lobby when another player joins, leaves, or toggles READY
    else if (
        (response.type === "PLAYER_JOINED" ||
            response.type === "PLAYER_LEFT" ||
            response.type === "PLAYER_READY_UPDATED") &&
        window.codeboxPlayerSession?.gameMode === "CodeBlock" &&
        codeblockController
    ) {
        const players = response.players || [];
        window.codeboxPlayerSession.players = players;
        const me = players.find(
            (p) => p.playerId === window.codeboxPlayerSession.playerId
        );
        if (me?.role) {
            window.codeboxPlayerSession.role = me.role;
        }
        codeblockController.renderLobby({
            roomCode: window.codeboxPlayerSession.roomCode,
            maxPlayers: response.maxPlayers || window.codeboxPlayerSession.maxPlayers || 8,
            players,
        });
    }

    // [CodeBlock] Transition Player UI across live game phases (instructions, round_intro, question_active, question_reveal, lobby)
    else if (
        response.type === "CODEBLOCK_PHASE" &&
        window.codeboxPlayerSession?.gameMode === "CodeBlock"
    ) {
        if (Array.isArray(response.players)) {
            window.codeboxPlayerSession.players = response.players;
            const me = response.players.find(
                (p) => p.playerId === window.codeboxPlayerSession.playerId
            );
            if (me?.role) {
                window.codeboxPlayerSession.role = me.role;
            }
        }
        if (response.phase && response.phase !== "lobby") {
            saveActiveMatchSession(window.codeboxPlayerSession);
        } else {
            clearActiveMatchSession();
        }
        if (codeblockController) {
            codeblockController.renderPhase(response);
        } else {
            // Buffer phase if controller is still finishing async mount during auto-rejoin
            pendingCodeBlockPhase = response;
        }
    }

    // [CodeBlock] Confirm locked answer + immediate correctness on Player Answers screen
    else if (
        response.type === "CODEBLOCK_ANSWER_LOCKED" &&
        window.codeboxPlayerSession?.gameMode === "CodeBlock" &&
        codeblockController
    ) {
        codeblockController.markAnswerLocked(response.optionId, response.isCorrect);
    }

}


/* JOIN SUCCESS */

function handleJoinSuccess(response) {

    console.log("Successfully joined room:", response);

    // Store the player's session information for the next screen.
    window.codeboxPlayerSession = response;

    updateStatus(`Successfully joined ${response.roomCode}!`);

    joinButton.querySelector("span:first-child").textContent = "JOINED";

    // Let other player-side scripts know that joining succeeded.
    document.dispatchEvent(
        new CustomEvent("codebox:join-success", {
            detail: response
        })
    );

    // [CodeBlock] Mount CodeBlock Player Lobby when joining a CodeBlock room
    if (response.gameMode === "CodeBlock") {
        openCodeBlockPlayerLobby(response);
    }

}


/* JOIN ERROR */

function handleJoinError(response) {

    const errorMessages = {
        ROOM_NOT_FOUND: "Room code not found. Check your code and try again.",
        ROOM_FULL: "This room is already full.",
        ROOM_NOT_WAITING: "This room is no longer accepting players.",
        ALREADY_JOINED: "You have already joined this room.",
        INVALID_PLAYER_NAME: "Please enter a valid nickname."
    };

    const message = errorMessages[response.code] ||
        "Something went wrong. Please try again.";

    updateStatus(message);

    joinButton.disabled = false;
    joinButton.querySelector("span:first-child").textContent = "JOIN ROOM";

}

function handleRoomClosed(response) {
    console.log("Room closed:", response);

    sessionEnded = true;

    // [CodeBlock] Clear active match storage, unmount Player Lobby, and return to join screen status
    clearActiveMatchSession();
    pendingCodeBlockPhase = null;
    closeCodeBlockPlayerLobby();

    updateStatus(
        response.message || "The host has ended this session."
    );

    joinButton.disabled = true;
    joinButton.querySelector("span:first-child").textContent = "SESSION ENDED";
}


// [CodeBlock] Mount / unmount helpers + offline preview (?preview=codeblock-lobby&players=0..8&role=player|leader)
async function openCodeBlockPlayerLobby(session) {
    if (!codeblockRoot) return;
    try {
        const moduleUrl = new URL(
            "../../games/codeblock/player/index.js",
            import.meta.url
        ).href;
        const { mountCodeBlockPlayer } = await import(moduleUrl);
        if (pageWrapper) {
            pageWrapper.hidden = true;
            pageWrapper.style.display = "none";
        }
        codeblockRoot.hidden = false;
        if (!codeblockController) {
            codeblockController = mountCodeBlockPlayer(codeblockRoot, session, {
                onToggleReady: (ready) => {
                    const activeSession = window.codeboxPlayerSession;
                    if (
                        ws &&
                        ws.readyState === WebSocket.OPEN &&
                        activeSession?.roomCode
                    ) {
                        console.log("[CodeBlock] Sending PLAYER_READY:", activeSession.roomCode, Boolean(ready));
                        ws.send(
                            JSON.stringify({
                                type: "PLAYER_READY",
                                roomCode: activeSession.roomCode,
                                ready: Boolean(ready),
                            })
                        );
                    } else {
                        console.warn("[CodeBlock] Could not send PLAYER_READY (socket not open or preview mode).");
                    }
                },
                onStartGame: () => {
                    // [CodeBlock] Room Leader starts the CodeBlock game
                    const activeSession = window.codeboxPlayerSession;
                    if (
                        ws &&
                        ws.readyState === WebSocket.OPEN &&
                        activeSession?.roomCode
                    ) {
                        ws.send(
                            JSON.stringify({
                                type: "CODEBLOCK_START",
                                roomCode: activeSession.roomCode,
                            })
                        );
                    }
                },
                onSubmitAnswer: (optionId) => {
                    // [CodeBlock] Submit player's locked A/B/C/D answer to server (or simulate instant feedback in preview)
                    const activeSession = window.codeboxPlayerSession;
                    if (
                        ws &&
                        ws.readyState === WebSocket.OPEN &&
                        activeSession?.roomCode
                    ) {
                        ws.send(
                            JSON.stringify({
                                type: "CODEBLOCK_ANSWER",
                                roomCode: activeSession.roomCode,
                                optionId,
                            })
                        );
                    } else if (codeblockPreview === "codeblock-answer") {
                        codeblockController?.markAnswerLocked(optionId, optionId === "A");
                    }
                },
            });
        }
        const latest = window.codeboxPlayerSession || session;
        if (pendingCodeBlockPhase) {
            const buffered = pendingCodeBlockPhase;
            pendingCodeBlockPhase = null;
            codeblockController.renderPhase(buffered);
        } else {
            codeblockController.renderLobby({
                roomCode: latest.roomCode || session.roomCode,
                maxPlayers: latest.maxPlayers || session.maxPlayers || 8,
                players: latest.players || session.players || [],
            });
        }
    } catch (error) {
        console.error("[CodeBlock] Failed to mount Player Lobby:", error);
        updateStatus(
            `Joined ${session.roomCode}, but failed to load the CodeBlock lobby. Restart node server/server.js and hard-refresh.`
        );
    }
}

function closeCodeBlockPlayerLobby() {
    if (codeblockController) {
        codeblockController.unmount();
        codeblockController = null;
    }
    if (codeblockRoot) codeblockRoot.hidden = true;
    if (pageWrapper) {
        pageWrapper.hidden = false;
        pageWrapper.style.display = "";
    }
}

const CODEBLOCK_PREVIEW_PLAYERS = [
    { playerId: "p1", playerName: "Lorraine", role: "lobby_host" },
    { playerId: "p2", playerName: "Jhervis", role: "player" },
    { playerId: "p3", playerName: "Nathan", role: "player" },
    { playerId: "p4", playerName: "Amira", role: "player" },
    { playerId: "p5", playerName: "Josh", role: "player" },
    { playerId: "p6", playerName: "Lars", role: "player" },
    { playerId: "p7", playerName: "Jeff", role: "player" },
    { playerId: "p8", playerName: "Anson", role: "player" },
];

// [CodeBlock] Mixed-case, spaced, short, and 20-char preview names (?preview=codeblock-lobby&long=1)
const CODEBLOCK_LONG_PREVIEW_PLAYERS = [
    { playerId: "p1", playerName: "AlexandriaTheGreat99", role: "lobby_host" },
    { playerId: "p2", playerName: "Christopher", role: "player" },
    { playerId: "p3", playerName: "John Doe", role: "player" },
    { playerId: "p4", playerName: "jhervis", role: "player" },
    { playerId: "p5", playerName: "JR", role: "player" },
    { playerId: "p6", playerName: "McLovin", role: "player" },
    { playerId: "p7", playerName: "Max", role: "player" },
    { playerId: "p8", playerName: "CodeBlockChampion26", role: "player" },
];


/* STATUS DISPLAY */

function updateStatus(message) {
    joinStatus.textContent = message;
}

// [CodeBlock] Allow offline Player previews without a room:
//   ?preview=codeblock-lobby&players=0..8&role=player|leader&long=1
//   ?preview=codeblock-interstitial&phase=instructions|round&round=1|2|3&role=player|leader
const codeblockParams = new URLSearchParams(window.location.search);
const codeblockPreview = codeblockParams.get("preview");
if (codeblockPreview === "codeblock-lobby") {
    const countParam = codeblockParams.get("players");
    const parsed = countParam === null ? 8 : Number.parseInt(countParam, 10);
    const count = Number.isNaN(parsed) ? 8 : Math.max(0, Math.min(8, parsed));
    const role = codeblockParams.get("role") === "leader" ? "lobby_host" : "player";
    const sourceList =
        codeblockParams.get("long") === "1"
            ? CODEBLOCK_LONG_PREVIEW_PLAYERS
            : CODEBLOCK_PREVIEW_PLAYERS;
    const previewPlayers = sourceList.slice(0, count);
    openCodeBlockPlayerLobby({
        roomCode: "E93K01",
        gameMode: "CodeBlock",
        maxPlayers: 8,
        playerId: role === "lobby_host" ? "p1" : "p2",
        playerName: role === "lobby_host" ? previewPlayers[0]?.playerName || "Lorraine" : previewPlayers[1]?.playerName || "Jhervis",
        role,
        players: previewPlayers,
    });
} else if (codeblockPreview === "codeblock-interstitial") {
    const role = codeblockParams.get("role") === "leader" ? "lobby_host" : "player";
    const phase = codeblockParams.get("phase") === "round" ? "round_intro" : "instructions";
    const roundParsed = Number.parseInt(codeblockParams.get("round") || "1", 10);
    const round = Number.isNaN(roundParsed) ? 1 : Math.max(1, Math.min(3, roundParsed));
    const previewSession = {
        roomCode: "E93K01",
        gameMode: "CodeBlock",
        maxPlayers: 8,
        playerId: role === "lobby_host" ? "p1" : "p2",
        playerName: role === "lobby_host" ? "Lorraine" : "Jhervis",
        role,
        players: CODEBLOCK_PREVIEW_PLAYERS,
    };
    window.codeboxPlayerSession = previewSession;
    openCodeBlockPlayerLobby(previewSession).then(() => {
        codeblockController?.renderPhase({
            phase,
            round,
            durationMs: phase === "instructions" ? 12000 : 8000,
            startedAt: Date.now(),
            players: CODEBLOCK_PREVIEW_PLAYERS,
        });
    });
} else if (codeblockPreview === "codeblock-answer" || codeblockPreview === "codeblock-reveal") {
    // [CodeBlock] Offline Player Answer / Reveal preview (Figma 4:59)
    const isReveal = codeblockPreview === "codeblock-reveal";
    const previewSession = {
        roomCode: "E93K01",
        gameMode: "CodeBlock",
        maxPlayers: 8,
        playerId: "p2",
        playerName: "Jhervis",
        role: "player",
        players: CODEBLOCK_PREVIEW_PLAYERS,
    };
    window.codeboxPlayerSession = previewSession;
    openCodeBlockPlayerLobby(previewSession).then(() => {
        codeblockController?.renderPhase({
            phase: isReveal ? "question_reveal" : "question_active",
            round: 1,
            twist: "standard",
            questionIndex: 1,
            questionsPerRound: 5,
            durationMs: isReveal ? 6000 : 20000,
            startedAt: Date.now(),
            ownScore: isReveal ? 540 : 0,
            ownAnswer: isReveal ? "A" : null,
            question: {
                id: "py-e01",
                options: [
                    { id: "A", text: "total = score + bonus" },
                    { id: "B", text: "total == score + bonus" },
                    { id: "C", text: "total += score - bonus" },
                    { id: "D", text: 'total = "score + bonus"' },
                ],
            },
            reveal: isReveal
                ? {
                      correctOptionId: "A",
                      correctText: "total = score + bonus",
                      explanation: "Use = to assign the sum of score and bonus to total.",
                      transfers: [],
                  }
                : null,
            ownResult: isReveal
                ? {
                      optionId: "A",
                      correct: true,
                      totalDelta: 540,
                      stealDelta: 0,
                      totalScore: 540,
                  }
                : null,
        });
    });
} else if (codeblockPreview === "codeblock-tally") {
    // [CodeBlock] Offline Player Round Tally preview
    const previewSession = {
        roomCode: "E93K01",
        gameMode: "CodeBlock",
        maxPlayers: 8,
        playerId: "p2",
        playerName: "Jhervis",
        role: "player",
        players: CODEBLOCK_PREVIEW_PLAYERS,
    };
    window.codeboxPlayerSession = previewSession;
    openCodeBlockPlayerLobby(previewSession).then(() => {
        codeblockController?.renderPhase({
            phase: "round_tally",
            round: 1,
            durationMs: 6000,
            startedAt: Date.now(),
            upNextText: "UP NEXT: ROUND 2 — DOUBLE",
        });
    });
} else {
    connectToServer();
}
