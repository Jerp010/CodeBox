import "./style.css";
import {
    mountHostScreen,
    setBoss,
    setBossHealth,
    setTimer,
    setCooldown,
    showPhaseBanner,
    setRoomCode,
    renderPlayers,
    setPlayerDisconnected,
    showResults,
    hideResults,
    setExitModalOpen,
    triggerPlayerAttack,
    triggerBossAttack,
} from "../../games/typebyte/host/host-screen.js";

const BOSS_CATALOG = {
    "syntax-slime":   { id: "syntax-slime",   name: "Syntax Slime",   specialty: "Loops & Iteration"   },
    "bug-beast":      { id: "bug-beast",      name: "Bug Beast",      specialty: "Functions & Lambdas" },
    "runtime-reaper": { id: "runtime-reaper", name: "Runtime Reaper", specialty: "Data & Runtime Ops"  },
};

const SAMPLE_PLAYERS = [
    { playerId: "p1", playerName: "AlexandriaTheGreat", language: "python",     health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p2", playerName: "lars",               language: "javascript", health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p3", playerName: "anson",              language: "java",       health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p4", playerName: "jeff",               language: "cpp",        health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p5", playerName: "ansel",              language: "python",     health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p6", playerName: "marqz",              language: "javascript", health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p7", playerName: "claire",             language: "java",       health: 20, maxHealth: 20, defeated: false, disconnected: false },
    { playerId: "p8", playerName: "kai",                language: "cpp",        health: 20, maxHealth: 20, defeated: false, disconnected: false },
];

const SAMPLE_SYNTAX = [
    "for x in range(10):",
    "[...Array(10)].forEach((e, i) => {});",
    'System.out.println("Hello, World!");',
    'std::cout << "Hello, world!";',
    'print("Hello World!")',
    'console.log("Hello, world!");',
    "for(int i = 0; i < 10; i++)",
    "for(size_t i = 0; i < 10; i++)",
];

const SAMPLE_RESULTS = [
    { rank: 1, playerId: "p2", playerName: "lars",               language: "javascript", score: 1120, correctCount: 7, accuracy: 100, health: 20, maxHealth: 20 },
    { rank: 2, playerId: "p1", playerName: "AlexandriaTheGreat", language: "python",     score: 945,  correctCount: 6, accuracy: 86,  health: 16, maxHealth: 20 },
    { rank: 3, playerId: "p3", playerName: "anson",              language: "java",       score: 710,  correctCount: 5, accuracy: 71,  health: 12, maxHealth: 20 },
    { rank: 4, playerId: "p4", playerName: "jeff",               language: "cpp",        score: 380,  correctCount: 3, accuracy: 50,  health: 0,  maxHealth: 20 },
];

const app = document.querySelector("#app");

let currentPlayerCount = 8;
let currentHp = 100;
let currentBossId = "bug-beast";
let useRealAssets = true;
let currentRoomCode = "CS2ASX";

function getActivePlayers() {
    const active = [];
    for (let i = 0; i < currentPlayerCount; i++) {
        active.push(SAMPLE_PLAYERS[i]);
    }
    return active;
}

function buildBossConfig() {
    const meta = BOSS_CATALOG[currentBossId] || BOSS_CATALOG["bug-beast"];
    if (useRealAssets) {
        return {
            id: meta.id,
            name: meta.name,
            specialty: meta.specialty,
            phase: 1,
            difficulty: "EASY",
            health: currentHp,
            maxHealth: 100,
        };
    }
    return {
        id: meta.id,
        name: meta.name,
        specialty: meta.specialty,
        phase: 1,
        difficulty: "EASY",
        imageUrl: null,
        bgUrl: null,
        health: currentHp,
        maxHealth: 100,
    };
}

mountHostScreen(app, {
    roomCode: currentRoomCode,
    boss: buildBossConfig(),
    players: getActivePlayers(),
});
setTimer(app, 10, { phase: 1, difficulty: "EASY" });

// Collapsible floating test toolbar (docked top-center below timer pill).
const panelWrapper = document.createElement("div");
panelWrapper.style.cssText =
    "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9999;font-family:monospace;font-size:12px;color:#fff;display:flex;flex-direction:column;align-items:center;";

const toggleBtn = document.createElement("button");
toggleBtn.type = "button";
toggleBtn.textContent = "Test Controls";
toggleBtn.style.cssText =
    "padding:6px 10px;border:1px solid rgba(255,255,255,0.35);border-radius:6px;background:rgba(20,20,20,0.9);color:#fff;cursor:pointer;";

const drawer = document.createElement("div");
drawer.hidden = true;
drawer.style.cssText =
    "margin-top:6px;width:340px;padding:12px;border:1px solid rgba(255,255,255,0.25);border-radius:8px;background:rgba(18,18,18,0.94);display:flex;flex-direction:column;gap:8px;";

