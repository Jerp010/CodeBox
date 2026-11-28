import "./styles.css";
import { renderLoadingScreen } from "./screens/loading.js";
import { renderLobbyScreen } from "./screens/lobby.js";
import { renderInstructionsScreen } from "./screens/instructions.js";
import { renderRoundIntroScreen } from "./screens/round-intro.js";
import { renderQuestionScreen } from "./screens/question.js";
import { renderRoundTallyScreen } from "./screens/round-tally.js";
import { renderLeaderboardScreen } from "./screens/leaderboard.js";
import {
    DEFAULT_SETTINGS,
    normalizeSettings,
} from "./components/settings-modal.js";

/**
 * Mounts the CodeBlock Host controller into `rootEl`.
 *
 * @param {HTMLElement} rootEl
 * @param {{ onEndSession?: (roomCode: string) => void, onSettingsChange?: (settings: object) => void, onReturnToLobby?: (roomCode: string) => void }} [handlers]
 */
export function mountCodeBlockHost(rootEl, handlers = {}) {
    let cleanupCurrent = null;
    let currentPhase = "lobby";
    let lastLobbyState = null;
    let lastPhaseState = null;
    let settings = { ...DEFAULT_SETTINGS };
    let settingsOpen = false;
    const seenPlayerIds = new Set();

    function disposeCurrent() {
        if (typeof cleanupCurrent === "function") {
            cleanupCurrent();
            cleanupCurrent = null;
        }
    }

    function drawLobby(animateModal = false) {
        if (!lastLobbyState) return;
        disposeCurrent();
        currentPhase = "lobby";
        cleanupCurrent = renderLobbyScreen(
            rootEl,
            {
                ...lastLobbyState,
                settings,
                settingsOpen,
                animateModal,
            },
            {
                onEndSession: handlers.onEndSession,
                onOpenSettings: () => {
                    if (settingsOpen) return;
                    settingsOpen = true;
                    drawLobby(true);
                },
                onCloseSettings: () => {
                    if (!settingsOpen) return;
                    settingsOpen = false;
                    drawLobby(false);
                },
                onSettingsChange: (nextSettings) => {
                    settings = normalizeSettings(nextSettings);
                    drawLobby(false);
                    if (typeof handlers.onSettingsChange === "function") {
                        handlers.onSettingsChange({ ...settings });
                    }
                },
            },
            seenPlayerIds
        );
    }

    function renderLoading(options = {}) {
        settingsOpen = false;
        currentPhase = "loading";
        disposeCurrent();
        const handle = renderLoadingScreen(rootEl, options, {
            onCancel: handlers.onCancelLoading,
        });
        cleanupCurrent = handle.cleanup;
        return handle;
    }

    function renderLobby(state) {
        if (state?.settings) {
            settings = normalizeSettings(state.settings);
        }
        lastLobbyState = state;
        drawLobby(false);
    }

    function renderPhase(view) {
        const phase = view?.phase || "lobby";
        if (view?.settings) {
            settings = normalizeSettings(view.settings);
        }

        if (phase === "lobby") {
            settingsOpen = false;
            renderLobby({
                roomCode: view?.roomCode || lastLobbyState?.roomCode,
                maxPlayers: view?.maxPlayers || lastLobbyState?.maxPlayers || 8,
                players: view?.players || lastLobbyState?.players || [],
                settings,
            });
            return;
        }

        settingsOpen = false;
        currentPhase = phase;
        lastPhaseState = view;
        disposeCurrent();

        const sharedHandlers = {
            onEndSession: handlers.onEndSession,
            onReturnToLobby: handlers.onReturnToLobby,
        };

        if (phase === "instructions") {
            cleanupCurrent = renderInstructionsScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "round_intro") {
            cleanupCurrent = renderRoundIntroScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "question_active" || phase === "question_reveal") {
            cleanupCurrent = renderQuestionScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "round_tally") {
            cleanupCurrent = renderRoundTallyScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "game_over") {
            cleanupCurrent = renderLeaderboardScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        }
    }

    function updateAnswerCount(answeredCount, totalConnected) {
        const pill = rootEl.querySelector("[data-answered-pill]");
        if (pill) {
            pill.textContent = `${answeredCount} / ${totalConnected} Answered`;
        }
    }

    function getSettings() {
        return { ...settings };
    }

    function getPhase() {
        return currentPhase;
    }

    function unmount() {
        disposeCurrent();
        seenPlayerIds.clear();
        currentPhase = "lobby";
        lastLobbyState = null;
        lastPhaseState = null;
        settingsOpen = false;
        settings = { ...DEFAULT_SETTINGS };
        rootEl.innerHTML = "";
    }

    return {
        renderLoading,
        renderLobby,
        renderPhase,
        updateAnswerCount,
        getSettings,
        getPhase,
        unmount,
    };
}
