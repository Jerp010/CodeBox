import { mountSharedAltC4 } from "../../../games/altc4/ui/SharedRound.tsx";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import elevatorMusicUrl from "../assets/audio/ElevatorMusic.mp3";
import folderSoundUrl from "../assets/audio/folder.mp3";
import { createFolderSoundGate, recordBlocked, attemptRetry, handleTransition, clearBlockedOnClick, clearAll } from "./folderSoundGate.js";
function readConfiguredServerPort() {
    try {
        const stored = window.sessionStorage?.getItem("codebox_server_port");
        const parsed = Number.parseInt(String(stored || ""), 10);
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
            return parsed;
        }
    } catch {
        // Ignore storage errors
    }
    return 3000;
}

function resolveServerWsUrl() {
    const port = readConfiguredServerPort();
    const localHosts = ["localhost", "127.0.0.1", "tauri.localhost"];
    if (isTauri() || localHosts.includes(location.hostname)) {
        return `ws://localhost:${port}`;
    }
    const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProtocol}//${location.hostname}:${port}`;
}

const url = resolveServerWsUrl();

/* Establish a connection to the CodeBox backend */
let ws = new WebSocket(url);

function initializeMainMenu() {
    let mainMenuButtons = document.querySelectorAll('.folder-trigger[data-mode]'); //gets all the data mode values for buttons
    const mainMenu = document.querySelector("#main-menu");
    const exitButton = document.querySelector("#exit-button");
    const menuMusic = new Audio(elevatorMusicUrl);
    menuMusic.loop = true;
    menuMusic.volume = 0.18;
    menuMusic.preload = "auto";
    const folderSound = new Audio(folderSoundUrl);
    folderSound.volume = 0.3;
    folderSound.preload = "auto";
    const folderSoundGate = createFolderSoundGate();
    let pendingCreation = null;
    const cancelledRoomCodes = new Set();
    const cancelledRoomIds = new Set();
    const creationStatus = document.querySelector("#room-creation-status");

    exitButton?.addEventListener("click", () => {
        if (!isTauri()) {
            window.close();
            return;
        }
        try {
            getCurrentWindow().close().catch(error => {
                console.error("Could not close the CodeBox window:", error);
            });
        } catch (error) {
            console.error("Could not close the CodeBox window:", error);
        }
    });

    function showCreationStatus(message) {
        if (!creationStatus) return;
        creationStatus.textContent = message;
        creationStatus.hidden = !message;
    }

    function clearCreation(attempt) {
        clearTimeout(attempt.timer);
        attempt.socket.removeEventListener("open", attempt.onOpen);
        if (pendingCreation === attempt) pendingCreation = null;
    }

    function retireCreatedRoom(attempt) {
        const room = attempt.room;
        cancelledRoomCodes.add(room.roomCode);
        if (room.roomId) cancelledRoomIds.add(room.roomId);
        if (attempt.socket.readyState === WebSocket.OPEN) {
            attempt.socket.send(JSON.stringify({ type: "END_ROOM", roomCode: room.roomCode }));
        }
        clearCreation(attempt);
    }

    function cancelCreation(reason = "Room creation cancelled.") {
        const attempt = pendingCreation;
        if (!attempt || attempt.cancelled) return;
        attempt.cancelled = true;
        clearTimeout(attempt.timer);
        attempt.socket.removeEventListener("open", attempt.onOpen);
        document.dispatchEvent(new CustomEvent("codebox:loading-cancelled", {
            detail: { gameMode: attempt.mode, reason },
        }));
        if (window.codeboxRoom?.roomCode === attempt.room?.roomCode) window.codeboxRoom = null;
        mainMenu.hidden = false;
        showCreationStatus(reason);
        if (attempt.room) retireCreatedRoom(attempt);
        else if (!attempt.sent) clearCreation(attempt);
    }

    function watchCreationSocket(socket) {
        for (const type of ["error", "close"]) socket.addEventListener(type, () => {
            if (pendingCreation?.socket !== socket) return;
            const attempt = pendingCreation;
            cancelCreation("Connection lost. Return to the menu and refresh to reconnect.");
            clearCreation(attempt);
        });
    }
    watchCreationSocket(ws);
    document.addEventListener("codebox:loading-cancel-request", event => {
        if (event.detail.gameMode === pendingCreation?.mode) cancelCreation();
    });
    for (const name of ["codebox:altc4-loading-complete", "codebox:typebyte-loading-complete", "codebox:codeblock-loading-complete"]) {
        document.addEventListener(name, () => {
            if (pendingCreation?.room && !pendingCreation.cancelled) clearCreation(pendingCreation);
        });
    }

    function playMenuMusic() {
        if (!mainMenu || mainMenu.hidden || !menuMusic.paused) return;
        void menuMusic.play().catch(error => {
            if (error.name !== "NotAllowedError" && error.name !== "AbortError") {
                console.error("Could not play main menu music:", error);
            }
        });
    }

    function playFolderSound(button) {
        if (!mainMenu || mainMenu.hidden) return;
        folderSound.currentTime = 0;
        void folderSound.play().then(() => {
            // Success - clear blocked state via gate
            clearBlockedOnClick(folderSoundGate);
        }).catch(error => {
            if (error.name === "NotAllowedError") {
                recordBlocked(folderSoundGate, button);
                return;
            }
            if (error.name !== "AbortError") console.error("Could not play the folder sound:", error);
        });
    }

    if (mainMenu) {
        const menuVisibilityObserver = new MutationObserver(() => {
            if (mainMenu.hidden) menuMusic.pause();
            else playMenuMusic();
        });
        menuVisibilityObserver.observe(mainMenu, { attributes: true, attributeFilter: ["hidden"] });
        playMenuMusic();
    }

    // Audio lifecycle: suspend stops current audio, resume restarts menu music
    document.addEventListener("codebox:audio-suspend", () => {
        menuMusic.pause();
    });
    document.addEventListener("codebox:audio-resume", () => {
        playMenuMusic();
    });

    // Clear folder sound state on room transitions
    document.addEventListener("codebox:room-created", () => {
        clearAll(folderSoundGate);
    });
    document.addEventListener("codebox:room-ended", () => {
        clearAll(folderSoundGate);
    });

    function resumeMenuAudio(event) {
        if (!mainMenu || mainMenu.hidden) return;
        playMenuMusic();
        attemptRetry(folderSoundGate, event, playFolderSound);
    }

    document.addEventListener("pointerdown", resumeMenuAudio);
    document.addEventListener("keydown", resumeMenuAudio);

    mainMenuButtons.forEach(button => {
        button.addEventListener("transitionrun", event => {
            if (event.target !== button || event.propertyName !== "transform") return;
            handleTransition(folderSoundGate, button, playFolderSound);
        });
    });

    let hasConnectedOnce = false;
    let bootPollTimer = null;

    function waitForBundledServerAndReload() {
        if (!isTauri() || hasConnectedOnce || bootPollTimer) return;
        const port = readConfiguredServerPort();
        let attempts = 0;
        let reloadCount = 0;
        try {
            reloadCount = Number.parseInt(window.sessionStorage?.getItem("codebox_boot_reloads") || "0", 10) || 0;
        } catch {
            reloadCount = 0;
        }
        if (reloadCount >= 4) return;

        showCreationStatus("Starting local CodeBox server...");
        bootPollTimer = window.setInterval(async () => {
            attempts += 1;
            if (hasConnectedOnce || attempts > 30) {
                window.clearInterval(bootPollTimer);
                bootPollTimer = null;
                if (!hasConnectedOnce) {
                    showCreationStatus("Could not start local server. Open Server Setup to check settings.");
                }
                return;
            }
            try {
                const res = await fetch(`http://localhost:${port}/api/server-info`, { cache: "no-store" });
                if (res.ok) {
                    window.clearInterval(bootPollTimer);
                    bootPollTimer = null;
                    try {
                        window.sessionStorage?.setItem("codebox_boot_reloads", String(reloadCount + 1));
                    } catch {
                        // Ignore storage errors
                    }
                    window.location.reload();
                }
            } catch {
                // Server still booting
            }
        }, 400);
    }

    ws.addEventListener("open", () => {
        hasConnectedOnce = true;
        if (bootPollTimer) {
            window.clearInterval(bootPollTimer);
            bootPollTimer = null;
        }
        try {
            window.sessionStorage?.removeItem("codebox_boot_reloads");
        } catch {
            // Ignore storage errors
        }
        showCreationStatus("");
        console.log("Connected to CodeBox Server");
    });

    ws.addEventListener("error", (event) => {
        console.error("WebSocket connection error:", event);
        waitForBundledServerAndReload();
    });

    ws.addEventListener("close", () => {
        waitForBundledServerAndReload();
    });

    function handleSharedServerMessage(event) {
        try {
            const response = JSON.parse(event.data);

            console.log("Server response:", response);
            if (cancelledRoomIds.has(response.roomId) ||
                (["ROOM_ENDED", "ROOM_END_ERROR"].includes(response.type) && cancelledRoomCodes.has(response.roomCode))) {
                event.stopImmediatePropagation();
                return;
            }
            if (["CREATE_ROOM_ERROR", "REQUEST_ERROR"].includes(response.type) && pendingCreation && !pendingCreation.room) {
                const attempt = pendingCreation;
                cancelCreation("Could not create the room. Please try again.");
                clearCreation(attempt);
                return;
            }
            if (response.type === "ROOM_CREATED" && pendingCreation) {
                pendingCreation.room = response;
                if (pendingCreation.cancelled) {
                    retireCreatedRoom(pendingCreation);
                    event.stopImmediatePropagation();
                    return;
                }
            }

            // Announces that a room has been created
            if (response.type === "ROOM_CREATED") {
                document.dispatchEvent(
                    new CustomEvent("codebox:room-created", {
                        detail: response
                    })
                );
            }

            if (response.type === "PLAYER_JOINED") {
                document.dispatchEvent(
                    new CustomEvent("codebox:player-joined", {
                        detail: response
                    })
                );
            }

            // [CodeBlock] Forward live player disconnects in Lobby to Host UI
            if (response.type === "PLAYER_LEFT") {
                document.dispatchEvent(
                    new CustomEvent("codebox:player-left", {
                        detail: response
                    })
                );
            }

            // [CodeBlock] Forward live player ready state changes to the Host Lobby
            if (response.type === "PLAYER_READY_UPDATED") {
                document.dispatchEvent(
                    new CustomEvent("codebox:player-ready-updated", {
                        detail: response
                    })
                );
            }

            // [CodeBlock] Forward live CodeBlock phase changes (instructions, round_intro, question_active, question_reveal, lobby)
            if (response.type === "CODEBLOCK_PHASE") {
                document.dispatchEvent(
                    new CustomEvent("codebox:codeblock-phase", {
                        detail: response
                    })
                );
            }

            // [CodeBlock] Forward live answered-player count during active question
            if (response.type === "CODEBLOCK_ANSWER_COUNT") {
                document.dispatchEvent(
                    new CustomEvent("codebox:codeblock-answer-count", {
                        detail: response
                    })
                );
            }

            if (response.type === "OPEN_ALT_C4_CONFIG") {
                document.dispatchEvent(
                    new CustomEvent("codebox:open-altc4-config", {
                        detail: response
                    })
                );
            }

            if (response.type === "ALT_C4_SETTINGS_SHARED") {
                document.dispatchEvent(
                    new CustomEvent("codebox:altc4-settings-shared", {
                        detail: response
                    })
                );
            }

            if (response.type === "ALT_C4_SETTINGS_ERROR") {
                document.dispatchEvent(
                    new CustomEvent("codebox:altc4-settings-error", {
                        detail: response
                    })
                );
            }

            if (response.type === "ROOM_ENDED") {
                // Dispatch audio-suspend before room-ended so lobbies can stop audio non-terminally
                document.dispatchEvent(new CustomEvent("codebox:audio-suspend"));
                document.dispatchEvent(
                    new CustomEvent("codebox:room-ended", {
                        detail: response
                    })
                );
                // Dispatch audio-resume after room-ended teardown completes
                document.dispatchEvent(new CustomEvent("codebox:audio-resume"));
            }

            if (response.type === "ROOM_END_ERROR") {
                console.error("Failed to end room:", response.code);

                document.dispatchEvent(
                    new CustomEvent("codebox:room-end-error", {
                        detail: response
                    })
                );
            }

            if (response.type === "PLAYER_LANGUAGE_UPDATED") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:player-language-updated", {
                        detail: response
                    })
                );
            }

            if (response.type === "GAME_STARTED") {
                document.dispatchEvent(
                    new CustomEvent("codebox:game-started", {
                        detail: response
                    })
                );
            }

            if (response.type === "START_GAME_ERROR") {
                console.error("Failed to start game:", response.code);
                document.dispatchEvent(
                    new CustomEvent("codebox:start-game-error", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_PLAYER_ATTACK") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:player-attack", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_BOSS_ATTACK") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:boss-attack", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_NEXT_BOSS") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:next-boss", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_TIMER_TICK") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:timer-tick", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_COOLDOWN_START") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:cooldown-start", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_COOLDOWN_TICK") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:cooldown-tick", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_ROUND_START") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:round-start", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_PLAYER_DISCONNECTED") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:player-disconnected", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_PLAYER_REJOINED") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:player-rejoined", {
                        detail: response
                    })
                );
            }

            if (response.type === "TYPEBYTE_GAME_OVER") {
                document.dispatchEvent(
                    new CustomEvent("typebyte:game-over", {
                        detail: response
                    })
                );
            }

        } catch (error) {
            // Handle non-JSON messages, such as the welcome message
            console.log("Server message:", event.data);
        }
    }

    ws.addEventListener("message", handleSharedServerMessage);
    mountSharedAltC4(ws, "host", replacement => {
        if (pendingCreation) {
            const attempt = pendingCreation;
            cancelCreation("Connection changed. Please try again.");
            clearCreation(attempt);
        }
        ws = replacement;
        watchCreationSocket(ws);
        ws.addEventListener("message", handleSharedServerMessage);
    });

    // Add event listeners to each button
    mainMenuButtons.forEach(button => { 
        button.addEventListener('click', function() {
            const mode = button.getAttribute('data-mode');
            if (pendingCreation) {
                if (pendingCreation.cancelled) showCreationStatus("Waiting for the previous request to finish. Refresh if the connection is unavailable.");
                return;
            }
            if (!ws || ![WebSocket.OPEN, WebSocket.CONNECTING].includes(ws.readyState)) {
                showCreationStatus("Not connected. Please refresh to reconnect.");
                return;
            }
            showCreationStatus("");
            clearBlockedOnClick(folderSoundGate);
            const attempt = { mode, socket: ws, sent: false, cancelled: false, room: null, timer: null, onOpen: null };
            pendingCreation = attempt;
            attempt.onOpen = () => {
                if (pendingCreation !== attempt || attempt.cancelled) return;
                attempt.sent = true;
                try { attempt.socket.send(JSON.stringify({ type: "CREATE_ROOM", gameMode: mode })); }
                catch { cancelCreation("Connection lost. Please refresh to reconnect."); clearCreation(attempt); }
            };
            attempt.timer = window.setTimeout(() => cancelCreation("Room creation timed out. Please try again or refresh to reconnect."), 10000);
            const loadingEvent = { CodeBlock: "codeblock", AltC4: "altc4", TypeByte: "typebyte" }[mode];
            document.dispatchEvent(new CustomEvent(`codebox:${loadingEvent}-loading`, { detail: { gameMode: mode } }));
            if (ws.readyState === WebSocket.OPEN) attempt.onOpen();
            else ws.addEventListener("open", attempt.onOpen, { once: true });
        });
    })
    
    const dino = document.querySelector("#dino-roamer");
    const dinoImage = dino?.querySelector(".pixel-dino");
    const ambient = document.querySelector("#ambient-code");
    const box = document.querySelector("#box-container");

    let previousX = 0;

    window.addEventListener("pointermove", (event) => {
    if (!dino || !ambient || !box) return;

    const ambientRect = ambient.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();

    const dinoWidth = dino.offsetWidth;
    const dinoHeight = dino.offsetHeight;

    // Keep the dinosaur inside the background horizontally
    const minX = 24;
    const maxX = ambientRect.width - dinoWidth - 24;

    // Keep it above the folder box
    const minY = 90;
    const maxY = Math.max(
        minY,
        boxRect.top - ambientRect.top - dinoHeight - 24
    );

    // Position relative to the ambient background
    const targetX = Math.max(
        minX,
        Math.min(event.clientX - ambientRect.left - dinoWidth / 2, maxX)
    );

    const targetY = Math.max(
        minY,
        Math.min(event.clientY - ambientRect.top - dinoHeight / 2, maxY)
    );

    dino.style.left = `${targetX}px`;
    dino.style.top = `${targetY}px`;

    // Face the direction of movement
    if (dinoImage && Math.abs(targetX - previousX) > 2) {
        dinoImage.style.transform =
        targetX < previousX ? "scaleX(-1)" : "scaleX(1)";
    }

    previousX = targetX;
    });

    document.addEventListener("codebox:end-room-request", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            console.error("Cannot end room: server connection unavailable.");

            document.dispatchEvent(
                new CustomEvent("codebox:room-end-error", {
                    detail: { code: "SERVER_UNAVAILABLE" }
                })
            );

            return;
        }

        console.log("Sending END_ROOM request:", event.detail.roomCode);

        ws.send(JSON.stringify({
            type: "END_ROOM",
            roomCode: event.detail.roomCode
        }));
    });

    // [CodeBlock] Sync Host Lobby game settings to the server room state
    document.addEventListener("codebox:update-settings-request", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const { roomCode, settings } = event.detail || {};
        if (!roomCode || !settings) return;

        ws.send(JSON.stringify({
            type: "UPDATE_SETTINGS",
            roomCode,
            settings
        }));
    });

    // [CodeBlock] Send Host request to return room to Lobby
    document.addEventListener("codebox:return-to-lobby-request", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const { roomCode } = event.detail || {};
        if (!roomCode) return;

        ws.send(JSON.stringify({
            type: "CODEBLOCK_RETURN_TO_LOBBY",
            roomCode
        }));
    });

    document.addEventListener("codebox:start-game-request", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            console.error("Cannot start game: server connection unavailable.");
            return;
        }

        ws.send(JSON.stringify({
            type: "START_GAME",
            roomCode: event.detail.roomCode
        }));
    });

    // [TypeByte] Notify server once Host finishes Starting animation + instructions + fade-in
    document.addEventListener("typebyte:intro-complete", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const { roomCode } = event.detail || {};
        if (!roomCode) return;

        ws.send(JSON.stringify({
            type: "TYPEBYTE_INTRO_COMPLETE",
            roomCode
        }));
    });

    // [TypeByte] Notify server when Host lane boss attack hits the player icon
    document.addEventListener("typebyte:boss-attack-handoff", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const { roomCode, attackId } = event.detail || {};
        if (!roomCode || !attackId) return;

        ws.send(JSON.stringify({
            type: "TYPEBYTE_BOSS_ATTACK_HANDOFF",
            roomCode,
            attackId
        }));
    });

    // [TypeByte] Host requests a fresh boss rematch from the Results screen
    document.addEventListener("typebyte:play-again-request", (event) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const { roomCode } = event.detail || {};
        if (!roomCode) return;

        ws.send(JSON.stringify({
            type: "TYPEBYTE_PLAY_AGAIN",
            roomCode
        }));
    });
}

initializeMainMenu();
