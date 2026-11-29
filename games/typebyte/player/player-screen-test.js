import { mountPlayerScreen } from "./player-screen.js";

const SAMPLE_PROMPTS = [
    'print("Hello World")',
    'print(f"Hello, my name is {name}")',
    "for i in range(5): print(i)",
    'console.log("Hello, World!");',
    'System.out.println("Hello, World!");',
];

const LANGUAGES = ["java", "python", "javascript", "cpp"];

const params = new URLSearchParams(window.location.search);
const playerName = params.get("name") || "JEFF";
const initialLang = params.get("lang") || "java";
const isCleanPreview = params.get("clean") === "1";

const maxHealth = Number(params.get("maxHp")) || 4;
const initialHealthParam = params.get("hp");
let currentHealth = initialHealthParam !== null ? Number(initialHealthParam) : 3;
let langIndex = Math.max(0, LANGUAGES.indexOf(initialLang.toLowerCase()));
let promptIndex = 0;
let activePrompt = SAMPLE_PROMPTS[0];

const app = document.querySelector("#app");

// Preview query params:
//   ?name=JEFF&lang=java&hp=3&maxHp=4&clean=1   (exact Figma 75% HP snapshot)
//   ?name=LARS&lang=python&hp=3&maxHp=3         (default 3 HP gameplay test)
const controller = mountPlayerScreen(app, {
    playerName,
    language: LANGUAGES[langIndex],
    health: currentHealth,
    maxHealth,
    timerSeconds: 20,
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
            currentHealth = Math.max(0, currentHealth - 1);
            controller.triggerBossAttack('print("aray mo")', {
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
      <p>Test dock (keyboard area) — type the bottom hint &amp; press Enter, or use buttons:</p>
      <button type="button" id="btn-player-atk">Player Attack</button>
      <button type="button" id="btn-boss-atk" class="btn-boss">Boss Counterattack (-1 HP)</button>
      <button type="button" id="btn-next-hint">Next Hint</button>
      <button type="button" id="btn-cycle-lang">Cycle Language</button>
      <button type="button" id="btn-reset-hp">Reset HP</button>
    `;
    rootEl.appendChild(controls);

    controls.querySelector("#btn-player-atk").addEventListener("click", () => {
        controller.triggerPlayerAttack('print("Hello world")');
    });

    controls.querySelector("#btn-boss-atk").addEventListener("click", () => {
        currentHealth = Math.max(0, currentHealth - 1);
        controller.triggerBossAttack('print("aray mo")', {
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

    controls.querySelector("#btn-reset-hp").addEventListener("click", () => {
        currentHealth = maxHealth;
        controller.setHealth(currentHealth, maxHealth);
        controller.focusInput();
    });
}
