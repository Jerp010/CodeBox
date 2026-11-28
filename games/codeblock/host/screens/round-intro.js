// Pixel-exact CodeBlock Host Round Type Intro (Figma 25:429 Normal, 25:444 Double, 25:456 Steal)

import roundBar1Svg from "../assets/bars/round-bar-1.svg";
import roundBar2Svg from "../assets/bars/round-bar-2.svg";
import { DEFAULT_SETTINGS, normalizeSettings } from "../components/settings-modal.js";

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;

const PRESET_DIFFICULTY_MAP = {
    casual: ["EASY", "EASY", "MEDIUM"],
    normal: ["EASY", "MEDIUM", "HARD"],
    expert: ["MEDIUM", "HARD", "HARD"],
};

const ROUND_TWIST_CONFIG = {
    standard: {
        label: "NORMAL",
        bars: [
            { svg: roundBar1Svg, text: "Answer correctly to earn points" },
            { svg: roundBar2Svg, text: "Faster answers earn more" },
        ],
    },
    double: {
        label: "DOUBLE",
        bars: [
            { svg: roundBar1Svg, text: "Points are doubled this round!" },
        ],
    },
    steal: {
        label: "STEAL",
        bars: [
            { svg: roundBar1Svg, text: "Beat the leader to the answer" },
            { svg: roundBar2Svg, text: "Correct and faster? You steal 100 points!" },
        ],
    },
};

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

function resolveTwist(round, settings, explicitTwist) {
    if (explicitTwist && ROUND_TWIST_CONFIG[explicitTwist]) {
        return explicitTwist;
    }
    if (!settings.roundTwists) return "standard";
    if (round === 2) return "double";
    if (round === 3) return "steal";
    return "standard";
}

function startCountdownBar(fillEl, labelEl, durationMs, startedAt, round, isHeld) {
    if (!fillEl) return () => {};
    if (isHeld || !durationMs || durationMs <= 0) {
        fillEl.style.transform = "scaleX(0)";
        if (labelEl) labelEl.textContent = `Round ${round} ready — Questions screen coming next!`;
        return () => {};
    }

    let rafId = null;
    const startTime = typeof startedAt === "number" ? startedAt : Date.now();

    function tick() {
        const elapsed = Math.max(0, Date.now() - startTime);
        const remainingMs = Math.max(0, durationMs - elapsed);
        const ratio = Math.max(0, Math.min(1, remainingMs / durationMs));
        fillEl.style.transform = `scaleX(${ratio})`;
        if (labelEl) {
            const secs = Math.ceil(remainingMs / 1000);
            labelEl.textContent =
                secs > 0
                    ? `Question 1 starts in ${secs}s...`
                    : `Round ${round} ready — Questions screen coming next!`;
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
 * Renders the pixel-exact Figma 25:429 / 25:444 / 25:456 Round Intro screen.
 */
export function renderRoundIntroScreen(container, state, handlers = {}) {
    const roomCode = state?.roomCode || "";
    const round = Math.max(1, Math.min(3, Number(state?.round) || 1));
    const settings = normalizeSettings(state?.settings || DEFAULT_SETTINGS);
    const twistKey = resolveTwist(round, settings, state?.twist);
    const config = ROUND_TWIST_CONFIG[twistKey] || ROUND_TWIST_CONFIG.standard;

    const difficultyTier =
        (PRESET_DIFFICULTY_MAP[settings.difficulty] || PRESET_DIFFICULTY_MAP.normal)[round - 1] ||
        "EASY";
    const metaPillText = `${settings.language.toUpperCase()}  ·  ${difficultyTier}  ·  ${settings.questionsPerRound} QUESTIONS  ·  ${settings.timePerQuestion}s`;

    const isSingleBar = config.bars.length === 1;
    const titleTop = isSingleBar ? 344 : 284;
    const barPositions = isSingleBar
        ? [{ left: 411, top: 577.41 }]
        : [
              { left: 411, top: 517.41 },
              { left: 412, top: 637.41 },
          ];

    const barsHtml = config.bars
        .map((bar, index) => {
            const pos = barPositions[index];
            return `
                <div
                    class="cb-round-bar"
                    style="left: ${pos.left}px; top: ${pos.top}px; animation-delay: ${(index + 1) * 120}ms;"
                >
                    <div class="cb-inst-bar-bg">
                        <img alt="" class="cb-face-svg" src="${bar.svg}" />
                    </div>
                    <p class="cb-round-bar-text">${escapeHtml(bar.text)}</p>
                </div>
            `;
        })
        .join("");

    const durationMs = Number(state?.durationMs) || 8000;
    const startedAt = typeof state?.startedAt === "number" ? state.startedAt : Date.now();
    const isHeld = Boolean(state?.held);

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

                <div class="cb-round-meta-pill" style="top: ${titleTop - 52}px;">
                    ${escapeHtml(metaPillText)}
                </div>

                <div class="cb-round-title-card" style="top: ${titleTop}px;">
                    <p class="cb-round-title-text">ROUND ${round}: ${config.label}</p>
                </div>

                ${barsHtml}

                <div class="cb-phase-progress-wrap">
                    <div class="cb-phase-progress-meta">
                        <span class="cb-phase-progress-label" data-countdown-label>Question 1 starting soon...</span>
                        <span class="cb-phase-progress-hint">Round ${round} of 3</span>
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
        startedAt,
        round,
        isHeld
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
