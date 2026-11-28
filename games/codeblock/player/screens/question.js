// CodeBlock Player Controller Screens — Active Choices, Private Verdict, Tally & Final Finish
// Jackbox TV-first design: zero duplicated Host chrome, zero Host-only controls.

const STAGE_WIDTH = 412;
const STAGE_HEIGHT = 917;

// Unified A/B/C/D palette matching Host 25:2
const CHOICE_STYLES = {
    A: { face: "#F87477", edge: "#C94E50", badge: "rgba(92, 16, 18, 0.24)" },
    B: { face: "#EB883B", edge: "#BD5B14", badge: "rgba(92, 38, 6, 0.24)" },
    C: { face: "#EBD13B", edge: "#AD961F", badge: "rgba(86, 70, 4, 0.22)" },
    D: { face: "#82BAFA", edge: "#4A78A8", badge: "rgba(18, 46, 82, 0.24)" },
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
    stageEl.style.setProperty("--cb-p-scale", String(scale));
}

function fitCodeSize(text) {
    const len = String(text ?? "").length;
    if (len <= 20) return 18;
    if (len <= 28) return 15;
    if (len <= 38) return 13.5;
    return 12;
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
 * Renders the streamlined Jackbox Player Answers controller and Private Reveal Verdict.
 */
export function renderPlayerQuestionScreen(container, view, session, handlers = {}) {
    const isReveal = view?.phase === "question_reveal";
    const durationMs = Number(view?.durationMs) || 20000;
    const startedAt = typeof view?.startedAt === "number" ? view.startedAt : Date.now();
    const ownAnswer = view?.ownAnswer || null;
    const ownScore = Number(view?.ownScore ?? view?.ownResult?.totalScore ?? 0);

    // Private Reveal Verdict — personal result only (correct code & counts are on the Host screen)
    if (isReveal) {
        const ownResult = view?.ownResult || null;
        const didAnswer = Boolean(ownResult && ownResult.optionId);
        const isCorrect = Boolean(ownResult?.correct);
        const delta = Number(ownResult?.totalDelta || 0);
        const stealDelta = Number(ownResult?.stealDelta || 0);

        const verdictClass = isCorrect
            ? "is-correct"
            : didAnswer
              ? "is-wrong"
              : "is-timeout";
        const verdictTitle = isCorrect
            ? "✓ CORRECT!"
            : didAnswer
              ? "✕ INCORRECT"
              : "⏱ TIME'S UP!";
        const pointsText =
            delta > 0 ? `+${delta} PTS` : delta < 0 ? `${delta} PTS` : "+0 PTS";

        const stealHtml =
            stealDelta > 0
                ? `<div class="cb-pa-steal-bar is-gain">STOLE +${stealDelta} PTS FROM LEADER!</div>`
                : stealDelta < 0
                  ? `<div class="cb-pa-steal-bar is-loss">${stealDelta} PTS STOLEN!</div>`
                  : "";

        container.innerHTML = `
            <div class="cb-p-lobby-viewport">
                <div class="cb-p-lobby-stage" data-cb-p-stage>
                    <div class="cb-p-bg-teal-wrap">
                        <div class="cb-p-bg-teal"></div>
                    </div>
                    <div class="cb-p-bg-pink-light-wrap">
                        <div class="cb-p-bg-pink-light"></div>
                    </div>

                    <h1 class="cb-p-title">CODEBLOCK</h1>

                    <div class="cb-p-phase-stack" aria-live="polite">
                        <div class="cb-p-white-plate cb-pa-verdict-plate ${verdictClass}">
                            <h2 class="cb-pa-verdict-title">${verdictTitle}</h2>
                            <span class="cb-pa-verdict-delta">${pointsText}</span>
                        </div>

                        ${stealHtml}

                        <div class="cb-p-dark-bar">
                            <p class="cb-p-dark-bar-text">TOTAL: ${ownScore} PTS</p>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const stageEl = container.querySelector("[data-cb-p-stage]");
        const handleResize = () => applyStageScale(stageEl);
        handleResize();
        window.addEventListener("resize", handleResize);
        return () => {
            window.removeEventListener("resize", handleResize);
        };
    }

    // Active Question — pure focus controller (no duplicated Q#, Round, or numeric timer plates)
    const question = view?.question || { options: [] };
    const isLocked = Boolean(ownAnswer);

    const choicesHtml = (question.options || [])
        .slice(0, 4)
        .map((opt) => {
            const palette = CHOICE_STYLES[opt.id] || CHOICE_STYLES.A;
            const isSelected = ownAnswer === opt.id;
            const isDimmed = isLocked && !isSelected;
            const fontSize = fitCodeSize(opt.text);

            return `
                <button
                    type="button"
                    class="cb-pa-block-btn${isSelected ? " is-selected" : ""}${isDimmed ? " is-dimmed" : ""}"
                    style="--cb-opt-face: ${palette.face}; --cb-opt-edge: ${palette.edge}; --cb-opt-badge: ${palette.badge};"
                    data-option-id="${escapeHtml(opt.id)}"
                    ${isLocked ? "disabled" : ""}
                >
                    <span class="cb-pa-block-letter">${escapeHtml(opt.id)}</span>
                    <span class="cb-pa-block-code" style="font-size: ${fontSize}px;">${escapeHtml(opt.text)}</span>
                    <span class="cb-pa-locked-chip">LOCKED</span>
                </button>
            `;
        })
        .join("");

    container.innerHTML = `
        <div class="cb-p-lobby-viewport">
            <div class="cb-p-lobby-stage" data-cb-p-stage>
                <div class="cb-p-bg-teal-wrap">
                    <div class="cb-p-bg-teal"></div>
                </div>
                <div class="cb-p-bg-pink-light-wrap">
                    <div class="cb-p-bg-pink-light"></div>
                </div>

                <h1 class="cb-p-title">CODEBLOCK</h1>

                <p class="cb-pa-heading" data-pa-prompt>${isLocked ? "Answer Locked!" : "Choose your answer!"}</p>

                <div class="cb-p-blue-timer-track cb-pa-active-timer">
                    <div class="cb-p-blue-timer-fill" data-pa-timer-fill></div>
                </div>

                <div class="cb-pa-blocks-list">
                    ${choicesHtml}
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-p-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const stopTimer = startBarTimer(
        container.querySelector("[data-pa-timer-fill]"),
        durationMs,
        startedAt
    );

    container.querySelectorAll("[data-option-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const optionId = btn.getAttribute("data-option-id");
            if (!optionId) return;
            if (typeof handlers.onSubmitAnswer === "function") {
                handlers.onSubmitAnswer(optionId);
            }
        });
    });

    return () => {
        window.removeEventListener("resize", handleResize);
        stopTimer();
    };
}

