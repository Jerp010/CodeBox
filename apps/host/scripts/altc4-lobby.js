function initializeAltC4Lobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-altc4");
    const roomTitle = document.querySelector("#altc4-room-title");
    const roomCodePanel = document.querySelector("#altc4-room-code-panel");
    const roomCodeDisplay = document.querySelector("#altc4-room-code");
    const playerSlots = Array.from(lobby.querySelectorAll(".altc4-player-slot"));

    let activeRoomCode = null;
    let displayTimer = null;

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

    document.addEventListener("codebox:room-ended", (event) => {
        if (!activeRoomCode || event.detail.roomCode !== activeRoomCode) {
            return;
        }

        activeRoomCode = null;
        window.clearTimeout(displayTimer);
        displayTimer = null;
        roomTitle.hidden = false;
        roomCodePanel.hidden = true;
        roomCodeDisplay.textContent = "------";
        renderPlayers([]);
        lobby.hidden = true;
        mainMenu.hidden = false;

        if (window.codeboxRoom?.gameMode === "AltC4") {
            window.codeboxRoom = null;
        }
    });
}

initializeAltC4Lobby();
