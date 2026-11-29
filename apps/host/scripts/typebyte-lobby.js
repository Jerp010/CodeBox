import { mountLobby, renderPlayers } from "../../../games/typebyte/host/lobby.js";
import { mountHostScreen } from "../../../games/typebyte/host/host-screen.js";

function initializeTypeByteLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-typbyt");
    const hostScreen = document.querySelector("#host-screen-typbyt");

    if(!mainMenu || !lobby || !hostScreen) {
        return;
    }

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if(room.gameMode !== "TypeByte") {
            return;
        }

        if(!room.roomCode || !Number.isInteger(room.maxPlayers)) {
            console.error("Invalid TypeByte room information:", room);
            return;
        }

        mountLobby(lobby, room.roomCode, () => {
            document.dispatchEvent(
                new CustomEvent("codebox:start-game-request", {
                    detail: { roomCode: room.roomCode }
                })
            );
        });
        renderPlayers(lobby, [], room.maxPlayers);

        mainMenu.hidden = true;
        lobby.hidden = false;

        window.codeboxRoom = room;
    });

    document.addEventListener("codebox:player-joined", (event) => {
        // ignore if not typebyte lobby is showing >:(
        if(lobby.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        };

        const update = event.detail;
        console.log("TypeByte player joined:", update);

        renderPlayers(lobby, update.players, update.maxPlayers);
        window.codeboxRoom.players = update.players;
    });

    // hide and clear TypeByte screens so root rem scaling turns off
    document.addEventListener("codebox:room-ended", () => {
        if(lobby.hidden && hostScreen.hidden) {
            return;
        }

        lobby.hidden = true;
        lobby.innerHTML = "";
        hostScreen.hidden = true;
        hostScreen.innerHTML = "";
        mainMenu.hidden = false;
        window.codeboxRoom = null;
    });

    document.addEventListener("typebyte:player-language-updated", (event) => {
        if (lobby.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        renderPlayers(lobby, update.players, update.maxPlayers);
        window.codeboxRoom.players = update.players;
    });

    document.addEventListener("codebox:game-started", (event) => {
        if (lobby.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const players = Array.isArray(detail.players)
            ? detail.players
            : (window.codeboxRoom?.players || []);
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";

        console.log("TypeByte game started:", detail);

        // Clear lobby first so lobby.css scaling turns off before host-screen mounts.
        lobby.hidden = true;
        lobby.innerHTML = "";

        mountHostScreen(hostScreen, {
            roomCode,
            boss: detail.boss || {
                name: "Syntax Slime",
                imageUrl: null,
                health: 100,
                maxHealth: 100,
            },
            players,
        });
        hostScreen.hidden = false;
    });
}

initializeTypeByteLobby();
