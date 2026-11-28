import { renderPlayerLobbyScreen } from "./screens/lobby.js";

const STYLE_LINK_ID = "codeblock-player-lobby-styles";

function ensureStylesLoaded() {
    if (document.getElementById(STYLE_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = STYLE_LINK_ID;
    link.rel = "stylesheet";
    link.href = new URL("./styles.css", import.meta.url).href;
    document.head.appendChild(link);
}

/**
 * Mounts the CodeBlock Player Lobby controller into `rootEl`.
 *
 * @param {HTMLElement} rootEl
 * @param {{ roomCode?: string, playerId?: string, playerName?: string, role?: string }} session
 * @param {{ onToggleReady?: (ready: boolean) => void, onStartGame?: () => void }} [handlers]
 */
export function mountCodeBlockPlayer(rootEl, session, handlers = {}) {
    ensureStylesLoaded();

    let cleanupCurrent = null;
    let lastState = null;
    let localReady = false;
    const seenPlayerIds = new Set();

    function disposeCurrent() {
        if (typeof cleanupCurrent === "function") {
            cleanupCurrent();
            cleanupCurrent = null;
        }
    }

    function renderLobby(state) {
        disposeCurrent();
        lastState = state;
        cleanupCurrent = renderPlayerLobbyScreen(
            rootEl,
            { ...state, localReady },
            session,
            {
                onToggleReady: (nextReady) => {
                    localReady = Boolean(nextReady);
                    if (lastState) renderLobby(lastState);
                    if (typeof handlers.onToggleReady === "function") {
                        handlers.onToggleReady(localReady);
                    }
                },
                onStartGame: handlers.onStartGame,
            },
            seenPlayerIds
        );
    }

    function unmount() {
        disposeCurrent();
        seenPlayerIds.clear();
        lastState = null;
        localReady = false;
        rootEl.innerHTML = "";
    }

    return {
        renderLobby,
        unmount,
    };
}
