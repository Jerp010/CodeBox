import { mountLobby, renderPlayers } from "../../../games/typebyte/host/lobby.js";
import {
    mountHostScreen,
    clearHostTimers,
    setBossHealth,
    setTimer,
    setCooldown,
    showPhaseBanner,
    setPlayerDefeated,
    setPlayerDisconnected,
    showResults,
    setExitModalOpen,
    triggerPlayerAttack,
    triggerBossAttack,
} from "../../../games/typebyte/host/host-screen.js";

function initializeTypeByteLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-typbyt");
    const hostScreen = document.querySelector("#host-screen-typbyt");

    if (!mainMenu || !lobby || !hostScreen) {
        return;
    }

    /** @type {Set<number>} */
    const activeHostTimers = new Set();
    let exitModalOpen = false;
    let lastTimerSeconds = null;

    function clearPendingHostTimers() {
        for (const id of activeHostTimers) {
            window.clearTimeout(id);
        }
        activeHostTimers.clear();
    }

    /**
     * @param {() => void} fn
     * @param {number} delayMs
     */
    function scheduleHostAction(fn, delayMs) {
        const id = window.setTimeout(() => {
            activeHostTimers.delete(id);
            fn();
        }, Math.max(0, delayMs));
        activeHostTimers.add(id);
    }

    function closeExitModal() {
        exitModalOpen = false;
        setExitModalOpen(false);
    }

    function requestEndCurrentRoom() {
        const roomCode = window.codeboxRoom?.roomCode;
        if (!roomCode) {
            return;
        }
        document.dispatchEvent(
            new CustomEvent("codebox:end-room-request", {
                detail: { roomCode },
            })
        );
    }

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") {
            return;
        }

        const isTypeByteVisible = window.codeboxRoom?.gameMode === "TypeByte"
            && (!lobby.hidden || !hostScreen.hidden);
        if (!isTypeByteVisible) {
            return;
        }

        event.preventDefault();

        if (exitModalOpen) {
            closeExitModal();
            return;
        }

        exitModalOpen = true;
        setExitModalOpen(true, {
            onResume() {
                exitModalOpen = false;
            },
            onExit() {
                exitModalOpen = false;
                requestEndCurrentRoom();
            },
        });
    });

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if (room.gameMode !== "TypeByte") {
            return;
        }

        if (!room.roomCode || !Number.isInteger(room.maxPlayers)) {
            console.error("Invalid TypeByte room information:", room);
            return;
        }

        closeExitModal();
        mountLobby(lobby, room.roomCode, () => {
            document.dispatchEvent(
                new CustomEvent("codebox:start-game-request", {
                    detail: { roomCode: room.roomCode },
                })
            );
        });
        renderPlayers(lobby, [], room.maxPlayers);

        mainMenu.hidden = true;
        lobby.hidden = false;

        window.codeboxRoom = room;
    });

    document.addEventListener("codebox:player-joined", (event) => {
        if (lobby.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        console.log("TypeByte player joined:", update);

        renderPlayers(lobby, update.players, update.maxPlayers);
        window.codeboxRoom.players = update.players;
    });

    document.addEventListener("codebox:player-left", (event) => {
        if (lobby.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        console.log("TypeByte player left lobby:", update);

        renderPlayers(lobby, update.players, update.maxPlayers);
        window.codeboxRoom.players = update.players;
    });

    // Hide and clear TypeByte screens so root rem scaling turns off
    document.addEventListener("codebox:room-ended", () => {
        if (lobby.hidden && hostScreen.hidden) {
            return;
        }

        closeExitModal();
        clearPendingHostTimers();
        clearHostTimers(hostScreen);
        lastTimerSeconds = null;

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
        const detail = event.detail || {};
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const fromLobby = !lobby.hidden;
        const isReplayOnHost = !hostScreen.hidden && Boolean(detail.isReplay);
        if (!fromLobby && !isReplayOnHost) {
            return;
        }

        const players = Array.isArray(detail.players)
            ? detail.players
            : (window.codeboxRoom?.players || []);
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";

        console.log("TypeByte game started:", detail);

        closeExitModal();
        clearPendingHostTimers();
        clearHostTimers(hostScreen);

        // Clear lobby first so lobby.css scaling turns off before host-screen mounts.
        lobby.hidden = true;
        lobby.innerHTML = "";

        mountHostScreen(hostScreen, {
            roomCode,
            boss: detail.boss || {
                id: "syntax-slime",
                name: "Syntax Slime",
                health: 100,
                maxHealth: 100,
            },
            players,
        });
        hostScreen.hidden = false;

        lastTimerSeconds = typeof detail.timerRemainingSeconds === "number"
            ? detail.timerRemainingSeconds
            : null;
        setTimer(hostScreen, lastTimerSeconds, detail.boss);

        if (typeof detail.cooldownSeconds === "number" && detail.cooldownSeconds > 0) {
            setCooldown(hostScreen, detail.cooldownSeconds, detail.boss);
        } else {
            setCooldown(hostScreen, 0);
        }
    });

    document.addEventListener("typebyte:cooldown-tick", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            setCooldown(hostScreen, detail.remainingSeconds);
        }
    });

    document.addEventListener("typebyte:round-start", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        setCooldown(hostScreen, 0);
        if (typeof detail.timerRemainingSeconds === "number") {
            lastTimerSeconds = detail.timerRemainingSeconds;
            setTimer(hostScreen, lastTimerSeconds, detail.boss);
        }
    });

    document.addEventListener("typebyte:timer-tick", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            lastTimerSeconds = detail.remainingSeconds;
            setTimer(hostScreen, lastTimerSeconds);
        }
    });

    // Player attack: wait for the word to exit the top of the player's phone, then chip it up to the boss
    document.addEventListener("typebyte:player-attack", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const handoffDelayMs = typeof detail.handoffDelayMs === "number" ? detail.handoffDelayMs : 0;

        scheduleHostAction(() => {
            if (hostScreen.hidden) {
                return;
            }
            triggerPlayerAttack(hostScreen, detail.playerId, detail.syntax, () => {
                if (detail.boss && typeof detail.boss.health === "number") {
                    setBossHealth(hostScreen, detail.boss.health, detail.boss.maxHealth);
                    if (lastTimerSeconds !== null) {
                        setTimer(hostScreen, lastTimerSeconds, detail.boss);
                    }
                    if (detail.phaseChanged) {
                        showPhaseBanner(hostScreen, detail.boss);
                    }
                }
            });
        }, handoffDelayMs);
    });

    // Boss counterattack / turn AoE: fire down the Host lane and ack server on impact to release Player UI attack
    document.addEventListener("typebyte:boss-attack", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";

        triggerBossAttack(hostScreen, detail.playerId, detail.attackText, () => {
            if (detail.attackId && roomCode) {
                document.dispatchEvent(
                    new CustomEvent("typebyte:boss-attack-handoff", {
                        detail: {
                            roomCode,
                            attackId: detail.attackId,
                        },
                    })
                );
            }
            if (detail.defeated) {
                setPlayerDefeated(hostScreen, detail.playerId, true);
            }
        });
    });

    document.addEventListener("typebyte:player-disconnected", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (detail.playerId) {
            setPlayerDisconnected(hostScreen, detail.playerId, true);
        }
    });

    document.addEventListener("typebyte:player-rejoined", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (detail.playerId) {
            setPlayerDisconnected(hostScreen, detail.playerId, false);
        }
        if (Array.isArray(detail.players)) {
            for (let i = 0; i < detail.players.length; i++) {
                const p = detail.players[i];
                if (p && p.playerId) {
                    setPlayerDisconnected(hostScreen, p.playerId, Boolean(p.disconnected));
                }
            }
        }
    });

    document.addEventListener("typebyte:game-over", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";
        const isWin = detail.outcome && detail.outcome.status === "WIN";
        const settleDelayMs = isWin ? 1550 : 1250;

        scheduleHostAction(() => {
            if (hostScreen.hidden) {
                return;
            }
            showResults(hostScreen, detail.outcome || null, detail.results || [], {
                onPlayAgain() {
                    if (!roomCode) return;
                    document.dispatchEvent(
                        new CustomEvent("typebyte:play-again-request", {
                            detail: { roomCode },
                        })
                    );
                },
                onMainMenu() {
                    requestEndCurrentRoom();
                },
            });
        }, settleDelayMs);
    });
}

initializeTypeByteLobby();
