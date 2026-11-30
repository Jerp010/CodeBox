import playerOnlineImage from "../assets/images/player-online.png";
import playerOfflineImage from "../assets/images/player-offline.png";
import { setExitModalOpen } from "../../../games/typebyte/host/host-screen.js";
import { mountPlayerQr } from "../../../shared/player-qr.js";

function initializeAltC4Lobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-altc4");
    const loadingScreen = document.createElement("section");
    loadingScreen.className = "altc4-loading-screen";
    loadingScreen.hidden = true;
    loadingScreen.setAttribute("role", "status");
    loadingScreen.setAttribute("aria-live", "polite");
    loadingScreen.innerHTML = `
        <div class="altc4-loading-content">
            <div class="altc4-loading-art">
                <img src="${playerOnlineImage}" alt="" class="altc4-loading-player">
                <h1 class="altc4-loading-title">ALT+C4</h1>
                <p class="altc4-loading-label">LOADING ROOM<span aria-hidden="true">...</span></p>
                <div class="altc4-loading-track" aria-hidden="true">
                    <span class="altc4-loading-progress"></span>
                </div>
            </div>
        </div>
    `;
    lobby.append(loadingScreen);

    const roomTitle = document.querySelector("#altc4-room-title");
    const roomCodePanel = document.querySelector("#altc4-room-code-panel");
    const roomCodeDisplay = document.querySelector("#altc4-room-code");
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

    const cancelLoadingButton = document.createElement("button");
    cancelLoadingButton.type = "button";
    cancelLoadingButton.className = "loading-back-button";
    cancelLoadingButton.textContent = "Back to menu";
    loadingScreen.append(cancelLoadingButton);
    const cancelLoading = () => document.dispatchEvent(new CustomEvent("codebox:loading-cancel-request", { detail: { gameMode: "AltC4" } }));
    cancelLoadingButton.addEventListener("click", cancelLoading);
    document.addEventListener("codebox:loading-cancelled", event => {
        if (event.detail.gameMode !== "AltC4") return;
        window.clearTimeout(loadingTransitionTimer);
        loadingTransitionTimer = null;
        loadingStartedAt = null;
        loadingScreen.hidden = true;
        lobby.hidden = true;
        activeRoomCode = null;
        cleanupPlayerQr();
        cleanupPlayerQr = () => {};
        document.dispatchEvent(new CustomEvent("codebox:audio-suspend"));
    });

    let activeRoomCode = null;
    let displayTimer = null;
    let pendingSettings = null;
    let cleanupPlayerQr = () => {};
    let loadingStartedAt = null;
    let loadingTransitionTimer = null;
    let exitModalOpen = false;
    let endingRoom = false;

    function closeExitModal() {
        exitModalOpen = false;
        setExitModalOpen(false);
    }

    function openExitModal() {
        if (exitModalOpen || endingRoom || !loadingScreen.hidden) return;
        exitModalOpen = true;
        setExitModalOpen(true, {
            onResume() {
                exitModalOpen = false;
            },
            onExit() {
                exitModalOpen = false;
                endingRoom = true;
                document.dispatchEvent(new CustomEvent("codebox:end-room-request", {
                    detail: { roomCode: activeRoomCode }
                }));
            },
        }, "Alt+C4");
    }

    document.addEventListener("codebox:altc4-loading", () => {
        const mainMenu = document.querySelector("#main-menu");
        const placeholderLobby = document.querySelector("#lobby-placeholder");

        if (mainMenu) mainMenu.hidden = true;
        if (placeholderLobby) placeholderLobby.hidden = true;
        document.querySelector("#lobby-typbyt").hidden = true;
        document.querySelector("#lobby-cdblck").hidden = true;
        lobby.hidden = false;
        loadingScreen.hidden = false;
        loadingStartedAt = performance.now();
    });

    document.querySelector("#altc4-return-menu").addEventListener("click", () => {
        if (!activeRoomCode) return;
        openExitModal();
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !loadingScreen.hidden) {
            event.preventDefault();
            cancelLoading();
            return;
        }
        if (event.key !== "Escape" || event.defaultPrevented || settingsDialog.open) return;
        if (!activeRoomCode || endingRoom || window.codeboxRoom?.gameMode !== "AltC4") return;

        event.preventDefault();
        if (exitModalOpen) closeExitModal();
        else openExitModal();
    });

    document.addEventListener("codebox:altc4-exit-request", event => {
        if (activeRoomCode && event.detail.roomCode === activeRoomCode && window.codeboxRoom?.gameMode === "AltC4") openExitModal();
    });
    document.addEventListener("codebox:room-end-error", event => {
        if (!endingRoom || (event.detail.roomCode && event.detail.roomCode !== activeRoomCode)) return;
        endingRoom = false;
        const status = document.querySelector("#altc4-host-status");
        if (status) status.textContent = "Unable to end the room. Check the connection and try again.";
    });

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
        settingsStatus.textContent = "Applying round settings...";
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
                ? playerOnlineImage
                : playerOfflineImage;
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
        endingRoom = false;
        window.codeboxRoom = { ...room, players: [] };
        roomCodeDisplay.textContent = room.roomCode;
        cleanupPlayerQr();
        cleanupPlayerQr = mountPlayerQr(
            lobby,
            room.playerUrl,
            room.roomCode,
            "altc4"
        );
        renderPlayers([]);

        const showLobby = () => {
            loadingScreen.hidden = true;
            loadingStartedAt = null;
            loadingTransitionTimer = null;
            document.dispatchEvent(new CustomEvent("codebox:altc4-loading-complete"));
            startDisplayCycle();
        };

        if (loadingStartedAt !== null) {
            const remainingDuration = Math.max(
                0,
                2200 - (performance.now() - loadingStartedAt)
            );
            loadingTransitionTimer = window.setTimeout(showLobby, remainingDuration);
        } else {
            const mainMenu = document.querySelector("#main-menu");
            if (mainMenu) mainMenu.hidden = true;
            document.querySelector("#lobby-placeholder").hidden = true;
            document.querySelector("#lobby-typbyt").hidden = true;
            document.querySelector("#lobby-cdblck").hidden = true;
            lobby.hidden = false;
            showLobby();
        }
    });

    function handlePlayerUpdate(event) {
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
    }

    document.addEventListener("codebox:player-joined", handlePlayerUpdate);
    document.addEventListener("codebox:player-left", handlePlayerUpdate);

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
        startDisplayCycle();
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
            ROOM_NOT_FULL: "Two connected players are required to configure the round.",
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
        endingRoom = false;
        if (exitModalOpen) closeExitModal();
        window.clearTimeout(displayTimer);
        displayTimer = null;
        window.clearTimeout(loadingTransitionTimer);
        loadingTransitionTimer = null;
        loadingStartedAt = null;
        loadingScreen.hidden = true;
        cleanupPlayerQr();
        cleanupPlayerQr = () => {};
        pendingSettings = null;
        applySettingsButton.disabled = false;
        closeSettingsButton.disabled = false;
        if (settingsDialog.open) {
            settingsDialog.close();
        }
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
