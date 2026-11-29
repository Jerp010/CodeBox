// CodeBlock Host Loading Screen (1440x1024, matches Figma CodeBox-UI visual language)
// Displayed when CodeBlock is selected from the main menu before entering the Host Lobby.

import roundBarSvg from "../assets/bars/round-bar-1.svg";

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;

// Exact lineless 3-face isometric block palette from CodeBlock Lobby (Figma 1:116 & 3:125)
const LOADING_BLOCKS = [
    {
        leftColor: "#FFDE20",
        rightColor: "#D2B40A",
        initialColor: "#ffde20",
        letter: "C",
    },
    {
        leftColor: "#EE7E1D",
        rightColor: "#BF5900",
        initialColor: "#ee7e1d",
        letter: "O",
    },
    {
        leftColor: "#4ED519",
        rightColor: "#57BD2F",
        initialColor: "#4ed519",
        letter: "D",
    },
    {
        leftColor: "#37E4DB",
        rightColor: "#32B7B0",
        initialColor: "#37e4db",
        letter: "E",
    },
];

// Exact lineless dark isometric pad geometry from pad.svg (Figma 1:116)
const PAD_SVG = `
    <svg class="cb-load-pad-svg" preserveAspectRatio="none" viewBox="0 0 112 64" fill="none" aria-hidden="true">
        <path d="M4 29.1787L58.1443 58L108 29.1787L58.1443 2L4 29.1787Z" fill="#424242" />
    </svg>
`;

const LOADING_STEPS = [
    { at: 0, text: "Opening CodeBlock workspace..." },
    { at: 28, text: "Stacking code blocks..." },
    { at: 58, text: "Loading question packs..." },
    { at: 84, text: "Generating room code..." },
];

function applyStageScale(stageEl) {
    if (!stageEl) return;
    const scale = Math.min(
        window.innerWidth / STAGE_WIDTH,
        window.innerHeight / STAGE_HEIGHT
    );
    stageEl.style.setProperty("--cb-scale", String(scale));
}

// Exact lineless 3-face isometric pillar geometry from Player Lobby (76x118, pure white top cap)
function renderLinelessBlockSvg(leftColor, rightColor) {
    const W = 76;
    const H = 116;
    const midX = 38.5;
    const capHalf = 19.5;
    const capH = 39;
    const sideBottomY = H - capHalf;
    return `
        <svg class="cb-load-block-svg" preserveAspectRatio="none" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true">
            <path d="M0 ${capHalf}V${sideBottomY}L${midX} ${H}V${capH}L0 ${capHalf}Z" fill="${leftColor}" />
            <path d="M${midX} ${capH}L${W} ${capHalf}L${midX} 0L0 ${capHalf}L${midX} ${capH}Z" fill="#FFFFFF" />
            <path d="M${W} ${capHalf}L${midX} ${capH}V${H}L${W} ${sideBottomY}V${capHalf}Z" fill="${rightColor}" />
        </svg>
    `;
}

/**
 * Renders the animated CodeBlock Host Loading Screen.
 * Returns a controller handle `{ finish, cleanup }`:
 *   - Call `finish(onDone)` once the server room is ready (waits until minDurationMs completes, fills to 100%, then calls `onDone`).
 *   - Call `cleanup()` to unmount cleanly.
 */
