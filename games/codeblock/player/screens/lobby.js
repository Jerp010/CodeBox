// Pixel-exact CodeBlock Player Lobby (Figma CodeBox-UI node 1:116, 412x917)
// Zero-dependency native browser ESM — responsive on both phones and desktops.

const STAGE_WIDTH = 412;
const STAGE_HEIGHT = 917;

const assetUrl = (name) => new URL(`../assets/${name}`, import.meta.url).href;

const PAD_SVG = assetUrl("pad.svg");

// Dashed isometric floor socket matching Host Lobby style on the exact pad.svg diamond footprint
const SOCKET_SVG = `
    <svg class="cb-p-socket-svg" preserveAspectRatio="none" viewBox="0 0 112 64" fill="none" aria-hidden="true">
        <path
            d="M4 29.1787L58.1443 58L108 29.1787L58.1443 2L4 29.1787Z"
            fill="rgba(4, 21, 2, 0.06)"
            stroke="rgba(4, 21, 2, 0.34)"
            stroke-width="2.4"
            stroke-dasharray="6 5"
            stroke-linejoin="round"
        />
    </svg>
`;

// Clean flat-shaded dark pad beneath the READY / START button (matching pad.svg style)
const SWITCH_BASE_SVG = `
    <svg class="cb-p-switch-svg" viewBox="0 0 220 144" fill="none" aria-hidden="true">
        <defs>
            <filter id="cb-p-switch-shadow" x="0" y="18" width="220" height="122" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
                <feFlood flood-opacity="0" result="BackgroundImageFix" />
                <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
                <feOffset dy="3" />
                <feGaussianBlur stdDeviation="2.5" />
                <feComposite in2="hardAlpha" operator="out" />
                <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
                <feBlend mode="normal" in2="BackgroundImageFix" result="shadow" />
                <feBlend mode="normal" in="SourceGraphic" in2="shadow" result="shape" />
            </filter>
        </defs>
        <g filter="url(#cb-p-switch-shadow)">
            <path d="M90 25L210 80L132 122L12 67L90 25Z" fill="#424242" />
        </g>
        <path d="M90 31L201 81L132 117L21 67L90 31Z" fill="#2A2A2A" />
    </svg>
`;

// Clean lineless foreground rim so the plunger sinks naturally into its dark pad
const SWITCH_FRONT_RIM_SVG = `
    <svg class="cb-p-switch-svg" viewBox="0 0 220 144" fill="none" aria-hidden="true">
        <path d="M12 67L21 67L132 117L201 81L210 80L132 122L12 67Z" fill="#424242" />
        <path d="M12 67V74L132 129V122L12 67Z" fill="#333333" />
        <path d="M132 122V129L210 87V80L132 122Z" fill="#262626" />
    </svg>
`;

// Clean lineless 3-tone isometric button block matching the player pillars' shading style
const SWITCH_CAP_SVG = `
    <svg class="cb-p-switch-svg" viewBox="0 0 220 144" fill="none" aria-hidden="true">
        <path d="M22 48V74L132 125V99L22 48Z" fill="var(--cb-btn-left)" />
        <path d="M132 99V125L200 89V63L132 99Z" fill="var(--cb-btn-right)" />
        <path d="M90 12L200 63L132 99L22 48L90 12Z" fill="var(--cb-btn-top)" />
    </svg>
`;

const PILLAR_WIDTH = 76;
const PILLAR_MID_X = 38.5;
const PILLAR_CAP_HALF = 19.5;
const PILLAR_CAP_HEIGHT = 39;
const LETTER_LINE_RATIO = 0.78;
const SPACE_UNIT_WEIGHT = 0.45;

const CHECK_BADGE_SVG = `
    <svg class="cb-p-ready-check-svg" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 8.5L6.5 12L13 4.5" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="square" />
    </svg>
`;

// Staggered 2x4 isometric checkerboard slots (front row shifted +43px — exact half-column stagger)
// Colors matched 1-to-1 with Host Lobby BLOCK_SLOTS (P1 Purple -> P8 Yellow)
const PILLAR_SLOTS = [
    // Back row (slots 0-3, deltaX = +86, deltaY = +45)
    {
        zIndex: 10,
        pad: { left: 6, top: 383 },
        pillarLeft: 20,
        baseBottom: 430,
        leftColor: "#C338F2",
        rightColor: "#9920C2",
        initialColor: "#c338f1",
    },
    {
        zIndex: 11,
        pad: { left: 92, top: 428 },
        pillarLeft: 106,
        baseBottom: 475,
        leftColor: "#37E4DB",
        rightColor: "#32B7B0",
        initialColor: "#37e4db",
    },
    {
        zIndex: 12,
        pad: { left: 178, top: 473 },
        pillarLeft: 192,
        baseBottom: 520,
        leftColor: "#E328C1",
        rightColor: "#BD199F",
        initialColor: "#e328c1",
    },
    {
        zIndex: 13,
        pad: { left: 264, top: 518 },
        pillarLeft: 278,
        baseBottom: 565,
        leftColor: "#EE7E1D",
        rightColor: "#BF5900",
        initialColor: "#ee7e1d",
    },
    // Front row (slots 4-7, half-column staggered between back-row pillars)
    {
        zIndex: 20,
        pad: { left: 49, top: 583 },
        pillarLeft: 63,
        baseBottom: 630,
        leftColor: "#68D43D",
        rightColor: "#57BD2F",
        initialColor: "#68d43d",
    },
    {
        zIndex: 21,
        pad: { left: 135, top: 628 },
        pillarLeft: 149,
        baseBottom: 675,
        leftColor: "#E44025",
        rightColor: "#C23B24",
        initialColor: "#e44025",
    },
    {
        zIndex: 22,
        pad: { left: 221, top: 673 },
        pillarLeft: 235,
        baseBottom: 720,
        leftColor: "#2949C7",
        rightColor: "#1B36A3",
        initialColor: "#2949c7",
    },
    {
        zIndex: 23,
        pad: { left: 307, top: 718 },
        pillarLeft: 321,
        baseBottom: 765,
        leftColor: "#FFDE20",
        rightColor: "#D2B40A",
        initialColor: "#ffde20",
    },
];

