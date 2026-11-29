// Pixel-exact CodeBlock Host Game Round Tally (Figma CodeBox-UI node 33:2, 1440x1024)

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

function startBarTimer(fillEl, durationMs, startedAt) {
    if (!fillEl || !durationMs || durationMs <= 0) return () => {};
    let rafId = null;
    const startTime = typeof startedAt === "number" ? startedAt : Date.now();

    function tick() {
        const elapsed = Math.max(0, Date.now() - startTime);
        const remainingMs = Math.max(0, durationMs - elapsed);
        const ratio = Math.max(0, Math.min(1, remainingMs / durationMs));
        fillEl.style.transform = `scaleX(${ratio})`;
        if (remainingMs > 0) {
            rafId = window.requestAnimationFrame(tick);
        }
    }

    tick();
    return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
}

/**
 * Renders the pixel-exact Figma 33:2 Game Round Tally screen (shown after every question).
 */
export function renderRoundTallyScreen(container, view, handlers = {}) {
    const roomCode = view?.roomCode || "";
    const standings = Array.isArray(view?.standings) ? view.standings.slice(0, 8) : [];
    const round = Number(view?.round) || 1;
    const badgeLabel = view?.badgeLabel || `ROUND ${round} COMPLETE`;
    const upNextText = view?.upNextText || "UP NEXT: NEXT QUESTION";
    const durationMs = Number(view?.durationMs) || 5000;
    const startedAt = typeof view?.startedAt === "number" ? view.startedAt : Date.now();

    const rowsHtml = standings
        .map((entry, idx) => {
            const rankNum = String(entry.rank ?? idx + 1).padStart(2, "0");
            const isLead = idx === 0;
            return `
                <div
                    class="cb-tally-row${isLead ? " is-lead" : ""}"
                    style="top: ${idx * 72}px; animation-delay: ${idx * 45}ms;"
                >
                    <p class="cb-tally-rank">${rankNum}</p>
                    <p class="cb-tally-name">${escapeHtml(entry.playerName || "Player")}</p>
                    ${isLead ? '<div class="cb-tally-lead-badge"><span>IN THE LEAD</span></div>' : ""}
                    <p class="cb-tally-score">${Number(entry.totalScore || 0)}</p>
                </div>
            `;
        })
        .join("");

    container.innerHTML = `
        <div class="cb-lobby-viewport">
            <div class="cb-q-mini-controls">
                <button type="button" class="cb-q-mini-btn" data-action="return-lobby">LOBBY</button>
                <button type="button" class="cb-q-mini-btn cb-q-mini-btn--danger" data-action="end-session">END</button>
            </div>

            <div class="cb-lobby-stage" data-cb-stage>
                <div class="cb-bg-pink-light-wrap">
                    <div class="cb-bg-pink-light"></div>
                </div>
                <div class="cb-bg-teal-wrap">
                    <div class="cb-bg-teal"></div>
                </div>

                <p class="cb-q-logo">CODEBLOCK</p>

                <div class="cb-tally-complete-plate">
                    <p class="cb-tally-complete-text">${escapeHtml(badgeLabel)}</p>
                </div>

                <div class="cb-tally-heading">
                    <p class="cb-tally-title">ROUND TALLY</p>
                    <p class="cb-tally-subtitle">CURRENT STANDINGS  /  ${standings.length} ${standings.length === 1 ? "PLAYER" : "PLAYERS"}</p>
                </div>

                <div class="cb-tally-table">
                    <p class="cb-tally-col cb-tally-col--rank">RANK</p>
                    <p class="cb-tally-col cb-tally-col--player">PLAYER</p>
                    <p class="cb-tally-col cb-tally-col--points">TOTAL POINTS</p>

                    <div class="cb-tally-rows">
                        ${rowsHtml}
                    </div>
                </div>

                <div class="cb-tally-footer">
                    <p class="cb-tally-next">${escapeHtml(upNextText)}</p>
                    <div class="cb-tally-timer-track">
                        <div class="cb-tally-timer-fill" data-tally-fill></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const stopTimer = startBarTimer(
        container.querySelector("[data-tally-fill]"),
        durationMs,
        startedAt
    );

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
        stopTimer();
    };
}
