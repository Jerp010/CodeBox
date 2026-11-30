// Pixel-exact CodeBlock Host Game Questions & In-Place Reveal (Figma CodeBox-UI node 25:2, 1440x1024)

import choiceASvg from "../assets/question/choice-a.svg";
import choiceBSvg from "../assets/question/choice-b.svg";
import choiceCSvg from "../assets/question/choice-c.svg";
import choiceDSvg from "../assets/question/choice-d.svg";
import codeBarSvg from "../assets/question/code-bar.svg";
import codeBlankPng from "../assets/question/code-blank.png";
import stopwatchSvg from "../assets/question/stopwatch.svg";
import { highlightCodeLine } from "../syntax.js";

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;
const CODE_LINE_TOPS = [192, 281, 370, 459, 548];

// Unified A/B/C/D palette & 2x2 coordinates matching both Host 25:2 and Player 4:59
const CHOICE_SLOTS = {
    A: {
        boxLeft: 160,
        boxTop: 744,
        letterLeft: 176,
        letterTop: 696,
        svg: choiceASvg,
        isSkewedVector: false,
    },
    B: {
        boxLeft: 764,
        boxTop: 744,
        letterLeft: 778,
        letterTop: 695,
        svg: choiceBSvg,
        isSkewedVector: true,
    },
    C: {
        boxLeft: 161,
        boxTop: 872,
        letterLeft: 176,
        letterTop: 819,
        svg: choiceCSvg,
        isSkewedVector: false,
    },
    D: {
        boxLeft: 764.7,
        boxTop: 872,
        letterLeft: 777,
        letterTop: 825,
        svg: choiceDSvg,
        isSkewedVector: false,
    },
};

const TWIST_BADGES = {
    standard: "ROUND {r}: NORMAL",
    double: "ROUND {r}: 2× DOUBLE",
    steal: "ROUND {r}: STEAL",
};

const REVEAL_CHECK_SVG = `
    <svg width="24" height="24" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M3.2 9.5L7.3 13.6L14.8 5" stroke="#FFFFFF" stroke-width="3" stroke-linecap="square" />
    </svg>
`;

const PICK_USER_SVG = `
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="6" r="3.5" fill="currentColor" />
        <path d="M3.5 17C3.5 13.5 6.3 11.2 10 11.2C13.7 11.2 16.5 13.5 16.5 17" fill="currentColor" />
    </svg>
`;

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

function fitChoiceFontSize(text) {
    const len = String(text ?? "").length;
    if (len <= 22) return 40;
    if (len <= 30) return 32;
    if (len <= 40) return 26;
    return 22;
}

function fitCodeFontSize(line) {
    const len = String(line ?? "").length;
    if (len <= 46) return 24;
    if (len <= 58) return 20;
    return 17;
}

