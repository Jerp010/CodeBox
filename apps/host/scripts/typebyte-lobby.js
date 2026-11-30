import { mountLobby, renderPlayers, playStartingSequence } from "../../../games/typebyte/host/lobby.js";
import {
    mountHostScreen,
    fadeInHostScreen,
    clearHostTimers,
    setBossHealth,
    setTimer,
    setCooldown,
    showPhaseBanner,
    setPlayerDefeated,
    setPlayerDisconnected,
    showResults,
    triggerPlayerAttack,
    triggerBossAttack,
} from "../../../games/typebyte/host/host-screen.js";
import { setExitModalOpen } from "./exit-modal.js";
import { createTypeByteAudio } from "../../../games/typebyte/shared/audio.js";
import syntaxSlimeUrl from "../../../games/typebyte/assets/syntax-slime.gif";
import { mountPlayerQr } from "../../../shared/player-qr.js";

const BLACK_HOLD_MS = 2000;
const TYPEBYTE_LOADING_MIN_DURATION_MS = 2200;
const TYPEBYTE_LOADING_STALL_MS = 5000;
const HOST_FADE_IN_MS = 1000;
const FINAL_IMPACT_BEAT_MS = 450;
const GAME_OVER_IMPACT_FALLBACK_MS = 4500;

function initializeTypeByteLobby() {
    const mainMenu = document.querySelector("#main-menu");
    const lobby = document.querySelector("#lobby-typbyt");
    const hostScreen = document.querySelector("#host-screen-typbyt");

    if (!mainMenu || !lobby || !hostScreen) {
        return;
    }

    const hostAudio = createTypeByteAudio();

    // Audio lifecycle: suspend stops all audio, resume is no-op (room-ended already stops)
    document.addEventListener("codebox:audio-suspend", () => hostAudio.stopAll());
    document.addEventListener("codebox:audio-resume", () => { /* no-op */ });

    const loadingScreen = document.createElement("section");
    loadingScreen.className = "typebyte-loading-screen";
    loadingScreen.hidden = true;
    loadingScreen.setAttribute("role", "status");
    loadingScreen.setAttribute("aria-live", "polite");
    loadingScreen.innerHTML = `
        <div class="typebyte-loading-window">
            <header class="typebyte-loading-titlebar">
                <span class="typebyte-loading-window-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                <span>TYPEBYTE // SYSTEM BOOT</span>
                <span class="typebyte-loading-live"><i></i> RUNNING</span>
            </header>
            <div class="typebyte-loading-main">
                <div class="typebyte-loading-terminal">
                    <p class="typebyte-loading-path">PS C:\\GroupNgMasasarap\\softeng\\typebyte</p>
                    <h1><span>TYPE</span><span>BYTE</span></h1>
                    <p class="typebyte-loading-command"><b>PS &gt;</b> typebyte --run</p>
                    <div class="typebyte-loading-log" aria-hidden="true">
                        <p><span>01</span> Initializing runtime <b>OK</b></p>
                        <p><span>02</span> Scanning for virus activity <b>OK</b></p>
                        <p><span>03</span> Preparing battle arena <b class="is-running">...</b></p>
                    </div>
                    <p class="typebyte-loading-status"><i aria-hidden="true"></i> <span class="typebyte-loading-status-text">Compiling encounter</span></p>
                    <div class="typebyte-loading-track" aria-hidden="true">
                        <span class="typebyte-loading-progress"></span>
                    </div>
                    <button type="button" class="typebyte-loading-cancel" hidden>BACK TO MENU</button>
                </div>
                <figure class="typebyte-loading-threat">
                    <span>THREAT DETECTED</span>
                    <img src="${syntaxSlimeUrl}" alt="Pixel-art virus monster">
                    <figcaption>VIRUS BOSS // ENCOUNTER PENDING</figcaption>
                </figure>
            </div>
        </div>
    `;
    document.body.append(loadingScreen);
    const loadingStatusText = loadingScreen.querySelector(".typebyte-loading-status-text");
    const loadingCancelButton = loadingScreen.querySelector(".typebyte-loading-cancel");

    /** @type {Set<number>} */
    const activeHostTimers = new Set();
    /** @type {(() => void) | null} */
    let activeIntroCancel = null;
    /** @type {HTMLElement | null} */
    let introCurtainEl = null;
    let exitModalOpen = false;
    let lastTimerSeconds = null;
    let matchSequenceId = 0;
    let loadingStartedAt = null;
    let loadingTransitionTimer = null;
    let cleanupPlayerQr = () => {};
    let loadingStallTimer = null;

    function clearLoadingTimers() {
        window.clearTimeout(loadingTransitionTimer);
        loadingTransitionTimer = null;
        window.clearTimeout(loadingStallTimer);
        loadingStallTimer = null;
    }

    function cancelLoading() {
        clearLoadingTimers();
        loadingStartedAt = null;
        loadingScreen.hidden = true;
        if (loadingCancelButton) loadingCancelButton.hidden = true;
        if (loadingStatusText) loadingStatusText.textContent = "Compiling encounter";
        hostAudio.stopAll();
        cleanupPlayerQr();
        cleanupPlayerQr = () => {};

        document.dispatchEvent(new CustomEvent("codebox:typebyte-loading-cancelled"));

        if (window.codeboxRoom?.gameMode === "TypeByte" && window.codeboxRoom.roomCode) {
            requestEndCurrentRoom();
            return;
        }

        lobby.hidden = true;
        hostScreen.hidden = true;
        mainMenu.hidden = false;
    }

    loadingCancelButton?.addEventListener("click", cancelLoading);

    // Defer game-over audio & Results until the final winning hit or all fatal boss attacks collide
    let pendingWinningImpact = false;
    /** @type {Set<string>} */
    const pendingFatalBossAttackIds = new Set();
    /** @type {Record<string, any> | null} */
    let queuedGameOverDetail = null;
    let gameOverFinalized = false;

    // Stinger retry state (for blocked autoplay)
    let stingerRetryBound = false;
    let stingerRetrySeqId = 0;
    let stingerRetryIsWin = false;

    function cleanupStingerRetry() {
        if (stingerRetryBound) {
            window.removeEventListener("pointerdown", onStingerRetryGesture);
            window.removeEventListener("keydown", onStingerRetryGesture);
            stingerRetryBound = false;
        }
    }

    function onStingerRetryGesture() {
        cleanupStingerRetry();
        if (stingerRetrySeqId !== matchSequenceId || hostScreen.hidden) {
            return;
        }
        // Retry the stinger
        hostAudio.playSfx(stingerRetryIsWin ? "winner" : "gameOver", {
            volume: 0.9,
            onEnded() {
                // The finalizeHostGameOver closure will handle stingerEnded via its own scope
                // We need to signal completion - use a custom event or direct call
                // For simplicity, dispatch a custom event that finalizeHostGameOver can listen for
                document.dispatchEvent(new CustomEvent("typebyte:stinger-retry-ended", {
                    detail: { seqId: stingerRetrySeqId, isWin: stingerRetryIsWin }
                }));
            },
        });
    }

    function resetPendingGameOverState() {
        pendingWinningImpact = false;
        pendingFatalBossAttackIds.clear();
        queuedGameOverDetail = null;
        gameOverFinalized = false;
        cleanupStingerRetry();
    }

    /**
     * Stops battle music, plays the Host win/game-over stinger, shows Results,
     * and loops result-audio once both the stinger finishes and Results are visible.
     *
     * @param {Record<string, any>} detail
     * @param {number} seqId
     */
    function finalizeHostGameOver(detail, seqId) {
        if (gameOverFinalized || seqId !== matchSequenceId || hostScreen.hidden) {
            return;
        }
        gameOverFinalized = true;
        queuedGameOverDetail = null;
        pendingWinningImpact = false;
        pendingFatalBossAttackIds.clear();

        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";
        const isWin = Boolean(detail.outcome && detail.outcome.status === "WIN");

        // Stop bg-audio right when the final collision completes and play win / game-over stinger
        hostAudio.stop("bgAudio");

        let stingerEnded = false;
        let resultsVisible = false;

        // Listen for stinger retry completion
        function onStingerRetryEnded(event) {
            if (event.detail.seqId === seqId && event.detail.isWin === isWin) {
                stingerEnded = true;
                maybeStartResultAudio();
            }
        }
        document.addEventListener("typebyte:stinger-retry-ended", onStingerRetryEnded);

        function maybeStartResultAudio() {
            if (seqId !== matchSequenceId || hostScreen.hidden) {
                return;
            }
            if (stingerEnded && resultsVisible) {
                hostAudio.playLoop("resultAudio", 0.55);
            }
        }

        hostAudio.playSfx(isWin ? "winner" : "gameOver", {
            volume: 0.9,
            onEnded() {
                stingerEnded = true;
                maybeStartResultAudio();
            },
            onBlocked() {
                stingerEnded = false;
                resultsVisible = true;
                // Set up module-level stinger retry state
                stingerRetrySeqId = seqId;
                stingerRetryIsWin = isWin;
                if (!stingerRetryBound) {
                    stingerRetryBound = true;
                    window.addEventListener("pointerdown", onStingerRetryGesture, { once: false, passive: true });
                    window.addEventListener("keydown", onStingerRetryGesture, { once: false, passive: true });
                }
            },
        });

        showResults(hostScreen, detail.outcome || null, detail.results || [], {
            onPlayAgain() {
                if (!roomCode) return;
                hostAudio.stop("resultAudio");
                hostAudio.stop("winner");
                hostAudio.stop("gameOver");
                cleanupStingerRetry();
                document.removeEventListener("typebyte:stinger-retry-ended", onStingerRetryEnded);
                document.dispatchEvent(
                    new CustomEvent("typebyte:play-again-request", {
                        detail: { roomCode },
                    })
                );
            },
            onMainMenu() {
                cleanupStingerRetry();
                document.removeEventListener("typebyte:stinger-retry-ended", onStingerRetryEnded);
                requestEndCurrentRoom();
            },
        });
        resultsVisible = true;
        maybeStartResultAudio();
    }

    /**
     * Releases a queued game-over once the winning boss hit or every fatal boss attack has landed.
     */
    function maybeReleaseQueuedGameOver() {
        if (!queuedGameOverDetail || gameOverFinalized) {
            return;
        }
        if (pendingWinningImpact || pendingFatalBossAttackIds.size > 0) {
            return;
        }

        const detail = queuedGameOverDetail;
        const seqId = matchSequenceId;
        scheduleHostAction(() => {
            finalizeHostGameOver(detail, seqId);
        }, FINAL_IMPACT_BEAT_MS);
    }

    function clearPendingHostTimers() {
        for (const id of activeHostTimers) {
            window.clearTimeout(id);
        }
        activeHostTimers.clear();
    }

    function cancelIntroAndCurtain() {
        if (activeIntroCancel) {
            const cancel = activeIntroCancel;
            activeIntroCancel = null;
            cancel();
        }
        if (introCurtainEl) {
            introCurtainEl.remove();
            introCurtainEl = null;
        }
    }

    /**
     * @param {() => void} fn
     * @param {number} delayMs
     */
    function scheduleHostAction(fn, delayMs) {
        const id = window.setTimeout(() => {
            activeHostTimers.delete(id);
            fn();
        }, Math.max(0, delayMs));
        activeHostTimers.add(id);
    }

    function closeExitModal() {
        exitModalOpen = false;
        setExitModalOpen(false);
    }

    document.addEventListener("codebox:typebyte-loading", (event) => {
        clearLoadingTimers();
        mainMenu.hidden = true;
        lobby.hidden = true;
        hostScreen.hidden = true;
        loadingScreen.hidden = false;
        loadingStartedAt = performance.now();

        const serverOffline = Boolean(event.detail?.serverOffline);
        if (loadingStatusText) {
            loadingStatusText.textContent = serverOffline
                ? "Server unavailable — check connection"
                : "Compiling encounter";
        }
        if (loadingCancelButton) {
            loadingCancelButton.hidden = !serverOffline;
        }
        if (!serverOffline) {
            loadingStallTimer = window.setTimeout(() => {
                loadingStallTimer = null;
                if (loadingScreen.hidden || window.codeboxRoom?.gameMode === "TypeByte") return;
                if (loadingStatusText) loadingStatusText.textContent = "Connecting to CodeBox server...";
                if (loadingCancelButton) loadingCancelButton.hidden = false;
            }, TYPEBYTE_LOADING_STALL_MS);
        }
    });

    function requestEndCurrentRoom() {
        const roomCode = window.codeboxRoom?.roomCode;
        if (!roomCode) {
            return;
        }

        document.dispatchEvent(
            new CustomEvent("codebox:end-room-request", {
                detail: { roomCode },
            })
        );
    }

    function openExitModal() {
        if (exitModalOpen) {
            return;
        }
        exitModalOpen = true;
        setExitModalOpen(true, {
            onResume() {
                exitModalOpen = false;
            },
            onExit() {
                exitModalOpen = false;
                requestEndCurrentRoom();
            },
        });
    }

    /**
     * Mounts the Host Battle Screen for a match payload (either immediately on replay
     * or at opacity 0 during the 2-second black curtain on initial start).
     *
     * @param {Record<string, any>} detail
     * @param {boolean} startHidden
     */
    function mountActiveHostBattle(detail, startHidden) {
        const players = Array.isArray(detail.players)
            ? detail.players
            : (window.codeboxRoom?.players || []);
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";

        // Clear lobby first so lobby.css scaling turns off before host-screen mounts.
        lobby.hidden = true;
        lobby.innerHTML = "";

        mountHostScreen(hostScreen, {
            roomCode,
            startHidden,
            boss: detail.boss || {
                id: "syntax-slime",
                name: "Syntax Slime",
                health: 100,
                maxHealth: 100,
            },
            players,
        });
        hostScreen.hidden = false;

        lastTimerSeconds = typeof detail.timerRemainingSeconds === "number"
            ? detail.timerRemainingSeconds
            : null;
        setTimer(hostScreen, lastTimerSeconds, detail.boss);

        if (typeof detail.cooldownSeconds === "number" && detail.cooldownSeconds > 0) {
            setCooldown(hostScreen, detail.cooldownSeconds, detail.boss);
        } else {
            setCooldown(hostScreen, 0);
        }
    }

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") {
            return;
        }

        if (!loadingScreen.hidden) {
            if (window.codeboxRoom?.gameMode !== "TypeByte") {
                event.preventDefault();
                cancelLoading();
            }
            return;
        }

        const isTypeByteVisible = window.codeboxRoom?.gameMode === "TypeByte"
            && (!lobby.hidden || !hostScreen.hidden);
        if (!isTypeByteVisible) {
            return;
        }

        event.preventDefault();

        if (exitModalOpen) {
            closeExitModal();
            return;
        }

        openExitModal();
    });

    document.addEventListener("codebox:room-created", (event) => {
        const room = event.detail;

        if (room.gameMode !== "TypeByte") {
            return;
        }

        if (!room.roomCode || !Number.isInteger(room.maxPlayers)) {
            console.error("Invalid TypeByte room information:", room);
            return;
        }

        clearLoadingTimers();
        if (loadingCancelButton) loadingCancelButton.hidden = true;
        if (loadingStatusText) loadingStatusText.textContent = "Compiling encounter";

        matchSequenceId += 1;
        resetPendingGameOverState();
        closeExitModal();
        cancelIntroAndCurtain();
        clearPendingHostTimers();
        clearHostTimers(hostScreen);

        mainMenu.hidden = true;
        hostScreen.hidden = true;
        hostScreen.innerHTML = "";
        window.codeboxRoom = { ...room, players: [] };

        hostAudio.stopAll();
        hostAudio.playLoop("lobbyLoop", 0.55);

        const revealLobby = () => {
            loadingTransitionTimer = null;
            loadingStartedAt = null;
            if (window.codeboxRoom?.gameMode !== "TypeByte" || window.codeboxRoom.roomCode !== room.roomCode) {
                loadingScreen.hidden = true;
                return;
            }
            mountLobby(
                lobby,
                room.roomCode,
                () => {
                    document.dispatchEvent(
                        new CustomEvent("codebox:start-game-request", {
                            detail: { roomCode: room.roomCode },
                        })
                    );
                },
                () => {
                    openExitModal();
                }
            );
            cleanupPlayerQr();
            cleanupPlayerQr = mountPlayerQr(
                lobby,
                room.playerUrl,
                room.roomCode,
                "typebyte"
            );
            renderPlayers(lobby, window.codeboxRoom.players || [], room.maxPlayers);
            lobby.hidden = false;
            loadingScreen.hidden = true;
        };

        if (loadingStartedAt !== null) {
            const remainingDuration = Math.max(
                0,
                TYPEBYTE_LOADING_MIN_DURATION_MS - (performance.now() - loadingStartedAt)
            );
            loadingTransitionTimer = window.setTimeout(revealLobby, remainingDuration);
        } else {
            revealLobby();
        }
    });

    document.addEventListener("codebox:player-joined", (event) => {
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        console.log("TypeByte player joined:", update);

        window.codeboxRoom.players = update.players;
        if (!lobby.hidden) {
            renderPlayers(lobby, update.players, update.maxPlayers);
        }
    });

    document.addEventListener("codebox:player-left", (event) => {
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        console.log("TypeByte player left lobby:", update);

        window.codeboxRoom.players = update.players;
        if (!lobby.hidden) {
            renderPlayers(lobby, update.players, update.maxPlayers);
        }
    });

    // Hide and clear TypeByte screens so root rem scaling turns off
    document.addEventListener("codebox:room-ended", () => {
        if (lobby.hidden && hostScreen.hidden && loadingScreen.hidden) {
            return;
        }

        clearLoadingTimers();
        loadingStartedAt = null;
        loadingScreen.hidden = true;
        if (loadingCancelButton) loadingCancelButton.hidden = true;
        if (loadingStatusText) loadingStatusText.textContent = "Compiling encounter";
        matchSequenceId += 1;
        resetPendingGameOverState();
        closeExitModal();
        cancelIntroAndCurtain();
        clearPendingHostTimers();
        clearHostTimers(hostScreen);
        hostAudio.stopAll();
        lastTimerSeconds = null;
        cleanupPlayerQr();
        cleanupPlayerQr = () => {};

        lobby.hidden = true;
        lobby.innerHTML = "";
        hostScreen.hidden = true;
        hostScreen.innerHTML = "";
        mainMenu.hidden = false;
        window.codeboxRoom = null;
    });

    document.addEventListener("typebyte:player-language-updated", (event) => {
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const update = event.detail;
        window.codeboxRoom.players = update.players;
        if (!lobby.hidden) {
            renderPlayers(lobby, update.players, update.maxPlayers);
        }
    });

    document.addEventListener("codebox:game-started", (event) => {
        const detail = event.detail || {};
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const fromLobby = !lobby.hidden;
        const isReplayOnHost = !hostScreen.hidden && Boolean(detail.isReplay);
        if (!fromLobby && !isReplayOnHost) {
            return;
        }

        const currentSeq = ++matchSequenceId;
        resetPendingGameOverState();
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";

        console.log("TypeByte game started:", detail);

        closeExitModal();
        cancelIntroAndCurtain();
        clearPendingHostTimers();
        clearHostTimers(hostScreen);

        // Stop Lobby loop and any previous Result/Stinger audio immediately on start
        hostAudio.stop("lobbyLoop");
        hostAudio.stop("resultAudio");
        hostAudio.stop("winner");
        hostAudio.stop("gameOver");
        hostAudio.stop("bgAudio");

        if (detail.phase === "INTRO" && fromLobby) {
            const seq = playStartingSequence(lobby);
            activeIntroCancel = seq.cancel;

            seq.promise.then((completed) => {
                if (activeIntroCancel === seq.cancel) {
                    activeIntroCancel = null;
                }
                if (!completed || currentSeq !== matchSequenceId) {
                    return;
                }

                // Pure black hold for 2 seconds
                const curtain = document.createElement("div");
                curtain.id = "tb-intro-curtain";
                curtain.className = "tb-intro-curtain";
                document.body.appendChild(curtain);
                introCurtainEl = curtain;
                void curtain.offsetWidth;
                curtain.classList.add("is-black");

                scheduleHostAction(() => {
                    if (currentSeq !== matchSequenceId) {
                        return;
                    }

                    // Mount Host Screen at opacity 0, remove black curtain, then slowly fade in over 1 second
                    mountActiveHostBattle(detail, true);

                    if (introCurtainEl) {
                        introCurtainEl.remove();
                        introCurtainEl = null;
                    }

                    fadeInHostScreen(hostScreen);

                    // Once 1-second fade-in finishes, tell server to begin the synchronized countdown
                    scheduleHostAction(() => {
                        if (currentSeq !== matchSequenceId) {
                            return;
                        }
                        if (roomCode) {
                            document.dispatchEvent(
                                new CustomEvent("typebyte:intro-complete", {
                                    detail: { roomCode },
                                })
                            );
                        }
                    }, HOST_FADE_IN_MS);
                }, BLACK_HOLD_MS);
            });
            return;
        }

        // Replay (or non-intro start): mount Host Screen immediately and begin countdown + bg-audio
        mountActiveHostBattle(detail, false);
        hostAudio.playSfx("countdown", { volume: 0.85 });
        hostAudio.playLoop("bgAudio", 0.5);
    });

    document.addEventListener("typebyte:cooldown-start", (event) => {
        if (window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};

        // Safety fallback if server intro timeout elapsed before Host finished fading in
        if (hostScreen.hidden && !lobby.hidden) {
            cancelIntroAndCurtain();
            mountActiveHostBattle(detail, false);
        }

        if (hostScreen.hidden) {
            return;
        }

        if (typeof detail.cooldownSeconds === "number" && detail.cooldownSeconds > 0) {
            setCooldown(hostScreen, detail.cooldownSeconds, detail.boss);
        }
        if (typeof detail.timerRemainingSeconds === "number") {
            lastTimerSeconds = detail.timerRemainingSeconds;
            setTimer(hostScreen, lastTimerSeconds, detail.boss);
        }

        hostAudio.playSfx("countdown", { volume: 0.85 });
        hostAudio.playLoop("bgAudio", 0.5);
    });

    document.addEventListener("typebyte:cooldown-tick", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            setCooldown(hostScreen, detail.remainingSeconds);
        }
    });

    document.addEventListener("typebyte:round-start", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        setCooldown(hostScreen, 0);
        if (typeof detail.timerRemainingSeconds === "number") {
            lastTimerSeconds = detail.timerRemainingSeconds;
            setTimer(hostScreen, lastTimerSeconds, detail.boss);
        }
        hostAudio.playLoop("bgAudio", 0.5);
    });

    document.addEventListener("typebyte:timer-tick", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (typeof detail.remainingSeconds === "number") {
            lastTimerSeconds = detail.remainingSeconds;
            setTimer(hostScreen, lastTimerSeconds);
        }
    });

    // Player attack: wait for the word to exit the top of the player's phone, then chip it up to the boss
    document.addEventListener("typebyte:player-attack", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const handoffDelayMs = typeof detail.handoffDelayMs === "number" ? detail.handoffDelayMs : 0;
        const isWinningAttack = Boolean(detail.gameOver);
        if (isWinningAttack) {
            pendingWinningImpact = true;
        }

        scheduleHostAction(() => {
            if (hostScreen.hidden) {
                return;
            }
            triggerPlayerAttack(hostScreen, detail.playerId, detail.syntax, () => {
                if (detail.boss && typeof detail.boss.health === "number") {
                    setBossHealth(hostScreen, detail.boss.health, detail.boss.maxHealth);
                    if (lastTimerSeconds !== null) {
                        setTimer(hostScreen, lastTimerSeconds, detail.boss);
                    }
                    if (detail.phaseChanged) {
                        showPhaseBanner(hostScreen, detail.boss);
                    }
                }
                if (isWinningAttack) {
                    pendingWinningImpact = false;
                    maybeReleaseQueuedGameOver();
                }
            });
        }, handoffDelayMs);
    });

    // Boss counterattack / turn AoE: fire down the Host lane and ack server on impact to release Player UI attack
    document.addEventListener("typebyte:boss-attack", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const detail = event.detail || {};
        const roomCode = detail.roomCode || window.codeboxRoom?.roomCode || "";
        const isFatalAttack = Boolean(detail.gameOver);
        const attackKey = detail.attackId || `boss-${detail.playerId}-${Date.now()}-${Math.random()}`;
        if (isFatalAttack) {
            pendingFatalBossAttackIds.add(attackKey);
        }

        triggerBossAttack(hostScreen, detail.playerId, detail.attackText, () => {
            if (detail.attackId && roomCode) {
                document.dispatchEvent(
                    new CustomEvent("typebyte:boss-attack-handoff", {
                        detail: {
                            roomCode,
                            attackId: detail.attackId,
                        },
                    })
                );
            }
            if (detail.defeated) {
                setPlayerDefeated(hostScreen, detail.playerId, true);
            }
            if (isFatalAttack) {
                pendingFatalBossAttackIds.delete(attackKey);
                maybeReleaseQueuedGameOver();
            }
        });
    });

    document.addEventListener("typebyte:player-disconnected", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (detail.playerId) {
            setPlayerDisconnected(hostScreen, detail.playerId, true);
        }
    });

    document.addEventListener("typebyte:player-rejoined", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }
        const detail = event.detail || {};
        if (detail.playerId) {
            setPlayerDisconnected(hostScreen, detail.playerId, false);
        }
        if (Array.isArray(detail.players)) {
            for (let i = 0; i < detail.players.length; i++) {
                const p = detail.players[i];
                if (p && p.playerId) {
                    setPlayerDisconnected(hostScreen, p.playerId, Boolean(p.disconnected));
                }
            }
        }
    });

    document.addEventListener("typebyte:game-over", (event) => {
        if (hostScreen.hidden || window.codeboxRoom?.gameMode !== "TypeByte") {
            return;
        }

        const currentSeq = matchSequenceId;
        const detail = event.detail || {};
        queuedGameOverDetail = detail;

        if (!pendingWinningImpact && pendingFatalBossAttackIds.size === 0) {
            scheduleHostAction(() => {
                finalizeHostGameOver(detail, currentSeq);
            }, FINAL_IMPACT_BEAT_MS);
            return;
        }

        // Safety fallback so Results still show even if the tab is backgrounded during animation
        scheduleHostAction(() => {
            finalizeHostGameOver(detail, currentSeq);
        }, GAME_OVER_IMPACT_FALLBACK_MS);
    });
}

initializeTypeByteLobby();
