// CodeBlock Host Audio Engine — Looping BGM (codeblock_bgm.mp3) + Free Web Audio Neo-Retro SFX
// Wired directly to Host Settings Modal toggles (musicEnabled, sfxEnabled).

import bgmUrl from "./assets/audio/codeblock_bgm.mp3?url";

const PHASE_VOLUMES = {
    loading: 0.28,
    lobby: 0.32,
    instructions: 0.32,
    round_intro: 0.36,
    question: 0.42,
    victory: 0.36,
};

const bgm = typeof Audio !== "undefined" ? new Audio(bgmUrl) : null;
if (bgm) {
    bgm.loop = true;
    bgm.volume = 0;
    bgm.preload = "auto";
}

let audioCtx = null;
let musicEnabled = true;
let sfxEnabled = true;
let activeSession = false;
let currentPhaseVol = PHASE_VOLUMES.lobby;
let fadeRafId = null;
let duckTimerId = null;
let retryListenerBound = false;

function getAudioContext() {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
        audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function cancelFade() {
    if (fadeRafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(fadeRafId);
        fadeRafId = null;
    }
}

function fadeBgmTo(targetVolume, durationMs = 280, onComplete = null) {
    if (!bgm) {
        if (onComplete) onComplete();
        return;
    }
    cancelFade();
    const clampedTarget = Math.max(0, Math.min(1, targetVolume));
    const startVol = bgm.volume;

    if (
        durationMs <= 0 ||
        typeof requestAnimationFrame !== "function" ||
        typeof performance === "undefined"
    ) {
        bgm.volume = clampedTarget;
        if (onComplete) onComplete();
        return;
    }

    const startTime = performance.now();
    function step(now) {
        const progress = Math.min(1, (now - startTime) / durationMs);
        bgm.volume = Math.max(
            0,
            Math.min(1, startVol + (clampedTarget - startVol) * progress)
        );
        if (progress < 1) {
            fadeRafId = requestAnimationFrame(step);
        } else {
            fadeRafId = null;
            if (onComplete) onComplete();
        }
    }
    fadeRafId = requestAnimationFrame(step);
}

function bindAutoplayRetry() {
    if (retryListenerBound || typeof window === "undefined") return;
    retryListenerBound = true;
    const retry = () => {
        retryListenerBound = false;
        getAudioContext();
        if (activeSession && musicEnabled) {
            startBgm();
        }
    };
    window.addEventListener("pointerdown", retry, { once: true });
    window.addEventListener("keydown", retry, { once: true });
}

export function unlockAudio() {
    getAudioContext();
}

export function startBgm(phaseKey = null) {
    activeSession = true;
    if (phaseKey && PHASE_VOLUMES[phaseKey] !== undefined) {
        currentPhaseVol = PHASE_VOLUMES[phaseKey];
    }
    if (!musicEnabled || !bgm) return;

    if (!bgm.paused) {
        fadeBgmTo(currentPhaseVol, 260);
        return;
    }

    bgm.volume = 0;
    const playPromise = bgm.play();
    if (playPromise && typeof playPromise.then === "function") {
        playPromise
            .then(() => {
                if (activeSession && musicEnabled) {
                    fadeBgmTo(currentPhaseVol, 420);
                }
            })
            .catch(() => {
                bindAutoplayRetry();
            });
    } else {
        fadeBgmTo(currentPhaseVol, 420);
    }
}

export function setMusicPhase(phaseKey) {
    if (PHASE_VOLUMES[phaseKey] === undefined) return;
    currentPhaseVol = PHASE_VOLUMES[phaseKey];
    if (activeSession && musicEnabled && bgm && !bgm.paused) {
        fadeBgmTo(currentPhaseVol, 350);
    }
}

export function duckBgm(durationMs = 900) {
    if (!bgm || bgm.paused || !musicEnabled) return;
    if (duckTimerId !== null) {
        clearTimeout(duckTimerId);
        duckTimerId = null;
    }
    const duckVol = Math.max(0.08, currentPhaseVol * 0.36);
    fadeBgmTo(duckVol, 120);
    duckTimerId = setTimeout(() => {
        duckTimerId = null;
        if (activeSession && musicEnabled && bgm && !bgm.paused) {
            fadeBgmTo(currentPhaseVol, 380);
        }
    }, durationMs);
}

export function stopBgm() {
    activeSession = false;
    if (duckTimerId !== null) {
        clearTimeout(duckTimerId);
        duckTimerId = null;
    }
    if (!bgm) return;
    cancelFade();
    bgm.pause();
    bgm.currentTime = 0;
    bgm.volume = 0;
}

export function setMusicEnabled(enabled) {
    musicEnabled = Boolean(enabled);
    if (!bgm) return;
    if (musicEnabled) {
        if (activeSession) startBgm();
    } else {
        if (duckTimerId !== null) {
            clearTimeout(duckTimerId);
            duckTimerId = null;
        }
        fadeBgmTo(0, 180, () => {
            if (!musicEnabled && bgm) bgm.pause();
        });
    }
}

export function setSfxEnabled(enabled) {
    sfxEnabled = Boolean(enabled);
}

export function applyAudioSettings(settings = {}) {
    if (typeof settings.sfxEnabled === "boolean") {
        setSfxEnabled(settings.sfxEnabled);
    }
    if (typeof settings.musicEnabled === "boolean") {
        setMusicEnabled(settings.musicEnabled);
    }
}

export function stopAll() {
    stopBgm();
}

// ==========================================================================
// Built-in Free Web Audio API Neo-Retro Sound Effects
// ==========================================================================

function playTone(
    ctx,
    {
        freq = 440,
        endFreq = null,
        type = "triangle",
        start = 0,
        duration = 0.12,
        gain = 0.14,
    }
) {
    const now = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(
            Math.max(20, endFreq),
            now + duration
        );
    }

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + Math.min(0.014, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
}

export function playSfx(name, extra = {}) {
    if (!sfxEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (name) {
        case "loadingStart":
            playTone(ctx, { freq: 392, type: "triangle", start: 0, duration: 0.11, gain: 0.13 });
            playTone(ctx, { freq: 523.25, type: "triangle", start: 0.09, duration: 0.12, gain: 0.14 });
            playTone(ctx, { freq: 659.25, type: "square", start: 0.18, duration: 0.18, gain: 0.08 });
            break;

        case "uiClick":
            playTone(ctx, { freq: 720, endFreq: 520, type: "triangle", start: 0, duration: 0.055, gain: 0.11 });
            break;

        case "playerJoin":
            playTone(ctx, { freq: 523.25, type: "triangle", start: 0, duration: 0.09, gain: 0.15 });
            playTone(ctx, { freq: 783.99, type: "triangle", start: 0.07, duration: 0.14, gain: 0.16 });
            break;

        case "playerLeave":
            playTone(ctx, { freq: 440, type: "triangle", start: 0, duration: 0.09, gain: 0.12 });
            playTone(ctx, { freq: 293.66, type: "triangle", start: 0.08, duration: 0.14, gain: 0.12 });
            break;

        case "playerReady":
            playTone(ctx, { freq: 587.33, type: "sine", start: 0, duration: 0.08, gain: 0.14 });
            playTone(ctx, { freq: 880, type: "triangle", start: 0.065, duration: 0.14, gain: 0.15 });
            break;

        case "roundIntro":
            duckBgm(850);
            playTone(ctx, { freq: 261.63, type: "sawtooth", start: 0, duration: 0.14, gain: 0.08 });
            playTone(ctx, { freq: 329.63, type: "sawtooth", start: 0.1, duration: 0.14, gain: 0.08 });
            playTone(ctx, { freq: 392.0, type: "sawtooth", start: 0.2, duration: 0.16, gain: 0.09 });
            playTone(ctx, { freq: 523.25, type: "triangle", start: 0.3, duration: 0.34, gain: 0.18 });
            break;

        case "countdownTick": {
            const urgent = Number(extra.seconds) === 1;
            playTone(ctx, {
                freq: urgent ? 1046.5 : 880,
                endFreq: urgent ? 880 : 660,
                type: "square",
                start: 0,
                duration: urgent ? 0.1 : 0.065,
                gain: urgent ? 0.09 : 0.065,
            });
            break;
        }

        case "answerPop":
            playTone(ctx, { freq: 620, endFreq: 840, type: "sine", start: 0, duration: 0.065, gain: 0.11 });
            break;

        case "revealCorrect":
            duckBgm(900);
            playTone(ctx, { freq: 523.25, type: "triangle", start: 0, duration: 0.11, gain: 0.15 });
            playTone(ctx, { freq: 659.25, type: "triangle", start: 0.09, duration: 0.11, gain: 0.15 });
            playTone(ctx, { freq: 783.99, type: "triangle", start: 0.18, duration: 0.13, gain: 0.16 });
            playTone(ctx, { freq: 1046.5, type: "square", start: 0.28, duration: 0.28, gain: 0.09 });
            break;

        case "stealZing":
            duckBgm(1000);
            playTone(ctx, { freq: 980, endFreq: 310, type: "sawtooth", start: 0, duration: 0.2, gain: 0.11 });
            playTone(ctx, { freq: 440, endFreq: 880, type: "square", start: 0.16, duration: 0.22, gain: 0.09 });
            playTone(ctx, { freq: 1174.66, type: "triangle", start: 0.34, duration: 0.24, gain: 0.15 });
            break;

        case "roundTally":
            duckBgm(900);
            playTone(ctx, { freq: 440, type: "triangle", start: 0, duration: 0.11, gain: 0.15 });
            playTone(ctx, { freq: 554.37, type: "triangle", start: 0.1, duration: 0.11, gain: 0.15 });
            playTone(ctx, { freq: 659.25, type: "triangle", start: 0.2, duration: 0.24, gain: 0.17 });
            break;

        case "winnerFanfare":
            duckBgm(1400);
            playTone(ctx, { freq: 523.25, type: "square", start: 0, duration: 0.12, gain: 0.09 });
            playTone(ctx, { freq: 523.25, type: "square", start: 0.14, duration: 0.12, gain: 0.09 });
            playTone(ctx, { freq: 523.25, type: "square", start: 0.28, duration: 0.12, gain: 0.09 });
            playTone(ctx, { freq: 659.25, type: "triangle", start: 0.42, duration: 0.22, gain: 0.18 });
            playTone(ctx, { freq: 783.99, type: "triangle", start: 0.62, duration: 0.22, gain: 0.18 });
            playTone(ctx, { freq: 1046.5, type: "triangle", start: 0.82, duration: 0.48, gain: 0.2 });
            break;

        default:
            break;
    }
}

