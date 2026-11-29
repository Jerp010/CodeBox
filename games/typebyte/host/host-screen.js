// @ts-check

import { LANGUAGE_EXTENSIONS } from "../shared/languages.js";
import { formatAsciiRoomCode } from "../shared/ascii-font.js";
import { getBossAssets } from "../shared/bosses.js";
import "./host-screen.css";

const ROOM_CODE_BADGE_URL = new URL("../assets/room-code-badge.svg", import.meta.url).href;

const STAGE_WIDTH = 1444;
const STAGE_HEIGHT = 1024;
const HP_BAR_COUNT = 10;

const DEFAULT_ROOM_CODE = "CS2ASX";
const DEFAULT_BOSS_NAME = "BUG BEAST";
const DEFAULT_BOSS_ATTACK_TEXT = "SYNTAX_ERROR!";

// === Host attack animation speed controls (ms to travel from one end of a lane to the other) ===
const HOST_PLAYER_ATTACK_TRAVEL_MS = 900; // player code chipping up into the boss
const HOST_BOSS_ATTACK_TRAVEL_MS   = 950; // boss counterattack flying down to player icon
const HOST_CHAR_STEP_PX            = 12;  // character spacing along diagonal SVG lane
const BOSS_DAMAGED_FLASH_MS        = 320; // duration to show -damaged.GIF on impact

// Uniform Y positions so every player box and its attack line end line up cleanly.
// Adjacent slot centers (slot.x1) are 173px apart, so 164px width leaves clean breathing room
// while displaying full nicknames without "..." truncation.
const PLAYER_BOX_WIDTH = 164;
const PLAYER_BOX_Y = 890;
const LINE_PLAYER_Y = 876;
const LINE_BOSS_Y = 586;

// Fixed 8 slots (0 = leftmost .. 7 = rightmost)
const SLOT_POSITIONS = [
    { x1: 114,  y1: LINE_PLAYER_Y, x2: 623, y2: LINE_BOSS_Y },
    { x1: 287,  y1: LINE_PLAYER_Y, x2: 646, y2: LINE_BOSS_Y },
    { x1: 460,  y1: LINE_PLAYER_Y, x2: 667, y2: LINE_BOSS_Y },
    { x1: 633,  y1: LINE_PLAYER_Y, x2: 683, y2: LINE_BOSS_Y },
    { x1: 806,  y1: LINE_PLAYER_Y, x2: 698, y2: LINE_BOSS_Y },
    { x1: 979,  y1: LINE_PLAYER_Y, x2: 715, y2: LINE_BOSS_Y },
    { x1: 1152, y1: LINE_PLAYER_Y, x2: 742, y2: LINE_BOSS_Y },
    { x1: 1325, y1: LINE_PLAYER_Y, x2: 775, y2: LINE_BOSS_Y },
];

// Fill order for 1..8 players (1-based: [3, 5, 1, 6, 2, 7, 4, 8]).
const SLOT_FILL_ORDER = [2, 4, 0, 5, 1, 6, 3, 7];

const FALLBACK_PLAYER_ICON = `
  <svg class="h-[4.2rem] w-[4.25rem] shrink-0 text-white/80" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 2 H6 A2 2 0 0 0 4 4 V20 A2 2 0 0 0 6 22 H18 A2 2 0 0 0 20 20 V8 Z" />
    <path d="M14 2 V8 H20" />
  </svg>`;

const BOSS_PLACEHOLDER_ICON = `
  <svg class="h-[11rem] w-[11rem] text-white/25" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
    <rect x="20" y="8" width="6" height="6" />
    <rect x="38" y="8" width="6" height="6" />
    <rect x="14" y="14" width="36" height="6" />
    <rect x="8" y="20" width="48" height="20" />
    <rect x="18" y="26" width="8" height="8" fill="#303030" />
    <rect x="38" y="26" width="8" height="8" fill="#303030" />
    <rect x="14" y="40" width="36" height="6" />
    <rect x="14" y="46" width="8" height="8" />
    <rect x="42" y="46" width="8" height="8" />
  </svg>`;

/**
 * Per-container runtime state (slot lookup, boss sprite URLs, and self-cleaning timers).
 * @type {WeakMap<Element, {
 *   slotByPlayerId: Map<string, number>,
 *   laneTimers: Map<number, number>,
 *   activeTimers: Set<number>,
 *   bossDamageTimer: number | null,
 *   phaseBannerTimer: number | null,
 *   spriteUrl: string | null,
 *   damagedUrl: string | null,
 *   bossName: string,
 *   bossSpecialty: string,
 *   bossPhase: number,
 *   bossDifficulty: string,
 * }>}
 */
const hostStateMap = new WeakMap();

/**
 * Converts a Figma pixel coordinate (1444x1024 canvas) to rem (16px = 1rem).
 *
 * @param {number} px
 * @returns {string}
 */
function pxToRem(px) {
    return `${(px / 16).toFixed(4)}rem`;
}

/**
 * Keeps text right-side up on both left and right halves of the boss fan.
 *
 * @param {{ x1: number, y1: number, x2: number, y2: number }} slot
 * @returns {number}
 */
function getLaneTextAngleDeg(slot) {
    let dx;
    let dy;

    if (slot.x1 <= slot.x2) {
        dx = slot.x2 - slot.x1;
        dy = slot.y2 - slot.y1;
    } else {
        dx = slot.x1 - slot.x2;
        dy = slot.y1 - slot.y2;
    }

    return Math.atan2(dy, dx) * (180 / Math.PI);
}

/**
 * Builds the 10 individual bar elements inside the slanted HP bar.
 *
 * @returns {string}
 */
function hpBarsMarkup() {
    let html = "";
    for (let i = 0; i < HP_BAR_COUNT; i++) {
        html += `<div class="tb-hp-bar h-full w-full" data-hp-bar="${i}"></div>`;
    }
    return html;
}

/**
 * Gets or initializes runtime state for a mounted Host Screen container.
 *
 * @param {Element} container
 */
function getHostState(container) {
    let state = hostStateMap.get(container);
    if (!state) {
        state = {
            slotByPlayerId:   new Map(),
            laneTimers:       new Map(),
            activeTimers:     new Set(),
            bossDamageTimer:  null,
            phaseBannerTimer: null,
            spriteUrl:        null,
            damagedUrl:       null,
            bossName:         DEFAULT_BOSS_NAME,
            bossSpecialty:    "",
            bossPhase:        1,
            bossDifficulty:   "EASY",
        };
        hostStateMap.set(container, state);
    }
    return state;
}

