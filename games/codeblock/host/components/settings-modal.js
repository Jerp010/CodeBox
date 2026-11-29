// CodeBlock Host Lobby — Game Settings Modal component

export const DEFAULT_SETTINGS = Object.freeze({
    difficulty: "normal",
    language: "python",
    timePerQuestion: 20,
    questionsPerRound: 5,
    roundTwists: true,
    sfxEnabled: true,
    musicEnabled: true,
});

const DIFFICULTY_OPTIONS = [
    { id: "casual", label: "CASUAL", hint: "Easy · Easy · Med" },
    { id: "normal", label: "NORMAL", hint: "Easy · Med · Hard" },
    { id: "expert", label: "EXPERT", hint: "Med · Hard · Hard" },
];

const LANGUAGE_OPTIONS = [
    { id: "python", label: "PYTHON", available: true },
    { id: "javascript", label: "JAVASCRIPT", available: true },
    { id: "java", label: "JAVA", available: true },
];

const TIME_OPTIONS = [15, 20, 30];
const QUESTION_COUNT_OPTIONS = [
    { value: 3, label: "3", hint: "Quick (9)" },
    { value: 5, label: "5", hint: "Standard (15)" },
];

export const GEAR_ICON_SVG = `
    <svg class="cb-gear-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            fill-rule="evenodd"
            clip-rule="evenodd"
            d="M10 1H14V4.1L16.3 5.1L18.5 2.9L21.3 5.7L19.1 7.9L20.1 10.2H23V14.2H19.9L18.9 16.5L21.1 18.7L18.3 21.5L16.1 19.3L13.8 20.3V23H9.8V20.1L7.5 19.1L5.3 21.3L2.5 18.5L4.7 16.3L3.7 14H1V10H3.9L4.9 7.7L2.7 5.5L5.5 2.7L7.7 4.9L10 3.9V1ZM9 9V15H15V9H9Z"
            fill="currentColor"
        />
    </svg>
`;

const CLOSE_ICON_SVG = `
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M4 4L16 16M16 4L4 16" stroke="currentColor" stroke-width="3" stroke-linecap="square" />
    </svg>
`;

export function normalizeSettings(input = {}) {
    const difficulty = ["casual", "normal", "expert"].includes(input.difficulty)
        ? input.difficulty
        : DEFAULT_SETTINGS.difficulty;
    const language = ["python", "javascript", "java"].includes(input.language)
        ? input.language
        : DEFAULT_SETTINGS.language;
    const timePerQuestion = TIME_OPTIONS.includes(Number(input.timePerQuestion))
        ? Number(input.timePerQuestion)
        : DEFAULT_SETTINGS.timePerQuestion;
    const questionsPerRound = [3, 5].includes(Number(input.questionsPerRound))
        ? Number(input.questionsPerRound)
        : DEFAULT_SETTINGS.questionsPerRound;

    return {
        difficulty,
        language,
        timePerQuestion,
        questionsPerRound,
        roundTwists:
            typeof input.roundTwists === "boolean"
                ? input.roundTwists
                : DEFAULT_SETTINGS.roundTwists,
        sfxEnabled:
            typeof input.sfxEnabled === "boolean"
                ? input.sfxEnabled
                : DEFAULT_SETTINGS.sfxEnabled,
        musicEnabled:
            typeof input.musicEnabled === "boolean"
                ? input.musicEnabled
                : DEFAULT_SETTINGS.musicEnabled,
    };
}

