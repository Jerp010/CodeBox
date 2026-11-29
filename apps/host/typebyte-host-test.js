import "./style.css";
import {
    mountHostScreen,
    setBoss,
    setBossHealth,
    setRoomCode,
    renderPlayers,
    triggerPlayerAttack,
    triggerBossAttack,
} from "../../games/typebyte/host/host-screen.js";

// Tiny valid 2-frame looping animated GIF (16x16 pulsing pixel block) so .gif playback
// can be tested immediately offline without needing external files.
const SAMPLE_GIF_DATA_URL =
    "data:image/gif;base64,R0lGODlhEAAQAPIAADAwMF0s8v8AAP///wAAAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJMgAEACwAAAAAEAAQAAADQki63P4wSEGFVTjrzbv/YCiOZGmeaKqubOu+cCzPdG3feK7vfO//wKBwSCwaj8ikcslsOp/QqHRKrVqv2Kx2yx0JADs=";

const SAMPLE_PLAYERS = [
    { playerId: "p1", playerName: "nathan", language: "python",     health: 3, defeated: false },
    { playerId: "p2", playerName: "lars",   language: "javascript", health: 3, defeated: false },
    { playerId: "p3", playerName: "anson",  language: "java",       health: 3, defeated: false },
    { playerId: "p4", playerName: "jeff",   language: "cpp",        health: 3, defeated: false },
    { playerId: "p5", playerName: "ansel",  language: "python",     health: 3, defeated: false },
    { playerId: "p6", playerName: "marqz",  language: "javascript", health: 3, defeated: false },
    { playerId: "p7", playerName: "claire", language: "java",       health: 3, defeated: false },
    { playerId: "p8", playerName: "kai",    language: "cpp",        health: 3, defeated: false },
];

const SAMPLE_SYNTAX = [
    "for x in range(10):",
    "[...Array(10)].forEach((e, i) => {});",
    "System.out.println(\"Hello, World!\");",
    "std::cout << \"Hello, world!\";",
    "print(\"Hello World!\")",
    "console.log(\"Hello, world!\");",
    "for(int i = 0; i < 10; i++)",
    "for(size_t i = 0; i < 10; i++)",
];

const app = document.querySelector("#app");

let currentPlayerCount = 8;
let currentHp = 100;
let currentBossName = "BUG BEAST";
let currentImageUrl = null;
let currentRoomCode = "CS2ASX";

function getActivePlayers() {
    const active = [];
    for (let i = 0; i < currentPlayerCount; i++) {
        active.push(SAMPLE_PLAYERS[i]);
    }
    return active;
}

mountHostScreen(app, {
    roomCode: currentRoomCode,
    boss: {
        name: currentBossName,
        imageUrl: currentImageUrl,
        health: currentHp,
        maxHealth: 100,
    },
    players: getActivePlayers(),
});

// Collapsible floating test toolbar (docked top-center so it never overlaps player slots).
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
    "margin-top:6px;width:320px;padding:12px;border:1px solid rgba(255,255,255,0.25);border-radius:8px;background:rgba(18,18,18,0.94);display:flex;flex-direction:column;gap:8px;";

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
      <option value="SYNTAX SLIME">Syntax Slime (Easy)</option>
      <option value="BUG BEAST" selected>Bug Beast (Medium)</option>
      <option value="RUNTIME REAPER">Runtime Reaper (Hard)</option>
    </select>
  </label>

  <div style="display:flex;gap:6px;">
    <button id="test-gif-toggle" type="button" style="flex:1;">Use Sample .gif</button>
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
    <button id="test-player-attack" type="button" style="flex:1;">Player → Boss</button>
    <button id="test-boss-attack" type="button" style="flex:1;">Boss → Player</button>
  </div>

  <div style="display:flex;gap:6px;">
    <button id="test-volley" type="button" style="flex:1;">All Players Volley</button>
    <button id="test-toggle-defeated" type="button" style="flex:1;">Toggle P1 Defeated</button>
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
    currentBossName = event.target.value;
    setBoss(app, { name: currentBossName, imageUrl: currentImageUrl });
});

drawer.querySelector("#test-gif-toggle").addEventListener("click", () => {
    currentImageUrl = SAMPLE_GIF_DATA_URL;
    setBoss(app, { name: currentBossName, imageUrl: currentImageUrl });
});

drawer.querySelector("#test-placeholder-btn").addEventListener("click", () => {
    currentImageUrl = null;
    setBoss(app, { name: currentBossName, imageUrl: null });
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
    SAMPLE_PLAYERS[0].health = SAMPLE_PLAYERS[0].defeated ? 0 : 3;
    renderPlayers(app, getActivePlayers());
});

// Expose helpers on window for quick console / visual testing.
window.typebyteHostTest = {
    updateHp,
    setBoss: (boss) => setBoss(app, boss),
    setRoomCode: (code) => setRoomCode(app, code),
    setPlayerCount: (n) => {
        currentPlayerCount = Math.max(1, Math.min(8, Number(n)));
        playersSlider.value = String(currentPlayerCount);
        playersLabel.textContent = String(currentPlayerCount);
        renderPlayers(app, getActivePlayers());
    },
    triggerPlayerAttack: (id, syntax) => triggerPlayerAttack(app, id, syntax),
    triggerBossAttack: (id, text) => triggerBossAttack(app, id, text),
    useSampleGif: () => {
        currentImageUrl = SAMPLE_GIF_DATA_URL;
        setBoss(app, { name: currentBossName, imageUrl: currentImageUrl });
    },
    usePlaceholder: () => {
        currentImageUrl = null;
        setBoss(app, { name: currentBossName, imageUrl: null });
    },
};