/**
 * Schedules a self-cleaning timeout tracked on the container's state.
 *
 * @param {Element} container
 * @param {() => void} fn
 * @param {number} delayMs
 * @returns {number}
 */
function scheduleContainerTimer(container, fn, delayMs) {
    const state = getHostState(container);
    const id = window.setTimeout(() => {
        state.activeTimers.delete(id);
        fn();
    }, Math.max(0, delayMs));
    state.activeTimers.add(id);
    return id;
}

/**
 * Clears all tracked timers for a Host Screen container (used on unmount / replay).
 *
 * @param {Element} container
 */
export function clearHostTimers(container) {
    const state = hostStateMap.get(container);
    if (!state) {
        return;
    }

    for (const timerId of state.laneTimers.values()) {
        window.clearTimeout(timerId);
    }
    state.laneTimers.clear();

    for (const timerId of state.activeTimers) {
        window.clearTimeout(timerId);
    }
    state.activeTimers.clear();

    if (state.bossDamageTimer !== null) {
        window.clearTimeout(state.bossDamageTimer);
        state.bossDamageTimer = null;
    }

    if (state.phaseBannerTimer !== null) {
        window.clearTimeout(state.phaseBannerTimer);
        state.phaseBannerTimer = null;
    }
}

/**
 * Briefly highlights a lane SVG line when an attack travels along it.
 *
 * @param {Element} container
 * @param {number} slotIndex
 * @param {"player" | "boss"} direction
 * @param {number} durationMs
 */
function flashLane(container, slotIndex, direction, durationMs) {
    const line = container.querySelector(`[data-attack-lane="${slotIndex}"]`);
    if (!line) {
        return;
    }

    const state = getHostState(container);
    const existingTimer = state.laneTimers.get(slotIndex);
    if (existingTimer) {
        window.clearTimeout(existingTimer);
    }

    line.classList.remove("tb-attack-lane--player", "tb-attack-lane--boss");
    line.classList.add(direction === "player" ? "tb-attack-lane--player" : "tb-attack-lane--boss");

    const timerId = window.setTimeout(() => {
        line.classList.remove("tb-attack-lane--player", "tb-attack-lane--boss");
        state.laneTimers.delete(slotIndex);
    }, durationMs);

    state.laneTimers.set(slotIndex, timerId);
}

/**
 * Triggers a short CSS animation class on an element (restarting cleanly if active).
 *
 * @param {Element} container
 * @param {Element | null} element
 * @param {string} className
 * @param {number} durationMs
 */
function pulseClass(container, element, className, durationMs) {
    if (!element) {
        return;
    }

    element.classList.remove(className);
    // Force reflow so rapid consecutive hits replay the shake animation.
    void /** @type {HTMLElement} */ (element).offsetWidth;
    element.classList.add(className);

    scheduleContainerTimer(container, () => {
        element.classList.remove(className);
    }, durationMs);
}

/**
 * Briefly swaps the boss sprite to its -damaged.gif asset when hit by a player attack.
 *
 * @param {Element} container
 */
function flashBossDamagedSprite(container) {
    const state = getHostState(container);
    const imgEl = /** @type {HTMLImageElement | null} */ (container.querySelector("#tb-boss-image"));
    if (!imgEl || !state.damagedUrl || !state.spriteUrl) {
        return;
    }

    if (state.bossDamageTimer !== null) {
        window.clearTimeout(state.bossDamageTimer);
        state.bossDamageTimer = null;
    }

    imgEl.src = state.damagedUrl;
    state.bossDamageTimer = window.setTimeout(() => {
        state.bossDamageTimer = null;
        if (imgEl.isConnected && state.spriteUrl) {
            imgEl.src = state.spriteUrl;
        }
    }, BOSS_DAMAGED_FLASH_MS);
}

/**
 * Spawns and animates characters one-by-one along a player's diagonal SVG lane
 * so words emerge cleanly out of the sender and chip into the target.
 *
 * @param {Element} container
 * @param {number} slotIndex
 * @param {string} text
 * @param {"player" | "boss"} direction
 * @param {() => void} [onArrive]
 */
