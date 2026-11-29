import "./styles.css";
import { renderLoadingScreen } from "./screens/loading.js";
import { renderLobbyScreen } from "./screens/lobby.js";
import { renderInstructionsScreen } from "./screens/instructions.js";
import { renderRoundIntroScreen } from "./screens/round-intro.js";
import { renderQuestionScreen } from "./screens/question.js";
import { renderRoundTallyScreen } from "./screens/round-tally.js";
import { renderLeaderboardScreen } from "./screens/leaderboard.js";
import {
    unlockAudio,
    startBgm,
    setMusicPhase,
    applyAudioSettings,
    playSfx,
    stopAll,
} from "./audio.js";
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
    let lastLobbyPlayers = null;
    let lastAnsweredCount = 0;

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
                onUiClick: () => playSfx("uiClick"),
                onOpenSettings: () => {
                    if (settingsOpen) return;
                    playSfx("uiClick");
                    settingsOpen = true;
                    drawLobby(true);
                },
                onCloseSettings: () => {
                    if (!settingsOpen) return;
                    playSfx("uiClick");
                    settingsOpen = false;
                    drawLobby(false);
                },
                onSettingsChange: (nextSettings) => {
                    settings = normalizeSettings(nextSettings);
                    applyAudioSettings(settings);
                    playSfx("uiClick");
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
        lastLobbyPlayers = null;
        disposeCurrent();
        const handle = renderLoadingScreen(rootEl, options, {
            onCancel: handlers.onCancelLoading,
        });
        cleanupCurrent = handle.cleanup;
        unlockAudio();
        applyAudioSettings(settings);
        startBgm("loading");
        playSfx("loadingStart");
        return handle;
    }

    function diffLobbyAudio(players) {
        const nextMap = new Map(
            players.map((p) => [p.playerId || p.id, Boolean(p.ready)])
        );
        if (lastLobbyPlayers !== null) {
            let joined = false;
            let left = false;
            let newlyReady = false;
            for (const [id, isReady] of nextMap.entries()) {
                if (!lastLobbyPlayers.has(id)) {
                    joined = true;
                } else if (isReady && !lastLobbyPlayers.get(id)) {
                    newlyReady = true;
                }
            }
            for (const id of lastLobbyPlayers.keys()) {
                if (!nextMap.has(id)) {
                    left = true;
                }
            }
            if (joined) playSfx("playerJoin");
            else if (left) playSfx("playerLeave");
            else if (newlyReady) playSfx("playerReady");
        }
        lastLobbyPlayers = nextMap;
    }

    function renderLobby(state) {
        if (state?.settings) {
            settings = normalizeSettings(state.settings);
        }
        applyAudioSettings(settings);
        startBgm("lobby");
        diffLobbyAudio(Array.isArray(state?.players) ? state.players : []);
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
            lastLobbyPlayers = null;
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
        lastLobbyPlayers = null;
        disposeCurrent();
        applyAudioSettings(settings);

        const sharedHandlers = {
            onEndSession: handlers.onEndSession,
            onReturnToLobby: handlers.onReturnToLobby,
            onCountdownTick: (seconds) => playSfx("countdownTick", { seconds }),
        };

        if (phase === "instructions") {
            setMusicPhase("instructions");
            playSfx("uiClick");
            cleanupCurrent = renderInstructionsScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "round_intro") {
            setMusicPhase("round_intro");
            playSfx("roundIntro");
            cleanupCurrent = renderRoundIntroScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "question_active" || phase === "question_reveal") {
            setMusicPhase("question");
            if (phase === "question_active") {
                lastAnsweredCount = Number(view?.answeredCount) || 0;
            } else {
                const hasSteals =
                    Array.isArray(view?.reveal?.transfers) &&
                    view.reveal.transfers.length > 0;
                playSfx(hasSteals ? "stealZing" : "revealCorrect");
            }
            cleanupCurrent = renderQuestionScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "round_tally") {
            setMusicPhase("victory");
            playSfx("roundTally");
            cleanupCurrent = renderRoundTallyScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        } else if (phase === "game_over") {
            setMusicPhase("victory");
            playSfx("winnerFanfare");
            cleanupCurrent = renderLeaderboardScreen(
                rootEl,
                { ...view, settings },
                sharedHandlers
            );
        }
    }

    function updateAnswerCount(answeredCount, totalConnected) {
        if (answeredCount > lastAnsweredCount) {
            playSfx("answerPop");
        }
        lastAnsweredCount = answeredCount;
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
        stopAll();
        seenPlayerIds.clear();
        lastLobbyPlayers = null;
        lastAnsweredCount = 0;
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
