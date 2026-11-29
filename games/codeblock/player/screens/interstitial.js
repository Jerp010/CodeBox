// CodeBlock Player Interstitial (Jackbox Eyes-Up controller — no duplicated Host rules or controls)
// Zero-dependency native browser ESM, 412x917 responsive stage.

const STAGE_WIDTH = 412;
const STAGE_HEIGHT = 917;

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

/**
 * Renders the clean Jackbox-style "Look at the Host Screen!" phone screen
 * during Instructions and Round Intro phases.
 */
export function renderPlayerInterstitialScreen(container, view) {
    const phase = view?.phase === "round_intro" ? "round_intro" : "instructions";
    const round = Math.max(1, Math.min(3, Number(view?.round) || 1));

    const plateTitle = phase === "instructions" ? "INSTRUCTIONS" : `ROUND ${round}`;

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
                        <h2 class="cb-p-white-plate-title">${escapeHtml(plateTitle)}</h2>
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
