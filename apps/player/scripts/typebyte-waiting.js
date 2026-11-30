import { mountWaitingScreen } from "../../../games/typebyte/player/waiting.js";
import { mountPlayerScreen } from "../../../games/typebyte/player/player-screen.js";
import { createTypeByteAudio } from "../../../games/typebyte/shared/audio.js";

function initializeTypebyteWaiting() {
    const joinWrapper = document.querySelector(".page-wrapper");
    const waitingContainer = document.querySelector("#waiting-typbyt");
    const playerScreenContainer = document.querySelector("#player-screen-typbyt");

    if (!joinWrapper || !waitingContainer) {
        return;
    }

    const playerAudio = createTypeByteAudio();

    let activeSession = null;
    let waitingController = null;
    let playerScreenController = null;
    /** @type {string | null} */
    let currentChallengeId = null;
    /** @type {{ status?: string, reason?: string } | null} */
    let queuedGameOverOutcome = null;
    let gameOverRevealed = false;
    /** @type {Set<number>} */
    const activePlayerTimers = new Set();

    function revealPlayerGameOver(outcome) {
        if (gameOverRevealed || !playerScreenController) {
            return;
        }
        gameOverRevealed = true;
        queuedGameOverOutcome = null;
        playerAudio.stop("playerLoop");
        playerScreenController.showResults(outcome);
    }

    function clearPendingPlayerTimers() {
        for (const id of activePlayerTimers) {
            window.clearTimeout(id);
        }
        activePlayerTimers.clear();
    }

    /**
     * @param {() => void} fn
     * @param {number} delayMs
     */
    function schedulePlayerAction(fn, delayMs) {
        const id = window.setTimeout(() => {
            activePlayerTimers.delete(id);
            fn();
        }, Math.max(0, delayMs));
        activePlayerTimers.add(id);
    }

    /**
     * Mounts (or remounts for replay / rejoin) the TypeByte Player Screen from a server payload.
     *
     * @param {Record<string, any>} payload
     */
    function mountActivePlayerScreen(payload) {
        if (!playerScreenContainer || !activeSession) {
            return;
        }

        clearPendingPlayerTimers();
        queuedGameOverOutcome = null;
        gameOverRevealed = false;
        playerAudio.stop("playerLoop");
        playerAudio.stop("countdown");
        playerAudio.stop("defeat");

        if (playerScreenController) {
            playerScreenController.destroy();
            playerScreenController = null;
        }

        let selectedLanguage = typeof payload.language === "string" && payload.language
            ? payload.language
            : (waitingController ? waitingController.getLanguage() : null);
        let initialHealth = typeof payload.health === "number" ? payload.health : 20;
        let maxHealth = typeof payload.maxHealth === "number" ? payload.maxHealth : 20;
        let isDefeated = Boolean(payload.defeated);

        if (Array.isArray(payload.players)) {
            for (let i = 0; i < payload.players.length; i++) {
                const p = payload.players[i];
                if (p && p.playerId === activeSession.playerId) {
                    if (!selectedLanguage && p.language) {
                        selectedLanguage = p.language;
                    }
                    if (typeof p.health === "number") {
                        initialHealth = p.health;
                    }
                    if (typeof p.maxHealth === "number") {
                        maxHealth = p.maxHealth;
                    }
                    if (typeof p.defeated === "boolean") {
                        isDefeated = p.defeated;
                    }
                    break;
                }
            }
        }

        joinWrapper.hidden = true;
        waitingContainer.hidden = true;
        waitingContainer.innerHTML = "";
        waitingController = null;

        currentChallengeId = payload.challenge && typeof payload.challenge.id === "string"
            ? payload.challenge.id
            : null;
        const initialChallenge = payload.challenge && typeof payload.challenge.syntax === "string"
            ? payload.challenge.syntax
            : (payload.waitingForNextTurn ? "" : "waiting for challenge...");

        playerScreenController = mountPlayerScreen(playerScreenContainer, {
            playerName: activeSession.playerName,
            language: selectedLanguage,
            health: initialHealth,
            maxHealth: maxHealth,
            timerSeconds: typeof payload.timerRemainingSeconds === "number"
                ? payload.timerRemainingSeconds
                : null,
            challenge: initialChallenge,
            onSubmit(typed) {
                playerAudio.playSfx("attack", { volume: 0.8 });
                document.dispatchEvent(
                    new CustomEvent("typebyte:submit-code", {
                        detail: {
                            roomCode: activeSession.roomCode,
                            typed: typed,
                            challengeId: currentChallengeId,
                        },
                    })
                );
            },
            onHpLoss() {
                playerAudio.playSfx("hpLoss", { volume: 0.9 });
            },
            onDefeated() {
                playerAudio.stop("playerLoop");
                playerAudio.playSfx("defeat", { volume: 0.9 });
                if (queuedGameOverOutcome && !gameOverRevealed) {
                    const outcome = queuedGameOverOutcome;
                    schedulePlayerAction(() => {
                        revealPlayerGameOver(outcome);
                    }, 700);
                }
            },
        });

        playerScreenContainer.hidden = false;

        if (isDefeated) {
            playerScreenController.setDefeated(true);
        }

        const cooldownSeconds = typeof payload.cooldownSeconds === "number"
            ? payload.cooldownSeconds
            : payload.cooldownRemainingSeconds;

        if (payload.phase === "FINISHED" && payload.outcome) {
            playerScreenController.showResults(payload.outcome);
        } else if (payload.phase === "INTRO") {
            playerScreenController.setIntroWaiting(true);
        } else if (typeof cooldownSeconds === "number" && cooldownSeconds > 0) {
            playerScreenController.setCooldown(cooldownSeconds);
            playerAudio.playSfx("countdown", { volume: 0.85 });
        } else if (payload.waitingForNextTurn) {
            playerScreenController.setWaitingForNextTurn(true);
        } else {
            playerScreenController.focusInput();
            if (!isDefeated) {
                playerAudio.playLoop("playerLoop", 0.5);
            }
        }
    }

    document.addEventListener("codebox:join-success", (event) => {
        const session = event.detail;

        if (!session || session.gameMode !== "TypeByte") {
            return;
        }

        activeSession = session;
        currentChallengeId = null;
        clearPendingPlayerTimers();
        playerAudio.stopAll();
        playerAudio.unlock();

        if (playerScreenController) {
            playerScreenController.destroy();
            playerScreenController = null;
        }
        if (playerScreenContainer) {
            playerScreenContainer.hidden = true;
            playerScreenContainer.innerHTML = "";
        }

        waitingController = mountWaitingScreen(waitingContainer, {
            playerName: session.playerName,
            role:       session.role,
            onLanguageSelect(language) {
                playerAudio.unlock();
                document.dispatchEvent(
                    new CustomEvent("typebyte:select-language", {
                        detail: {
                            roomCode: session.roomCode,
                            language: language,
                        },
                    })
                );
            },
            onStartGame(language) {
                playerAudio.unlock();
                document.dispatchEvent(
                    new CustomEvent("codebox:start-game-request", {
                        detail: {
                            roomCode: session.roomCode,
                        },
                    })
                );
                console.log("TypeByte host requested start with:", language);
            },
        });

        joinWrapper.hidden = true;
        waitingContainer.hidden = false;
    });

    document.addEventListener("codebox:game-started", (event) => {
        const payload = event.detail || {};
        if (!activeSession || activeSession.gameMode !== "TypeByte") {
            return;
        }

        const fromWaiting = !waitingContainer.hidden;
        const isReplayOnPlayer = Boolean(playerScreenContainer && !playerScreenContainer.hidden && payload.isReplay);
        if (!fromWaiting && !isReplayOnPlayer) {
            return;
        }

        mountActivePlayerScreen(payload);
    });

    document.addEventListener("typebyte:rejoin-success", (event) => {
        const payload = event.detail || {};
        if (payload.gameMode !== "TypeByte") {
            return;
        }

        playerAudio.unlock();
        activeSession = {
            roomCode:   payload.roomCode,
            gameMode:   payload.gameMode,
            playerId:   payload.playerId,
            playerName: payload.playerName,
            role:       payload.role,
        };

        mountActivePlayerScreen(payload);
    });

    document.addEventListener("codebox:host-privilege-transferred", (event) => {
        const detail = event.detail || {};
        if (!activeSession || activeSession.gameMode !== "TypeByte") {
            return;
        }

        activeSession.role = detail.isNewHost ? "lobby_host" : "player";
        if (!waitingContainer.hidden && waitingController) {
            waitingContainer.innerHTML = "";
            waitingController = mountWaitingScreen(waitingContainer, {
                playerName: activeSession.playerName,
                role: activeSession.role,
                onLanguageSelect(language) {
                    playerAudio.unlock();
                    document.dispatchEvent(
                        new CustomEvent("typebyte:select-language", {
                            detail: {
                                roomCode: activeSession.roomCode,
                                language,
                            },
                        })
                    );
                },
                onStartGame(language) {
                    playerAudio.unlock();
                    document.dispatchEvent(
                        new CustomEvent("codebox:start-game-request", {
                            detail: {
                                roomCode: activeSession.roomCode,
                            },
                        })
                    );
                },
            });
        }
    });

    document.addEventListener("typebyte:cooldown-start", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        playerScreenController.setIntroWaiting(false);
        if (typeof detail.cooldownSeconds === "number" && detail.cooldownSeconds > 0) {
            playerScreenController.setCooldown(detail.cooldownSeconds);
        }
        if (typeof detail.timerRemainingSeconds === "number") {
            playerScreenController.setTimer(detail.timerRemainingSeconds);
        }
        playerAudio.playSfx("countdown", { volume: 0.85 });
    });

    document.addEventListener("typebyte:cooldown-tick", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            playerScreenController.setCooldown(detail.remainingSeconds);
        }
    });

    document.addEventListener("typebyte:round-start", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        playerScreenController.setIntroWaiting(false);
        playerScreenController.setCooldown(0);
        if (typeof detail.timerRemainingSeconds === "number") {
            playerScreenController.setTimer(detail.timerRemainingSeconds);
        }
        if (!playerScreenController.isDefeated()) {
            playerAudio.playLoop("playerLoop", 0.5);
        }
    });

    document.addEventListener("typebyte:timer-tick", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            playerScreenController.setTimer(detail.remainingSeconds);
        }
    });

    document.addEventListener("typebyte:challenge-update", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        if (detail.challenge && typeof detail.challenge.syntax === "string") {
            currentChallengeId = typeof detail.challenge.id === "string"
                ? detail.challenge.id
                : null;
            playerScreenController.setChallenge(detail.challenge.syntax);
        } else {
            currentChallengeId = null;
        }
    });

    document.addEventListener("typebyte:turn-activated", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        playerScreenController.setWaitingForNextTurn(false);
        if (typeof detail.timerRemainingSeconds === "number") {
            playerScreenController.setTimer(detail.timerRemainingSeconds);
        }
        if (detail.challenge && typeof detail.challenge.syntax === "string") {
            currentChallengeId = typeof detail.challenge.id === "string"
                ? detail.challenge.id
                : null;
            playerScreenController.setChallenge(detail.challenge.syntax);
        } else {
            currentChallengeId = null;
        }
        playerScreenController.focusInput();
        if (!playerScreenController.isDefeated()) {
            playerAudio.playLoop("playerLoop", 0.5);
        }
    });

    document.addEventListener("typebyte:player-attack", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        playerScreenController.triggerPlayerAttack(detail.syntax);
        if (detail.nextChallenge && typeof detail.nextChallenge.syntax === "string") {
            currentChallengeId = typeof detail.nextChallenge.id === "string"
                ? detail.nextChallenge.id
                : null;
            playerScreenController.setChallenge(detail.nextChallenge.syntax);
        } else {
            currentChallengeId = null;
        }
    });

    // Host-synced arrival: server delivers this right when Host lane impact occurs (no blind hostTravelMs delay)
    document.addEventListener("typebyte:boss-attack", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};

        if (detail.nextChallenge && typeof detail.nextChallenge.syntax === "string") {
            currentChallengeId = typeof detail.nextChallenge.id === "string"
                ? detail.nextChallenge.id
                : null;
            playerScreenController.setChallenge(detail.nextChallenge.syntax);
        }

        playerScreenController.triggerBossAttack(detail.attackText, {
            health: detail.health,
            maxHealth: detail.maxHealth,
        });
    });

    document.addEventListener("typebyte:game-over", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        currentChallengeId = null;
        const detail = event.detail || {};
        const outcome = detail.outcome || {};
        queuedGameOverOutcome = outcome;

        const isWin = outcome.status === "WIN";
        if (isWin) {
            // Wait until the winning syntax finishes flying off the phone + colliding with the Boss on Host (~2.4s)
            schedulePlayerAction(() => {
                revealPlayerGameOver(outcome);
            }, 2400);
            return;
        }

        // LOSS: if this player is still alive on screen, wait for the fatal boss attack to hit their HP bar
        // (onDefeated will release the result screen after hp-loss + defeat SFX; fallback guards dropped packets).
        if (!playerScreenController.isDefeated()) {
            schedulePlayerAction(() => {
                revealPlayerGameOver(outcome);
            }, 5200);
            return;
        }

        // Player was already defeated earlier — let the final Host boss attacks finish hitting teammates first
        schedulePlayerAction(() => {
            revealPlayerGameOver(outcome);
        }, 1400);
    });

    document.addEventListener("codebox:room-closed", () => {
        clearPendingPlayerTimers();
        queuedGameOverOutcome = null;
        gameOverRevealed = false;
        playerAudio.stopAll();
        if (playerScreenController) {
            playerScreenController.destroy();
            playerScreenController = null;
        }
        waitingController = null;
        activeSession = null;
        currentChallengeId = null;

        waitingContainer.hidden = true;
        waitingContainer.innerHTML = "";
        if (playerScreenContainer) {
            playerScreenContainer.hidden = true;
            playerScreenContainer.innerHTML = "";
        }
        joinWrapper.hidden = false;
    });

    document.addEventListener("typebyte:ready-status", (event) => {
        if (waitingContainer.hidden || !waitingController) {
            return;
        }
        waitingController.setAllReady(event.detail.allReady);
    });

    document.addEventListener("codebox:start-game-error", (event) => {
        if (waitingContainer.hidden || !waitingController) {
            return;
        }

        const msg = event.detail.code === "PLAYERS_NOT_READY"
            ? "wait for all players to choose a language"
            : "could not start game";

        waitingController.resetStart(msg);
    });
}

initializeTypebyteWaiting();
