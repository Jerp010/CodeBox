// @ts-check
import { LANGUAGE_EXTENSIONS, formatPlayerName } from "../shared/languages.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const HP_BAR_COUNT = 10;
const DEFAULT_MAX_HEALTH = 20;

// === Animation speed controls (px/sec — lower number = slower, more dramatic) ===
const RAIL_CHAR_STEP_PX = 6.8;
const PLAYER_ATTACK_SPEED_PX_PER_SEC = 445; // white player attack (~1150ms to reach top edge)
const BOSS_ATTACK_SPEED_PX_PER_SEC   = 155; // red boss counterattack (slower for dramatic effect)
const DEFAULT_BOSS_ATTACK_TEXT = 'print("aray mo")';

// Circuit track coordinates in the 360x406 playfield stage (y=0 sits right under the top bar).
// Right track merges into the top-right corner of the Input box (x=345.5, y=348.5).
const PLAYER_PATH_D = "M 345.5 348.5 L 345.5 77 Q 345.5 73 341.5 73 L 186 73 Q 182 73 182 69 L 182 0";
const BOSS_PATH_D   = "M 25.5 87 L 25.5 77 Q 25.5 73 29.5 73 L 178 73 Q 182 73 182 69 L 182 0";

/**
 * Helper to create an SVG element with attributes.
 *
 * @param {string} tag
 * @param {Record<string, string>} attrs
 * @returns {SVGElement}
 */
function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    const keys = Object.keys(attrs);
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        el.setAttribute(key, attrs[key]);
    }
    return el;
}

/**
 * Returns the tangent angle (degrees) of an SVG path at distance `d`.
 *
 * @param {SVGPathElement} pathEl
 * @param {number} d
 * @param {number} totalLength
 * @returns {number}
 */
function getPathAngleDeg(pathEl, d, totalLength) {
    const delta = 1.5;
    const d1 = Math.max(0, d - delta);
    const d2 = Math.min(totalLength, d + delta);
    const p1 = pathEl.getPointAtLength(d1);
    const p2 = pathEl.getPointAtLength(d2);
    return Math.atan2(p2.y - p1.y, p2.x - p1.x) * (180 / Math.PI);
}

/**
 * Mounts the TypeByte Player gameplay screen into `container`.
 *
 * @param {Element} container
 * @param {{
 *   playerName?:    string,
 *   language?:      string | null,
 *   health?:        number,
 *   maxHealth?:     number,
 *   timerSeconds?:  number | null,
 *   hints?:         string[],
 *   challenge?:     string | null,
 *   onSubmit?:      (typed: string) => void,
 *   onInputChange?: (typed: string) => void,
 * }} [options]
 */
