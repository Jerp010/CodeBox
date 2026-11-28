const joinForm = document.querySelector("#join-form");
const nicknameInput = document.querySelector("#player-nickname");
const roomCodeInput = document.querySelector("#room-code");

const joinButton = document.querySelector("#join-button");
const joinStatus = document.querySelector("#join-status");

// [CodeBlock] Player Lobby mount container and bridge state
const pageWrapper = document.querySelector(".page-wrapper");
const codeblockRoot = document.querySelector("#codeblock-player-root");
let codeblockController = null;

let sessionEnded = false;

/*WEBSOCKET CONNECTION*/

// Local development: PWA runs separately, backend is on port 3000.
// Production/ngrok: PWA and backend share the same domain.

const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

// [CodeBlock] Use local WebSocket on localhost for local testing, ngrok otherwise
const wsUrl = isLocalhost
    ? "ws://localhost:3000"
    : "wss://gecko-uphold-timothy.ngrok-free.dev";

let ws;

function connectToServer() {
    updateStatus("Connecting to CodeBox server...");

    joinButton.disabled = true;

    ws = new WebSocket(wsUrl);

    ws.addEventListener("open", () => {
        console.log("Connected to CodeBox server.");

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

    // [CodeBlock] Live-update CodeBlock Player Lobby when another player joins or toggles READY
    else if (
        (response.type === "PLAYER_JOINED" ||
            response.type === "PLAYER_READY_UPDATED") &&
        window.codeboxPlayerSession?.gameMode === "CodeBlock" &&
        codeblockController
    ) {
        window.codeboxPlayerSession.players = response.players || [];
        codeblockController.renderLobby({
            roomCode: window.codeboxPlayerSession.roomCode,
            maxPlayers: response.maxPlayers || window.codeboxPlayerSession.maxPlayers || 8,
            players: response.players || [],
        });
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

    // [CodeBlock] Unmount CodeBlock Player Lobby and return to join screen status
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
                    console.log("[CodeBlock] Start game clicked by Room Leader");
                },
            });
        }
        const latest = window.codeboxPlayerSession || session;
        codeblockController.renderLobby({
            roomCode: latest.roomCode || session.roomCode,
            maxPlayers: latest.maxPlayers || session.maxPlayers || 8,
            players: latest.players || session.players || [],
        });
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

// [CodeBlock] Allow offline Player Lobby preview without a room
const codeblockParams = new URLSearchParams(window.location.search);
if (codeblockParams.get("preview") === "codeblock-lobby") {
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
} else {
    connectToServer();
}
