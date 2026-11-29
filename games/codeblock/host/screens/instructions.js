// Pixel-exact CodeBlock Host Game Instructions (Figma CodeBox-UI node 25:357, 1440x1024)

import instructionBarSvg from "../assets/bars/instruction-bar.svg";

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;

const INSTRUCTION_RULES = [
    {
        top: 422,
        text: "Read the Code: Look at the code block on the host screen and find the missing ? line",
    },
    {
        top: 518,
        text: "Pick Your Block: Tap the matching code block on your device before time runs out",
    },
    {
        top: 615,
        text: "Score Fast: Answer first to get the highest score",
    },
];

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

function startCountdownBar(fillEl, labelEl, durationMs, startedAt) {
    if (!fillEl || !durationMs || durationMs <= 0) return () => {};
    let rafId = null;
    const startTime = typeof startedAt === "number" ? startedAt : Date.now();

    function tick() {
        const elapsed = Math.max(0, Date.now() - startTime);
        const remainingMs = Math.max(0, durationMs - elapsed);
        const ratio = Math.max(0, Math.min(1, remainingMs / durationMs));
        fillEl.style.transform = `scaleX(${ratio})`;
        if (labelEl) {
            const secs = Math.ceil(remainingMs / 1000);
            labelEl.textContent = secs > 0 ? `Starting Round 1 in ${secs}s...` : "Starting Round 1...";
        }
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
 * Renders the pixel-exact Figma 25:357 Game Instructions screen.
 * Returns a cleanup callback to detach resize and animation listeners.
 */
export function renderInstructionsScreen(container, state, handlers = {}) {
    const roomCode = state?.roomCode || "";
    const durationMs = Number(state?.durationMs) || 12000;
    const startedAt = typeof state?.startedAt === "number" ? state.startedAt : Date.now();

    const barsHtml = INSTRUCTION_RULES.map(
        (rule, index) => `
            <div
                class="cb-inst-bar"
                style="top: ${rule.top}px; animation-delay: ${index * 110}ms;"
            >
                <div class="cb-inst-bar-bg">
                    <img alt="" class="cb-face-svg" src="${instructionBarSvg}" />
                </div>
                <p class="cb-inst-bar-text">${escapeHtml(rule.text)}</p>
            </div>
        `
    ).join("");

    container.innerHTML = `
        <div class="cb-lobby-viewport">
            <div class="cb-top-controls">
                <button
                    type="button"
                    class="cb-top-btn cb-settings-btn"
                    data-action="return-lobby"
                >BACK TO LOBBY</button>
                <button
                    type="button"
                    class="cb-top-btn cb-end-session-btn"
                    data-action="end-session"
                >END SESSION</button>
            </div>

            <div class="cb-lobby-stage" data-cb-stage>
                <div class="cb-bg-pink-light-wrap">
                    <div class="cb-bg-pink-light"></div>
                </div>
                <div class="cb-bg-teal-wrap">
                    <div class="cb-bg-teal"></div>
                </div>

                <p class="cb-screen-logo">CODEBLOCK</p>

                <div class="cb-inst-badge">
                    <p class="cb-inst-badge-text">Instructions</p>
                </div>

                ${barsHtml}

                <div class="cb-phase-progress-wrap">
                    <div class="cb-phase-progress-meta">
                        <span class="cb-phase-progress-label" data-countdown-label>Starting Round 1...</span>
                        <span class="cb-phase-progress-hint">Get ready!</span>
                    </div>
                    <div class="cb-phase-progress-track">
                        <div class="cb-phase-progress-fill" data-countdown-fill></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const stopCountdown = startCountdownBar(
        container.querySelector("[data-countdown-fill]"),
        container.querySelector("[data-countdown-label]"),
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
        stopCountdown();
    };
}