function animateLaneProjectile(container, slotIndex, text, direction, onArrive) {
    const charsLayer = container.querySelector("#tb-host-attack-chars-layer");
    const slot = SLOT_POSITIONS[slotIndex];
    if (!charsLayer || !slot) {
        return;
    }

    const isPlayer = direction === "player";
    const startX = isPlayer ? slot.x1 : slot.x2;
    const startY = isPlayer ? slot.y1 : slot.y2;
    const endX   = isPlayer ? slot.x2 : slot.x1;
    const endY   = isPlayer ? slot.y2 : slot.y1;

    const dx = endX - startX;
    const dy = endY - startY;
    const laneLength = Math.hypot(dx, dy);
    if (laneLength <= 0) {
        return;
    }

    const ux = dx / laneLength;
    const uy = dy / laneLength;
    const angleDeg = getLaneTextAngleDeg(slot);

    // Keep character order reading left-to-right on both left and right halves of the fan.
    const leadingIsLastChar = isPlayer ? (slot.x1 <= slot.x2) : (slot.x1 > slot.x2);

    const chars = Array.from(text);
    const charCount = chars.length;
    const textSpanPx = Math.max(HOST_CHAR_STEP_PX, (charCount - 1) * HOST_CHAR_STEP_PX);
    const totalTravelPx = laneLength + textSpanPx + HOST_CHAR_STEP_PX;

    const headTravelMs = isPlayer ? HOST_PLAYER_ATTACK_TRAVEL_MS : HOST_BOSS_ATTACK_TRAVEL_MS;
    const speedPxPerMs = laneLength / headTravelMs;
    const totalDurationMs = totalTravelPx / speedPxPerMs;

    const svgNs = "http://www.w3.org/2000/svg";
    const group = document.createElementNS(svgNs, "g");
    const charClass = isPlayer
        ? "tb-host-lane-char tb-host-lane-char--player"
        : "tb-host-lane-char tb-host-lane-char--boss";

    /** @type {SVGTextElement[]} */
    const charNodes = [];
    for (let i = 0; i < charCount; i++) {
        const node = document.createElementNS(svgNs, "text");
        node.setAttribute("class", charClass);
        node.setAttribute("opacity", "0");
        node.textContent = chars[i];
        group.appendChild(node);
        charNodes.push(node);
    }

    charsLayer.appendChild(group);
    flashLane(container, slotIndex, direction, Math.round(totalDurationMs));

    const startTime = performance.now();
    let arrivedFired = false;

    /** @param {number} now */
    function step(now) {
        if (!group.isConnected) {
            return;
        }

        const elapsed = now - startTime;
        const headDist = Math.min(totalTravelPx, elapsed * speedPxPerMs);

        for (let i = 0; i < charCount; i++) {
            const offsetIndex = leadingIsLastChar ? (charCount - 1 - i) : i;
            const d = headDist - offsetIndex * HOST_CHAR_STEP_PX;
            const node = charNodes[i];

            if (d < 0 || d > laneLength) {
                node.setAttribute("opacity", "0");
            } else {
                const x = startX + ux * d;
                const y = startY + uy * d;
                node.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`);
                node.setAttribute("opacity", "1");
            }
        }

        if (!arrivedFired && headDist >= laneLength) {
            arrivedFired = true;
            if (typeof onArrive === "function") {
                onArrive();
            }
        }

        if (headDist < totalTravelPx) {
            window.requestAnimationFrame(step);
        } else {
            group.remove();
        }
    }

    window.requestAnimationFrame(step);
}

// ---------- public API ----------

/**
 * Updates the top-right ASCII art room code inside the badge.
 *
 * @param {Element} container
 * @param {string} roomCode
 */
export function setRoomCode(container, roomCode) {
    const asciiEl = container.querySelector("#tb-room-code-ascii");
    if (!asciiEl) {
        return;
    }

    const code = typeof roomCode === "string" && roomCode.trim().length > 0
        ? roomCode.trim().toUpperCase()
        : DEFAULT_ROOM_CODE;

    asciiEl.textContent = formatAsciiRoomCode(code);
    asciiEl.setAttribute("aria-label", `Room code ${code}`);
}

/**
 * Updates the 10 slanted HP bars. Each bar represents 10% of max HP and fades out smoothly.
 * Example: 75% HP -> 7 bars at 100% opacity, 1 bar at 50% opacity, 2 bars at 0% opacity.
 *
 * @param {Element} container
 * @param {number} health
 * @param {number} maxHealth
 */
export function setBossHealth(container, health, maxHealth) {
    const shell = container.querySelector("#tb-boss-hp-shell");
    const bars = container.querySelectorAll("[data-hp-bar]");
    if (bars.length === 0) {
        return;
    }

    const safeMax = Number.isFinite(maxHealth) && maxHealth > 0 ? maxHealth : 100;
    const safeHealth = Number.isFinite(health) ? health : 0;
    const hpPercent = Math.max(0, Math.min(100, (safeHealth / safeMax) * 100));

    for (let i = 0; i < bars.length; i++) {
        const barFill = Math.max(0, Math.min(1, (hpPercent - i * 10) / 10));
        /** @type {HTMLElement} */ (bars[i]).style.opacity = String(barFill);
    }

    if (shell) {
        shell.setAttribute("aria-valuenow", String(Math.round(hpPercent)));
    }
}

/**
 * Updates the boss name, sprite image (supports .gif / .png / .svg), damaged hit-flash URL,
 * full-bleed stage background, phase metadata, and HP bars.
 * Automatically resolves assets from `shared/bosses.js` when `boss.id` is provided.
 *
 * @param {Element} container
 * @param {{
 *   id?: string,
 *   name?: string,
 *   specialty?: string,
 *   phase?: number,
 *   difficulty?: string,
 *   imageUrl?: string | null,
 *   damagedUrl?: string | null,
 *   bgUrl?: string | null,
 *   health?: number,
 *   maxHealth?: number
 * }} boss
 */
export function setBoss(container, boss) {
    const safeBoss = boss || {};
    const state = getHostState(container);
    const assets = safeBoss.id ? getBossAssets(safeBoss.id) : null;

    if (typeof safeBoss.name === "string" && safeBoss.name.trim().length > 0) {
        state.bossName = safeBoss.name.trim().toUpperCase();
    }
    if (typeof safeBoss.specialty === "string") {
        state.bossSpecialty = safeBoss.specialty.trim();
    }
    if (typeof safeBoss.phase === "number") {
        state.bossPhase = safeBoss.phase;
    }
    if (typeof safeBoss.difficulty === "string" && safeBoss.difficulty.trim().length > 0) {
        state.bossDifficulty = safeBoss.difficulty.trim().toUpperCase();
    }

    const nameEl = container.querySelector("#tb-boss-name");
    if (nameEl) {
        nameEl.textContent = state.bossName;
    }

    // Resolve sprite URL: explicit imageUrl (including null to force placeholder) wins over lookup.
    const hasExplicitImage = Object.prototype.hasOwnProperty.call(safeBoss, "imageUrl");
    const resolvedSprite = hasExplicitImage
        ? (typeof safeBoss.imageUrl === "string" && safeBoss.imageUrl.trim() ? safeBoss.imageUrl.trim() : null)
        : (assets ? assets.spriteUrl : null);

    const hasExplicitDamaged = Object.prototype.hasOwnProperty.call(safeBoss, "damagedUrl");
    const resolvedDamaged = hasExplicitDamaged
        ? (typeof safeBoss.damagedUrl === "string" && safeBoss.damagedUrl.trim() ? safeBoss.damagedUrl.trim() : null)
        : (assets ? assets.damagedUrl : null);

    const hasExplicitBg = Object.prototype.hasOwnProperty.call(safeBoss, "bgUrl");
    const resolvedBg = hasExplicitBg
        ? (typeof safeBoss.bgUrl === "string" && safeBoss.bgUrl.trim() ? safeBoss.bgUrl.trim() : null)
        : (assets ? assets.bgUrl : null);

    state.spriteUrl = resolvedSprite;
    state.damagedUrl = resolvedDamaged;

    const imgEl = /** @type {HTMLImageElement | null} */ (container.querySelector("#tb-boss-image"));
    const placeholderEl = /** @type {HTMLElement | null} */ (container.querySelector("#tb-boss-placeholder"));

    if (imgEl && placeholderEl) {
        if (resolvedSprite) {
            imgEl.src = resolvedSprite;
            imgEl.alt = `${state.bossName} sprite`;
            imgEl.classList.remove("hidden");
            placeholderEl.classList.add("hidden");
        } else {
            imgEl.removeAttribute("src");
            imgEl.classList.add("hidden");
            placeholderEl.classList.remove("hidden");
        }
    }

    const bgEl = /** @type {HTMLImageElement | null} */ (container.querySelector("#tb-boss-bg"));
    const scrimEl = /** @type {HTMLElement | null} */ (container.querySelector("#tb-boss-scrim"));
    if (bgEl && scrimEl) {
        if (resolvedBg) {
            bgEl.src = resolvedBg;
            bgEl.classList.remove("hidden");
            scrimEl.classList.remove("hidden");
        } else {
            bgEl.removeAttribute("src");
            bgEl.classList.add("hidden");
            scrimEl.classList.add("hidden");
        }
    }

    const phaseMetaEl = container.querySelector("#tb-host-phase-meta");
    if (phaseMetaEl) {
        phaseMetaEl.textContent = `PHASE ${state.bossPhase} \u2022 ${state.bossDifficulty}`;
    }

    if (typeof safeBoss.health === "number" || typeof safeBoss.maxHealth === "number") {
        const maxHp = typeof safeBoss.maxHealth === "number" ? safeBoss.maxHealth : 100;
        const hp = typeof safeBoss.health === "number" ? safeBoss.health : maxHp;
        setBossHealth(container, hp, maxHp);
    }
}

/**
 * Updates the top-center boss turn attack countdown HUD pill and optional phase badge.
 *
 * @param {Element} container
 * @param {number | null | undefined} seconds
 * @param {{ phase?: number, difficulty?: string }} [boss]
 */
export function setTimer(container, seconds, boss) {
    const state = getHostState(container);
    if (boss) {
        if (typeof boss.phase === "number") {
            state.bossPhase = boss.phase;
        }
        if (typeof boss.difficulty === "string" && boss.difficulty.trim()) {
            state.bossDifficulty = boss.difficulty.trim().toUpperCase();
        }
    }

    const pillEl = /** @type {HTMLElement | null} */ (container.querySelector("#tb-host-timer-pill"));
    const valueEl = container.querySelector("#tb-host-timer-value");
    const phaseMetaEl = container.querySelector("#tb-host-phase-meta");

    if (phaseMetaEl) {
        phaseMetaEl.textContent = `PHASE ${state.bossPhase} \u2022 ${state.bossDifficulty}`;
    }

    if (!pillEl || !valueEl) {
        return;
    }

    if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
        pillEl.classList.add("hidden");
        return;
    }

    const clamped = Math.max(0, Math.ceil(seconds));
    pillEl.classList.remove("hidden");
    valueEl.textContent = `${clamped}s`;
    pillEl.classList.toggle("is-low", clamped <= 3);
}

/**
 * Displays or hides the pre-match 3-2-1 cooldown overlay.
 *
 * @param {Element} container
 * @param {number | null | undefined} seconds
 * @param {{ name?: string, specialty?: string }} [boss]
 */
export function setCooldown(container, seconds, boss) {
    const overlay = /** @type {HTMLElement | null} */ (container.querySelector("#tb-host-cooldown"));
    const countEl = container.querySelector("#tb-host-cooldown-count");
    const titleEl = container.querySelector("#tb-host-cooldown-title");
    const subEl = container.querySelector("#tb-host-cooldown-sub");

    if (!overlay || !countEl) {
        return;
    }

    const state = getHostState(container);
    if (boss) {
        if (typeof boss.name === "string" && boss.name.trim()) {
            state.bossName = boss.name.trim().toUpperCase();
        }
        if (typeof boss.specialty === "string") {
            state.bossSpecialty = boss.specialty.trim();
        }
    }

    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
        overlay.classList.add("hidden");
        return;
    }

    if (titleEl) {
        titleEl.textContent = state.bossName;
    }
    if (subEl) {
        subEl.textContent = state.bossSpecialty
            ? `SPECIALTY: ${state.bossSpecialty.toUpperCase()}`
            : "GET READY TO TYPE!";
    }

    countEl.textContent = String(Math.ceil(seconds));
    overlay.classList.remove("hidden");
}

/**
 * Briefly displays a phase escalation callout banner when the boss drops past 75% / 50% / 25% HP.
 *
 * @param {Element} container
 * @param {{ phase?: number, difficulty?: string, damage?: number, attackIntervalSeconds?: number }} boss
 */
export function showPhaseBanner(container, boss) {
    const banner = /** @type {HTMLElement | null} */ (container.querySelector("#tb-phase-banner"));
    const textEl = container.querySelector("#tb-phase-banner-text");
    if (!banner || !textEl || !boss) {
        return;
    }

    const state = getHostState(container);
    if (typeof boss.phase === "number") {
        state.bossPhase = boss.phase;
    }
    if (typeof boss.difficulty === "string" && boss.difficulty.trim()) {
        state.bossDifficulty = boss.difficulty.trim().toUpperCase();
    }

    const phaseMetaEl = container.querySelector("#tb-host-phase-meta");
    if (phaseMetaEl) {
        phaseMetaEl.textContent = `PHASE ${state.bossPhase} \u2022 ${state.bossDifficulty}`;
    }

    const dmgPart = typeof boss.damage === "number" ? `${boss.damage} DMG` : "+1 DMG";
    const intervalPart = typeof boss.attackIntervalSeconds === "number"
        ? ` \u2022 ${boss.attackIntervalSeconds}s TURN`
        : "";
    textEl.textContent = `PHASE ${state.bossPhase} \u2022 ${state.bossDifficulty} \u2022 ${dmgPart}${intervalPart}`;

    if (state.phaseBannerTimer !== null) {
        window.clearTimeout(state.phaseBannerTimer);
        state.phaseBannerTimer = null;
    }

    banner.classList.remove("hidden", "is-visible");
    void banner.offsetWidth;
    banner.classList.add("is-visible");

    state.phaseBannerTimer = window.setTimeout(() => {
        state.phaseBannerTimer = null;
        banner.classList.remove("is-visible");
        banner.classList.add("hidden");
    }, 2400);
}

/**
 * Renders 1..8 players into the fixed 8 Figma slots using SLOT_FILL_ORDER
 * (1-based: [3, 5, 1, 6, 2, 7, 4, 8]) and draws matching SVG attack lines.
 * Empty slots are omitted.
 *
 * @param {Element} container
 * @param {Array<{
 *   playerId?: string,
 *   id?: string,
 *   playerName?: string,
 *   name?: string,
 *   language?: string | null,
 *   health?: number,
 *   defeated?: boolean,
 *   disconnected?: boolean
 * }>} players
 */
export function renderPlayers(container, players) {
    const playersLayer = container.querySelector("#tb-players-layer");
    const linesGroup = container.querySelector("#tb-attack-lines-group");
    if (!playersLayer || !linesGroup) {
        return;
    }

    const list = Array.isArray(players) ? players : [];
    const state = getHostState(container);
    state.slotByPlayerId.clear();

    playersLayer.innerHTML = "";
    linesGroup.innerHTML = "";

    const count = Math.min(list.length, SLOT_FILL_ORDER.length);
    const svgNs = "http://www.w3.org/2000/svg";

    for (let i = 0; i < count; i++) {
        const player = list[i];
        const slotIndex = SLOT_FILL_ORDER[i];
        const slot = SLOT_POSITIONS[slotIndex];

        const playerId = String(player.playerId || player.id || `player-${i}`);
        const playerName = String(player.playerName || player.name || `Player ${i + 1}`);
        const lang = typeof player.language === "string" ? player.language.toLowerCase() : "";
        const langData = LANGUAGE_EXTENSIONS[lang];
        const isDefeated = Boolean(player.defeated) || player.health === 0;
        const isDisconnected = Boolean(player.disconnected);

        state.slotByPlayerId.set(playerId, slotIndex);

        // 1. Draw the straight SVG lane from directly above the player icon to the boss.
        const line = document.createElementNS(svgNs, "line");
        line.setAttribute("x1", String(slot.x1));
        line.setAttribute("y1", String(slot.y1));
        line.setAttribute("x2", String(slot.x2));
        line.setAttribute("y2", String(slot.y2));
        line.setAttribute("data-attack-lane", String(slotIndex));
        line.setAttribute("data-player-id", playerId);
        line.setAttribute("class", "tb-attack-lane");
        linesGroup.appendChild(line);

        // 2. Render the player slot (language icon + full non-truncated name) centered on slot.x1.
        const slotEl = document.createElement("div");
        slotEl.dataset.playerSlot = String(slotIndex);
        slotEl.dataset.playerId = playerId;
        slotEl.className = `absolute flex flex-col items-center transition-opacity duration-200 ${
            isDefeated ? "tb-player-defeated" : ""
        } ${isDisconnected ? "tb-player-disconnected" : ""}`;
        slotEl.style.left = pxToRem(slot.x1 - PLAYER_BOX_WIDTH / 2);
        slotEl.style.top = pxToRem(PLAYER_BOX_Y);
        slotEl.style.width = pxToRem(PLAYER_BOX_WIDTH);

        const iconWrap = document.createElement("div");
        iconWrap.className = "relative flex h-[4.2rem] w-[4.25rem] items-center justify-center";

        if (langData) {
            const img = document.createElement("img");
            img.src = langData.url;
            img.alt = lang;
            img.className = "h-[4.2rem] w-[4.25rem] object-contain";
            iconWrap.appendChild(img);
        } else {
            iconWrap.innerHTML = FALLBACK_PLAYER_ICON;
        }

        const offlineBadge = document.createElement("span");
        offlineBadge.dataset.offlineBadge = "true";
        offlineBadge.className = `tb-host-font-code absolute -top-[0.45rem] rounded-[0.2rem] bg-amber-500 px-[0.35rem] py-[0.1rem] text-[0.625rem] font-bold tracking-wider text-black ${
            isDisconnected ? "" : "hidden"
        }`;
        offlineBadge.textContent = "OFFLINE";
        iconWrap.appendChild(offlineBadge);

        const nameSizeClass = playerName.length > 12 ? "text-[0.95rem]" : "text-[1.15rem]";
        const nameEl = document.createElement("p");
        nameEl.className = `tb-host-font-player mt-[0.3rem] w-full break-words text-center ${nameSizeClass} font-semibold leading-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]`;
        nameEl.textContent = playerName;
        nameEl.title = playerName;

        slotEl.appendChild(iconWrap);
        slotEl.appendChild(nameEl);
        playersLayer.appendChild(slotEl);
    }
}

/**
 * Marks a single player slot defeated (dimmed/grayscale) without rebuilding all lanes.
 *
 * @param {Element} container
 * @param {string} playerId
 * @param {boolean} defeated
 */
export function setPlayerDefeated(container, playerId, defeated) {
    const state = getHostState(container);
    const slotIndex = state.slotByPlayerId.get(String(playerId));
    if (slotIndex === undefined) {
        return;
    }

    const playerSlot = container.querySelector(`[data-player-slot="${slotIndex}"]`);
    if (playerSlot) {
        playerSlot.classList.toggle("tb-player-defeated", Boolean(defeated));
    }
}

/**
 * Marks a single player slot disconnected/reconnected (dimmed + OFFLINE badge).
 *
 * @param {Element} container
 * @param {string} playerId
 * @param {boolean} disconnected
 */
export function setPlayerDisconnected(container, playerId, disconnected) {
    const state = getHostState(container);
    const slotIndex = state.slotByPlayerId.get(String(playerId));
    if (slotIndex === undefined) {
        return;
    }

    const playerSlot = container.querySelector(`[data-player-slot="${slotIndex}"]`);
    if (!playerSlot) {
        return;
    }

    const isOffline = Boolean(disconnected);
    playerSlot.classList.toggle("tb-player-disconnected", isOffline);

    const badge = playerSlot.querySelector("[data-offline-badge]");
    if (badge) {
        badge.classList.toggle("hidden", !isOffline);
    }
}

/**
 * Displays the ranked post-game Results leaderboard overlay with PLAY AGAIN and MAIN MENU actions.
 *
 * @param {Element} container
 * @param {{ status?: string, reason?: string } | null} outcome
 * @param {Array<{
 *   rank: number,
 *   playerId: string,
 *   playerName: string,
 *   language?: string | null,
 *   score: number,
 *   correctCount: number,
 *   accuracy: number,
 *   health: number,
 *   maxHealth: number,
 *   defeated?: boolean,
 *   disconnected?: boolean
 * }>} results
 * @param {{ onPlayAgain?: () => void, onMainMenu?: () => void }} [callbacks]
 */
export function showResults(container, outcome, results, callbacks = {}) {
    const overlay = /** @type {HTMLElement | null} */ (container.querySelector("#tb-results-overlay"));
    const headingEl = container.querySelector("#tb-results-heading");
    const subEl = container.querySelector("#tb-results-sub");
    const rowsEl = container.querySelector("#tb-results-rows");
    const playAgainBtn = /** @type {HTMLButtonElement | null} */ (container.querySelector("#tb-results-play-again"));
    const mainMenuBtn = /** @type {HTMLButtonElement | null} */ (container.querySelector("#tb-results-main-menu"));

    if (!overlay || !headingEl || !rowsEl) {
        return;
    }

    const state = getHostState(container);
    const isWin = Boolean(outcome && outcome.status === "WIN");

    headingEl.textContent = isWin ? "VICTORY" : "DEFEAT";
    headingEl.className = `tb-host-font-code text-[3.5rem] font-bold tracking-widest ${
        isWin ? "text-[#4ade80]" : "text-[#ef4444]"
    }`;

    if (subEl) {
        subEl.textContent = isWin
            ? `${state.bossName} DEFEATED!`
            : `TEAM WIPED OUT BY ${state.bossName}`;
    }

    rowsEl.innerHTML = "";
    const list = Array.isArray(results) ? results : [];

    for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const lang = typeof entry.language === "string" ? entry.language.toLowerCase() : "";
        const langData = LANGUAGE_EXTENSIONS[lang];

        const row = document.createElement("div");
        row.className = `grid grid-cols-[4rem_1fr_7rem_8rem_8rem_9rem] items-center gap-[0.75rem] rounded-[0.4rem] border px-[1.25rem] py-[0.75rem] ${
            entry.rank === 1
                ? "border-[#facc15]/70 bg-[#facc15]/10"
                : "border-white/15 bg-white/5"
        }`;

        const rankCell = document.createElement("span");
        rankCell.className = `tb-host-font-code text-[1.4rem] font-bold ${
            entry.rank === 1 ? "text-[#facc15]" : "text-white/80"
        }`;
        rankCell.textContent = `#${entry.rank}`;

        const nameCell = document.createElement("div");
        nameCell.className = "flex min-w-0 items-center gap-[0.75rem]";
        if (langData) {
            const icon = document.createElement("img");
            icon.src = langData.url;
            icon.alt = lang;
            icon.className = "h-[1.75rem] w-[1.75rem] shrink-0 object-contain";
            nameCell.appendChild(icon);
        }
        const nameText = document.createElement("span");
        nameText.className = "tb-host-font-player truncate text-[1.25rem] font-semibold text-white";
        nameText.textContent = entry.playerName;
        nameCell.appendChild(nameText);

        const hitsCell = document.createElement("span");
        hitsCell.className = "tb-host-font-code text-right text-[1.2rem] text-white/85";
        hitsCell.textContent = String(entry.correctCount);

        const accCell = document.createElement("span");
        accCell.className = "tb-host-font-code text-right text-[1.2rem] text-white/85";
        accCell.textContent = `${entry.accuracy}%`;

        const hpCell = document.createElement("span");
        hpCell.className = `tb-host-font-code text-right text-[1.2rem] ${
            entry.health <= 0 ? "text-[#f87171]" : "text-[#4ade80]"
        }`;
        hpCell.textContent = `${entry.health}/${entry.maxHealth}`;

        const scoreCell = document.createElement("span");
        scoreCell.className = "tb-host-font-code text-right text-[1.45rem] font-bold text-white";
        scoreCell.textContent = String(entry.score);

        row.appendChild(rankCell);
        row.appendChild(nameCell);
        row.appendChild(hitsCell);
        row.appendChild(accCell);
        row.appendChild(hpCell);
        row.appendChild(scoreCell);
        rowsEl.appendChild(row);
    }

    if (playAgainBtn) {
        playAgainBtn.onclick = () => {
            if (typeof callbacks.onPlayAgain === "function") {
                callbacks.onPlayAgain();
            }
        };
    }

    if (mainMenuBtn) {
        mainMenuBtn.onclick = () => {
            if (typeof callbacks.onMainMenu === "function") {
                callbacks.onMainMenu();
            }
        };
    }

    overlay.classList.remove("hidden");
}

/**
 * Hides the post-game Results leaderboard overlay.
 *
 * @param {Element} container
 */
export function hideResults(container) {
    const overlay = container.querySelector("#tb-results-overlay");
    if (overlay) {
        overlay.classList.add("hidden");
    }
}

/**
 * Shows or hides the Host Escape exit-confirmation modal (works on both Lobby & Host Screen).
 *
 * @param {boolean} isOpen
 * @param {{ onResume?: () => void, onExit?: () => void }} [callbacks]
 */
export function setExitModalOpen(isOpen, callbacks = {}) {
    const existing = document.querySelector("#tb-exit-modal");

    if (!isOpen) {
        if (existing) {
            existing.remove();
        }
        return;
    }

    if (existing) {
        return;
    }

    const modal = document.createElement("div");
    modal.id = "tb-exit-modal";
    modal.className = "tb-exit-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "tb-exit-modal-title");

    modal.innerHTML = `
      <div class="tb-exit-modal-card">
        <h2 id="tb-exit-modal-title" class="tb-exit-modal-title">Leave TypeByte Session?</h2>
        <p class="tb-exit-modal-body">
          Returning to the Main Menu will close this room and disconnect all players.
        </p>
        <div class="tb-exit-modal-actions">
          <button id="tb-exit-resume-btn" type="button" class="tb-exit-btn tb-exit-btn--secondary">
            Resume
          </button>
          <button id="tb-exit-confirm-btn" type="button" class="tb-exit-btn tb-exit-btn--danger">
            Back to Main Menu
          </button>
        </div>
      </div>`;

    document.body.appendChild(modal);

    const resumeBtn = /** @type {HTMLButtonElement | null} */ (modal.querySelector("#tb-exit-resume-btn"));
    const confirmBtn = /** @type {HTMLButtonElement | null} */ (modal.querySelector("#tb-exit-confirm-btn"));

    if (resumeBtn) {
        resumeBtn.addEventListener("click", () => {
            modal.remove();
            if (typeof callbacks.onResume === "function") {
                callbacks.onResume();
            }
        });
        resumeBtn.focus();
    }

    if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
            modal.remove();
            if (typeof callbacks.onExit === "function") {
                callbacks.onExit();
            }
        });
    }
}

