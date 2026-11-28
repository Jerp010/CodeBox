import "./styles.css";
import { renderLobbyScreen } from "./screens/lobby.js";
import {
    DEFAULT_SETTINGS,
    normalizeSettings,
} from "./components/settings-modal.js";

/**
 * Mounts the CodeBlock Host Lobby controller into `rootEl`.
 *
 * @param {HTMLElement} rootEl
 * @param {{ onEndSession?: (roomCode: string) => void, onSettingsChange?: (settings: object) => void }} [handlers]
 */
export function mountCodeBlockHost(rootEl, handlers = {}) {
    let cleanupCurrent = null;
    let lastState = null;
    let settings = { ...DEFAULT_SETTINGS };
    let settingsOpen = false;
    const seenPlayerIds = new Set();

    function disposeCurrent() {
        if (typeof cleanupCurrent === "function") {
            cleanupCurrent();
            cleanupCurrent = null;
        }
    }

    function draw(animateModal = false) {
        if (!lastState) return;
        disposeCurrent();
        cleanupCurrent = renderLobbyScreen(
            rootEl,
            {
                ...lastState,
                settings,
                settingsOpen,
                animateModal,
            },
            {
                onEndSession: handlers.onEndSession,
                onOpenSettings: () => {
                    if (settingsOpen) return;
                    settingsOpen = true;
                    draw(true);
                },
                onCloseSettings: () => {
                    if (!settingsOpen) return;
                    settingsOpen = false;
                    draw(false);
                },
                onSettingsChange: (nextSettings) => {
                    settings = normalizeSettings(nextSettings);
                    draw(false);
                    if (typeof handlers.onSettingsChange === "function") {
                        handlers.onSettingsChange({ ...settings });
                    }
                },
            },
            seenPlayerIds
        );
    }

    function renderLobby(state) {
        if (state?.settings) {
            settings = normalizeSettings(state.settings);
        }
        lastState = state;
        draw(false);
    }

    function getSettings() {
        return { ...settings };
    }

    function unmount() {
        disposeCurrent();
        seenPlayerIds.clear();
        lastState = null;
        settingsOpen = false;
        settings = { ...DEFAULT_SETTINGS };
        rootEl.innerHTML = "";
    }

    return {
        renderLobby,
        getSettings,
        unmount,
    };
}
