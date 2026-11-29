import { mountWaitingScreen } from "../../../games/typebyte/player/waiting.js";

function initializeTypebyteWaiting() {
    const joinWrapper = document.querySelector(".page-wrapper");
    const waitingContainer = document.querySelector("#waiting-typbyt");

    if (!joinWrapper || !waitingContainer) {
        return;
    }

    let waitingController = null;

    document.addEventListener("codebox:join-success", (event) => {
        const session = event.detail;

        if(!session || session.gameMode !== "TypeByte") {
            return;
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
        if(waitingContainer.hidden) {
            return;
        }

        console.log("TypeByte game started:", event.detail);
        // TODO: mount  the player gameplay screen here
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
