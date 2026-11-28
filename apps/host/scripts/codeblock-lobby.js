// [CodeBlock] Thin host bridge wiring CodeBox room events to games/codeblock/host/index.js

import { mountCodeBlockHost } from "../../../games/codeblock/host/index.js";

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

    function ensureMounted() {
        if (controller) return controller;
        controller = mountCodeBlockHost(lobbySection, {
            onEndSession: (roomCode) => {
                if (!roomCode) return;
                const confirmed = window.confirm(
                    "End this session? All connected players will be kicked out."
                );
                if (!confirmed) return;

                document.dispatchEvent(
                    new CustomEvent("codebox:end-room-request", {
                        detail: { roomCode },
                    })
                );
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
        });
        return controller;
    }

    function openLobby(state) {
        if (mainMenu) mainMenu.hidden = true;
        if (placeholderLobby) placeholderLobby.hidden = true;
        lobbySection.hidden = false;
        ensureMounted().renderLobby(state);
    }

    function closeLobby() {
        if (controller) {
            controller.unmount();
            controller = null;
        }
        lobbySection.hidden = true;
        if (mainMenu) mainMenu.hidden = false;
    }

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;
        if (room?.gameMode !== "CodeBlock") return;

        window.codeboxRoom = { ...room, players: [] };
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

        openLobby({
            roomCode: window.codeboxRoom.roomCode,
            maxPlayers: update.maxPlayers || window.codeboxRoom.maxPlayers || 8,
            players,
        });
    });

    document.addEventListener("codebox:room-ended", () => {
        if (window.codeboxRoom?.gameMode === "CodeBlock" || !lobbySection.hidden) {
            window.codeboxRoom = null;
            closeLobby();
        }
    });

    // [CodeBlock] Offline visual preview: ?preview=codeblock-lobby (optional &players=0..8&ready=0..7)
    const params = new URLSearchParams(window.location.search);
    if (params.get("preview") === "codeblock-lobby") {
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
    }
}

initializeCodeBlockLobby();
