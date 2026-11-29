function initializeAltC4Lobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-altc4");
    const gamePlaceholder = document.querySelector("#altc4-game-placeholder");
    const roomDisplay = document.querySelector(".altc4-room-display");
    const roomTitle = document.querySelector("#altc4-room-title");
    const roomCodePanel = document.querySelector("#altc4-room-code-panel");
    const roomCodeDisplay = document.querySelector("#altc4-room-code");
    const roleSelectionStatus = document.querySelector(
        "#altc4-role-selection-status"
    );
    const roleSelectionCountdown = document.querySelector(
        "#altc4-role-selection-countdown"
    );
    const playerSlots = Array.from(lobby.querySelectorAll(".altc4-player-slot"));
    const settingsDialog = document.querySelector("#altc4-settings-dialog");
    const settingsForm = document.querySelector("#altc4-settings-form");
    const durationInput = document.querySelector("#altc4-duration");
    const durationValue = document.querySelector("#altc4-duration-value");
    const panelsInput = document.querySelector("#altc4-panels");
    const panelsValue = document.querySelector("#altc4-panels-value");
    const closeSettingsButton = document.querySelector(".altc4-settings-close");
    const applySettingsButton = document.querySelector(".altc4-settings-apply");
    const settingsStatus = document.querySelector("#altc4-settings-status");

    let activeRoomCode = null;
    let displayTimer = null;
    let roleSelectionTimer = null;
    let pendingSettings = null;

    closeSettingsButton.addEventListener("click", () => {
        settingsDialog.close();
    });

    settingsDialog.addEventListener("cancel", (event) => {
        if (pendingSettings) {
            event.preventDefault();
        }
    });

    durationInput.addEventListener("input", () => {
        durationValue.value = `${durationInput.value} minutes`;
    });

    panelsInput.addEventListener("input", () => {
        panelsValue.value = `${panelsInput.value} panels`;
    });

    settingsForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const selectedLanguage = settingsForm.querySelector(
            'input[name="language"]:checked'
        );

        if (!selectedLanguage) {
            console.error("Alt+C4 settings require a selected language.");
            return;
        }

        if (!activeRoomCode) {
            settingsStatus.textContent = "The Alt+C4 room is no longer active.";
            return;
        }

        pendingSettings = {
            durationMinutes: Number(durationInput.value),
            panels: Number(panelsInput.value),
            language: selectedLanguage.value
        };

        applySettingsButton.disabled = true;
        closeSettingsButton.disabled = true;
        settingsStatus.textContent = "Sending settings to the browser host...";
        document.dispatchEvent(new CustomEvent("codebox:apply-altc4-settings", {
            detail: {
                roomCode: activeRoomCode,
                settings: pendingSettings
            }
        }));
    });

    function showRoomCode() {
        if (!activeRoomCode) {
            return;
        }

        roomTitle.hidden = true;
        roomCodePanel.hidden = false;
        displayTimer = window.setTimeout(showLobbyTitle, 10_000);
    }

    function showLobbyTitle() {
        if (!activeRoomCode) {
            return;
        }

        roomTitle.hidden = false;
        roomCodePanel.hidden = true;
        displayTimer = window.setTimeout(showRoomCode, 3_000);
    }

    function startDisplayCycle() {
        window.clearTimeout(displayTimer);
        showLobbyTitle();
    }

    function stopRoleSelectionCountdown() {
        window.clearInterval(roleSelectionTimer);
        roleSelectionTimer = null;
    }

    function startRoleSelectionCountdown() {
        window.clearTimeout(displayTimer);
        displayTimer = null;
        stopRoleSelectionCountdown();

        roomDisplay.classList.add("is-selecting-role");
        roomTitle.hidden = true;
        roomCodePanel.hidden = true;
        roleSelectionStatus.hidden = false;

        let secondsRemaining = 10;
        roleSelectionCountdown.value = String(secondsRemaining);
        roleSelectionTimer = window.setInterval(() => {
            secondsRemaining -= 1;
            roleSelectionCountdown.value = String(secondsRemaining);

            if (secondsRemaining === 0) {
                stopRoleSelectionCountdown();
                lobby.hidden = true;
                gamePlaceholder.hidden = false;
            }
        }, 1000);
    }

    function renderPlayers(players) {
        if (!Array.isArray(players) || players.length > playerSlots.length) {
            console.error("Invalid Alt+C4 player list:", players);
            return;
        }

        playerSlots.forEach((slot, index) => {
            const player = players[index];
            const playerName = typeof player?.playerName === "string"
                ? player.playerName.trim()
                : "";
            const playerImage = slot.querySelector(".altc4-player-image");
            const playerNameDisplay = slot.querySelector(".altc4-player-name");
            const isOnline = Boolean(playerName);

            if (!playerImage || !playerNameDisplay) {
                console.error("Alt+C4 player slot is missing its display elements:", slot);
                return;
            }

            playerImage.src = isOnline
                ? "./assets/images/player-online.png"
                : "./assets/images/player-offline.png";
            playerImage.alt = isOnline
                ? `${playerName} has joined`
                : `Player ${index + 1} is waiting to join`;
            playerNameDisplay.textContent = playerName;
            slot.classList.toggle("is-online", isOnline);
        });
    }

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if (room.gameMode !== "AltC4") {
            return;
        }

        if (typeof room.roomCode !== "string" || !room.roomCode || room.maxPlayers !== 2) {
            console.error("Invalid Alt+C4 room information; this mode requires exactly two player slots:", room);
            return;
        }

        activeRoomCode = room.roomCode;
        window.codeboxRoom = { ...room, players: [] };
        roomCodeDisplay.textContent = room.roomCode;
        stopRoleSelectionCountdown();
        roomDisplay.classList.remove("is-selecting-role");
        roleSelectionStatus.hidden = true;
        gamePlaceholder.hidden = true;
        renderPlayers([]);
        startDisplayCycle();

        mainMenu.hidden = true;
        document.querySelector("#lobby-placeholder").hidden = true;
        document.querySelector("#lobby-typbyt").hidden = true;
        document.querySelector("#lobby-cdblck").hidden = true;
        lobby.hidden = false;
    });

    document.addEventListener("codebox:player-joined", (event) => {
        const update = event.detail;

        if (!activeRoomCode || window.codeboxRoom?.gameMode !== "AltC4") {
            return;
        }

        if (!Array.isArray(update.players) || update.maxPlayers !== 2) {
            console.error("Invalid Alt+C4 player update:", update);
            return;
        }

        window.codeboxRoom.players = update.players;
        renderPlayers(update.players);
    });

    document.addEventListener("codebox:open-altc4-config", (event) => {
        const request = event.detail;

        if (
            !activeRoomCode ||
            request.roomCode !== activeRoomCode ||
            window.codeboxRoom?.gameMode !== "AltC4"
        ) {
            return;
        }

        if (!settingsDialog.open) {
            settingsStatus.textContent = "";
            settingsDialog.showModal();
        }
    });

    document.addEventListener("codebox:altc4-settings-shared", (event) => {
        if (
            !pendingSettings ||
            event.detail.roomCode !== activeRoomCode
        ) {
            return;
        }

        window.codeboxAltC4Settings = pendingSettings;
        pendingSettings = null;
        applySettingsButton.disabled = false;
        closeSettingsButton.disabled = false;
        settingsStatus.textContent = "";
        settingsDialog.close("apply");
        startRoleSelectionCountdown();
    });

    document.addEventListener("codebox:altc4-settings-error", (event) => {
        if (
            !pendingSettings ||
            event.detail.roomCode !== activeRoomCode
        ) {
            return;
        }

        const errorMessages = {
            ROOM_NOT_FOUND: "The Alt+C4 room is no longer available.",
            ROOM_NOT_WAITING: "The game is no longer accepting settings.",
            ROOM_NOT_FULL: "Two connected players are required to start.",
            INVALID_SETTINGS: "One or more settings are invalid.",
            BROWSER_HOST_UNAVAILABLE: "The browser host is disconnected.",
            UNAUTHORIZED: "Only the desktop host can apply these settings.",
            HOST_CONNECTION_LOST: "The desktop host is disconnected."
        };

        pendingSettings = null;
        applySettingsButton.disabled = false;
        closeSettingsButton.disabled = false;
        settingsStatus.textContent =
            errorMessages[event.detail.code] || "Unable to apply settings.";
    });

    document.addEventListener("codebox:room-ended", (event) => {
        if (!activeRoomCode || event.detail.roomCode !== activeRoomCode) {
            return;
        }

        activeRoomCode = null;
        window.clearTimeout(displayTimer);
        displayTimer = null;
        stopRoleSelectionCountdown();
        pendingSettings = null;
        applySettingsButton.disabled = false;
        closeSettingsButton.disabled = false;
        if (settingsDialog.open) {
            settingsDialog.close();
        }
        roomTitle.hidden = false;
        roomCodePanel.hidden = true;
        roleSelectionStatus.hidden = true;
        roomDisplay.classList.remove("is-selecting-role");
        roomCodeDisplay.textContent = "------";
        renderPlayers([]);
        gamePlaceholder.hidden = true;
        lobby.hidden = true;
        mainMenu.hidden = false;

        if (window.codeboxRoom?.gameMode === "AltC4") {
            window.codeboxRoom = null;
        }
    });
}

initializeAltC4Lobby();