/**
 * Animates a player's submitted code syntax chipping up their line toward the boss.
 *
 * @param {Element} container
 * @param {string} playerId
 * @param {string} codeSyntax
 * @param {() => void} [onArrive]
 */
export function triggerPlayerAttack(container, playerId, codeSyntax, onArrive) {
    const state = getHostState(container);
    const slotIndex = state.slotByPlayerId.get(String(playerId));
    if (slotIndex === undefined) {
        return;
    }

    const text = typeof codeSyntax === "string" && codeSyntax.trim().length > 0
        ? codeSyntax.trim()
        : "attack();";

    animateLaneProjectile(container, slotIndex, text, "player", () => {
        const bossContainer = container.querySelector("#tb-boss-container");
        pulseClass(container, bossContainer, "tb-boss-hit", 340);
        flashBossDamagedSprite(container);
        if (typeof onArrive === "function") {
            onArrive();
        }
    });
}

/**
 * Animates a boss counterattack traveling down the targeted player's line.
 *
 * @param {Element} container
 * @param {string} playerId
 * @param {string} [attackText]
 * @param {() => void} [onArrive]
 */
export function triggerBossAttack(container, playerId, attackText = DEFAULT_BOSS_ATTACK_TEXT, onArrive) {
    const state = getHostState(container);
    const slotIndex = state.slotByPlayerId.get(String(playerId));
    if (slotIndex === undefined) {
        return;
    }

    const text = typeof attackText === "string" && attackText.trim().length > 0
        ? attackText.trim()
        : DEFAULT_BOSS_ATTACK_TEXT;

    animateLaneProjectile(container, slotIndex, text, "boss", () => {
        const playerSlot = container.querySelector(`[data-player-slot="${slotIndex}"]`);
        pulseClass(container, playerSlot, "tb-player-hit", 360);
        if (typeof onArrive === "function") {
            onArrive();
        }
    });
}

