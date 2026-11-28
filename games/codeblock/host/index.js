import "./styles.css";
import { renderLobbyScreen } from "./screens/lobby.js";

/**
 * Mounts the CodeBlock Host Lobby controller into `rootEl`.
 *
 * @param {HTMLElement} rootEl
 * @param {{ onEndSession?: (roomCode: string) => void }} [handlers]
 */
export function mountCodeBlockHost(rootEl, handlers = {}) {
    let cleanupCurrent = null;
    const seenPlayerIds = new Set();

    function disposeCurrent() {
        if (typeof cleanupCurrent === "function") {
            cleanupCurrent();
            cleanupCurrent = null;
        }
    }

    function renderLobby(state) {
        disposeCurrent();
        cleanupCurrent = renderLobbyScreen(rootEl, state, handlers, seenPlayerIds);
    }

    function unmount() {
        disposeCurrent();
        seenPlayerIds.clear();
        rootEl.innerHTML = "";
    }

    return {
        renderLobby,
        unmount,
    };
}
