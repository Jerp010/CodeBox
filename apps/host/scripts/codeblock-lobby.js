function initializeCodeBlockLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-cdblck");
    const roomCodeDisplay = document.querySelector("#codeblock-room-code");
    const playerSlots = [
        ...lobby.querySelectorAll(".row-bottom .codeblock-player-slot"),
        ...lobby.querySelectorAll(".row-top .codeblock-player-slot")
    ];
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let activeRoomCode = null;

    function popPlayerBlock(slot) {
        if (reducedMotion.matches) {
            return;
        }

        const block = slot.querySelector(".iso-block");
        if (!block) {
            console.error("CodeBlock player slot is missing its block:", slot);
            return;
        }

        const particleCount = 16;

        for (let index = 0; index < particleCount; index += 1) {
            const angle = (index / particleCount) * Math.PI * 2;
            const distance = 52 + (index % 4) * 16;
            const particle = document.createElement("span");

            particle.className = "codeblock-join-particle";
            particle.style.setProperty(
                "--particle-x",
                `${Math.cos(angle) * distance}px`
            );
            particle.style.setProperty(
                "--particle-y",
                `${Math.sin(angle) * distance}px`
            );
            particle.style.setProperty(
                "--particle-rotation",
                `${index * 45}deg`
            );
            particle.addEventListener("animationend", () => particle.remove(), {
                once: true
            });

            block.appendChild(particle);
        }
    }

    function renderPlayers(players, animateJoins = false) {
        if (!Array.isArray(players)) {
            console.error("Invalid CodeBlock player list:", players);
            return;
        }

        playerSlots.forEach((slot, index) => {
            const nameDisplay = slot.querySelector(".player-name");
            const initialDisplay = slot.querySelector(".player-initial");

            if (!nameDisplay || !initialDisplay) {
                console.error("CodeBlock player slot is missing its name displays:", slot);
                return;
            }

            const player = players[index];
            const playerName = typeof player?.playerName === "string"
                ? player.playerName.trim()
                : "";
            const playerId = typeof player?.playerId === "string"
                ? player.playerId
                : playerName;
            const previousPlayerId = slot.dataset.playerId || "";

            nameDisplay.textContent = playerName;
            initialDisplay.textContent = playerName.charAt(0).toUpperCase();
            slot.dataset.playerId = playerName ? playerId : "";
            slot.classList.toggle("is-empty", !playerName);
            slot.setAttribute(
                "aria-label",
                playerName ? `Player ${index + 1}: ${playerName}` : `Empty player slot ${index + 1}`
            );

            if (animateJoins && playerName && playerId !== previousPlayerId) {
                popPlayerBlock(slot);
            }
        });
    }

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if (room.gameMode !== "CodeBlock") {
            return;
        }

        if (typeof room.roomCode !== "string" || !room.roomCode) {
            console.error("CodeBlock room is missing its room code:", room);
            return;
        }

        activeRoomCode = room.roomCode;
        window.codeboxRoom = { ...room, players: [] };
        roomCodeDisplay.textContent = room.roomCode;
        renderPlayers([]);

        mainMenu.hidden = true;
        lobby.hidden = false;
    });

    document.addEventListener("codebox:player-joined", (event) => {
        const update = event.detail;

        if (!activeRoomCode || window.codeboxRoom?.gameMode !== "CodeBlock") {
            return;
        }

        if (!Array.isArray(update.players)) {
            console.error("CodeBlock player update is missing its player list:", update);
            return;
        }

        window.codeboxRoom.players = update.players;
        renderPlayers(update.players, true);
    });

    document.addEventListener("codebox:room-ended", (event) => {
        if (!activeRoomCode || event.detail.roomCode !== activeRoomCode) {
            return;
        }

        activeRoomCode = null;
        roomCodeDisplay.textContent = "------";
        renderPlayers([]);
        lobby.hidden = true;
        mainMenu.hidden = false;

        if (window.codeboxRoom?.gameMode === "CodeBlock") {
            window.codeboxRoom = null;
        }
    });
}

initializeCodeBlockLobby();