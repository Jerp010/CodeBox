function initializeTypeByteLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-typbyt");
    const playerList = document.querySelector("#typebyte-player-slots");
    const roomCodeDisplay = document.querySelector("#typebyte-room-code");

    let activeRoomCode = null;

    function renderPlayers(players, capacity) {
        if (!Array.isArray(players) || !Number.isInteger(capacity) || capacity < 1) {
            console.error("Invalid TypeByte lobby player data:", { players, capacity });
            return;
        }

        playerList.replaceChildren();

        for (let index = 0; index < capacity; index += 1) {
            const player = players[index];
            const playerName = typeof player?.playerName === "string"
                ? player.playerName.trim()
                : "";
            const slot = document.createElement("li");
            const nameDisplay = document.createElement("span");
            const statusIndicator = document.createElement("span");
            const isOnline = Boolean(playerName);

            nameDisplay.className = "typebyte-player-name";
            nameDisplay.textContent = playerName || `Waiting for player ${index + 1}`;
            statusIndicator.className = "typebyte-player-status";
            statusIndicator.classList.toggle("is-online", isOnline);
            statusIndicator.setAttribute("aria-hidden", "true");
            slot.classList.toggle("is-empty", !isOnline);
            slot.setAttribute(
                "aria-label",
                isOnline
                    ? `Player ${index + 1}: ${playerName}, connected`
                    : `Player ${index + 1}, waiting to join`
            );
            slot.append(nameDisplay, statusIndicator);
            playerList.appendChild(slot);
        }
    }

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if (room.gameMode !== "TypeByte") {
            return;
        }

        if (
            typeof room.roomCode !== "string" ||
            !room.roomCode ||
            !Number.isInteger(room.maxPlayers)
        ) {
            console.error("Invalid TypeByte room information:", room);
            return;
        }

        activeRoomCode = room.roomCode;
        window.codeboxRoom = { ...room, players: [] };
        roomCodeDisplay.textContent = room.roomCode;
        renderPlayers([], room.maxPlayers);

        mainMenu.hidden = true;
        document.querySelector("#lobby-placeholder").hidden = true;
        document.querySelector("#lobby-cdblck").hidden = true;
        lobby.hidden = false;
    });

    document.addEventListener("codebox:player-joined", (event) => {
        const update = event.detail;

        if (!activeRoomCode || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        if (!Array.isArray(update.players) || !Number.isInteger(update.maxPlayers)) {
            console.error("Invalid TypeByte player update:", update);
            return;
        }

        window.codeboxRoom.players = update.players;
        renderPlayers(update.players, update.maxPlayers);
    });

    document.addEventListener("codebox:room-ended", (event) => {
        if (!activeRoomCode || event.detail.roomCode !== activeRoomCode) {
            return;
        }

        activeRoomCode = null;
        roomCodeDisplay.textContent = "------";
        playerList.replaceChildren();
        lobby.hidden = true;
        mainMenu.hidden = false;

        if (window.codeboxRoom?.gameMode === "TypeByte") {
            window.codeboxRoom = null;
        }
    });
}

initializeTypeByteLobby();