function computePillarHeight(units) {
    const clamped = Math.max(1, units);
    if (clamped <= 8) {
        return Math.max(108, Math.round(74 + clamped * 21.5));
    }
    return Math.min(254, Math.round(246 + (clamped - 8) * 0.7));
}

function renderPillarSvg(height, leftColor, rightColor) {
    const sideBottomY = height - PILLAR_CAP_HALF;
    return `
        <svg class="cb-p-svg" preserveAspectRatio="none" viewBox="0 0 ${PILLAR_WIDTH} ${height}" fill="none" aria-hidden="true">
            <path d="M0 ${PILLAR_CAP_HALF}V${sideBottomY}L${PILLAR_MID_X} ${height}V${PILLAR_CAP_HEIGHT}L0 ${PILLAR_CAP_HALF}Z" fill="${leftColor}" />
            <path d="M${PILLAR_MID_X} ${PILLAR_CAP_HEIGHT}L${PILLAR_WIDTH} ${PILLAR_CAP_HALF}L${PILLAR_MID_X} 0L0 ${PILLAR_CAP_HALF}L${PILLAR_MID_X} ${PILLAR_CAP_HEIGHT}Z" fill="#FFFFFF" />
            <path d="M${PILLAR_WIDTH} ${PILLAR_CAP_HALF}L${PILLAR_MID_X} ${PILLAR_CAP_HEIGHT}V${height}L${PILLAR_WIDTH} ${sideBottomY}V${PILLAR_CAP_HALF}Z" fill="${rightColor}" />
        </svg>
    `;
}

function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderPad(slot, index, occupied) {
    if (!occupied) {
        return `
            <div
                class="cb-p-pad cb-p-pad--empty"
                style="left: ${slot.pad.left}px; top: ${slot.pad.top}px;"
                data-socket-slot="${index}"
            >
                <div class="cb-p-pad-inner">
                    ${SOCKET_SVG}
                </div>
                <p class="cb-p-socket-label">P${index + 1}</p>
            </div>
        `;
    }

    return `
        <div
            class="cb-p-pad"
            style="left: ${slot.pad.left}px; top: ${slot.pad.top}px;"
            data-pad-slot="${index}"
        >
            <div class="cb-p-pad-inner">
                <img alt="" class="cb-p-svg" src="${PAD_SVG}" />
            </div>
        </div>
    `;
}

