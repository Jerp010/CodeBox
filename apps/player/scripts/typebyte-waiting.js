import { mountWaitingScreen } from "../../../games/typebyte/player/waiting.js";
import { mountPlayerScreen } from "../../../games/typebyte/player/player-screen.js";

function initializeTypebyteWaiting() {
    const joinWrapper = document.querySelector(".page-wrapper");
    const waitingContainer = document.querySelector("#waiting-typbyt");
    const playerScreenContainer = document.querySelector("#player-screen-typbyt");

    if (!joinWrapper || !waitingContainer) {
        return;
    }

    let activeSession = null;
    let waitingController = null;
    let playerScreenController = null;
    /** @type {Set<number>} */
    const activePlayerTimers = new Set();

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
                document.dispatchEvent(
                    new CustomEvent("typebyte:submit-code", {
                        detail: {
                            roomCode: activeSession.roomCode,
                            typed: typed,
                        },
                    })
                );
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
            playerScreenController.showResults(payload.outcome, payload.results || [], activeSession.playerId);
        } else if (typeof cooldownSeconds === "number" && cooldownSeconds > 0) {
            playerScreenController.setCooldown(cooldownSeconds);
        } else if (payload.waitingForNextTurn) {
            playerScreenController.setWaitingForNextTurn(true);
        } else {
            playerScreenController.focusInput();
        }
    }

    document.addEventListener("codebox:join-success", (event) => {
        const session = event.detail;

        if (!session || session.gameMode !== "TypeByte") {
            return;
        }

        activeSession = session;
        clearPendingPlayerTimers();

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

        activeSession = {
            roomCode:   payload.roomCode,
            gameMode:   payload.gameMode,
            playerId:   payload.playerId,
            playerName: payload.playerName,
            role:       payload.role,
        };

        mountActivePlayerScreen(payload);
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
        playerScreenController.setCooldown(0);
        if (typeof detail.timerRemainingSeconds === "number") {
            playerScreenController.setTimer(detail.timerRemainingSeconds);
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
            playerScreenController.setChallenge(detail.challenge.syntax);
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
            playerScreenController.setChallenge(detail.challenge.syntax);
        }
        playerScreenController.focusInput();
    });

    document.addEventListener("typebyte:player-attack", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        playerScreenController.triggerPlayerAttack(detail.syntax);
        if (detail.nextChallenge && typeof detail.nextChallenge.syntax === "string") {
            playerScreenController.setChallenge(detail.nextChallenge.syntax);
        }
    });

    // Host-synced arrival: server delivers this right when Host lane impact occurs (no blind hostTravelMs delay)
    document.addEventListener("typebyte:boss-attack", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};

        if (detail.nextChallenge && typeof detail.nextChallenge.syntax === "string") {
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
        const detail = event.detail || {};
        const outcome = detail.outcome || {};
        const results = Array.isArray(detail.results) ? detail.results : [];
        const ownPlayerId = activeSession ? activeSession.playerId : null;

        // Let the final dramatic attack finish animating before revealing the Results overlay
        const settleDelayMs = outcome.reason === "ALL_PLAYERS_DEFEATED" ? 2800 : 1200;
        schedulePlayerAction(() => {
            if (playerScreenController) {
                playerScreenController.showResults(outcome, results, ownPlayerId);
            }
        }, settleDelayMs);
    });

    document.addEventListener("codebox:room-closed", () => {
        clearPendingPlayerTimers();
        if (playerScreenController) {
            playerScreenController.destroy();
            playerScreenController = null;
        }
        waitingController = null;
        activeSession = null;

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
