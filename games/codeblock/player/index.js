import { renderPlayerLobbyScreen } from "./screens/lobby.js";
import { renderPlayerInterstitialScreen } from "./screens/interstitial.js";
import {
    renderPlayerQuestionScreen,
    renderPlayerRoundTallyScreen,
    renderPlayerGameOverScreen,
} from "./screens/question.js";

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
 * Mounts the CodeBlock Player controller into `rootEl`.
 *
 * @param {HTMLElement} rootEl
 * @param {{ roomCode?: string, playerId?: string, playerName?: string, role?: string }} session
 * @param {{ onToggleReady?: (ready: boolean) => void, onStartGame?: () => void, onSubmitAnswer?: (optionId: string) => void }} [handlers]
 */
export function mountCodeBlockPlayer(rootEl, session, handlers = {}) {
    ensureStylesLoaded();

    let cleanupCurrent = null;
    let lastLobbyState = null;
    let lastQuestionView = null;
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
        lastLobbyState = state;
        lastQuestionView = null;

        const players = Array.isArray(state?.players) ? state.players : [];
        const currentIds = new Set(
            players.map((p, i) => p.playerId || p.id || `slot-${i}`)
        );
        for (const id of [...seenPlayerIds]) {
            if (!currentIds.has(id)) seenPlayerIds.delete(id);
        }
        const me = players.find((p) => p.playerId === session?.playerId);
        if (me?.role && session) {
            session.role = me.role;
            if (me.role === "lobby_host") {
                localReady = false;
            }
        }

        cleanupCurrent = renderPlayerLobbyScreen(
            rootEl,
            { ...state, localReady },
            session,
            {
                onToggleReady: (nextReady) => {
                    localReady = Boolean(nextReady);
                    if (lastLobbyState) renderLobby(lastLobbyState);
                    if (typeof handlers.onToggleReady === "function") {
                        handlers.onToggleReady(localReady);
                    }
                },
                onStartGame: handlers.onStartGame,
            },
            seenPlayerIds
        );
    }

    function renderInterstitial(view) {
        disposeCurrent();
        lastQuestionView = null;
        cleanupCurrent = renderPlayerInterstitialScreen(rootEl, view);
    }

    function markAnswerLocked(optionId, isCorrect) {
        if (!optionId) return;
        if (lastQuestionView) {
            lastQuestionView = { ...lastQuestionView, ownAnswer: optionId };
        }
        const hasVerdict = typeof isCorrect === "boolean";
        const promptEl = rootEl.querySelector("[data-pa-prompt]");
        if (promptEl) {
            promptEl.classList.remove("is-correct", "is-incorrect");
            if (hasVerdict) {
                promptEl.textContent = isCorrect ? "✓ Correct!" : "✕ Incorrect!";
                promptEl.classList.add(isCorrect ? "is-correct" : "is-incorrect");
            } else {
                promptEl.textContent = "Answer Locked!";
            }
        }
        rootEl.querySelectorAll("[data-option-id]").forEach((btn) => {
            const id = btn.getAttribute("data-option-id");
            const isPicked = id === optionId;
            btn.disabled = true;
            btn.classList.toggle("is-selected", isPicked);
            btn.classList.toggle("is-dimmed", !isPicked);
            btn.classList.toggle("is-correct", isPicked && hasVerdict && isCorrect);
            btn.classList.toggle("is-incorrect", isPicked && hasVerdict && !isCorrect);
            const chip = btn.querySelector(".cb-pa-locked-chip");
            if (chip && isPicked) {
                chip.textContent = hasVerdict
                    ? isCorrect
                        ? "✓ CORRECT"
                        : "✕ INCORRECT"
                    : "LOCKED";
            }
        });
    }

    function renderPhase(view) {
        const phase = view?.phase || "lobby";
        if (phase === "lobby") {
            localReady = false;
            renderLobby({
                roomCode: view?.roomCode || lastLobbyState?.roomCode || session?.roomCode,
                maxPlayers: view?.maxPlayers || lastLobbyState?.maxPlayers || 8,
                players: view?.players || lastLobbyState?.players || [],
            });
            return;
        }

        if (phase === "question_active" || phase === "question_reveal") {
            disposeCurrent();
            lastQuestionView = view;
            cleanupCurrent = renderPlayerQuestionScreen(
                rootEl,
                view,
                session,
                {
                    onSubmitAnswer: (optionId) => {
                        markAnswerLocked(optionId);
                        if (typeof handlers.onSubmitAnswer === "function") {
                            handlers.onSubmitAnswer(optionId);
                        }
                    },
                }
            );
            // Restore locked answer + correctness state immediately after mid-game auto-rejoin
            if (phase === "question_active" && view?.ownAnswer) {
                markAnswerLocked(view.ownAnswer, view.ownAnswerCorrect);
            }
            return;
        }

        if (phase === "round_tally") {
            disposeCurrent();
            lastQuestionView = null;
            cleanupCurrent = renderPlayerRoundTallyScreen(rootEl, view, session);
            return;
        }

        if (phase === "game_over") {
            disposeCurrent();
            lastQuestionView = null;
            cleanupCurrent = renderPlayerGameOverScreen(rootEl, view, session);
            return;
        }

        renderInterstitial(view);
    }

    function unmount() {
        disposeCurrent();
        seenPlayerIds.clear();
        lastLobbyState = null;
        lastQuestionView = null;
        localReady = false;
        rootEl.innerHTML = "";
    }

    return {
        renderLobby,
        renderInterstitial,
        renderPhase,
        markAnswerLocked,
        unmount,
    };
}