/**
 * Mounts the TypeByte Host Screen inside the specified container.
 *
 * @param {Element} container
 * @param {{
 *   roomCode?: string,
 *   boss?: {
 *     id?: string,
 *     name?: string,
 *     specialty?: string,
 *     phase?: number,
 *     difficulty?: string,
 *     imageUrl?: string | null,
 *     damagedUrl?: string | null,
 *     bgUrl?: string | null,
 *     health?: number,
 *     maxHealth?: number
 *   },
 *   players?: Array<{
 *     playerId?: string,
 *     id?: string,
 *     playerName?: string,
 *     name?: string,
 *     language?: string | null,
 *     health?: number,
 *     defeated?: boolean,
 *     disconnected?: boolean
 *   }>
 * }} [options]
 */
export function mountHostScreen(container, options = {}) {
    clearHostTimers(container);

    const roomCode = options.roomCode || DEFAULT_ROOM_CODE;
    const boss = options.boss || {
        name: DEFAULT_BOSS_NAME,
        imageUrl: null,
        health: 100,
        maxHealth: 100,
    };
    const players = Array.isArray(options.players) ? options.players : [];

    container.innerHTML = `
    <div id="typebyte-host-screen"
         class="flex h-screen w-screen min-w-[1024px] min-h-[640px] items-center justify-center overflow-hidden bg-[#181818] text-white select-none">
      <div id="tb-host-stage" class="relative h-[64rem] w-[90.25rem] shrink-0 overflow-hidden bg-[#303030]">

        <!-- Full-Bleed Boss Arena Background + Dark Readability Scrim -->
        <img id="tb-boss-bg"
             alt=""
             class="pointer-events-none absolute inset-0 z-0 hidden h-full w-full object-cover" />
        <div id="tb-boss-scrim"
             class="tb-boss-scrim pointer-events-none absolute inset-0 z-0 hidden"></div>

        <!-- Top-Left: Centered Slanted Boss Name + 10-Bar Fading HP Gauge -->
        <section class="absolute left-[4.375rem] top-[4.25rem] z-20 flex w-[20.375rem] flex-col items-center">
          <h1 id="tb-boss-name"
              class="tb-host-font-code tb-boss-name-slanted mb-[0.65rem] w-full whitespace-nowrap text-center text-[2.35rem] font-semibold leading-none tracking-wide text-white uppercase drop-shadow-[0_3px_6px_rgba(0,0,0,0.85)]">
            ${DEFAULT_BOSS_NAME}
          </h1>
          <div id="tb-boss-hp-shell"
               class="tb-hp-shell grid h-[3.875rem] w-[20.375rem] grid-cols-10 gap-[0.25rem] border-[0.125rem] border-white bg-[#262626]/85 p-[0.3125rem]"
               role="progressbar"
               aria-label="Boss health"
               aria-valuemin="0"
               aria-valuemax="100"
               aria-valuenow="100">
            ${hpBarsMarkup()}
          </div>
        </section>

        <!-- Top-Center: Repeating Boss Attack Countdown Pill + Phase Metadata -->
        <div id="tb-host-timer-pill"
             class="tb-host-timer-pill pointer-events-none absolute left-1/2 top-[3.75rem] z-20 hidden -translate-x-1/2 flex flex-col items-center rounded-[0.6rem] border border-white/25 bg-black/65 px-[1.5rem] py-[0.55rem] backdrop-blur-xs">
          <div class="tb-host-font-code flex items-baseline gap-[0.55rem] text-[1.1rem] font-semibold tracking-wider text-white/85">
            <span>BOSS ATTACK IN</span>
            <span id="tb-host-timer-value" class="tb-host-timer-value text-[1.85rem] font-bold leading-none text-[#d4dc48]">10s</span>
          </div>
          <span id="tb-host-phase-meta"
                class="tb-host-font-code mt-[0.2rem] text-[0.8rem] tracking-widest text-white/65 uppercase">
            PHASE 1 &bull; EASY
          </span>
        </div>

        <!-- Phase Escalation Callout Banner -->
        <div id="tb-phase-banner"
             class="tb-phase-banner pointer-events-none absolute left-1/2 top-[11.2rem] z-40 hidden -translate-x-1/2 rounded-[0.5rem] border border-[#facc15]/80 bg-black/85 px-[1.75rem] py-[0.55rem] shadow-lg">
          <span id="tb-phase-banner-text"
                class="tb-host-font-code text-[1.25rem] font-bold tracking-widest text-[#facc15] uppercase"></span>
        </div>

        <!-- Top-Right: Room Code Polygon Badge + Dynamic ASCII Art -->
        <aside class="absolute left-[70.9375rem] top-[3.6875rem] z-20 h-[7.0625rem] w-[17.5rem]">
          <img src="${ROOM_CODE_BADGE_URL}"
               alt=""
               width="280"
               height="113"
               class="pointer-events-none absolute inset-0 h-[7.0625rem] w-[17.5rem]" />
          <div class="relative z-10 flex h-full w-full flex-col items-center justify-start pt-[0.95rem] pr-[0.6rem]">
            <p class="tb-host-font-code text-[1.2rem] font-bold italic leading-none text-black">
              ROOM CODE
            </p>
            <pre id="tb-room-code-ascii"
                 class="tb-host-font-code m-0 mt-[0.42rem] text-center text-[0.55rem] font-bold leading-[1.06] text-[#231f5b] whitespace-pre"></pre>
          </div>
        </aside>

        <!-- Attack Lanes SVG Overlay (lines + chipping characters from each active player to boss) -->
        <svg id="tb-attack-lines-svg"
             class="pointer-events-none absolute inset-0 z-30 h-full w-full"
             viewBox="0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}"
             preserveAspectRatio="none"
             aria-hidden="true">
          <g id="tb-attack-lines-group"></g>
          <g id="tb-host-attack-chars-layer"></g>
        </svg>

        <!-- Center: Boss Sprite (.gif-ready) or Placeholder -->
        <div id="tb-boss-container"
             class="absolute left-[26.75rem] top-[8.3125rem] z-20 flex h-[30.75rem] w-[32.875rem] items-center justify-center">
          <img id="tb-boss-image"
               alt="Boss sprite"
               class="tb-boss-sprite hidden h-full w-full object-contain" />
          <div id="tb-boss-placeholder"
               class="flex h-[24rem] w-[24rem] flex-col items-center justify-center rounded-[0.75rem] border-[0.125rem] border-dashed border-white/25 bg-black/20 px-[1.5rem] text-center">
            ${BOSS_PLACEHOLDER_ICON}
            <span class="tb-host-font-code mt-[1rem] text-[1.125rem] font-semibold tracking-wider text-white/55">
              BOSS PLACEHOLDER
            </span>
            <span class="tb-host-font-code mt-[0.35rem] text-[0.875rem] text-white/35">
              Supports .gif / .png / .svg
            </span>
          </div>
        </div>

        <!-- Bottom: Fixed 8 Player Slots -->
        <div id="tb-players-layer" class="absolute inset-0 z-20"></div>

        <!-- Pre-Match 3-2-1 Cooldown Overlay -->
        <div id="tb-host-cooldown"
             class="tb-host-cooldown-overlay absolute inset-0 z-40 hidden flex flex-col items-center justify-center bg-black/70 backdrop-blur-xs">
          <p id="tb-host-cooldown-title"
             class="tb-host-font-code text-[3rem] font-bold tracking-widest text-white uppercase"></p>
          <p id="tb-host-cooldown-sub"
             class="tb-host-font-code mt-[0.4rem] text-[1.25rem] tracking-widest text-[#d4dc48] uppercase"></p>
          <div id="tb-host-cooldown-count"
               class="tb-host-font-code mt-[1.5rem] text-[9rem] font-bold leading-none text-white drop-shadow-[0_0_2rem_rgba(212,220,72,0.5)]">
            3
          </div>
          <p class="tb-host-font-code mt-[1.25rem] text-[1.1rem] tracking-widest text-white/70 uppercase">
            PREPARE YOUR KEYBOARD
          </p>
        </div>

        <!-- Post-Game Ranked Results Overlay -->
        <div id="tb-results-overlay"
             class="tb-results-overlay absolute inset-0 z-50 hidden flex items-center justify-center bg-black/80 px-[3rem] backdrop-blur-xs">
          <div class="flex max-h-[54rem] w-full max-w-[66rem] flex-col rounded-[0.9rem] border border-white/25 bg-[#1e1e1f]/95 p-[2.25rem] shadow-2xl">
            <div class="text-center">
              <h2 id="tb-results-heading" class="tb-host-font-code text-[3.5rem] font-bold tracking-widest text-[#4ade80]">
                VICTORY
              </h2>
              <p id="tb-results-sub" class="tb-host-font-code mt-[0.25rem] text-[1.2rem] tracking-wider text-white/75 uppercase"></p>
            </div>

            <div class="tb-host-font-code mt-[1.75rem] grid grid-cols-[4rem_1fr_7rem_8rem_8rem_9rem] gap-[0.75rem] border-b border-white/20 px-[1.25rem] pb-[0.6rem] text-[0.95rem] font-semibold tracking-wider text-white/60 uppercase">
              <span>RANK</span>
              <span>PLAYER</span>
              <span class="text-right">HITS</span>
              <span class="text-right">ACCURACY</span>
              <span class="text-right">HP LEFT</span>
              <span class="text-right">SCORE</span>
            </div>

            <div id="tb-results-rows" class="mt-[0.75rem] flex flex-1 flex-col gap-[0.55rem] overflow-y-auto pr-[0.25rem]"></div>

            <div class="mt-[2rem] flex items-center justify-center gap-[1.5rem]">
              <button id="tb-results-play-again"
                      type="button"
                      class="tb-host-font-code cursor-pointer rounded-[0.45rem] bg-[#325ff1] px-[2.25rem] py-[0.85rem] text-[1.35rem] font-bold tracking-wider text-white transition hover:brightness-110">
                PLAY AGAIN
              </button>
              <button id="tb-results-main-menu"
                      type="button"
                      class="tb-host-font-code cursor-pointer rounded-[0.45rem] border border-white/35 bg-white/10 px-[2.25rem] py-[0.85rem] text-[1.35rem] font-bold tracking-wider text-white transition hover:bg-white/20">
                MAIN MENU
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>`;

    setRoomCode(container, roomCode);
    setBoss(container, boss);
    renderPlayers(container, players);
}
