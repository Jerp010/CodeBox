// Pixel-exact CodeBlock Host Lobby (Figma CodeBox-UI node 3:125, 1440x1024)

import frontSvg from "../assets/blocks/front.svg";
import top0Svg from "../assets/blocks/top-0.svg";
import top1Svg from "../assets/blocks/top-1.svg";
import top2Svg from "../assets/blocks/top-2.svg";
import top3Svg from "../assets/blocks/top-3.svg";
import top4Svg from "../assets/blocks/top-4.svg";
import top5Svg from "../assets/blocks/top-5.svg";
import top6Svg from "../assets/blocks/top-6.svg";
import top7Svg from "../assets/blocks/top-7.svg";
import right0Svg from "../assets/blocks/right-0.svg";
import right1Svg from "../assets/blocks/right-1.svg";
import right2Svg from "../assets/blocks/right-2.svg";
import right3Svg from "../assets/blocks/right-3.svg";
import right4Svg from "../assets/blocks/right-4.svg";
import right5Svg from "../assets/blocks/right-5.svg";
import right6Svg from "../assets/blocks/right-6.svg";
import right7Svg from "../assets/blocks/right-7.svg";
import {
    DEFAULT_SETTINGS,
    GEAR_ICON_SVG,
    renderSettingsModalHtml,
    bindSettingsModal,
} from "../components/settings-modal.js";
import { mountPlayerQr } from "../../../../shared/player-qr.js";

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 1024;
const BLOCK_HEIGHT_OFFSET = 88.16;

const SOCKET_SVG = `
    <svg class="cb-floor-socket-svg" preserveAspectRatio="none" viewBox="0 0 294.307 147.825" fill="none" aria-hidden="true">
        <path
            d="M294.084 29.8332L235.312 0.447214L0.223607 117.991L58.9957 147.377L294.084 29.8332Z"
            fill="rgba(4, 21, 2, 0.06)"
            stroke="rgba(4, 21, 2, 0.34)"
            stroke-width="4"
            stroke-dasharray="12 10"
            stroke-linejoin="round"
        />
    </svg>
`;

const CLIPBOARD_SVG = `
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="9" y="9" width="11" height="12" stroke="currentColor" stroke-width="2.4" />
        <path d="M15 9V5H5V17H9" stroke="currentColor" stroke-width="2.4" />
    </svg>
`;

const CHECK_SVG = `
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 12.5L9.5 18L20 6.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" />
    </svg>
`;

const READY_CHECK_SVG = `
    <svg class="cb-ready-check-svg" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M3.2 9.5L7.3 13.6L14.8 5" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="square" />
    </svg>
`;