/**
 * Clean eyes-up phone screen during Host Round Tally (no duplicated standings or timer).
 */
export function renderPlayerRoundTallyScreen(container, view) {
    const round = Number(view?.round) || 1;

    container.innerHTML = `
        <div class="cb-p-lobby-viewport">
            <div class="cb-p-lobby-stage" data-cb-p-stage>
                <div class="cb-p-bg-teal-wrap">
                    <div class="cb-p-bg-teal"></div>
                </div>
                <div class="cb-p-bg-pink-light-wrap">
                    <div class="cb-p-bg-pink-light"></div>
                </div>

                <h1 class="cb-p-title">CODEBLOCK</h1>

                <div class="cb-p-phase-stack" aria-live="polite">
                    <div class="cb-p-white-plate">
                        <h2 class="cb-p-white-plate-title">ROUND ${round} TALLY</h2>
                    </div>

                    <div class="cb-p-dark-bar">
                        <p class="cb-p-dark-bar-text">Look at the Host Screen!</p>
                    </div>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-p-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    return () => {
        window.removeEventListener("resize", handleResize);
    };
}

/**
 * Personal final finish card on phones — Back to Lobby is Host-only.
 */
export function renderPlayerGameOverScreen(container, view, session) {
    const standings = Array.isArray(view?.standings) ? view.standings : [];
    const me = standings.find((s) => s.playerId === session?.playerId);
    const isWinner = me?.rank === 1;

    container.innerHTML = `
        <div class="cb-p-lobby-viewport">
            <div class="cb-p-lobby-stage" data-cb-p-stage>
                <div class="cb-p-bg-teal-wrap">
                    <div class="cb-p-bg-teal"></div>
                </div>
                <div class="cb-p-bg-pink-light-wrap">
                    <div class="cb-p-bg-pink-light"></div>
                </div>

                <h1 class="cb-p-title">CODEBLOCK</h1>

                <div class="cb-p-phase-stack">
                    <div class="cb-p-white-plate${isWinner ? " is-winner" : ""}">
                        <span class="cb-pa-tally-kicker">${isWinner ? "WINNER" : "FINAL RESULT"}</span>
                        <h2 class="cb-p-white-plate-title">#${me?.rank || "-"} PLACE</h2>
                        <span class="cb-pa-verdict-delta">${me?.totalScore ?? 0} PTS</span>
                    </div>

                    <div class="cb-p-dark-bar">
                        <p class="cb-p-dark-bar-text">Waiting for Host...</p>
                    </div>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-p-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    return () => {
        window.removeEventListener("resize", handleResize);
    };
}
