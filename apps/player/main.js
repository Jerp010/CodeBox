const joinForm = document.querySelector("#join-form");
const nicknameInput = document.querySelector("#player-nickname");
const roomCodeInput = document.querySelector("#room-code");

const joinButton = document.querySelector("#join-button");
const joinStatus = document.querySelector("#join-status");

// [CodeBlock] Player Lobby mount container, mid-game reconnect storage, and bridge state
const pageWrapper = document.querySelector(".page-wrapper");
const codeblockRoot = document.querySelector("#codeblock-player-root");
const ACTIVE_MATCH_STORAGE_KEY = "codebox_active_match";
const LAST_JOIN_STORAGE_KEY = "codebox_last_join";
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

function readLastJoinDetails() {
    try {
        const raw = window.localStorage?.getItem(LAST_JOIN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
            typeof parsed?.playerName === "string" &&
            parsed.playerName.trim() &&
            typeof parsed?.roomCode === "string" &&
            /^[A-Z0-9]{6}$/.test(parsed.roomCode)
        ) {
            return {
                playerName: parsed.playerName.trim(),
                roomCode: parsed.roomCode,
            };
        }
    } catch {
        // Ignore storage access errors
    }
    return null;
}

function saveLastJoinDetails(session) {
    if (!session?.playerName || !session?.roomCode) return;
    try {
        window.localStorage?.setItem(
            LAST_JOIN_STORAGE_KEY,
            JSON.stringify({
                playerName: session.playerName.trim(),
                roomCode: session.roomCode.trim().toUpperCase(),
            })
        );
    } catch {
        // Ignore storage access errors
    }
}

function clearLastJoinDetails() {
    try {
        window.localStorage?.removeItem(LAST_JOIN_STORAGE_KEY);
    } catch {
        // Ignore storage access errors
    }
}

let rememberedJoin = readLastJoinDetails();
if (rememberedJoin) {
    nicknameInput.value = rememberedJoin.playerName;
    roomCodeInput.value = rememberedJoin.roomCode;
}

function currentDetailsMatchRememberedJoin() {
    return rememberedJoin &&
        nicknameInput.value.trim() === rememberedJoin.playerName &&
        roomCodeInput.value.trim().toUpperCase() === rememberedJoin.roomCode;
}

function updateJoinButtonLabel() {
    joinButton.querySelector("span:first-child").textContent =
        currentDetailsMatchRememberedJoin() ? "RECONNECT" : "JOIN ROOM";
}

nicknameInput.addEventListener("input", updateJoinButtonLabel);
roomCodeInput.addEventListener("input", updateJoinButtonLabel);
updateJoinButtonLabel();

const browserLobby = document.querySelector("#browser-lobby");
const altc4StartButton = document.querySelector("#browser-altc4-start-game");
const altc4Status = document.querySelector("#browser-altc4-status");
const altc4RoleStatus = document.querySelector("#browser-altc4-role-status");
const altc4RoleButtons = document.querySelectorAll("[data-altc4-role]");

let sessionEnded = false;
let activePlayerSession = null;

/*WEBSOCKET CONNECTION*/

// Local development: PWA runs separately, backend is on port 3000.
// Production/ngrok: PWA and backend share the same domain.

const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
const wsUrl = `${wsProtocol}//${window.location.host}`;

let ws;

altc4StartButton.addEventListener("click", () => {
    if (
        !activePlayerSession ||
        activePlayerSession.gameMode !== "AltC4" ||
        activePlayerSession.role !== "lobby_host"
    ) {
        return;
    }

    if (!ws || ws.readyState !== WebSocket.OPEN) {
        altc4Status.textContent = "Connection lost. Please refresh the page.";
        return;
    }

    ws.send(JSON.stringify({
        type: "OPEN_ALT_C4_CONFIG",
        roomCode: activePlayerSession.roomCode,
        playerId: activePlayerSession.playerId
    }));
    altc4Status.textContent = "Opening settings in the host app...";
});