// Exact Figma 3:125 coordinates, SVG assets, initial colors, and painter's z-order
const BLOCK_SLOTS = [
    // Back row (slots 0-3)
    {
        zIndex: 10,
        front: { left: 861.56, top: 467.54 },
        right: { left: 920.33, top: 379.39 },
        top: { left: 861.56, top: 350.0 },
        initial: { left: 871.25, top: 464.45, color: "#c338f1" },
        name: { left: 934.43, top: 471.91 },
        topSvg: top0Svg,
        rightSvg: right0Svg,
    },
    {
        zIndex: 11,
        front: { left: 976.74, top: 538.91 },
        right: { left: 1035.51, top: 450.75 },
        top: { left: 976.74, top: 421.36 },
        initial: { left: 986.43, top: 535.82, color: "#37e4db" },
        name: { left: 1049.61, top: 543.27 },
        topSvg: top1Svg,
        rightSvg: right1Svg,
    },
    {
        zIndex: 12,
        front: { left: 1091.94, top: 612.96 },
        right: { left: 1150.71, top: 524.8 },
        top: { left: 1091.94, top: 495.42 },
        initial: { left: 1106.62, top: 615.87, color: "#e328c1" },
        name: { left: 1164.8, top: 617.32 },
        topSvg: top2Svg,
        rightSvg: right2Svg,
    },
    {
        zIndex: 13,
        front: { left: 1207.13, top: 690.54 },
        right: { left: 1265.9, top: 602.38 },
        top: { left: 1207.13, top: 573.0 },
        initial: { left: 1216.82, top: 687.45, color: "#ee7e1d" },
        name: { left: 1279.99, top: 694.9 },
        topSvg: top3Svg,
        rightSvg: right3Svg,
    },
    // Front row (slots 4-7)
    {
        zIndex: 20,
        front: { left: 496.0, top: 667.37 },
        right: { left: 554.77, top: 579.21 },
        top: { left: 496.0, top: 549.82 },
        initial: { left: 505.69, top: 665.28, color: "#68d43d" },
        name: { left: 568.86, top: 671.73 },
        topSvg: top4Svg,
        rightSvg: right4Svg,
    },
    {
        zIndex: 21,
        front: { left: 611.18, top: 738.73 },
        right: { left: 669.95, top: 650.57 },
        top: { left: 611.18, top: 621.19 },
        initial: { left: 620.87, top: 735.64, color: "#e44025" },
        name: { left: 684.04, top: 743.1 },
        topSvg: top5Svg,
        rightSvg: right5Svg,
    },
    {
        zIndex: 22,
        front: { left: 726.37, top: 812.79 },
        right: { left: 785.15, top: 724.63 },
        top: { left: 726.37, top: 695.24 },
        initial: { left: 736.06, top: 809.69, color: "#2949c7" },
        name: { left: 799.24, top: 817.15 },
        topSvg: top6Svg,
        rightSvg: right6Svg,
    },
    {
        zIndex: 23,
        front: { left: 841.57, top: 890.36 },
        right: { left: 900.34, top: 802.21 },
        top: { left: 841.57, top: 772.82 },
        initial: { left: 856.25, top: 893.27, color: "#ffde20" },
        name: { left: 914.43, top: 894.73 },
        topSvg: top7Svg,
        rightSvg: right7Svg,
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

function renderFloorSocket(slot, index) {
    const left = slot.top.left;
    const top = slot.top.top + BLOCK_HEIGHT_OFFSET;
    return `
        <div
            class="cb-floor-socket"
            style="left: ${left}px; top: ${top}px;"
            data-socket-slot="${index}"
        >
            ${SOCKET_SVG}
            <p class="cb-floor-socket-label">P${index + 1}</p>
        </div>
    `;
}

function renderPlayerBlock(player, index, isNew) {
    const slot = BLOCK_SLOTS[index];
    if (!slot || !player) return "";

    const name = player.playerName || player.name || `Player ${index + 1}`;
    const initial = name.trim().charAt(0).toUpperCase() || "?";
    const isLeader = player.role === "lobby_host";
    const isReady = Boolean(player.ready) && !isLeader;

    const blockClasses = [
        "cb-player-block",
        isNew ? "cb-player-block--new" : "",
        isReady ? "cb-player-block--ready" : "",
    ]
        .filter(Boolean)
        .join(" ");

    const badgeHtml = isLeader
        ? `
            <div
                class="cb-host-badge"
                style="left: ${slot.front.left + 38}px; top: ${slot.front.top - 32}px;"
                aria-label="Room Leader"
            >HOST</div>
        `
        : isReady
            ? `
                <div
                    class="cb-ready-badge"
                    style="left: ${slot.front.left + 44}px; top: ${slot.front.top - 34}px;"
                    aria-label="Ready"
                >${READY_CHECK_SVG}</div>
            `
            : "";

    return `
        <div
            class="${blockClasses}"
            style="z-index: ${slot.zIndex};"
            data-player-slot="${index}"
        >
            <div class="cb-face-front" style="left: ${slot.front.left}px; top: ${slot.front.top}px;">
                <div class="cb-face-front-inner">
                    <img alt="" class="cb-face-svg" src="${frontSvg}" />
                </div>
            </div>
            <div class="cb-face-right" style="left: ${slot.right.left}px; top: ${slot.right.top}px;">
                <div class="cb-face-right-inner">
                    <img alt="" class="cb-face-svg" src="${slot.rightSvg}" />
                </div>
            </div>
            <div class="cb-face-top" style="left: ${slot.top.left}px; top: ${slot.top.top}px;">
                <div class="cb-face-top-inner">
                    <img alt="" class="cb-face-svg" src="${slot.topSvg}" />
                </div>
            </div>
            ${badgeHtml}
            <div class="cb-block-initial-wrap" style="left: ${slot.front.left}px; top: ${slot.front.top}px;">
                <div class="cb-block-initial-iso">
                    <p class="cb-block-initial" style="color: ${slot.initial.color};">${escapeHtml(initial)}</p>
                </div>
            </div>
            <div class="cb-block-name-wrap" style="left: ${slot.right.left}px; top: ${slot.right.top + 117.54}px;">
                <p class="cb-block-name">${escapeHtml(name)}</p>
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
    stageEl.style.setProperty("--cb-scale", String(scale));
}

/**
 * Renders the pixel-exact Figma 3:125 CodeBlock Host Lobby.
 * Returns a cleanup callback to detach the resize listener.
 */
export function renderLobbyScreen(
    container,
    state,
    handlers = {},
    seenPlayerIds = null
) {
    const roomCode = state?.roomCode || "------";
    const maxPlayers = state?.maxPlayers || 8;
    const players = Array.isArray(state?.players) ? state.players.slice(0, 8) : [];
    const settings = state?.settings || DEFAULT_SETTINGS;
    const settingsOpen = Boolean(state?.settingsOpen);
    const animateModal = Boolean(state?.animateModal);

    const readyCount = players.filter(
        (p) => p.role === "lobby_host" || Boolean(p.ready)
    ).length;
    const readyStatusText =
        players.length < 2
            ? `Waiting for players  [${players.length}/${maxPlayers}]`
            : `Players Ready  [${readyCount}/${players.length}]`;

    const socketsHtml = BLOCK_SLOTS.map((slot, index) =>
        renderFloorSocket(slot, index)
    ).join("");

    const blocksHtml = players
        .map((player, index) => {
            const key = player.playerId || player.id || `slot-${index}`;
            const isNew = seenPlayerIds ? !seenPlayerIds.has(key) : true;
            if (seenPlayerIds) seenPlayerIds.add(key);
            return renderPlayerBlock(player, index, isNew);
        })
        .join("");

    const modalHtml = renderSettingsModalHtml(settings, settingsOpen, animateModal);

    container.innerHTML = `
        <div class="cb-lobby-viewport">
            <div class="cb-top-controls">
                <button
                    type="button"
                    class="cb-top-btn cb-settings-btn"
                    data-action="open-settings"
                    aria-haspopup="dialog"
                    aria-expanded="${settingsOpen}"
                >
                    <span class="cb-settings-btn-icon">${GEAR_ICON_SVG}</span>
                    <span>SETTINGS</span>
                </button>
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

                <div class="cb-title-wrap">
                    <div class="cb-iso-left-text">
                        <p class="cb-title-text">CODEBLOCK</p>
                    </div>
                </div>

                <div class="cb-plate-label-wrap">
                    <div class="cb-iso-left-text">
                        <div class="cb-plate-label"></div>
                    </div>
                </div>

                <div class="cb-room-label-wrap">
                    <div class="cb-iso-left-text">
                        <p class="cb-room-label-text">ROOM CODE</p>
                    </div>
                </div>

                <div class="cb-plate-code-wrap">
                    <div class="cb-iso-left-text">
                        <button
                            type="button"
                            class="cb-plate-code-btn"
                            data-action="copy-code"
                            title="Click to copy room code"
                            aria-label="Room code ${escapeHtml(roomCode)}. Click to copy."
                        >
                            <span class="cb-room-code-value" data-room-code>${escapeHtml(roomCode)}</span>
                            <span class="cb-copy-icon" data-copy-icon>${CLIPBOARD_SVG}</span>
                        </button>
                    </div>
                </div>

                <div class="cb-ready-counter-wrap">
                    <div class="cb-iso-left-text">
                        <p class="cb-ready-counter-text" role="status" aria-live="polite">${escapeHtml(readyStatusText)}</p>
                    </div>
                </div>

                ${socketsHtml}
                ${blocksHtml}
            </div>

            ${modalHtml}
        </div>
    `;

    const stageEl = container.querySelector("[data-cb-stage]");
    const handleResize = () => applyStageScale(stageEl);
    handleResize();
    window.addEventListener("resize", handleResize);

    const copyBtn = container.querySelector('[data-action="copy-code"]');
    const codeText = container.querySelector("[data-room-code]");
    const copyIcon = container.querySelector("[data-copy-icon]");
    let copyTimer = null;

    copyBtn?.addEventListener("click", async () => {
        if (typeof handlers.onUiClick === "function") {
            handlers.onUiClick();
        }
        try {
            await navigator.clipboard.writeText(roomCode);
            if (codeText) {
                codeText.textContent = "COPIED!";
                copyBtn.classList.add("is-copied");
                if (copyIcon) copyIcon.innerHTML = CHECK_SVG;
                if (copyTimer) clearTimeout(copyTimer);
                copyTimer = setTimeout(() => {
                    codeText.textContent = roomCode;
                    copyBtn.classList.remove("is-copied");
                    if (copyIcon) copyIcon.innerHTML = CLIPBOARD_SVG;
                }, 1400);
            }
        } catch (error) {
            console.error("Failed to copy room code:", error);
        }
    });

    container
        .querySelector('[data-action="open-settings"]')
        ?.addEventListener("click", () => {
            if (typeof handlers.onOpenSettings === "function") {
                handlers.onOpenSettings();
            }
        });

    container
        .querySelector('[data-action="end-session"]')
        ?.addEventListener("click", () => {
            if (typeof handlers.onEndSession === "function") {
                handlers.onEndSession(roomCode);
            }
        });

    const cleanupModal = bindSettingsModal(container, settings, {
        onClose: handlers.onCloseSettings,
        onChange: handlers.onSettingsChange,
    });
    const cleanupPlayerQr = mountPlayerQr(
        container,
        state?.playerUrl,
        roomCode,
        "codeblock"
    );

    return () => {
        window.removeEventListener("resize", handleResize);
        cleanupModal();
        cleanupPlayerQr();
        if (copyTimer) clearTimeout(copyTimer);
    };
}