function startQuestionTimer(
    secondsEl,
    barFillEl,
    durationMs,
    startedAt,
    isReveal,
    onCountdownTick = null
) {
    if (!barFillEl || !durationMs || durationMs <= 0) return () => {};
    let rafId = null;
    let lastTickSec = null;
    const startTime = typeof startedAt === "number" ? startedAt : Date.now();

    function tick() {
        const elapsed = Math.max(0, Date.now() - startTime);
        const remainingMs = Math.max(0, durationMs - elapsed);
        const ratio = Math.max(0, Math.min(1, remainingMs / durationMs));
        barFillEl.style.transform = `scaleX(${ratio})`;
        if (secondsEl && !isReveal) {
            const secs = Math.ceil(remainingMs / 1000);
            secondsEl.textContent = String(secs);
            secondsEl.classList.toggle("is-urgent", secs <= 5 && secs > 0);
            if (secs <= 5 && secs > 0 && secs !== lastTickSec) {
                lastTickSec = secs;
                if (typeof onCountdownTick === "function") {
                    onCountdownTick(secs);
                }
            }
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
 * Renders Figma 25:2 Host Game Questions (both `question_active` and in-place `question_reveal`).
 */
export function renderQuestionScreen(container, view, handlers = {}) {
    const roomCode = view?.roomCode || "";
    const isReveal = view?.phase === "question_reveal";
    const round = Number(view?.round) || 1;
    const twist = view?.twist || "standard";
    const questionIndex = Number(view?.questionIndex) || 1;
    const questionsPerRound = Number(view?.questionsPerRound) || 5;
    const durationMs = Number(view?.durationMs) || (isReveal ? 6000 : 20000);
    const startedAt = typeof view?.startedAt === "number" ? view.startedAt : Date.now();
    const answeredCount = Number(view?.answeredCount) || 0;
    const totalConnected = Number(view?.totalConnected) || Math.max(1, (view?.players || []).length);

    const question = view?.question || { lines: [], options: [] };
    const language = question?.language || view?.settings?.language || "python";
    const langLabel = String(language).toUpperCase();
    const reveal = view?.reveal || null;
    const correctOptionId = isReveal ? reveal?.correctOptionId : null;
    const correctText = isReveal ? reveal?.correctText || "" : "";

    const twistLabel =
        twist === "steal" && view?.leaderName
            ? `R${round} STEAL · LEADER: ${view.leaderName}`
            : (TWIST_BADGES[twist] || TWIST_BADGES.standard).replace("{r}", String(round));

    const codeLinesHtml = (question.lines || [])
        .slice(0, 5)
        .map((line, idx) => {
            const top = CODE_LINE_TOPS[idx] ?? 192 + idx * 89;
            const hasBlank = line.includes("{{blank}}");

            if (hasBlank && !isReveal) {
                return `
                    <div class="cb-q-code-row cb-q-code-row--blank" style="top: ${top}px;">
                        <div class="cb-q-blank-wrap">
                            <div class="cb-q-blank-inner">
                                <img alt="" class="cb-face-svg" src="${codeBlankPng}" />
                            </div>
                        </div>
                    </div>
                `;
            }

            const renderedLine = hasBlank ? line.replace("{{blank}}", correctText) : line;
            const fontSize = fitCodeFontSize(renderedLine);
            const filledClass = hasBlank && isReveal ? " cb-q-code-row--filled" : "";

            return `
                <div class="cb-q-code-row${filledClass}" style="top: ${top}px;">
                    <div class="cb-q-code-bg">
                        <img alt="" class="cb-face-svg" src="${codeBarSvg}" />
                    </div>
                    <p class="cb-q-code-text" style="font-size: ${fontSize}px;"><code class="cb-q-code-inline">${highlightCodeLine(renderedLine, language)}</code></p>
                </div>
            `;
        })
        .join("");

    const choiceCounts = reveal?.choiceCounts || null;

    const choicesHtml = (question.options || [])
        .slice(0, 4)
        .map((opt) => {
            const slot = CHOICE_SLOTS[opt.id] || CHOICE_SLOTS.A;
            const isCorrect = isReveal && opt.id === correctOptionId;
            const isWrong = isReveal && opt.id !== correctOptionId;
            const fontSize = fitChoiceFontSize(opt.text);
            const pickCount =
                isReveal && choiceCounts && typeof choiceCounts[opt.id] === "number"
                    ? choiceCounts[opt.id]
                    : null;

            const bgHtml = slot.isSkewedVector
                ? `
                    <div class="cb-q-choice-bg cb-q-choice-bg--skew">
                        <div class="cb-q-choice-skew-inner">
                            <img alt="" class="cb-face-svg" src="${slot.svg}" />
                        </div>
                    </div>
                `
                : `
                    <div class="cb-q-choice-bg">
                        <img alt="" class="cb-face-svg" src="${slot.svg}" />
                    </div>
                `;

            const pickBadgeHtml =
                pickCount !== null
                    ? `<span class="cb-q-pick-pill${isCorrect ? " is-correct" : ""}" aria-label="${pickCount} picked">${PICK_USER_SVG}<span>${pickCount}</span></span>`
                    : "";

            return `
                <div
                    class="cb-q-choice${isCorrect ? " is-correct" : ""}${isWrong ? " is-wrong" : ""}"
                    data-choice-id="${escapeHtml(opt.id)}"
                >
                    <div class="cb-q-choice-box" style="left: ${slot.boxLeft}px; top: ${slot.boxTop}px;">
                        ${bgHtml}
                        <div class="cb-q-choice-text-wrap${isReveal ? " has-pick-pill" : ""}">
                            <p class="cb-q-choice-text" style="font-size: ${fontSize}px;">${escapeHtml(opt.text)}</p>
                        </div>
                        ${pickBadgeHtml}
                    </div>
                    <div class="cb-q-choice-letter-wrap" style="left: ${slot.letterLeft}px; top: ${slot.letterTop}px;">
                        <p class="cb-q-choice-letter">${escapeHtml(opt.id)}</p>
                    </div>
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
                <span class="cb-q-lang-badge">${escapeHtml(langLabel)}</span>

                <div class="cb-q-timer-card">
                    <p class="cb-q-timer-num${isReveal ? " is-urgent" : ""}" data-timer-seconds>${isReveal ? "0" : Math.ceil(durationMs / 1000)}</p>
                    <div class="cb-q-stopwatch">
                        <img alt="" class="cb-face-svg" src="${stopwatchSvg}" />
                    </div>
                </div>

                <div class="cb-q-number-card">
                    <p class="cb-q-number-text">Question ${questionIndex} / ${questionsPerRound}</p>
                </div>

                <div class="cb-q-sub-pills">
                    <span class="cb-q-pill cb-q-pill--twist">${escapeHtml(twistLabel)}</span>
                    ${
                        isReveal
                            ? '<span class="cb-q-pill cb-q-pill--reveal">ANSWER REVEAL</span>'
                            : `<span class="cb-q-pill cb-q-pill--answered" data-answered-pill>${answeredCount} / ${totalConnected} Answered</span>`
                    }
                </div>

                ${codeLinesHtml}

                <div class="cb-q-progress-track">
                    <div class="cb-q-progress-fill${isReveal ? " is-reveal" : ""}" data-q-progress-fill></div>
                </div>

                ${choicesHtml}
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const stopTimer = startQuestionTimer(
        container.querySelector("[data-timer-seconds]"),
        container.querySelector("[data-q-progress-fill]"),
        durationMs,
        startedAt,
        isReveal,
        handlers.onCountdownTick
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

/**
 * Clean match-complete standings hold screen (until Round Tally 33:2 & Podium 32:2 are added next).
 */
export function renderGameOverHoldScreen(container, view, handlers = {}) {
    const roomCode = view?.roomCode || "";
    const standings = Array.isArray(view?.standings) ? view.standings : [];

    const rowsHtml = standings
        .map(
            (p) => `
                <div class="cb-go-row${p.rank === 1 ? " is-first" : ""}">
                    <span class="cb-go-rank">#${p.rank}</span>
                    <span class="cb-go-name">${escapeHtml(p.playerName)}</span>
                    <span class="cb-go-score">${p.totalScore} pts</span>
                </div>
            `
        )
        .join("");

    container.innerHTML = `
        <div class="cb-lobby-viewport">
            <div class="cb-top-controls">
                <button type="button" class="cb-top-btn cb-settings-btn" data-action="return-lobby">BACK TO LOBBY</button>
                <button type="button" class="cb-top-btn cb-end-session-btn" data-action="end-session">END SESSION</button>
            </div>

            <div class="cb-lobby-stage" data-cb-stage>
                <div class="cb-bg-pink-light-wrap">
                    <div class="cb-bg-pink-light"></div>
                </div>
                <div class="cb-bg-teal-wrap">
                    <div class="cb-bg-teal"></div>
                </div>

                <p class="cb-screen-logo">CODEBLOCK</p>

                <div class="cb-go-card">
                    <h2 class="cb-go-title">ALL 3 ROUNDS COMPLETE!</h2>
                    <div class="cb-go-list">${rowsHtml}</div>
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