drawer.innerHTML = `
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <strong>Host Screen Controls</strong>
    <span id="test-hp-label">HP: 100%</span>
  </div>
  <input id="test-hp-slider" type="range" min="0" max="100" value="100" />
  <div style="display:flex;gap:4px;flex-wrap:wrap;">
    <button data-hp="100" type="button">100%</button>
    <button data-hp="75" type="button">75%</button>
    <button data-hp="50" type="button">50%</button>
    <button data-hp="25" type="button">25%</button>
    <button data-hp="0" type="button">0%</button>
  </div>

  <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
    Boss:
    <select id="test-boss-select" style="flex:1;background:#222;color:#fff;border:1px solid #555;padding:2px 4px;">
      <option value="syntax-slime">Syntax Slime (Loops)</option>
      <option value="bug-beast" selected>Bug Beast (Functions)</option>
      <option value="runtime-reaper">Runtime Reaper (Data/IO)</option>
    </select>
  </label>

  <div style="display:flex;gap:6px;">
    <button id="test-real-assets-btn" type="button" style="flex:1;">Real .gif + BG</button>
    <button id="test-placeholder-btn" type="button" style="flex:1;">Placeholder</button>
  </div>

  <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
    Room Code:
    <input id="test-room-code" type="text" value="CS2ASX" maxlength="6"
           style="width:110px;background:#222;color:#fff;border:1px solid #555;padding:2px 6px;text-transform:uppercase;" />
  </label>

  <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
    Players (<span id="test-players-label">8</span>):
    <input id="test-players-slider" type="range" min="1" max="8" value="8" style="flex:1;" />
  </label>

  <div style="display:flex;gap:6px;">
    <button id="test-player-attack" type="button" style="flex:1;">Player &rarr; Boss</button>
    <button id="test-boss-attack" type="button" style="flex:1;">Boss &rarr; Player</button>
  </div>

  <div style="display:flex;gap:6px;">
    <button id="test-volley" type="button" style="flex:1;">All Volley</button>
    <button id="test-toggle-defeated" type="button" style="flex:1;">P1 Defeated</button>
    <button id="test-toggle-offline" type="button" style="flex:1;">P1 Offline</button>
  </div>

  <div style="display:flex;gap:6px;">
    <button id="test-cooldown-btn" type="button" style="flex:1;">3-2-1 Cooldown</button>
    <button id="test-low-timer-btn" type="button" style="flex:1;">Timer 3s</button>
    <button id="test-phase-btn" type="button" style="flex:1;">Phase 3</button>
  </div>

  <div style="display:flex;gap:6px;">
    <button id="test-win-results" type="button" style="flex:1;">Win Results</button>
    <button id="test-loss-results" type="button" style="flex:1;">Loss Results</button>
    <button id="test-exit-modal" type="button" style="flex:1;">Esc Modal</button>
  </div>
`;

const buttons = drawer.querySelectorAll("button");
for (let i = 0; i < buttons.length; i++) {
    buttons[i].style.cssText +=
        ";padding:4px 8px;border:1px solid #555;border-radius:4px;background:#2a2a2a;color:#fff;cursor:pointer;";
}

panelWrapper.appendChild(toggleBtn);
panelWrapper.appendChild(drawer);
document.body.appendChild(panelWrapper);

toggleBtn.addEventListener("click", () => {
    drawer.hidden = !drawer.hidden;
});

const hpSlider = drawer.querySelector("#test-hp-slider");
const hpLabel = drawer.querySelector("#test-hp-label");

function updateHp(value) {
    currentHp = Number(value);
    hpSlider.value = String(currentHp);
    hpLabel.textContent = `HP: ${currentHp}%`;
    setBossHealth(app, currentHp, 100);
}

hpSlider.addEventListener("input", () => updateHp(hpSlider.value));

const presetButtons = drawer.querySelectorAll("[data-hp]");
for (let i = 0; i < presetButtons.length; i++) {
    presetButtons[i].addEventListener("click", () => {
        updateHp(presetButtons[i].getAttribute("data-hp"));
    });
}

drawer.querySelector("#test-boss-select").addEventListener("change", (event) => {
    currentBossId = event.target.value;
    setBoss(app, buildBossConfig());
});

drawer.querySelector("#test-real-assets-btn").addEventListener("click", () => {
    useRealAssets = true;
    setBoss(app, buildBossConfig());
});

drawer.querySelector("#test-placeholder-btn").addEventListener("click", () => {
    useRealAssets = false;
    setBoss(app, buildBossConfig());
});

drawer.querySelector("#test-room-code").addEventListener("input", (event) => {
    currentRoomCode = event.target.value;
    setRoomCode(app, currentRoomCode);
});