export function renderSettingsModalHtml(settings, isOpen, animateIn = false) {
    if (!isOpen) return "";

    const current = normalizeSettings(settings);

    const difficultyButtons = DIFFICULTY_OPTIONS.map((opt) => {
        const active = current.difficulty === opt.id;
        return `
            <button
                type="button"
                class="cb-seg-btn${active ? " is-active is-active-gold" : ""}"
                data-setting="difficulty"
                data-value="${opt.id}"
                aria-pressed="${active}"
            >
                <span class="cb-seg-title">${opt.label}</span>
                <span class="cb-seg-sub">${opt.hint}</span>
            </button>
        `;
    }).join("");

    const languageButtons = LANGUAGE_OPTIONS.map((opt) => {
        const active = current.language === opt.id;
        return `
            <button
                type="button"
                class="cb-seg-btn${active ? " is-active is-active-mint" : ""}${opt.available ? "" : " is-soon"}"
                data-setting="language"
                data-value="${opt.id}"
                aria-pressed="${active}"
                ${opt.available ? "" : "disabled"}
            >
                <span class="cb-seg-title">${opt.label}</span>
                ${opt.available ? '<span class="cb-seg-sub">30 Questions</span>' : '<span class="cb-soon-tag">SOON</span>'}
            </button>
        `;
    }).join("");

    const timeButtons = TIME_OPTIONS.map((sec) => {
        const active = current.timePerQuestion === sec;
        return `
            <button
                type="button"
                class="cb-seg-btn cb-seg-btn--compact${active ? " is-active is-active-gold" : ""}"
                data-setting="timePerQuestion"
                data-value="${sec}"
                aria-pressed="${active}"
            >
                <span class="cb-seg-title">${sec}s</span>
            </button>
        `;
    }).join("");

    const questionCountButtons = QUESTION_COUNT_OPTIONS.map((opt) => {
        const active = current.questionsPerRound === opt.value;
        return `
            <button
                type="button"
                class="cb-seg-btn cb-seg-btn--compact${active ? " is-active is-active-gold" : ""}"
                data-setting="questionsPerRound"
                data-value="${opt.value}"
                aria-pressed="${active}"
            >
                <span class="cb-seg-title">${opt.label}</span>
                <span class="cb-seg-sub">${opt.hint}</span>
            </button>
        `;
    }).join("");

    return `
        <div
            class="cb-modal-backdrop"
            data-settings-backdrop
            role="dialog"
            aria-modal="true"
            aria-labelledby="cb-settings-title"
        >
            <div class="cb-modal-card${animateIn ? " cb-modal-card--animate" : ""}">
                <header class="cb-modal-header">
                    <div class="cb-modal-title-group">
                        <span class="cb-modal-title-icon">${GEAR_ICON_SVG}</span>
                        <h2 id="cb-settings-title" class="cb-modal-title">GAME SETTINGS</h2>
                    </div>
                    <button
                        type="button"
                        class="cb-modal-close-btn"
                        data-action="close-settings"
                        aria-label="Close settings"
                    >${CLOSE_ICON_SVG}</button>
                </header>

                <div class="cb-modal-body">
                    <section class="cb-setting-group">
                        <div class="cb-setting-label-row">
                            <span class="cb-setting-label">DIFFICULTY PRESET</span>
                            <span class="cb-setting-meta">Round 1 · Round 2 · Round 3</span>
                        </div>
                        <div class="cb-seg-row cb-seg-row--3">
                            ${difficultyButtons}
                        </div>
                    </section>

                    <section class="cb-setting-group">
                        <div class="cb-setting-label-row">
                            <span class="cb-setting-label">LANGUAGE PACK</span>
                            <span class="cb-setting-meta">Question syntax &amp; topics</span>
                        </div>
                        <div class="cb-seg-row cb-seg-row--3">
                            ${languageButtons}
                        </div>
                    </section>

                    <div class="cb-setting-split">
                        <section class="cb-setting-group">
                            <div class="cb-setting-label-row">
                                <span class="cb-setting-label">TIME PER QUESTION</span>
                            </div>
                            <div class="cb-seg-row cb-seg-row--3">
                                ${timeButtons}
                            </div>
                        </section>

                        <section class="cb-setting-group">
                            <div class="cb-setting-label-row">
                                <span class="cb-setting-label">QUESTIONS / ROUND</span>
                            </div>
                            <div class="cb-seg-row cb-seg-row--2">
                                ${questionCountButtons}
                            </div>
                        </section>
                    </div>

                    <div class="cb-setting-split">
                        <section class="cb-setting-group">
                            <div class="cb-setting-label-row">
                                <span class="cb-setting-label">ROUND TWISTS</span>
                            </div>
                            <button
                                type="button"
                                class="cb-toggle-card${current.roundTwists ? " is-on" : ""}"
                                data-toggle="roundTwists"
                                aria-pressed="${current.roundTwists}"
                            >
                                <span class="cb-toggle-copy">
                                    <span class="cb-toggle-title">${current.roundTwists ? "Normal · 2× Double · Steal" : "All Normal Scoring"}</span>
                                    <span class="cb-toggle-sub">${current.roundTwists ? "Classic CodeBlock twists enabled" : "Standard speed scoring every round"}</span>
                                </span>
                                <span class="cb-toggle-pill">${current.roundTwists ? "ON" : "OFF"}</span>
                            </button>
                        </section>

                        <section class="cb-setting-group">
                            <div class="cb-setting-label-row">
                                <span class="cb-setting-label">HOST AUDIO</span>
                            </div>
                            <div class="cb-audio-row">
                                <button
                                    type="button"
                                    class="cb-toggle-card cb-toggle-card--compact${current.sfxEnabled ? " is-on" : ""}"
                                    data-toggle="sfxEnabled"
                                    aria-pressed="${current.sfxEnabled}"
                                >
                                    <span class="cb-toggle-title">SFX</span>
                                    <span class="cb-toggle-pill">${current.sfxEnabled ? "ON" : "OFF"}</span>
                                </button>
                                <button
                                    type="button"
                                    class="cb-toggle-card cb-toggle-card--compact${current.musicEnabled ? " is-on" : ""}"
                                    data-toggle="musicEnabled"
                                    aria-pressed="${current.musicEnabled}"
                                >
                                    <span class="cb-toggle-title">MUSIC</span>
                                    <span class="cb-toggle-pill">${current.musicEnabled ? "ON" : "OFF"}</span>
                                </button>
                            </div>
                        </section>
                    </div>
                </div>

                <footer class="cb-modal-footer">
                    <button
                        type="button"
                        class="cb-modal-btn cb-modal-btn--secondary"
                        data-action="reset-settings"
                    >RESET DEFAULTS</button>
                    <button
                        type="button"
                        class="cb-modal-btn cb-modal-btn--primary"
                        data-action="close-settings"
                    >DONE</button>
                </footer>
            </div>
        </div>
    `;
}

