// Pixel-exact CodeBlock Host Game Leaderboard (Figma CodeBox-UI node 32:2, 1440x1024)

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;

function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function applyStageScale(stageEl) {
    if (!stageEl) return;
    const scale = Math.min(
        window.innerWidth / STAGE_WIDTH,
        window.innerHeight / STAGE_HEIGHT
    );
    stageEl.style.setProperty("--cb-scale", String(scale));
}

function renderPodiumCard(entry, place) {
    if (!entry) return "";
    const isFirst = place === 1;
    const cls =
        place === 1
            ? "cb-podium-card cb-podium-card--1"
            : place === 2
              ? "cb-podium-card cb-podium-card--2"
              : "cb-podium-card cb-podium-card--3";

    return `
        <div class="${cls}">
            <p class="cb-podium-rank">#${place}</p>
            <p class="cb-podium-name">${escapeHtml(entry.playerName || "Player")}</p>
            <p class="cb-podium-score">${Number(entry.totalScore || 0)} PTS</p>
            ${isFirst ? '<div class="cb-podium-winner-badge"><span>WINNER</span></div>' : ""}
        </div>
    `;
}

/**
 * Renders the pixel-exact Figma 32:2 Game Leaderboard final results screen.
 */
export function renderLeaderboardScreen(container, view, handlers = {}) {
    const roomCode = view?.roomCode || "";
    const standings = Array.isArray(view?.standings) ? view.standings.slice(0, 8) : [];

    const first = standings[0] || null;
    const second = standings[1] || null;
    const third = standings[2] || null;
    const remaining = standings.slice(3);

    const remainingHtml = remaining
        .map((entry, idx) => {
            const rankNum = String(entry.rank ?? idx + 4).padStart(2, "0");
            return `
                <div class="cb-lb-row" style="top: ${idx * 54}px;">
                    <p class="cb-lb-rank">${rankNum}</p>
                    <p class="cb-lb-name">${escapeHtml(entry.playerName || "Player")}</p>
                    <p class="cb-lb-score">${Number(entry.totalScore || 0)}</p>
                </div>
            `;
        })
        .join("");

    container.innerHTML = `
        <div class="cb-lobby-viewport">
            <div class="cb-q-mini-controls">
                <button type="button" class="cb-q-mini-btn cb-q-mini-btn--danger" data-action="end-session">END SESSION</button>
            </div>

            <div class="cb-lobby-stage" data-cb-stage>
                <div class="cb-bg-pink-light-wrap">
                    <div class="cb-bg-pink-light"></div>
                </div>
                <div class="cb-bg-teal-wrap">
                    <div class="cb-bg-teal"></div>
                </div>

                <p class="cb-q-logo">CODEBLOCK</p>

                <div class="cb-lb-heading">
                    <p class="cb-lb-title">FINAL LEADERBOARD</p>
                    <p class="cb-lb-subtitle">FINAL STANDINGS  /  ${standings.length} ${standings.length === 1 ? "PLAYER" : "PLAYERS"}</p>
                </div>

                <div class="cb-podium-wrap">
                    ${renderPodiumCard(second, 2)}
                    ${renderPodiumCard(first, 1)}
                    ${renderPodiumCard(third, 3)}
                </div>

                <div class="cb-lb-remaining">
                    ${remainingHtml}
                </div>

                <div class="cb-lb-footer">
                    <button type="button" class="cb-lb-back-btn" data-action="return-lobby">
                        BACK TO LOBBY
                    </button>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    container
        .querySelector('[data-action="return-lobby"]')
        ?.addEventListener("click", () => {
            if (typeof handlers.onReturnToLobby === "function") {
                handlers.onReturnToLobby(roomCode);
            }
        });

    container
        .querySelector('[data-action="end-session"]')
        ?.addEventListener("click", () => {
            if (typeof handlers.onEndSession === "function") {
                handlers.onEndSession(roomCode);
            }
        });

    return () => {
        window.removeEventListener("resize", handleResize);
    };
}
