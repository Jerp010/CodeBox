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

    document.addEventListener("codebox:join-success", (event) => {
        const session = event.detail;

        if(!session || session.gameMode !== "TypeByte") {
            return;
        }

        activeSession = session;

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

        const initialChallenge = payload.challenge && typeof payload.challenge.syntax === "string"
            ? payload.challenge.syntax
            : "waiting for challenge...";

        playerScreenController = mountPlayerScreen(playerScreenContainer, {
            playerName: activeSession.playerName,
            language: selectedLanguage,
            health: initialHealth,
            maxHealth: maxHealth,
            challenge: initialChallenge,
            onSubmit(typed) {
                document.dispatchEvent(
                    new CustomEvent("typebyte:submit-code", {
                        detail: {
                            roomCode: activeSession.roomCode,
                            typed: typed,
                        }
                    })
                );
            },
        });

        playerScreenContainer.hidden = false;
        playerScreenController.focusInput();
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