export function mountPlayerScreen(container, options = {}) {
    let currentPlayerName = options.playerName || "PLAYER";
    /** @type {string | null} */
    let currentLanguage = options.language || null;
    let maxHealth = typeof options.maxHealth === "number" && options.maxHealth > 0
        ? options.maxHealth
        : DEFAULT_MAX_HEALTH;
    let currentHealth = typeof options.health === "number" ? options.health : maxHealth;
    let isDefeated = currentHealth <= 0;
    let isCooldown = false;
    let isWaitingForNextTurn = false;
    let isGameOver = false;

    /** @type {Array<{ text: string, kind: "history" | "active" | "system" }>} */
    let terminalEntries = [];
    /** @type {string} */
    let activeChallenge = "";

    /** @type {Set<number>} */
    const activeRafIds = new Set();
    /** @type {Set<number>} */
    const activeTimerIds = new Set();
    let destroyed = false;

    container.innerHTML = "";

    const root = document.createElement("div");
    root.id = "typebyte-player-screen";

    // ------------- top bar (reusing waiting screen header design) --------------
    const header = document.createElement("header");
    header.className = "tb-play-header";

    const headerIcon = document.createElement("img");
    headerIcon.id = "tb-play-header-icon";
    headerIcon.className = "tb-play-header-icon";
    headerIcon.alt = "";
    headerIcon.hidden = true;

    const nameEl = document.createElement("p");
    nameEl.id = "tb-play-player-name";
    nameEl.className = "tb-play-player-name";

    header.appendChild(headerIcon);
    header.appendChild(nameEl);
    root.appendChild(header);

    // ------------- playfield stage (360x406 centered below top bar) --------------
    const stageWrap = document.createElement("div");
    stageWrap.className = "tb-play-stage-wrap";

    const stage = document.createElement("main");
    stage.className = "tb-play-stage";

    // 1. SVG circuit tracks + animated character layer
    const tracksSvg = createSvgEl("svg", {
        class: "tb-play-tracks",
        viewBox: "0 0 360 406",
        "aria-hidden": "true",
    });

    const defs = createSvgEl("defs", {});
    const playerMotionPath = /** @type {SVGPathElement} */ (createSvgEl("path", {
        id: "tb-path-player",
        d: PLAYER_PATH_D,
    }));
    const bossMotionPath = /** @type {SVGPathElement} */ (createSvgEl("path", {
        id: "tb-path-boss",
        d: BOSS_PATH_D,
    }));
    defs.appendChild(playerMotionPath);
    defs.appendChild(bossMotionPath);
    tracksSvg.appendChild(defs);

    // Base black static circuit lines (matching Figma Vector 18 + merged into Input top-right)
    const baseTrack = createSvgEl("path", {
        class: "tb-track-base",
        d: "M 182 0 L 182 73 M 25.5 87 L 25.5 73 L 345.5 73 L 345.5 348.5",
    });
    const attackCharsLayer = createSvgEl("g", {
        id: "tb-attack-chars-layer",
    });

    tracksSvg.appendChild(baseTrack);
    tracksSvg.appendChild(attackCharsLayer);
    stage.appendChild(tracksSvg);

    // 1b. Top-left countdown timer
    const timerEl = document.createElement("p");
    timerEl.id = "tb-play-timer";
    timerEl.className = "tb-play-timer";
    timerEl.setAttribute("aria-label", "Time remaining");
    timerEl.hidden = true;
    stage.appendChild(timerEl);

    // 2. Left column: HP label + vertical 10-bar gauge
    const hpSection = document.createElement("section");
    hpSection.id = "tb-play-hp";
    hpSection.className = "tb-play-hp";
    hpSection.setAttribute("aria-label", "Player health");

    const hpLabel = document.createElement("p");
    hpLabel.className = "tb-play-hp-label";
    hpLabel.textContent = "HP";

    const hpShell = document.createElement("div");
    hpShell.id = "tb-play-hp-shell";
    hpShell.className = "tb-play-hp-shell";
    hpShell.setAttribute("role", "progressbar");
    hpShell.setAttribute("aria-valuemin", "0");
    hpShell.setAttribute("aria-valuemax", "100");

    /** @type {HTMLDivElement[]} */
    const hpBars = [];
    for (let i = 0; i < HP_BAR_COUNT; i++) {
        const bar = document.createElement("div");
        bar.className = "tb-play-hp-bar";
        bar.dataset.hpBar = String(i);
        hpBars.push(bar);
        hpShell.appendChild(bar);
    }

    hpSection.appendChild(hpLabel);
    hpSection.appendChild(hpShell);
    stage.appendChild(hpSection);

    // 3. Black terminal hint window (#1c1c1d)
    const terminal = document.createElement("section");
    terminal.id = "tb-play-terminal";
    terminal.className = "tb-play-terminal";
    terminal.setAttribute("aria-label", "Code prompts");
    terminal.setAttribute("aria-live", "polite");

    const terminalLinesEl = document.createElement("div");
    terminalLinesEl.className = "tb-term-lines";
    terminal.appendChild(terminalLinesEl);
    stage.appendChild(terminal);

    // 4. Outlined Input box with notched "Input" label
    const inputForm = document.createElement("form");
    inputForm.id = "tb-play-input-form";
    inputForm.className = "tb-play-input-form";

    const inputLabel = document.createElement("label");
    inputLabel.className = "tb-play-input-label";
    inputLabel.htmlFor = "tb-play-input";
    inputLabel.textContent = "Input";

    const inputEl = document.createElement("input");
    inputEl.id = "tb-play-input";
    inputEl.className = "tb-play-input";
    inputEl.type = "text";
    inputEl.autocomplete = "off";
    inputEl.autocapitalize = "none";
    inputEl.spellcheck = false;
    inputEl.setAttribute("autocorrect", "off");
    inputEl.setAttribute("enterkeyhint", "send");
    inputEl.setAttribute("aria-label", "Type the code hint and press Enter");

    inputForm.appendChild(inputLabel);
    inputForm.appendChild(inputEl);
    stage.appendChild(inputForm);

    // 5. Pre-match 3-2-1 Cooldown Overlay (covers playfield stage)
    const cooldownOverlay = document.createElement("div");
    cooldownOverlay.id = "tb-play-cooldown";
    cooldownOverlay.className = "tb-play-cooldown-overlay";
    cooldownOverlay.hidden = true;

    const cooldownLabel = document.createElement("p");
    cooldownLabel.className = "tb-play-cooldown-label";
    cooldownLabel.textContent = "GET READY";

    const cooldownCount = document.createElement("p");
    cooldownCount.id = "tb-play-cooldown-count";
    cooldownCount.className = "tb-play-cooldown-count";
    cooldownCount.textContent = "3";

    cooldownOverlay.appendChild(cooldownLabel);
    cooldownOverlay.appendChild(cooldownCount);
    stage.appendChild(cooldownOverlay);

    // 6. Mid-turn rejoin waiting banner (shown until the next turn timer starts)
    const waitTurnBanner = document.createElement("div");
    waitTurnBanner.id = "tb-play-wait-turn";
    waitTurnBanner.className = "tb-play-wait-turn";
    waitTurnBanner.hidden = true;
    waitTurnBanner.textContent = "RECONNECTED \u2022 JOINING NEXT TURN...";
    stage.appendChild(waitTurnBanner);

    stageWrap.appendChild(stage);
    root.appendChild(stageWrap);

    // 7. Post-Game Ranked Results Overlay (covers mobile frame cleanly)
    const resultsOverlay = document.createElement("div");
    resultsOverlay.id = "tb-play-results";
    resultsOverlay.className = "tb-play-results-overlay";
    resultsOverlay.hidden = true;
    root.appendChild(resultsOverlay);

    container.appendChild(root);

    // ------------- internal helpers --------------

    /**
     * Schedules a timeout that automatically cleans up on destroy().
     *
     * @param {() => void} fn
     * @param {number} ms
     */
    function scheduleTimeout(fn, ms) {
        const id = window.setTimeout(() => {
            activeTimerIds.delete(id);
            if (!destroyed) {
                fn();
            }
        }, ms);
        activeTimerIds.add(id);
    }

    /**
     * Briefly toggles an animation class, restarting cleanly if already active.
     *
     * @param {HTMLElement} element
     * @param {string} className
     * @param {number} durationMs
     */
    function pulseClass(element, className, durationMs) {
        element.classList.remove(className);
        void element.offsetWidth;
        element.classList.add(className);
        scheduleTimeout(() => {
            element.classList.remove(className);
        }, durationMs);
    }

    /**
     * Keeps the input disabled/enabled state and placeholder synchronized across
     * cooldown, mid-turn rejoin wait, defeat, and game-over states.
     */
    function syncInputLockState() {
        const locked = isDefeated || isCooldown || isWaitingForNextTurn || isGameOver;
        inputEl.disabled = locked;
        inputForm.classList.toggle("is-defeated", locked);

        if (isGameOver) {
            inputEl.placeholder = "";
        } else if (isDefeated) {
            inputEl.placeholder = "DEFEATED";
        } else if (isCooldown) {
            inputEl.placeholder = "GET READY...";
        } else if (isWaitingForNextTurn) {
            inputEl.placeholder = "NEXT TURN...";
        } else {
            inputEl.placeholder = "";
        }
    }

    /**
     * Updates the top bar language icon and formatted player name.
     *
     * @param {string} playerName
     * @param {string | null | undefined} language
     */
    function setPlayer(playerName, language) {
        currentPlayerName = playerName || "PLAYER";
        currentLanguage = typeof language === "string" && language.trim() ? language.trim().toLowerCase() : null;

        const langData = currentLanguage ? LANGUAGE_EXTENSIONS[currentLanguage] : null;
        if (langData) {
            headerIcon.src = langData.url;
            headerIcon.alt = currentLanguage || "";
            headerIcon.hidden = false;
        } else {
            headerIcon.removeAttribute("src");
            headerIcon.alt = "";
            headerIcon.hidden = true;
        }

        nameEl.textContent = formatPlayerName(currentPlayerName, currentLanguage);
    }

    /**
     * Updates the 10-bar vertical HP gauge smoothly (bottom-to-top).
     *
     * @param {number} health
     * @param {number} [nextMaxHealth]
     */
    function setHealth(health, nextMaxHealth) {
        if (typeof nextMaxHealth === "number" && Number.isFinite(nextMaxHealth) && nextMaxHealth > 0) {
            maxHealth = nextMaxHealth;
        }

        const safeHealth = Number.isFinite(health) ? Math.max(0, Math.min(maxHealth, health)) : 0;
        currentHealth = safeHealth;

        const hpPercent = Math.max(0, Math.min(100, (currentHealth / maxHealth) * 100));
        for (let i = 0; i < hpBars.length; i++) {
            const barFill = Math.max(0, Math.min(1, (hpPercent - i * 10) / 10));
            hpBars[i].style.opacity = String(barFill);
        }

        hpShell.setAttribute("aria-valuenow", String(Math.round(hpPercent)));

        if (currentHealth <= 0 && !isDefeated) {
            setDefeated(true);
        } else if (currentHealth > 0 && isDefeated) {
            setDefeated(false);
        }
    }

    /**
     * Renders all terminal hint lines without live typo highlighting.
     */
    function renderTerminal() {
        terminalLinesEl.innerHTML = "";

        for (let i = 0; i < terminalEntries.length; i++) {
            const entry = terminalEntries[i];
            const lineEl = document.createElement("p");

            if (entry.kind === "history") {
                lineEl.className = "tb-term-line tb-term-line--history";
            } else if (entry.kind === "system") {
                lineEl.className = "tb-term-line tb-term-line--system";
            } else {
                lineEl.className = "tb-term-line tb-term-line--active";
            }

            const prefix = document.createElement("span");
            prefix.className = "tb-term-prefix";
            prefix.textContent = "> ";
            lineEl.appendChild(prefix);
            lineEl.appendChild(document.createTextNode(entry.text));

            terminalLinesEl.appendChild(lineEl);
        }

        terminal.scrollTop = terminal.scrollHeight;
    }

    /**
     * Replaces all terminal hint lines; the last line becomes the active prompt.
     *
     * @param {string[]} lines
     */
    function setHints(lines) {
        terminalEntries = [];
        activeChallenge = "";

        if (Array.isArray(lines)) {
            for (let i = 0; i < lines.length; i++) {
                const text = String(lines[i]);
                const isLast = i === lines.length - 1;
                terminalEntries.push({
                    text,
                    kind: isLast ? "active" : "history",
                });
                if (isLast) {
                    activeChallenge = text;
                }
            }
        }

        renderTerminal();
    }

    /**
     * Archives the previous active hint as history and appends a new active challenge.
     *
     * @param {string} syntax
     */
    function setChallenge(syntax) {
        const text = typeof syntax === "string" ? syntax : "";

        for (let i = 0; i < terminalEntries.length; i++) {
            if (terminalEntries[i].kind === "active") {
                terminalEntries[i].kind = "history";
            }
        }

        activeChallenge = text;
        if (text.length > 0) {
            terminalEntries.push({ text, kind: "active" });
        }

        // Keep terminal history bounded so long sessions stay fast.
        if (terminalEntries.length > 24) {
            terminalEntries = terminalEntries.slice(terminalEntries.length - 24);
        }

        renderTerminal();
    }

    /**
     * Toggles the defeated state (locks input and marks HP depleted).
     *
     * @param {boolean} defeated
     */
    function setDefeated(defeated) {
        isDefeated = Boolean(defeated);
        hpSection.classList.toggle("is-defeated", isDefeated);
        syncInputLockState();

        if (isDefeated) {
            const last = terminalEntries[terminalEntries.length - 1];
            if (!last || last.kind !== "system") {
                terminalEntries.push({ text: "[DEFEATED] waiting for team...", kind: "system" });
                renderTerminal();
            }
        } else {
            /** @type {Array<{ text: string, kind: "history" | "active" | "system" }>} */
            const cleaned = [];
            for (let i = 0; i < terminalEntries.length; i++) {
                if (terminalEntries[i].kind !== "system") {
                    cleaned.push(terminalEntries[i]);
                }
            }
            terminalEntries = cleaned;
            renderTerminal();
        }
    }

    /**
     * Updates the top-left countdown timer display (turns red at <= 3s).
     *
     * @param {number | null | undefined} seconds
     */
    function setTimer(seconds) {
        if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
            timerEl.hidden = true;
            timerEl.textContent = "";
            timerEl.classList.remove("is-low");
            return;
        }

        const clamped = Math.max(0, Math.ceil(seconds));
        timerEl.hidden = false;
        timerEl.textContent = String(clamped);
        timerEl.classList.toggle("is-low", clamped <= 3);
    }

    /**
     * Shows or hides the pre-match 3-2-1 cooldown overlay and locks input while active.
     * Auto-focuses input when the cooldown finishes (seconds <= 0).
     *
     * @param {number | null | undefined} seconds
     */
    function setCooldown(seconds) {
        if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) {
            isCooldown = true;
            cooldownCount.textContent = String(Math.ceil(seconds));
            cooldownOverlay.hidden = false;
            syncInputLockState();
            return;
        }

        const wasCooldown = isCooldown;
        isCooldown = false;
        cooldownOverlay.hidden = true;
        syncInputLockState();

        if (wasCooldown && !isDefeated && !isWaitingForNextTurn && !isGameOver) {
            inputEl.focus();
        }
    }

    /**
     * Locks input and shows a banner when a player reconnects mid-turn
     * until the next turn timer begins.
     *
     * @param {boolean} waiting
     */
    function setWaitingForNextTurn(waiting) {
        isWaitingForNextTurn = Boolean(waiting);
        waitTurnBanner.hidden = !isWaitingForNextTurn;
        syncInputLockState();

        if (!isWaitingForNextTurn && !isCooldown && !isDefeated && !isGameOver) {
            inputEl.focus();
        }
    }

    /**
     * Displays the post-game Results card showing personal stats and team standings.
     *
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
     * }>} results
     * @param {string | null | undefined} ownPlayerId
     */
    function showResults(outcome, results, ownPlayerId) {
        isGameOver = true;
        isCooldown = false;
        isWaitingForNextTurn = false;
        cooldownOverlay.hidden = true;
        waitTurnBanner.hidden = true;
        syncInputLockState();

        const isWin = Boolean(outcome && outcome.status === "WIN");
        const list = Array.isArray(results) ? results : [];
        let ownEntry = null;
        for (let i = 0; i < list.length; i++) {
            if (ownPlayerId && list[i].playerId === ownPlayerId) {
                ownEntry = list[i];
                break;
            }
        }

        resultsOverlay.innerHTML = "";

        const card = document.createElement("div");
        card.className = "tb-play-results-card";

        const title = document.createElement("h2");
        title.className = `tb-play-results-title ${isWin ? "is-win" : "is-loss"}`;
        title.textContent = isWin ? "VICTORY" : "DEFEAT";
        card.appendChild(title);

        if (ownEntry) {
            const summary = document.createElement("div");
            summary.className = "tb-play-results-own";
            summary.innerHTML = `
              <div class="tb-play-stat">
                <span class="tb-play-stat-label">RANK</span>
                <span class="tb-play-stat-value">#${ownEntry.rank}</span>
              </div>
              <div class="tb-play-stat">
                <span class="tb-play-stat-label">SCORE</span>
                <span class="tb-play-stat-value">${ownEntry.score}</span>
              </div>
              <div class="tb-play-stat">
                <span class="tb-play-stat-label">HITS</span>
                <span class="tb-play-stat-value">${ownEntry.correctCount}</span>
              </div>
              <div class="tb-play-stat">
                <span class="tb-play-stat-label">ACC</span>
                <span class="tb-play-stat-value">${ownEntry.accuracy}%</span>
              </div>`;
            card.appendChild(summary);
        }

        const table = document.createElement("div");
        table.className = "tb-play-results-list";

        for (let i = 0; i < list.length; i++) {
            const entry = list[i];
            const isSelf = Boolean(ownPlayerId && entry.playerId === ownPlayerId);
            const row = document.createElement("div");
            row.className = `tb-play-results-row ${isSelf ? "is-self" : ""}`;

            const left = document.createElement("div");
            left.className = "tb-play-results-row-left";

            const rankEl = document.createElement("span");
            rankEl.className = "tb-play-results-rank";
            rankEl.textContent = `#${entry.rank}`;
            left.appendChild(rankEl);

            const lang = typeof entry.language === "string" ? entry.language.toLowerCase() : "";
            const langData = LANGUAGE_EXTENSIONS[lang];
            if (langData) {
                const icon = document.createElement("img");
                icon.src = langData.url;
                icon.alt = lang;
                icon.className = "tb-play-results-icon";
                left.appendChild(icon);
            }

            const pName = document.createElement("span");
            pName.className = "tb-play-results-name";
            pName.textContent = entry.playerName;
            left.appendChild(pName);

            const scoreEl = document.createElement("span");
            scoreEl.className = "tb-play-results-score";
            scoreEl.textContent = `${entry.score} pts`;

            row.appendChild(left);
            row.appendChild(scoreEl);
            table.appendChild(row);
        }

        card.appendChild(table);

        const footer = document.createElement("p");
        footer.className = "tb-play-results-footer";
        footer.textContent = "Waiting for host to play again or exit...";
        card.appendChild(footer);

        resultsOverlay.appendChild(card);
        resultsOverlay.hidden = false;
    }

    /**
     * Locks input and appends a terminal status message (e.g. win / loss).
     *
     * @param {string} message
     * @param {boolean} [lockInput]
     */
    function showSystemMessage(message, lockInput = false) {
        if (lockInput) {
            isGameOver = true;
            syncInputLockState();
        }
        terminalEntries.push({ text: message, kind: "system" });
        renderTerminal();
    }

    /**
     * Animates text letter-by-letter along either the player (right -> top)
     * or boss (top -> left -> HP) SVG track.
     *
     * @param {string} text
     * @param {"player" | "boss"} direction
     * @param {() => void} [onArrive]
     */
    function animateRailText(text, direction, onArrive) {
        const cleanText = text.trim();
        if (!cleanText || destroyed) {
            return;
        }

        const isPlayer = direction === "player";
        const pathEl = isPlayer ? playerMotionPath : bossMotionPath;
        const pathLength = pathEl.getTotalLength();
        const chars = Array.from(cleanText);
        const charCount = chars.length;
        const textSpanPx = Math.max(RAIL_CHAR_STEP_PX, (charCount - 1) * RAIL_CHAR_STEP_PX);
        const totalTravelPx = pathLength + textSpanPx + RAIL_CHAR_STEP_PX;
        const speed = isPlayer ? PLAYER_ATTACK_SPEED_PX_PER_SEC : BOSS_ATTACK_SPEED_PX_PER_SEC;
        const durationMs = Math.max(700, (totalTravelPx / speed) * 1000);

        const group = createSvgEl("g", {});
        /** @type {SVGTextElement[]} */
        const charNodes = [];
        const charClass = isPlayer
            ? "tb-rail-char tb-rail-char--player"
            : "tb-rail-char tb-rail-char--boss";

        for (let i = 0; i < charCount; i++) {
            const node = /** @type {SVGTextElement} */ (createSvgEl("text", {
                class: charClass,
                opacity: "0",
            }));
            node.textContent = chars[i];
            group.appendChild(node);
            charNodes.push(node);
        }

        attackCharsLayer.appendChild(group);

        const startTime = performance.now();
        let arrivedFired = false;
        let currentRafId = 0;

        /** @param {number} now */
        function step(now) {
            activeRafIds.delete(currentRafId);
            if (destroyed) {
                group.remove();
                return;
            }

            const elapsed = now - startTime;
            const t = Math.min(1, elapsed / durationMs);
            const traveled = t * totalTravelPx;

            if (isPlayer) {
                const headDist = traveled;
                for (let i = 0; i < charCount; i++) {
                    const d = headDist - (charCount - 1 - i) * RAIL_CHAR_STEP_PX;
                    const node = charNodes[i];
                    if (d < 0 || d > pathLength) {
                        node.setAttribute("opacity", "0");
                    } else {
                        const pt = pathEl.getPointAtLength(d);
                        const angle = getPathAngleDeg(pathEl, d, pathLength);
                        node.setAttribute("transform", `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) rotate(${angle.toFixed(1)})`);
                        node.setAttribute("opacity", "1");
                    }
                }

                if (!arrivedFired && headDist >= pathLength) {
                    arrivedFired = true;
                    if (typeof onArrive === "function") {
                        onArrive();
                    }
                }
            } else {
                const headDist = pathLength - traveled;
                for (let i = 0; i < charCount; i++) {
                    const d = headDist + i * RAIL_CHAR_STEP_PX;
                    const node = charNodes[i];
                    if (d < 0 || d > pathLength) {
                        node.setAttribute("opacity", "0");
                    } else {
                        const pt = pathEl.getPointAtLength(d);
                        const angle = getPathAngleDeg(pathEl, d, pathLength);
                        node.setAttribute("transform", `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) rotate(${angle.toFixed(1)})`);
                        node.setAttribute("opacity", "1");
                    }
                }
            }

            if (t < 1) {
                currentRafId = window.requestAnimationFrame(step);
                activeRafIds.add(currentRafId);
            } else {
                group.remove();
                // For boss counterattacks, trigger impact only after the last letter disappears into HP.
                if (!isPlayer && !arrivedFired) {
                    arrivedFired = true;
                    if (typeof onArrive === "function") {
                        onArrive();
                    }
                }
            }
        }

        currentRafId = window.requestAnimationFrame(step);
        activeRafIds.add(currentRafId);
    }

    /**
     * Fires a white player attack letter-by-letter from Input up the right rail to top.
     *
     * @param {string} codeSyntax
     * @param {() => void} [onArrive]
     */
    function triggerPlayerAttack(codeSyntax, onArrive) {
        const text = typeof codeSyntax === "string" && codeSyntax.trim().length > 0
            ? codeSyntax.trim()
            : (activeChallenge || "attack()");
        animateRailText(text, "player", onArrive);
    }

    /**
     * Fires a red boss counterattack letter-by-letter from top left into HP.
     * On impact, shakes HP and optionally updates health.
     *
     * @param {string} [attackText]
     * @param {{ health?: number, maxHealth?: number, onArrive?: () => void }} [attackOptions]
     */
    function triggerBossAttack(attackText, attackOptions = {}) {
        const text = typeof attackText === "string" && attackText.trim().length > 0
            ? attackText.trim()
            : DEFAULT_BOSS_ATTACK_TEXT;

        animateRailText(text, "boss", () => {
            pulseClass(hpSection, "is-hit", 360);
            if (typeof attackOptions.health === "number") {
                setHealth(attackOptions.health, attackOptions.maxHealth);
            }
            if (typeof attackOptions.onArrive === "function") {
                attackOptions.onArrive();
            }
        });
    }

    // ------------- input events --------------

    inputEl.addEventListener("input", () => {
        if (typeof options.onInputChange === "function") {
            options.onInputChange(inputEl.value);
        }
    });

    inputForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (isDefeated || isCooldown || isWaitingForNextTurn || isGameOver) {
            return;
        }

        const typed = inputEl.value;
        if (typed.trim().length === 0) {
            return;
        }

        inputEl.value = "";
        inputEl.focus();

        if (typeof options.onSubmit === "function") {
            options.onSubmit(typed);
        }
    });

    // ------------- initial render --------------

    setPlayer(currentPlayerName, currentLanguage);
    setHealth(currentHealth, maxHealth);
    setTimer(options.timerSeconds);

    if (Array.isArray(options.hints) && options.hints.length > 0) {
        setHints(options.hints);
    } else if (typeof options.challenge === "string" && options.challenge.length > 0) {
        setChallenge(options.challenge);
    }

    return {
        setPlayer,
        setHealth,
        setTimer,
        setCooldown,
        setWaitingForNextTurn,
        setChallenge,
        setHints,
        showResults,
        showSystemMessage,
        triggerPlayerAttack,
        triggerBossAttack,
        setDefeated,
        focusInput() {
            if (!isDefeated && !isCooldown && !isWaitingForNextTurn && !isGameOver) {
                inputEl.focus();
            }
        },
        destroy() {
            destroyed = true;
            for (const rafId of activeRafIds) {
                window.cancelAnimationFrame(rafId);
            }
            activeRafIds.clear();

            for (const timerId of activeTimerIds) {
                window.clearTimeout(timerId);
            }
            activeTimerIds.clear();

            container.innerHTML = "";
        },
    };
}
