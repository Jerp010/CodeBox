import { mountSharedAltC4 } from "../../../games/altc4/ui/SharedRound.tsx";
import elevatorMusicUrl from "../assets/audio/ElevatorMusic.mp3";
import folderSoundUrl from "../assets/audio/folder.mp3";
import { createFolderSoundGate, recordBlocked, attemptRetry, handleTransition, clearBlockedOnClick, clearAll } from "./folderSoundGate.js";
const ngrokConnection = "wss://gecko-uphold-timothy.ngrok-free.dev"

const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const protocol = location.protocol === "https:" ? ngrokConnection : `ws://${location.hostname}:3000`;
const url = isLocal ? `ws://localhost:3000` : protocol;

/* Establish a connection to the CodeBox backend */
let ws = new WebSocket(url);

function initializeMainMenu() {
    let mainMenuButtons = document.querySelectorAll('.folder-trigger[data-mode]'); //gets all the data mode values for buttons
    const mainMenu = document.querySelector("#main-menu");
    const menuMusic = new Audio(elevatorMusicUrl);
    menuMusic.loop = true;
    menuMusic.volume = 0.18;
    menuMusic.preload = "auto";
    const folderSound = new Audio(folderSoundUrl);
    folderSound.volume = 0.3;
    folderSound.preload = "auto";
    const folderSoundGate = createFolderSoundGate();
    let pendingCreateRoomMode = null;
    let pendingCreateRoomQueued = false;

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
            if (error.name === "AbortError") {
                return;
            }
            console.error("Could not play the folder sound:", error);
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

    ws.addEventListener("open", () => {
        console.log("Connected to CodeBox Server");
    });

    ws.addEventListener("error", (event) => {
        console.error("WebSocket connection error:", event);
    });

    function handleSharedServerMessage(event) {
        try {
            const response = JSON.parse(event.data);

            console.log("Server response:", response);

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
        ws = replacement;
        ws.addEventListener("message", handleSharedServerMessage);
    });

    // Clear any queued CREATE_ROOM if a loading screen is cancelled before the socket opens
    const clearPendingCreateRoom = () => {
        pendingCreateRoomMode = null;
    };
    document.addEventListener("codebox:altc4-loading-cancelled", clearPendingCreateRoom);
    document.addEventListener("codebox:typebyte-loading-cancelled", clearPendingCreateRoom);

    // Add event listeners to each button
    mainMenuButtons.forEach(button => { 
        button.addEventListener('click', function() {
            const selectedMode = button.getAttribute('data-mode');
            console.log(`Button clicked: Mode = ${selectedMode}`);

            const serverOffline = !ws || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED;

            // Clear blocked button on new attempt, keep suppressTransitionFor for the matching transitionrun
            clearBlockedOnClick(folderSoundGate);

            // [CodeBlock] Show CodeBlock loading screen immediately instead of transferring straight to Lobby
            if (selectedMode === "CodeBlock") {
                document.dispatchEvent(
                    new CustomEvent("codebox:codeblock-loading", {
                        detail: { gameMode: selectedMode, serverOffline }
                    })
                );
            }
            if (selectedMode === "AltC4") {
                document.dispatchEvent(
                    new CustomEvent("codebox:altc4-loading", {
                        detail: { gameMode: selectedMode, serverOffline }
                    })
                );
            }
            if (selectedMode === "TypeByte") {
                document.dispatchEvent(
                    new CustomEvent("codebox:typebyte-loading", {
                        detail: { gameMode: selectedMode, serverOffline }
                    })
                );
            }

            // must be inside the button listener so it responds with all the buttons
            if (ws.readyState === WebSocket.OPEN) {
                pendingCreateRoomMode = null;
                ws.send(JSON.stringify({
                    type: "CREATE_ROOM",
                    gameMode: selectedMode
                }));
            } else if (["CodeBlock", "AltC4", "TypeByte"].includes(selectedMode) && ws.readyState === WebSocket.CONNECTING) {
                // Queue room creation if the socket opens while a loading screen is visible.
                pendingCreateRoomMode = selectedMode;
                if (!pendingCreateRoomQueued) {
                    pendingCreateRoomQueued = true;
                    ws.addEventListener("open", () => {
                        pendingCreateRoomQueued = false;
                        const modeToCreate = pendingCreateRoomMode;
                        pendingCreateRoomMode = null;
                        if (!modeToCreate || ws.readyState !== WebSocket.OPEN) return;
                        ws.send(JSON.stringify({
                            type: "CREATE_ROOM",
                            gameMode: modeToCreate
                        }));
                    }, { once: true });
                }
            }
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