const playersSlider = drawer.querySelector("#test-players-slider");
const playersLabel = drawer.querySelector("#test-players-label");
playersSlider.addEventListener("input", () => {
    currentPlayerCount = Number(playersSlider.value);
    playersLabel.textContent = String(currentPlayerCount);
    renderPlayers(app, getActivePlayers());
});

let attackCursor = 0;

drawer.querySelector("#test-player-attack").addEventListener("click", () => {
    const active = getActivePlayers();
    const idx = attackCursor % active.length;
    attackCursor += 1;
    triggerPlayerAttack(app, active[idx].playerId, SAMPLE_SYNTAX[idx % SAMPLE_SYNTAX.length]);
});

drawer.querySelector("#test-boss-attack").addEventListener("click", () => {
    const active = getActivePlayers();
    const idx = attackCursor % active.length;
    attackCursor += 1;
    triggerBossAttack(app, active[idx].playerId, "SYNTAX_ERROR!");
});

drawer.querySelector("#test-volley").addEventListener("click", () => {
    const active = getActivePlayers();
    for (let i = 0; i < active.length; i++) {
        window.setTimeout(() => {
            triggerPlayerAttack(app, active[i].playerId, SAMPLE_SYNTAX[i % SAMPLE_SYNTAX.length]);
        }, i * 110);
    }
});

drawer.querySelector("#test-toggle-defeated").addEventListener("click", () => {
    SAMPLE_PLAYERS[0].defeated = !SAMPLE_PLAYERS[0].defeated;
    SAMPLE_PLAYERS[0].health = SAMPLE_PLAYERS[0].defeated ? 0 : 20;
    renderPlayers(app, getActivePlayers());
});

drawer.querySelector("#test-toggle-offline").addEventListener("click", () => {
    SAMPLE_PLAYERS[0].disconnected = !SAMPLE_PLAYERS[0].disconnected;
    setPlayerDisconnected(app, SAMPLE_PLAYERS[0].playerId, SAMPLE_PLAYERS[0].disconnected);
});

drawer.querySelector("#test-cooldown-btn").addEventListener("click", () => {
    const meta = BOSS_CATALOG[currentBossId];
    let remaining = 3;
    setCooldown(app, remaining, meta);
    const id = window.setInterval(() => {
        remaining -= 1;
        setCooldown(app, remaining, meta);
        if (remaining <= 0) {
            window.clearInterval(id);
        }
    }, 800);
});

drawer.querySelector("#test-low-timer-btn").addEventListener("click", () => {
    setTimer(app, 3, { phase: 3, difficulty: "MEDIUM" });
});

drawer.querySelector("#test-phase-btn").addEventListener("click", () => {
    showPhaseBanner(app, { phase: 3, difficulty: "MEDIUM", damage: 5, attackIntervalSeconds: 15 });
});

drawer.querySelector("#test-win-results").addEventListener("click", () => {
    showResults(app, { status: "WIN", reason: "BOSS_DEFEATED" }, SAMPLE_RESULTS, {
        onPlayAgain: () => hideResults(app),
        onMainMenu: () => hideResults(app),
    });
});

drawer.querySelector("#test-loss-results").addEventListener("click", () => {
    showResults(app, { status: "LOSS", reason: "ALL_PLAYERS_DEFEATED" }, SAMPLE_RESULTS, {
        onPlayAgain: () => hideResults(app),
        onMainMenu: () => hideResults(app),
    });
});

drawer.querySelector("#test-exit-modal").addEventListener("click", () => {
    setExitModalOpen(true, {
        onResume: () => console.log("[test] Resumed session"),
        onExit: () => console.log("[test] Confirmed exit to main menu"),
    });
});

// Expose helpers on window for quick console / visual testing.
window.typebyteHostTest = {
    updateHp,
    setBoss: (boss) => setBoss(app, boss),
    setTimer: (s, boss) => setTimer(app, s, boss),
    setCooldown: (s, boss) => setCooldown(app, s, boss),
    showPhaseBanner: (boss) => showPhaseBanner(app, boss),
    showResults: (outcome, results) => showResults(app, outcome, results, {
        onPlayAgain: () => hideResults(app),
        onMainMenu: () => hideResults(app),
    }),
    hideResults: () => hideResults(app),
    setRoomCode: (code) => setRoomCode(app, code),
    setPlayerCount: (n) => {
        currentPlayerCount = Math.max(1, Math.min(8, Number(n)));
        playersSlider.value = String(currentPlayerCount);
        playersLabel.textContent = String(currentPlayerCount);
        renderPlayers(app, getActivePlayers());
    },
    triggerPlayerAttack: (id, syntax) => triggerPlayerAttack(app, id, syntax),
    triggerBossAttack: (id, text) => triggerBossAttack(app, id, text),
};