export function renderLoadingScreen(container, options = {}, handlers = {}) {
    const minDurationMs = Math.max(800, Number(options.minDurationMs) || 2200);
    const previewLoop = Boolean(options.previewLoop);

    const blocksHtml = LOADING_BLOCKS.map(
        (block, idx) => `
            <div class="cb-load-block-slot" style="--cb-cube-delay: ${idx * 0.14}s;">
                <div class="cb-load-pad" aria-hidden="true">
                    ${PAD_SVG}
                </div>
                <div class="cb-load-block-body">
                    ${renderLinelessBlockSvg(block.leftColor, block.rightColor)}
                    <div class="cb-load-block-initial-wrap">
                        <span class="cb-load-block-initial" style="color: ${block.initialColor};">${block.letter}</span>
                    </div>
                </div>
            </div>
        `
    ).join("");

    container.innerHTML = `
        <div class="cb-lobby-viewport cb-load-viewport">
            <div class="cb-lobby-stage cb-load-stage" data-cb-stage>
                <div class="cb-bg-pink-light-wrap">
                    <div class="cb-bg-pink-light"></div>
                </div>
                <div class="cb-bg-teal-wrap">
                    <div class="cb-bg-teal"></div>
                </div>

                <div class="cb-load-center">
                    <div class="cb-load-title-plate">
                        <h1 class="cb-load-title">CODEBLOCK</h1>
                    </div>

                    <div class="cb-load-blocks" aria-hidden="true">
                        ${blocksHtml}
                    </div>

                    <div class="cb-load-bar-group">
                        <div class="cb-load-status-bar">
                            <img alt="" class="cb-load-status-bar-svg" src="${roundBarSvg}" />
                            <div class="cb-load-status-bar-content">
                                <span class="cb-load-status" data-load-status role="status" aria-live="polite">
                                    ${LOADING_STEPS[0].text}
                                </span>
                                <span class="cb-load-pct" data-load-pct>0%</span>
                            </div>
                        </div>

                        <div class="cb-load-bar-track" aria-hidden="true">
                            <div class="cb-load-bar-fill" data-load-fill></div>
                        </div>
                    </div>

                    <button
                        type="button"
                        class="cb-load-cancel-btn"
                        data-action="cancel-loading"
                        hidden
                    >BACK TO MENU</button>
                </div>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const statusEl = container.querySelector("[data-load-status]");
    const pctEl = container.querySelector("[data-load-pct]");
    const fillEl = container.querySelector("[data-load-fill]");
    const cancelBtn = container.querySelector('[data-action="cancel-loading"]');

    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    cancelBtn?.addEventListener("click", () => {
        if (typeof handlers.onCancel === "function") {
            handlers.onCancel();
        }
    });

    const startTime = performance.now();
    let rafId = null;
    let disposed = false;
    let finishRequested = false;
    let finishCallback = null;
    let finishTriggered = false;
    let exitTimer = null;

    function updateUi(percent, customText = null) {
        const clamped = Math.max(0, Math.min(100, Math.round(percent)));
        if (fillEl) fillEl.style.width = `${clamped}%`;
        if (pctEl) pctEl.textContent = `${clamped}%`;
        if (statusEl) {
            if (customText) {
                statusEl.textContent = customText;
            } else {
                let text = LOADING_STEPS[0].text;
                for (const step of LOADING_STEPS) {
                    if (clamped >= step.at) text = step.text;
                }
                statusEl.textContent = text;
            }
        }
    }

    function completeTransition() {
        if (disposed || finishTriggered) return;
        finishTriggered = true;
        updateUi(100, "Room ready!");
        stageEl?.classList.add("cb-load-stage--exit");
        exitTimer = setTimeout(() => {
            if (disposed) return;
            if (typeof finishCallback === "function") {
                finishCallback();
            }
        }, 280);
    }

    function tick(now) {
        if (disposed) return;
        const elapsed = now - startTime;
        const rawProgress = Math.min(1, elapsed / minDurationMs);
        const eased = 1 - Math.pow(1 - rawProgress, 2.2);

        if (previewLoop) {
            const loopPct = ((elapsed % (minDurationMs + 900)) / minDurationMs) * 100;
            updateUi(Math.min(100, loopPct), loopPct >= 100 ? "Room ready!" : null);
            rafId = requestAnimationFrame(tick);
            return;
        }

        if (finishRequested && rawProgress >= 1) {
            completeTransition();
            return;
        }

        const cap = finishRequested ? 99 : 92;
        const displayPct = Math.min(cap, eased * cap);
        const waitingServer = !finishRequested && elapsed >= minDurationMs;

        updateUi(
            displayPct,
            waitingServer ? "Connecting to CodeBox server..." : null
        );

        if (waitingServer && elapsed >= minDurationMs + 2800 && cancelBtn) {
            cancelBtn.hidden = false;
        }

        rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    function finish(onDone) {
        if (disposed) return;
        finishRequested = true;
        finishCallback = onDone;
        if (performance.now() - startTime >= minDurationMs) {
            completeTransition();
        }
    }

    function cleanup() {
        disposed = true;
        window.removeEventListener("resize", handleResize);
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (exitTimer !== null) {
            clearTimeout(exitTimer);
            exitTimer = null;
        }
    }

    return { finish, cleanup };
}