function connectToServer() {
    updateStatus("Connecting to CodeBox server...");

    joinButton.disabled = true;

    ws = new WebSocket(wsUrl);

    ws.addEventListener("open", () => {
        console.log("Connected to CodeBox server.");

        // [CodeBlock & TypeByte] Hybrid auto-rejoin: resume active match if player accidentally refreshed mid-game
        const savedMatch = readActiveMatchSession();
        if (savedMatch) {
            updateStatus("Reconnecting to your match...");
            joinButton.disabled = true;
            const rejoinType = savedMatch.gameMode === "TypeByte"
                ? "TYPEBYTE_REJOIN"
                : "CODEBLOCK_REJOIN";
            ws.send(
                JSON.stringify({
                    type: rejoinType,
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
    const isReconnect = currentDetailsMatchRememberedJoin();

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
    joinButton.querySelector("span:first-child").textContent =
        isReconnect ? "RECONNECTING..." : "JOINING...";

    updateStatus("Checking room details...");
});


/* SERVER RESPONSE HANDLER */

function handleAltC4Response(response) {
    if (activePlayerSession?.gameMode !== "AltC4" ||
        (response.roomCode && response.roomCode !== activePlayerSession.roomCode)) return;
    if (response.type === "ALT_C4_CONFIG_OPENED") {
        if (response.roomCode === activePlayerSession?.roomCode) {
            altc4Status.textContent = "Settings opened in the host app.";
        }
    }

    else if (response.type === "ALT_C4_CONFIG_ERROR") {
        const errorMessages = {
            ROOM_NOT_FOUND: "This room is no longer available.",
            ROOM_NOT_WAITING: "The game has already started.",
            ROOM_NOT_FULL: "Waiting for a second player to join.",
            PLAYER_NOT_IN_ROOM: "Your player session could not be verified.",
            UNAUTHORIZED: "Only the lobby host can configure the round.",
            HOST_UNAVAILABLE: "The Tauri host is not connected."
        };
        if (response.code === "ROOM_NOT_FULL") {
            altc4StartButton.disabled = true;
        }
        altc4Status.textContent = errorMessages[response.code] ||
            "Unable to open settings in the host app.";
    }

    else if (response.type === "ALT_C4_SETTINGS_APPLIED") {
        if (
            !activePlayerSession ||
            response.roomCode !== activePlayerSession.roomCode ||
            activePlayerSession.gameMode !== "AltC4" ||
            activePlayerSession.role !== "lobby_host"
        ) {
            return;
        }

        window.codeboxAltC4Settings = response.settings;
        showBrowserLobbyScreen("browser-lobby-altc4-role");
    }

}

function handleServerResponse(response) {
    handleAltC4Response(response);

    switch(response.type) {
        case "JOIN_SUCCESS":            handleJoinSuccess(response);           break;
        case "JOIN_ERROR":              handleJoinError(response);             break;
        case "ROOM_CLOSED":             handleRoomClosed(response);            break;
        case "LANGUAGE_SELECTED":       handleLanguageSelected(response);      break;
        case "LANGUAGE_ERROR":          handleLanguageError(response);         break;
        case "GAME_STARTED":            handleGameStarted(response);           break;
        case "START_GAME_ERROR":        handleStartGameError(response);        break;
        case "TYPEBYTE_READY_STATUS":     handleTypeByteReadyStatus(response);                          break;
        case "TYPEBYTE_COOLDOWN_START":   dispatchTypeByteEvent("typebyte:cooldown-start", response);   break;
        case "TYPEBYTE_COOLDOWN_TICK":    dispatchTypeByteEvent("typebyte:cooldown-tick", response);    break;
        case "TYPEBYTE_ROUND_START":      dispatchTypeByteEvent("typebyte:round-start", response);      break;
        case "TYPEBYTE_CHALLENGE_UPDATE": dispatchTypeByteEvent("typebyte:challenge-update", response); break;
        case "TYPEBYTE_TURN_ACTIVATED":   dispatchTypeByteEvent("typebyte:turn-activated", response);   break;
        case "TYPEBYTE_REJOIN_SUCCESS":   handleTypeByteRejoinSuccess(response);                        break;
        case "TYPEBYTE_PLAYER_ATTACK":    dispatchTypeByteEvent("typebyte:player-attack", response);    break;
        case "TYPEBYTE_BOSS_ATTACK":      dispatchTypeByteEvent("typebyte:boss-attack", response);      break;
        case "TYPEBYTE_NEXT_BOSS":        dispatchTypeByteEvent("typebyte:next-boss", response);        break;
        case "TYPEBYTE_TIMER_TICK":       dispatchTypeByteEvent("typebyte:timer-tick", response);       break;
        case "TYPEBYTE_GAME_OVER":        dispatchTypeByteEvent("typebyte:game-over", response);        break;
        case "REJOIN_ERROR":            handleRejoinError();                   break;
        case "HOST_PRIVILEGE_TRANSFERRED": handleHostPrivilegeTransferred(response); break;
        case "PLAYER_JOINED":
        case "PLAYER_LEFT":
        case "PLAYER_READY_UPDATED":    handleLobbyUpdate(response);           break;
        case "CODEBLOCK_PHASE":         handleCodeBlockPhase(response);        break;
        case "CODEBLOCK_ANSWER_LOCKED": handleCodeBlockAnswerLocked(response); break;
    }
}

/* JOIN SUCCESS */

// [CodeBlock] Clear stale mid-game session if rejoin expired or match returned to lobby
function handleRejoinError() {
    clearActiveMatchSession();
    pendingCodeBlockPhase = null;
    updateStatus("Connected! Enter your room details.");
    joinButton.disabled = false;
    updateJoinButtonLabel();
}

// [CodeBlock] Live-update CodeBlock Player Lobby when another player joins, leaves, or toggles READY
function handleLobbyUpdate(response) {
    updateAltC4LobbyPlayers(response);
    if(window.codeboxPlayerSession?.gameMode !== "CodeBlock" || !codeblockController){
        return;
    }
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

function handleHostPrivilegeTransferred(response) {
    if (!activePlayerSession || response.roomCode !== activePlayerSession.roomCode) {
        return;
    }

    const isNewHost = response.newHostId === activePlayerSession.playerId;
    activePlayerSession.role = isNewHost ? "lobby_host" : "player";
    window.codeboxPlayerSession.role = activePlayerSession.role;

    if (Array.isArray(response.players)) {
        activePlayerSession.players = response.players;
        window.codeboxPlayerSession.players = response.players;
    }

    if (activePlayerSession.gameMode === "AltC4" && isNewHost) {
        showBrowserLobbyScreen("browser-lobby-host-altc4");
    }

    if (
        activePlayerSession.gameMode === "CodeBlock" &&
        codeblockController &&
        Array.isArray(activePlayerSession.players)
    ) {
        codeblockController.renderLobby({
            roomCode: activePlayerSession.roomCode,
            maxPlayers: activePlayerSession.maxPlayers,
            players: activePlayerSession.players,
        });
    }

    document.dispatchEvent(
        new CustomEvent("codebox:host-privilege-transferred", {
            detail: {
                ...response,
                isNewHost,
            }
        })
    );

    updateStatus(response.message || "Host privileges were transferred.");
}

// [CodeBlock] Transition Player UI across live game phases (instructions, round_intro, question_active, question_reveal, lobby)
function handleCodeBlockPhase(response) {
    if(window.codeboxPlayerSession?.gameMode !== "CodeBlock") {
        return;
    }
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
function handleCodeBlockAnswerLocked(response) {
    if(window.codeboxPlayerSession?.gameMode !== "CodeBlock" && !codeblockController) {
        return;
    }
    codeblockController.markAnswerLocked(response.optionId, response.isCorrect);
}

function handleJoinSuccess(response) {

    console.log("Successfully joined room:", response);

    rememberedJoin = {
        playerName: response.playerName || nicknameInput.value.trim(),
        roomCode: response.roomCode,
    };
    saveLastJoinDetails(rememberedJoin);

    // Store the player's session information for the next screen.
    window.codeboxPlayerSession = response;
    activePlayerSession = response;
    delete window.codeboxAltC4Role;
    altc4RoleButtons.forEach((button) => {
        button.classList.remove("is-selected");
        button.setAttribute("aria-pressed", "false");
    });
    altc4RoleStatus.textContent = "";


    if (response.gameMode === "AltC4") {
        updateAltC4LobbyPlayers(response);
        showBrowserLobbyScreen(response.role === "lobby_host"
            ? "browser-lobby-host-altc4" : "browser-lobby-altc4");
    }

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


function showBrowserLobbyScreen(screenId) {
    document.querySelectorAll(".browser-lobby-screen").forEach((screen) => {
        screen.hidden = screen.id !== screenId;
    });
    browserLobby.hidden = false;
    pageWrapper.hidden = true;
    pageWrapper.style.display = "none";
}

function updateAltC4LobbyPlayers(update) {
    if (
        !activePlayerSession ||
        activePlayerSession.gameMode !== "AltC4" ||
        update.roomCode !== activePlayerSession.roomCode ||
        !Array.isArray(update.players)
    ) {
        return;
    }

    const me = update.players.find(player => player.playerId === activePlayerSession.playerId);
    if (me?.role) activePlayerSession.role = me.role;
    if (activePlayerSession.role !== "lobby_host") return;
    if (browserLobby.querySelector("#browser-lobby-host-altc4").hidden &&
        browserLobby.querySelector("#browser-lobby-altc4-role").hidden) {
        showBrowserLobbyScreen("browser-lobby-host-altc4");
    }
    activePlayerSession.players = update.players;
    window.codeboxPlayerSession.players = update.players;

    const hasTwoPlayers =
        update.players.length === activePlayerSession.maxPlayers &&
        activePlayerSession.maxPlayers === 2;
    altc4StartButton.disabled = !hasTwoPlayers;
    altc4Status.textContent = hasTwoPlayers
        ? ""
        : `Waiting for a second player (${update.players.length}/2).`;
}

altc4RoleButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const role = button.dataset.altc4Role;
        if (!role) {
            return;
        }

        window.codeboxAltC4Role = role;
        altc4RoleButtons.forEach((roleButton) => {
            const isSelected = roleButton === button;
            roleButton.classList.toggle("is-selected", isSelected);
            roleButton.setAttribute("aria-pressed", String(isSelected));
        });

        altc4RoleStatus.textContent =
            `${button.textContent.trim()} selected.`;
    });
});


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
    updateJoinButtonLabel();

}

function handleLanguageSelected(response) {
    document.dispatchEvent(
        new CustomEvent("typebyte:language-selected", { detail: response })
    );
}

function handleLanguageError(response) {
    document.dispatchEvent(
        new CustomEvent("typebyte:language-error", { detail: response })
    );
}

function handleGameStarted(response) {
    if (response?.gameMode === "TypeByte" && window.codeboxPlayerSession?.playerId) {
        saveActiveMatchSession(window.codeboxPlayerSession);
    }
    document.dispatchEvent(
        new CustomEvent("codebox:game-started", { detail: response })
    );
}

function handleTypeByteRejoinSuccess(response) {
    window.codeboxPlayerSession = response;
    saveActiveMatchSession(response);
    document.dispatchEvent(
        new CustomEvent("typebyte:rejoin-success", { detail: response })
    );
}

function handleStartGameError(response) {
    document.dispatchEvent(
        new CustomEvent("codebox:start-game-error", { detail: response })
    );
}

function handleTypeByteReadyStatus(response) {
    document.dispatchEvent(
        new CustomEvent("typebyte:ready-status", { detail: response })
    );
}

function dispatchTypeByteEvent(eventName, response) {
    document.dispatchEvent(
        new CustomEvent(eventName, { detail: response })
    );
}

function handleRoomClosed(response) {
    console.log("Room closed:", response);

    sessionEnded = true;
    activePlayerSession = null;
    browserLobby.hidden = true;

    // [CodeBlock & TypeByte] Clear active match storage, unmount Player UIs, and return to join screen status
    clearActiveMatchSession();
    clearLastJoinDetails();
    rememberedJoin = null;
    pendingCodeBlockPhase = null;
    closeCodeBlockPlayerLobby();
    document.dispatchEvent(
        new CustomEvent("codebox:room-closed", { detail: response })
    );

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

// ==== for Typebyte only ====
document.addEventListener("typebyte:select-language", (event) => {
    if(!ws || ws.readyState !== WebSocket.OPEN) {
        return;
    }

    ws.send(JSON.stringify({
        type:     "SELECT_LANGUAGE",
        roomCode: event.detail.roomCode,
        language: event.detail.language,
    }));
});

document.addEventListener("codebox:start-game-request", (event) => {
    if(!ws || ws.readyState !== WebSocket.OPEN) {
        return;
    }

    ws.send(JSON.stringify({
        type:    "START_GAME",
        roomCode: event.detail.roomCode,
    }));
});

document.addEventListener("typebyte:submit-code", (event) => {
    if(!ws || ws.readyState !== WebSocket.OPEN) {
        return;
    }

    ws.send(JSON.stringify({
        type:        "TYPEBYTE_SUBMIT_CODE",
        roomCode:    event.detail.roomCode,
        typed:       event.detail.typed,
        challengeId: event.detail.challengeId,
    }));
});
