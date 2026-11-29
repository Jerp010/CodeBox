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
    /** @type {string | null} */
    let currentChallengeId = null;
    /** @type {number[]} */
    let pendingPlayerTimers = [];

    function clearPendingPlayerTimers() {
        for (let i = 0; i < pendingPlayerTimers.length; i++) {
            window.clearTimeout(pendingPlayerTimers[i]);
        }
        pendingPlayerTimers = [];
    }

    /**
     * @param {() => void} fn
     * @param {number} delayMs
     */
    function schedulePlayerAction(fn, delayMs) {
        const id = window.setTimeout(() => {
            fn();
        }, Math.max(0, delayMs));
        pendingPlayerTimers.push(id);
    }

    document.addEventListener("codebox:join-success", (event) => {
        const session = event.detail;

        if(!session || session.gameMode !== "TypeByte") {
            return;
        }

        activeSession = session;
        currentChallengeId = null;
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
                        }
                    })
                );
            },
            onStartGame(language) {
                document.dispatchEvent(
                    new CustomEvent("codebox:start-game-request", {
                        detail: {
                            roomCode: session.roomCode,
                        }
                    })
                );
                console.log("TypeByte host requested start with:", language);
            }
        });

        joinWrapper.hidden = true;
        waitingContainer.hidden = false;
    });

    document.addEventListener("codebox:game-started", (event) => {
        if(waitingContainer.hidden || !activeSession || activeSession.gameMode !== "TypeByte") {
            return;
        }

        if (!playerScreenContainer) {
            return;
        }

        const payload = event.detail || {};
        let selectedLanguage = waitingController ? waitingController.getLanguage() : null;
        let initialHealth = 3;
        let maxHealth = 3;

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
                    break;
                }
            }
        }

        waitingContainer.hidden = true;
        waitingContainer.innerHTML = "";
        waitingController = null;

        currentChallengeId = payload.challenge && typeof payload.challenge.id === "string"
            ? payload.challenge.id
            : null;
        const initialChallenge = payload.challenge && typeof payload.challenge.syntax === "string"
            ? payload.challenge.syntax
            : "waiting for challenge...";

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
                            challengeId: currentChallengeId,
                        }
                    })
                );
            },
        });

        playerScreenContainer.hidden = false;
        playerScreenController.focusInput();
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

    document.addEventListener("typebyte:boss-attack", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
        const hostTravelMs = typeof detail.hostTravelMs === "number" ? detail.hostTravelMs : 0;

        // Immediately retire the missed prompt (past words grey out, next word is active white)
        if (detail.nextChallenge && typeof detail.nextChallenge.syntax === "string") {
            currentChallengeId = typeof detail.nextChallenge.id === "string"
                ? detail.nextChallenge.id
                : null;
            playerScreenController.setChallenge(detail.nextChallenge.syntax);
        } else {
            currentChallengeId = null;
        }

        // Start sliding red boss text into the phone right when it collides with the player on Host Screen
        schedulePlayerAction(() => {
            if (!playerScreenController) {
                return;
            }
            playerScreenController.triggerBossAttack(detail.attackText, {
                health: detail.health,
                maxHealth: detail.maxHealth,
            });
        }, hostTravelMs);
    });

    document.addEventListener("typebyte:next-boss", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        const detail = event.detail || {};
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
    });

    document.addEventListener("typebyte:game-over", (event) => {
        if (!playerScreenController || !playerScreenContainer || playerScreenContainer.hidden) {
            return;
        }
        currentChallengeId = null;
        const outcome = event.detail?.outcome || {};
        const isWin = outcome.status === "WIN";
        const message = isWin
            ? "[VICTORY] All bosses defeated!"
            : outcome.reason === "TIMER_EXPIRED"
                ? "[GAME OVER] Time expired!"
                : "[GAME OVER] Team defeated.";

        if (outcome.reason === "ALL_PLAYERS_DEFEATED") {
            // Let the final dramatic boss counterattack finish draining into HP before printing GAME OVER
            schedulePlayerAction(() => {
                if (playerScreenController) {
                    playerScreenController.showSystemMessage(message, true);
                }
            }, 3000);
        } else {
            playerScreenController.showSystemMessage(message, true);
        }
    });

    document.addEventListener("codebox:room-closed", () => {
        clearPendingPlayerTimers();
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
        if(waitingContainer.hidden || !waitingController) {
            return;
        }
        waitingController.setAllReady(event.detail.allReady);
    });

    document.addEventListener("codebox:start-game-error", (event) => {
        if(waitingContainer.hidden || !waitingController) {
            return;
        }

        const msg = event.detail.code === "PLAYERS_NOT_READY"
           ? "wait for all players to choose a language"
           : "could not start game";

        waitingController.resetStart(msg);
    });
}

initializeTypebyteWaiting();
