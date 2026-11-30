// @ts-check

/**
 * Browser-safe ESM catalog of all TypeByte audio assets.
 * Uses `new URL(..., import.meta.url).href` so paths resolve cleanly in both
 * Vite (apps/host) and static Express serving (apps/player).
 */
export const TYPEBYTE_AUDIO_URLS = {
    lobbyLoop:   new URL("../assets/lobby-loop-audio.mp3", import.meta.url).href,
    bgAudio:     new URL("../assets/bg-audio.mp3", import.meta.url).href,
    countdown:   new URL("../assets/countdown.mp3", import.meta.url).href,
    playerLoop:  new URL("../assets/player-loop-audio.mp3", import.meta.url).href,
    attack:      new URL("../assets/attack.mp3", import.meta.url).href,
    hpLoss:      new URL("../assets/hp-loss.mp3", import.meta.url).href,
    defeat:      new URL("../assets/defeat.mp3", import.meta.url).href,
    gameOver:    new URL("../assets/game-over.mp3", import.meta.url).href,
    winner:      new URL("../assets/winner.mp3", import.meta.url).href,
    resultAudio: new URL("../assets/result-audio.mp3", import.meta.url).href,
};

/**
 * @typedef {keyof typeof TYPEBYTE_AUDIO_URLS} TypeByteAudioKey
 */

/**
 * Clamps an audio volume to the valid [0, 1] HTMLMediaElement range.
 *
 * @param {number | undefined} value
 * @param {number} fallback
 * @returns {number}
 */
function clampVolume(value, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        return fallback;
    }
    return Math.max(0, Math.min(1, value));
}

/**
 * Creates an isolated audio controller for either Host or Player screens.
 * Handles looping tracks, overlapping one-shot SFX, clean cancellation, and
 * browser autoplay unlocking on the first user gesture.
 */
export function createTypeByteAudio() {
    /** @type {Map<string, HTMLAudioElement>} */
    const loops = new Map();
    /** @type {Map<string, number>} */
    const pendingLoops = new Map();
    /** @type {Map<string, Set<{ audio: HTMLAudioElement, cancelled: boolean }>>} */
    const activeSfx = new Map();

    let unlockBound = false;

    function retryPendingLoops() {
        for (const [key, volume] of pendingLoops.entries()) {
            const audio = loops.get(key);
            if (!audio) {
                pendingLoops.delete(key);
                continue;
            }
            audio.volume = volume;
            const playPromise = audio.play();
            if (playPromise && typeof playPromise.then === "function") {
                playPromise
                    .then(() => {
                        pendingLoops.delete(key);
                    })
                    .catch(() => {
                        // Still blocked until another user gesture.
                    });
            } else {
                pendingLoops.delete(key);
            }
        }
    }

    /**
     * Binds gesture listeners once so any blocked loop resumes automatically
     * as soon as the user taps, clicks, or types.
     */
    function unlock() {
        retryPendingLoops();
        if (unlockBound || typeof window === "undefined") {
            return;
        }
        unlockBound = true;
        const onGesture = () => {
            retryPendingLoops();
        };
        window.addEventListener("pointerdown", onGesture, { passive: true });
        window.addEventListener("keydown", onGesture, { passive: true });
    }

    /**
     * Starts (or keeps running) a looping audio track.
     *
     * @param {TypeByteAudioKey} key
     * @param {number} [volume]
     */
    function playLoop(key, volume = 0.65) {
        const url = TYPEBYTE_AUDIO_URLS[key];
        if (!url || typeof Audio === "undefined") {
            return;
        }

        const safeVolume = clampVolume(volume, 0.65);
        let audio = loops.get(key);
        if (!audio) {
            audio = new Audio(url);
            audio.loop = true;
            audio.preload = "auto";
            loops.set(key, audio);
        }

        audio.volume = safeVolume;

        if (!audio.paused && !pendingLoops.has(key)) {
            return;
        }

        try {
            audio.currentTime = 0;
        } catch {
            // Ignore seek errors before metadata is loaded.
        }

        pendingLoops.delete(key);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
                pendingLoops.set(key, safeVolume);
                unlock();
            });
        }
    }

    /**
     * Plays a one-shot sound effect (supports overlapping plays and safe cancellation).
     *
     * @param {TypeByteAudioKey} key
     * @param {{ volume?: number, onEnded?: () => void }} [options]
     */
    function playSfx(key, options = {}) {
        const url = TYPEBYTE_AUDIO_URLS[key];
        if (!url || typeof Audio === "undefined") {
            if (typeof options.onEnded === "function") {
                options.onEnded();
            }
            return;
        }

        const audio = new Audio(url);
        audio.preload = "auto";
        audio.volume = clampVolume(options.volume, 0.85);

        const entry = { audio, cancelled: false };
        let set = activeSfx.get(key);
        if (!set) {
            set = new Set();
            activeSfx.set(key, set);
        }
        set.add(entry);

        const finish = (fireCallback) => {
            const group = activeSfx.get(key);
            if (group) {
                group.delete(entry);
            }
            if (fireCallback && !entry.cancelled && typeof options.onEnded === "function") {
                options.onEnded();
            }
        };

        audio.addEventListener("ended", () => finish(true), { once: true });
        audio.addEventListener("error", () => finish(true), { once: true });

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
                finish(true);
            });
        }
    }

    /**
     * Stops a specific looping track or any active SFX instances for `key`.
     *
     * @param {TypeByteAudioKey} key
     */
    function stop(key) {
        pendingLoops.delete(key);

        const loopAudio = loops.get(key);
        if (loopAudio) {
            loopAudio.pause();
            try {
                loopAudio.currentTime = 0;
            } catch {
                // Ignore seek errors before metadata is loaded.
            }
        }

        const group = activeSfx.get(key);
        if (group) {
            for (const entry of group) {
                entry.cancelled = true;
                entry.audio.pause();
                try {
                    entry.audio.currentTime = 0;
                } catch {
                    // Ignore seek errors.
                }
            }
            group.clear();
        }
    }

    /**
     * Stops every active loop and one-shot SFX managed by this controller.
     */
    function stopAll() {
        pendingLoops.clear();

        for (const audio of loops.values()) {
            audio.pause();
            try {
                audio.currentTime = 0;
            } catch {
                // Ignore seek errors.
            }
        }

        for (const group of activeSfx.values()) {
            for (const entry of group) {
                entry.cancelled = true;
                entry.audio.pause();
                try {
                    entry.audio.currentTime = 0;
                } catch {
                    // Ignore seek errors.
                }
            }
            group.clear();
        }
    }

    return {
        playLoop,
        playSfx,
        stop,
        stopAll,
        unlock,
    };
}
