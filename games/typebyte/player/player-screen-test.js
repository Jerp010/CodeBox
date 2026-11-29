import { mountPlayerScreen } from "./player-screen.js";

const SAMPLE_PROMPTS = [
    'print("Hello World")',
    'print(f"Hello, my name is {name}")',
    "for i in range(5): print(i)",
    'console.log("Hello, World!");',
    'System.out.println("Hello, World!");',
];

const LANGUAGES = ["java", "python", "javascript", "cpp"];

const SAMPLE_RESULTS = [
    { rank: 1, playerId: "self", playerName: "JEFF", language: "java",       score: 890, correctCount: 6, accuracy: 86, health: 17, maxHealth: 20 },
    { rank: 2, playerId: "p2",   playerName: "LARS", language: "python",     score: 740, correctCount: 5, accuracy: 83, health: 14, maxHealth: 20 },
    { rank: 3, playerId: "p3",   playerName: "KAI",  language: "javascript", score: 420, correctCount: 3, accuracy: 60, health: 8,  maxHealth: 20 },
];

const params = new URLSearchParams(window.location.search);
const playerName = params.get("name") || "JEFF";
const initialLang = params.get("lang") || "java";
const isCleanPreview = params.get("clean") === "1";

const maxHealth = Number(params.get("maxHp")) || 20;
const initialHealthParam = params.get("hp");
let currentHealth = initialHealthParam !== null ? Number(initialHealthParam) : maxHealth;
let langIndex = Math.max(0, LANGUAGES.indexOf(initialLang.toLowerCase()));
let promptIndex = 0;
let activePrompt = SAMPLE_PROMPTS[0];
let introWaiting = false;
let waitingTurn = false;

const app = document.querySelector("#app");

// Preview query params:
//   ?name=JEFF&lang=java&hp=15&maxHp=20&clean=1
//   ?name=LARS&lang=python&hp=20&maxHp=20
const controller = mountPlayerScreen(app, {
    playerName,
    language: LANGUAGES[langIndex],
    health: currentHealth,
    maxHealth,
    timerSeconds: 10,
    hints: [
        "print",
        'print("Hello World")',
        'print(f"Hello, my name is {name}")',
    ],
    onSubmit(typed) {
        const cleaned = typed.trim();
        console.log("[test] Submitted:", cleaned);

        if (cleaned === activePrompt) {
            controller.triggerPlayerAttack(cleaned, () => {
                console.log("[test] Player attack exited phone toward Host Screen!");
            });
        } else {
            currentHealth = Math.max(0, currentHealth - 3);
            controller.triggerBossAttack("SYNTAX_ERROR!", {
                health: currentHealth,
                maxHealth,
                onArrive() {
                    console.log("[test] Boss counterattack finished entering HP! Remaining HP:", currentHealth);
                },
            });
        }

        // Move past the current prompt whether right or wrong (past words grey out)
        promptIndex = (promptIndex + 1) % SAMPLE_PROMPTS.length;
        activePrompt = SAMPLE_PROMPTS[promptIndex];
        controller.setChallenge(activePrompt);
    },
    onHpLoss() {
        console.log("[test] SFX: hp-loss.mp3");
    },
    onDefeated() {
        console.log("[test] SFX: defeat.mp3 (stop player-loop-audio.mp3)");
    },
});

// Active prompt starts on the last hint shown in the terminal
activePrompt = 'print(f"Hello, my name is {name}")';
promptIndex = 1;

// Mount interactive test controls inside the root below the 460px keyboard line
const rootEl = document.querySelector("#typebyte-player-screen");
if (rootEl && !isCleanPreview) {
    const controls = document.createElement("div");
    controls.id = "test-controls";
    controls.innerHTML = `
      <p>Test dock (keyboard area) &mdash; type the bottom hint &amp; press Enter, or use buttons:</p>
      <button type="button" id="btn-player-atk">Player Attack</button>
      <button type="button" id="btn-boss-atk" class="btn-boss">Boss Attack (-3 HP)</button>
      <button type="button" id="btn-next-hint">Next Hint</button>
      <button type="button" id="btn-cycle-lang">Cycle Language</button>
      <button type="button" id="btn-intro-wait">Toggle Intro Wait</button>
      <button type="button" id="btn-cooldown">3-2-1 Cooldown</button>
      <button type="button" id="btn-low-timer">Low Timer (3s)</button>
      <button type="button" id="btn-wait-turn">Toggle Rejoin Wait</button>
      <button type="button" id="btn-win-results">Win Results</button>
      <button type="button" id="btn-loss-results">Loss Results</button>
      <button type="button" id="btn-reset-hp">Reset HP</button>
    `;
    rootEl.appendChild(controls);

    controls.querySelector("#btn-player-atk").addEventListener("click", () => {
        controller.triggerPlayerAttack('print("Hello world")');
    });

    controls.querySelector("#btn-boss-atk").addEventListener("click", () => {
        currentHealth = Math.max(0, currentHealth - 3);
        controller.triggerBossAttack("SYNTAX_ERROR!", {
            health: currentHealth,
            maxHealth,
        });
    });

    controls.querySelector("#btn-next-hint").addEventListener("click", () => {
        promptIndex = (promptIndex + 1) % SAMPLE_PROMPTS.length;
        activePrompt = SAMPLE_PROMPTS[promptIndex];
        controller.setChallenge(activePrompt);
    });

    controls.querySelector("#btn-cycle-lang").addEventListener("click", () => {
        langIndex = (langIndex + 1) % LANGUAGES.length;
        controller.setPlayer(playerName, LANGUAGES[langIndex]);
    });

    controls.querySelector("#btn-intro-wait").addEventListener("click", () => {
        introWaiting = !introWaiting;
        controller.setIntroWaiting(introWaiting);
    });

    controls.querySelector("#btn-cooldown").addEventListener("click", () => {
        let remaining = 3;
        controller.setCooldown(remaining);
        const id = window.setInterval(() => {
            remaining -= 1;
            controller.setCooldown(remaining);
            if (remaining <= 0) {
                window.clearInterval(id);
            }
        }, 750);
    });

    controls.querySelector("#btn-low-timer").addEventListener("click", () => {
        controller.setTimer(3);
    });

    controls.querySelector("#btn-wait-turn").addEventListener("click", () => {
        waitingTurn = !waitingTurn;
        controller.setWaitingForNextTurn(waitingTurn);
    });

    controls.querySelector("#btn-win-results").addEventListener("click", () => {
        controller.showResults({ status: "WIN", reason: "BOSS_DEFEATED" });
    });

    controls.querySelector("#btn-loss-results").addEventListener("click", () => {
        controller.showResults({ status: "LOSS", reason: "ALL_PLAYERS_DEFEATED" });
    });

    controls.querySelector("#btn-reset-hp").addEventListener("click", () => {
        currentHealth = maxHealth;
        controller.setHealth(currentHealth, maxHealth);
        controller.setTimer(10);
        controller.focusInput();
    });
}