export function bindSettingsModal(container, settings, callbacks = {}) {
    const backdrop = container.querySelector("[data-settings-backdrop]");
    if (!backdrop) return () => {};

    const current = normalizeSettings(settings);

    const handleBackdropClick = (event) => {
        if (event.target === backdrop && typeof callbacks.onClose === "function") {
            callbacks.onClose();
        }
    };

    const handleKeyDown = (event) => {
        if (event.key === "Escape" && typeof callbacks.onClose === "function") {
            event.preventDefault();
            callbacks.onClose();
        }
    };

    backdrop.addEventListener("click", handleBackdropClick);
    window.addEventListener("keydown", handleKeyDown);

    backdrop.querySelectorAll('[data-action="close-settings"]').forEach((btn) => {
        btn.addEventListener("click", () => {
            if (typeof callbacks.onClose === "function") callbacks.onClose();
        });
    });

    backdrop
        .querySelector('[data-action="reset-settings"]')
        ?.addEventListener("click", () => {
            if (typeof callbacks.onChange === "function") {
                callbacks.onChange({ ...DEFAULT_SETTINGS });
            }
        });

    backdrop.querySelectorAll("[data-setting]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const key = btn.getAttribute("data-setting");
            const rawVal = btn.getAttribute("data-value");
            if (!key || rawVal === null) return;
            const parsedVal =
                key === "timePerQuestion" || key === "questionsPerRound"
                    ? Number(rawVal)
                    : rawVal;
            if (typeof callbacks.onChange === "function") {
                callbacks.onChange(normalizeSettings({ ...current, [key]: parsedVal }));
            }
        });
    });

    backdrop.querySelectorAll("[data-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const key = btn.getAttribute("data-toggle");
            if (!key) return;
            if (typeof callbacks.onChange === "function") {
                callbacks.onChange(normalizeSettings({ ...current, [key]: !current[key] }));
            }
        });
    });

    return () => {
        backdrop.removeEventListener("click", handleBackdropClick);
        window.removeEventListener("keydown", handleKeyDown);
    };
}
