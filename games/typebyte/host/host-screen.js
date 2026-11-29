// @ts-check

import { LANGUAGE_EXTENSIONS } from "../shared/languages.js";
import { formatAsciiRoomCode } from "../shared/ascii-font.js";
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

// Uniform Y positions so every player box and its attack line end line up cleanly.
const PLAYER_BOX_WIDTH = 116;
const PLAYER_BOX_Y = 890;
const LINE_PLAYER_Y = 876;
const LINE_BOSS_Y = 586;

// Fixed 8 slots (0 = leftmost .. 7 = rightmost) matching Figma's 1444x1024 layout.
const SLOT_POSITIONS = [
    { x: 56,   x1: 114,  y1: LINE_PLAYER_Y, x2: 623, y2: LINE_BOSS_Y },
    { x: 229,  x1: 287,  y1: LINE_PLAYER_Y, x2: 646, y2: LINE_BOSS_Y },
    { x: 402,  x1: 460,  y1: LINE_PLAYER_Y, x2: 667, y2: LINE_BOSS_Y },
    { x: 575,  x1: 633,  y1: LINE_PLAYER_Y, x2: 683, y2: LINE_BOSS_Y },
    { x: 748,  x1: 806,  y1: LINE_PLAYER_Y, x2: 698, y2: LINE_BOSS_Y },
    { x: 921,  x1: 979,  y1: LINE_PLAYER_Y, x2: 715, y2: LINE_BOSS_Y },
    { x: 1094, x1: 1152, y1: LINE_PLAYER_Y, x2: 742, y2: LINE_BOSS_Y },
    { x: 1267, x1: 1325, y1: LINE_PLAYER_Y, x2: 775, y2: LINE_BOSS_Y },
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
 * Per-container runtime state (slot lookup & active highlight timers).
 * @type {WeakMap<Element, { slotByPlayerId: Map<string, number>, laneTimers: Map<number, number> }>}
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
            slotByPlayerId: new Map(),
            laneTimers: new Map(),
        };
        hostStateMap.set(container, state);
    }
    return state;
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
 * @param {Element | null} element
 * @param {string} className
 * @param {number} durationMs
 */
function pulseClass(element, className, durationMs) {
    if (!element) {
        return;
    }

    element.classList.remove(className);
    // Force reflow so rapid consecutive hits replay the shake animation.
    void /** @type {HTMLElement} */ (element).offsetWidth;
    element.classList.add(className);

    window.setTimeout(() => {
        element.classList.remove(className);
    }, durationMs);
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
 * Updates the boss name, sprite image (supports .gif / .png / .svg) or placeholder, and HP bars.
 *
 * @param {Element} container
 * @param {{ name?: string, imageUrl?: string | null, health?: number, maxHealth?: number }} boss
 */
export function setBoss(container, boss) {
    const safeBoss = boss || {};

    const nameEl = container.querySelector("#tb-boss-name");
    if (nameEl && typeof safeBoss.name === "string" && safeBoss.name.trim().length > 0) {
        nameEl.textContent = safeBoss.name.trim().toUpperCase();
    }

    const imgEl = /** @type {HTMLImageElement | null} */ (container.querySelector("#tb-boss-image"));
    const placeholderEl = /** @type {HTMLElement | null} */ (container.querySelector("#tb-boss-placeholder"));
    const hasImage = typeof safeBoss.imageUrl === "string" && safeBoss.imageUrl.trim().length > 0;

    if (imgEl && placeholderEl) {
        if (hasImage) {
            imgEl.src = safeBoss.imageUrl.trim();
            imgEl.alt = safeBoss.name ? `${safeBoss.name} sprite` : "Boss sprite";
            imgEl.classList.remove("hidden");
            placeholderEl.classList.add("hidden");
        } else {
            imgEl.removeAttribute("src");
            imgEl.classList.add("hidden");
            placeholderEl.classList.remove("hidden");
        }
    }

    if (typeof safeBoss.health === "number" || typeof safeBoss.maxHealth === "number") {
        const maxHp = typeof safeBoss.maxHealth === "number" ? safeBoss.maxHealth : 100;
        const hp = typeof safeBoss.health === "number" ? safeBoss.health : maxHp;
        setBossHealth(container, hp, maxHp);
    }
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
 *   defeated?: boolean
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

        // 2. Render the player slot (language icon + name) at uniform Y alignment.
        const slotEl = document.createElement("div");
        slotEl.dataset.playerSlot = String(slotIndex);
        slotEl.dataset.playerId = playerId;
        slotEl.className = `absolute flex flex-col items-center transition-opacity duration-200 ${
            isDefeated ? "tb-player-defeated" : ""
        }`;
        slotEl.style.left = pxToRem(slot.x);
        slotEl.style.top = pxToRem(PLAYER_BOX_Y);
        slotEl.style.width = pxToRem(PLAYER_BOX_WIDTH);

        const iconWrap = document.createElement("div");
        iconWrap.className = "flex h-[4.2rem] w-[4.25rem] items-center justify-center";

        if (langData) {
            const img = document.createElement("img");
            img.src = langData.url;
            img.alt = lang;
            img.className = "h-[4.2rem] w-[4.25rem] object-contain";
            iconWrap.appendChild(img);
        } else {
            iconWrap.innerHTML = FALLBACK_PLAYER_ICON;
        }

        const nameEl = document.createElement("p");
        nameEl.className = "tb-host-font-player mt-[0.2rem] w-full truncate text-center text-[2rem] leading-tight text-white";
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
        pulseClass(bossContainer, "tb-boss-hit", 340);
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
        pulseClass(playerSlot, "tb-player-hit", 360);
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
 *   boss?: { name?: string, imageUrl?: string | null, health?: number, maxHealth?: number },
 *   players?: Array<{ playerId?: string, id?: string, playerName?: string, name?: string, language?: string | null, health?: number, defeated?: boolean }>
 * }} [options]
 */
export function mountHostScreen(container, options = {}) {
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
         class="flex h-screen w-screen min-w-[1024px] min-h-[640px] items-center justify-center overflow-hidden bg-[#303030] text-white select-none">
      <div id="tb-host-stage" class="relative h-[64rem] w-[90.25rem] shrink-0 overflow-hidden bg-[#303030]">

        <!-- Top-Left: Slanted Boss Name + 10-Bar Fading HP Gauge -->
        <section class="absolute left-[4.375rem] top-[4.5rem] z-20">
          <h1 id="tb-boss-name"
              class="tb-host-font-code tb-boss-name-slanted ml-[2.25rem] mb-[0.55rem] whitespace-nowrap text-[3rem] font-semibold leading-none tracking-wide text-white uppercase">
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

        <!-- Animated Code Syntax & Boss Attack Projectile Overlay (clipped to lane band) -->
        <div id="tb-attack-layer"
             class="pointer-events-none absolute left-0 top-[36.625rem] z-30 h-[18.125rem] w-full overflow-hidden"></div>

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

      </div>
    </div>`;

    setRoomCode(container, roomCode);
    setBoss(container, boss);
    renderPlayers(container, players);
}
