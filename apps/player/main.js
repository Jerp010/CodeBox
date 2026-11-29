const joinForm = document.querySelector("#join-form");
const nicknameInput = document.querySelector("#player-nickname");
const roomCodeInput = document.querySelector("#room-code");

const joinButton = document.querySelector("#join-button");
const joinStatus = document.querySelector("#join-status");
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

const wsUrl = "wss://gecko-uphold-timothy.ngrok-free.dev";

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

    else if (response.type === "PLAYER_JOINED") {
        updateAltC4LobbyPlayers(response);
    }

    else if (response.type === "ALT_C4_CONFIG_OPENED") {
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
            UNAUTHORIZED: "Only the lobby host can start the game.",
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


/* JOIN SUCCESS */

function handleJoinSuccess(response) {

    console.log("Successfully joined room:", response);

    delete window.codeboxAltC4Role;
    altc4RoleButtons.forEach((button) => {
        button.classList.remove("is-selected");
        button.setAttribute("aria-pressed", "false");
    });
    altc4RoleStatus.textContent = "";

    // Store the player's session information for the next screen.
    window.codeboxPlayerSession = response;
    activePlayerSession = response;

    if (response.gameMode === "AltC4" && response.role === "lobby_host") {
        updateAltC4LobbyPlayers(response);
    }

    // Let other player-side scripts know that joining succeeded.
    document.dispatchEvent(
        new CustomEvent("codebox:join-success", {
            detail: response
        })
    );

    const lobbyScreenByMode = {
        CodeBlock: {
            player: "browser-lobby-codeblock",
            host: "browser-lobby-host-codeblock"
        },
        TypeByte: {
            player: "browser-lobby-typebyte",
            host: "browser-lobby-host-typebyte"
        },
        AltC4: {
            player: "browser-lobby-altc4",
            host: "browser-lobby-host-altc4"
        }
    };
    const modeScreens = lobbyScreenByMode[response.gameMode];
    const lobbyRole = response.role === "lobby_host" ? "host" : "player";
    const lobbyScreenId = modeScreens?.[lobbyRole];

    if (lobbyScreenId) {
        showBrowserLobbyScreen(lobbyScreenId);
        return;
    }

    updateStatus(`Successfully joined ${response.roomCode}!`);

    joinButton.querySelector("span:first-child").textContent = "JOINED";

}

function showBrowserLobbyScreen(screenId) {
    document.querySelectorAll(".browser-lobby-screen").forEach((screen) => {
        screen.hidden = screen.id !== screenId;
    });
    browserLobby.hidden = false;
    document.querySelector(".page-wrapper").hidden = true;
}

function updateAltC4LobbyPlayers(update) {
    if (
        !activePlayerSession ||
        activePlayerSession.gameMode !== "AltC4" ||
        activePlayerSession.role !== "lobby_host" ||
        update.roomCode !== activePlayerSession.roomCode ||
        !Array.isArray(update.players)
    ) {
        return;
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
    joinButton.querySelector("span:first-child").textContent = "JOIN ROOM";

}

function handleRoomClosed(response) {
    console.log("Room closed:", response);

    sessionEnded = true;

    updateStatus(
        response.message || "The host has ended this session."
    );

    joinButton.disabled = true;
    joinButton.querySelector("span:first-child").textContent = "SESSION ENDED";
}


/* STATUS DISPLAY */

function updateStatus(message) {
    joinStatus.textContent = message;
}

connectToServer();