function renderPillar(player, index, isNew, isMe, isReady) {
    const slot = PILLAR_SLOTS[index];
    if (!slot || !player) return "";

    const rawName = (player.playerName || player.name || `P${index + 1}`)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 20);
    const displayName = rawName || `P${index + 1}`;
    const initial = displayName.charAt(0).toUpperCase() || "?";

    const chars = [...displayName];
    const units = chars.reduce(
        (sum, ch) => sum + (ch === " " ? SPACE_UNIT_WEIGHT : 1),
        0
    );
    const pillarHeight = computePillarHeight(units);
    const pillarTop = slot.baseBottom - pillarHeight;
    const faceHeight = pillarHeight - PILLAR_CAP_HEIGHT;
    const usableHeight = faceHeight - 12;
    const fittedSize = Math.max(
        10,
        Math.min(32, Math.floor(usableHeight / (units * LETTER_LINE_RATIO)))
    );
    const spaceHeight = Math.max(
        3,
        Math.round(fittedSize * SPACE_UNIT_WEIGHT * LETTER_LINE_RATIO)
    );

    const lettersHtml = chars
        .map((ch) =>
            ch === " "
                ? `<span class="cb-p-pillar-space" style="height: ${spaceHeight}px;" aria-hidden="true"></span>`
                : `<span class="cb-p-pillar-letter" style="font-size: ${fittedSize}px;">${escapeHtml(ch)}</span>`
        )
        .join("");

    const classes = [
        "cb-p-pillar",
        isNew ? "cb-p-pillar--new" : "",
        isReady ? "cb-p-pillar--ready" : "",
        isMe ? "cb-p-pillar--me" : "",
    ]
        .filter(Boolean)
        .join(" ");

    const youTagHtml = isMe
        ? `
            <div
                class="cb-p-you-tag"
                style="left: ${slot.pillarLeft + PILLAR_MID_X}px; top: ${pillarTop - 26}px;"
            >YOU</div>
        `
        : "";

    const readyBadgeHtml = isReady
        ? `
            <div
                class="cb-p-ready-badge"
                style="left: ${slot.pillarLeft + 54}px; top: ${pillarTop + 2}px;"
                aria-label="Ready"
            >${CHECK_BADGE_SVG}</div>
        `
        : "";

    return `
        <div
            class="${classes}"
            style="z-index: ${slot.zIndex};"
            data-player-slot="${index}"
        >
            ${youTagHtml}

            <div
                class="cb-p-pillar-body"
                style="left: ${slot.pillarLeft}px; top: ${pillarTop}px; height: ${pillarHeight}px;"
            >
                ${renderPillarSvg(pillarHeight, slot.leftColor, slot.rightColor)}
            </div>

            <div
                class="cb-p-pillar-initial-wrap"
                style="left: ${slot.pillarLeft}px; top: ${pillarTop}px;"
            >
                <p class="cb-p-pillar-initial" style="color: ${slot.initialColor};">${escapeHtml(initial)}</p>
            </div>

            ${readyBadgeHtml}

            <div
                class="cb-p-pillar-name-wrap"
                style="left: ${slot.pillarLeft}px; top: ${pillarTop + PILLAR_CAP_HALF}px; height: ${faceHeight}px;"
            >
                ${lettersHtml}
            </div>
        </div>
    `;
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
 * Renders the pixel-exact Figma 1:116 CodeBlock Player Lobby.
 * Returns a cleanup callback to detach resize listeners.
 */
export function renderPlayerLobbyScreen(
    container,
    state,
    session,
    handlers = {},
    seenPlayerIds = null
) {
    const players = Array.isArray(state?.players) ? state.players.slice(0, 8) : [];
    const maxPlayers = state?.maxPlayers || 8;
    const me = players.find((p) => p.playerId === session?.playerId);
    const isLeader =
        me?.role === "lobby_host" || session?.role === "lobby_host";
    const isReady = Boolean(state?.localReady);
    const readyEligible = players.filter((p) => p.role !== "lobby_host");
    const readyCount = readyEligible.filter((p) => Boolean(p.ready)).length;
    const allReady =
        readyEligible.length > 0 && readyCount === readyEligible.length;
    const canStart = players.length >= 2 && allReady;

    const statusText = isLeader
        ? players.length < 2
            ? `Waiting for players  [${players.length}/${maxPlayers}]`
            : allReady
              ? `All ready — Start!  [${players.length}/${maxPlayers}]`
              : `Waiting for ready (${readyCount}/${readyEligible.length})  [${players.length}/${maxPlayers}]`
        : `Waiting for Host to start  [${players.length}/${maxPlayers}]`;

    const padsHtml = PILLAR_SLOTS.map((slot, index) =>
        renderPad(slot, index, Boolean(players[index]))
    ).join("");

    const pillarsHtml = players
        .map((player, index) => {
            const key = player.playerId || player.id || `slot-${index}`;
            const isNew = seenPlayerIds ? !seenPlayerIds.has(key) : true;
            if (seenPlayerIds) seenPlayerIds.add(key);
            const isMe = Boolean(session?.playerId && player.playerId === session.playerId);
            const playerReady = Boolean(player.ready || (isMe && !isLeader && isReady));
            return renderPillar(player, index, isNew, isMe, playerReady);
        })
        .join("");

    const btnModifier = isLeader
        ? " cb-p-action-btn--leader"
        : isReady
            ? " cb-p-action-btn--ready"
            : "";
    const btnLabel = isLeader ? "START" : isReady ? "READY!" : "READY";
    const btnDisabled = isLeader && !canStart ? "disabled" : "";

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
                <p class="cb-p-status" role="status" aria-live="polite">${escapeHtml(statusText)}</p>

                ${padsHtml}
                ${pillarsHtml}

                <button
                    type="button"
                    class="cb-p-action-btn${btnModifier}"
                    data-action="${isLeader ? "start" : "ready"}"
                    aria-pressed="${!isLeader && isReady}"
                    ${btnDisabled}
                >
                    <span class="cb-p-switch-base">${SWITCH_BASE_SVG}</span>
                    <span class="cb-p-switch-plunger">
                        ${SWITCH_CAP_SVG}
                        <span class="cb-p-action-label">${btnLabel}</span>
                    </span>
                    <span class="cb-p-switch-rim">${SWITCH_FRONT_RIM_SVG}</span>
                </button>
            </div>
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-p-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const actionBtn = container.querySelector(".cb-p-action-btn");
    actionBtn?.addEventListener("click", () => {
        if (isLeader) {
            if (canStart && typeof handlers.onStartGame === "function") {
                handlers.onStartGame();
            }
        } else if (typeof handlers.onToggleReady === "function") {
            handlers.onToggleReady(!isReady);
        }
    });

    return () => {
        window.removeEventListener("resize", handleResize);
    };
}
