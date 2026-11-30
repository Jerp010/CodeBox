#!/usr/bin/env node
/**
 * CodeBox Stability Soak Test Script (default: 1 continuous hour)
 *
 * Continuously exercises TypeByte, CodeBlock, and Alt+C4 game sessions,
 * mid-game disconnects/rejoins, room cleanup, a persistent 1-hour WebSocket
 * connection, round-trip latency, and server memory (RSS) to verify
 * crash-free operation for up to 1 continuous hour.
 *
 * Usage:
 *   node scripts/soak-stability.cjs --minutes=1                  (quick dry run)
 *   node scripts/soak-stability.cjs --minutes=60                 (full 1-hour test)
 *   node scripts/soak-stability.cjs --minutes=60 --log=soak.csv  (with CSV telemetry)
 *   node scripts/soak-stability.cjs --minutes=60 --url=wss://... (against running/ngrok server)
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { performance } = require("node:perf_hooks");
const WebSocket = require("ws");

function parseArgs(argv) {
    const options = {
        url: null,
        minutes: 60,
        intervalSec: null,
        latencyLimitMs: 200,
        logPath: null,
        reportPath: null,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith("--url=")) {
            options.url = arg.slice("--url=".length).trim();
        } else if (arg.startsWith("--minutes=")) {
            const parsed = Number(arg.slice("--minutes=".length));
            if (Number.isFinite(parsed) && parsed > 0) {
                options.minutes = parsed;
            }
        } else if (arg.startsWith("--interval=")) {
            const parsed = Number(arg.slice("--interval=".length));
            if (Number.isFinite(parsed) && parsed >= 5) {
                options.intervalSec = parsed;
            }
        } else if (arg.startsWith("--latency-limit=")) {
            const parsed = Number(arg.slice("--latency-limit=".length));
            if (Number.isFinite(parsed) && parsed > 0) {
                options.latencyLimitMs = parsed;
            }
        } else if (arg.startsWith("--log=")) {
            options.logPath = arg.slice("--log=".length).trim();
        } else if (arg.startsWith("--report=")) {
            options.reportPath = arg.slice("--report=".length).trim();
        } else if (arg === "--help" || arg === "-h") {
            console.log(
                "Usage: node scripts/soak-stability.cjs [--minutes=60] [--url=ws://...] [--interval=60] [--latency-limit=200] [--log=soak.csv] [--report=soak-report.md]"
            );
            process.exit(0);
        }
    }

    if (options.intervalSec === null) {
        options.intervalSec = options.minutes <= 2 ? 15 : 60;
    }

    return options;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
        return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
    }
    return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function getProcessRssMb(pid) {
    if (!pid) return null;

    // Fast path on Linux: read VmRSS from /proc/<pid>/status
    try {
        const statusText = fs.readFileSync(`/proc/${pid}/status`, "utf8");
        const match = statusText.match(/^VmRSS:\s+(\d+)\s+kB/m);
        if (match) {
            return Number(match[1]) / 1024;
        }
    } catch {
        // Fallback to `ps` on macOS/BSD or if /proc is unavailable
    }

    try {
        const out = execFileSync("ps", ["-o", "rss=", "-p", String(pid)], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
        }).trim();
        const kb = Number(out);
        if (Number.isFinite(kb) && kb > 0) {
            return kb / 1024;
        }
    } catch {
        return null;
    }
    return null;
}

function startLocalServer(onFatalCrash) {
    return new Promise((resolve, reject) => {
        const wsModulePath = path.join(__dirname, "..", "server", "networking", "websocket.js");
        const bootCode = [
            `const { server } = require(${JSON.stringify(wsModulePath)});`,
            `server.listen(0, "127.0.0.1", () => {`,
            `  console.log("CODEBOX_TEST_PORT:" + server.address().port);`,
            `});`,
        ].join("\n");

        const child = spawn(process.execPath, ["-e", bootCode], {
            cwd: path.join(__dirname, ".."),
            stdio: ["ignore", "pipe", "pipe"],
        });

        let started = false;
        let stopping = false;
        let stderrBuffer = "";

        const startupTimer = setTimeout(() => {
            if (!started) {
                child.kill("SIGTERM");
                reject(new Error("Timed out starting isolated local CodeBox server."));
            }
        }, 10000);

        child.stdout.on("data", (chunk) => {
            const text = chunk.toString();
            const match = text.match(/CODEBOX_TEST_PORT:(\d+)/);
            if (!started && match) {
                started = true;
                clearTimeout(startupTimer);
                const port = Number(match[1]);
                resolve({
                    child,
                    pid: child.pid,
                    url: `ws://127.0.0.1:${port}`,
                    stop() {
                        stopping = true;
                        return new Promise((done) => {
                            if (child.exitCode !== null || child.killed) {
                                done();
                                return;
                            }
                            child.once("exit", () => done());
                            child.kill("SIGTERM");
                            setTimeout(() => {
                                if (child.exitCode === null) child.kill("SIGKILL");
                                done();
                            }, 3000);
                        });
                    },
                });
            }
        });

        child.stderr.on("data", (chunk) => {
            const text = chunk.toString();
            stderrBuffer += text;
            if (
                started &&
                !stopping &&
                /Uncaught|UnhandledPromiseRejection|FATAL ERROR|RangeError|ReferenceError|TypeError/i.test(text)
            ) {
                onFatalCrash(`Fatal server stderr detected: ${text.trim()}`);
            }
        });

        child.once("exit", (code, signal) => {
            if (!started) {
                clearTimeout(startupTimer);
                reject(
                    new Error(
                        `Local server exited before startup (code=${code}, signal=${signal}). ${stderrBuffer.trim()}`
                    )
                );
                return;
            }
            if (!stopping) {
                onFatalCrash(
                    `Local server exited unexpectedly during soak test (code=${code}, signal=${signal}).`
                );
            }
        });
    });
}

function connectClient(targetUrl, label) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(targetUrl);
        const queue = [];
        const waiters = [];

        function deliver(msg) {
            for (let i = 0; i < waiters.length; i++) {
                const waiter = waiters[i];
                if (waiter.predicate(msg)) {
                    waiters.splice(i, 1);
                    clearTimeout(waiter.timer);
                    waiter.resolve(msg);
                    return;
                }
            }
            queue.push(msg);
            // Keep queue bounded in long-lived sessions
            if (queue.length > 200) {
                queue.shift();
            }
        }

        ws.on("message", (raw) => {
            try {
                deliver(JSON.parse(raw.toString()));
            } catch {
                // Ignore plain-text welcome frame
            }
        });

        const client = {
            label,
            ws,
            waitFor(predicate, timeoutMs = 15000) {
                for (let i = 0; i < queue.length; i++) {
                    if (predicate(queue[i])) {
                        return Promise.resolve(queue.splice(i, 1)[0]);
                    }
                }
                return new Promise((res, rej) => {
                    const timer = setTimeout(() => {
                        const idx = waiters.indexOf(entry);
                        if (idx !== -1) waiters.splice(idx, 1);
                        const types = [];
                        for (let j = 0; j < queue.length; j++) {
                            types.push(queue[j].type || "unknown");
                        }
                        rej(
                            new Error(
                                `[${label}] Timed out waiting (${timeoutMs}ms). Buffered: ${types.slice(-10).join(", ")}`
                            )
                        );
                    }, timeoutMs);
                    const entry = { predicate, resolve: res, timer };
                    waiters.push(entry);
                });
            },
            async request(payload, predicate, timeoutMs = 15000) {
                const start = performance.now();
                const replyPromise = this.waitFor(predicate, timeoutMs);
                ws.send(JSON.stringify(payload));
                const reply = await replyPromise;
                return { reply, rttMs: performance.now() - start };
            },
            ping(timeoutMs = 5000) {
                return new Promise((res, rej) => {
                    const start = performance.now();
                    const timer = setTimeout(() => {
                        ws.removeListener("pong", onPong);
                        rej(new Error(`[${label}] Ping timed out after ${timeoutMs}ms`));
                    }, timeoutMs);
                    function onPong() {
                        clearTimeout(timer);
                        res(performance.now() - start);
                    }
                    ws.once("pong", onPong);
                    ws.ping();
                });
            },
            close() {
                if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
                    ws.close();
                }
            },
        };

        const openTimer = setTimeout(() => {
            ws.terminate();
            reject(new Error(`[${label}] Connection timeout`));
        }, 10000);

        ws.once("open", () => {
            clearTimeout(openTimer);
            resolve(client);
        });

        ws.once("error", (err) => {
            clearTimeout(openTimer);
            reject(err);
        });
    });
}

function closeAll(clients) {
    for (let i = 0; i < clients.length; i++) {
        clients[i].close();
    }
}

function summarize(samples, limitMs) {
    if (samples.length === 0) {
        return { count: 0, min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0, overLimit: 0 };
    }
    const sorted = samples.slice().sort((a, b) => a - b);
    let sum = 0;
    let overLimit = 0;
    for (let i = 0; i < sorted.length; i++) {
        sum += sorted[i];
        if (sorted[i] >= limitMs) overLimit += 1;
    }
    function pct(p) {
        const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
        return sorted[idx];
    }
    return {
        count: sorted.length,
        min: sorted[0],
        avg: sum / sorted.length,
        p50: pct(50),
        p95: pct(95),
        p99: pct(99),
        max: sorted[sorted.length - 1],
        overLimit,
    };
}

async function runTypeByteCycle(targetUrl, cycleNum, recordRtt, shouldStop) {
    const sockets = [];
    const languages = ["python", "javascript", "java", "cpp"];
    const playerCount = cycleNum % 2 === 0 ? 8 : 4;
    const host = await connectClient(targetUrl, `tb-host-${cycleNum}`);
    sockets.push(host);

    try {
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "TypeByte" },
            (m) => m.type === "ROOM_CREATED"
        );
        recordRtt(created.rttMs);
        const roomCode = created.reply.roomCode;

        const players = [];
        for (let i = 0; i < playerCount; i++) {
            const c = await connectClient(targetUrl, `tb-p${i + 1}-${cycleNum}`);
            sockets.push(c);
            const joined = await c.request(
                { type: "JOIN_ROOM", roomCode, playerName: `SoakTB${i + 1}` },
                (m) => m.type === "JOIN_SUCCESS"
            );
            recordRtt(joined.rttMs);
            players.push({ client: c, playerId: joined.reply.playerId, challenge: null });
        }

        for (let i = 0; i < players.length; i++) {
            const res = await players[i].client.request(
                { type: "SELECT_LANGUAGE", roomCode, language: languages[i % languages.length] },
                (m) => m.type === "LANGUAGE_SELECTED"
            );
            recordRtt(res.rttMs);
        }

        // Wait for GAME_STARTED on all players
        const playerStartPromises = [];
        for (let i = 0; i < players.length; i++) {
            playerStartPromises.push(players[i].client.waitFor((m) => m.type === "GAME_STARTED"));
        }
        const started = await host.request(
            { type: "START_GAME", roomCode },
            (m) => m.type === "GAME_STARTED"
        );
        recordRtt(started.rttMs);

        const startMsgs = await Promise.all(playerStartPromises);
        for (let i = 0; i < players.length; i++) {
            players[i].challenge = startMsgs[i].challenge;
        }

        const roundStartPromise = host.waitFor((m) => m.type === "TYPEBYTE_ROUND_START", 12000);
        const introAck = await host.request(
            { type: "TYPEBYTE_INTRO_COMPLETE", roomCode },
            (m) => m.type === "TYPEBYTE_COOLDOWN_START"
        );
        recordRtt(introAck.rttMs);
        await roundStartPromise;

        // Play until boss defeated or cap at 30 submissions
        let gameOver = false;
        let submissions = 0;
        let testedRejoin = false;

        while (!gameOver && submissions < 30 && !shouldStop()) {
            for (let i = 0; i < players.length && !gameOver && submissions < 30 && !shouldStop(); i++) {
                const p = players[i];
                if (!p.challenge) continue;

                // Exercise a mid-game disconnect + rejoin once per match
                if (!testedRejoin && submissions === 3 && i === 0) {
                    testedRejoin = true;
                    p.client.close();
                    await sleep(60);
                    const fresh = await connectClient(targetUrl, `tb-rejoin-${cycleNum}`);
                    sockets.push(fresh);
                    const rejoined = await fresh.request(
                        { type: "TYPEBYTE_REJOIN", roomCode, playerId: p.playerId },
                        (m) => m.type === "TYPEBYTE_REJOIN_SUCCESS"
                    );
                    recordRtt(rejoined.rttMs);
                    p.client = fresh;
                    p.challenge = rejoined.reply.challenge || null;
                    continue;
                }

                const sendWrong = submissions === 2;
                submissions += 1;

                if (!sendWrong) {
                    const sub = await p.client.request(
                        {
                            type: "TYPEBYTE_SUBMIT_CODE",
                            roomCode,
                            typed: p.challenge.syntax,
                            challengeId: p.challenge.id,
                        },
                        (m) => m.type === "TYPEBYTE_PLAYER_ATTACK"
                    );
                    recordRtt(sub.rttMs);
                    p.challenge = sub.reply.nextChallenge || null;
                    if (sub.reply.gameOver) {
                        gameOver = true;
                    }
                } else {
                    const hostAttackPromise = host.waitFor(
                        (m) => m.type === "TYPEBYTE_BOSS_ATTACK" && m.playerId === p.playerId
                    );
                    const sub = await p.client.request(
                        {
                            type: "TYPEBYTE_SUBMIT_CODE",
                            roomCode,
                            typed: "invalid_syntax(((",
                            challengeId: p.challenge.id,
                        },
                        (m) => m.type === "TYPEBYTE_CHALLENGE_UPDATE"
                    );
                    recordRtt(sub.rttMs);
                    p.challenge = sub.reply.challenge || null;

                    const hostAttack = await hostAttackPromise;
                    const handoffStart = performance.now();
                    const playerAttackPromise = p.client.waitFor(
                        (m) => m.type === "TYPEBYTE_BOSS_ATTACK" && m.attackId === hostAttack.attackId
                    );
                    host.ws.send(
                        JSON.stringify({
                            type: "TYPEBYTE_BOSS_ATTACK_HANDOFF",
                            roomCode,
                            attackId: hostAttack.attackId,
                        })
                    );
                    await playerAttackPromise;
                    recordRtt(performance.now() - handoffStart);
                }
            }
        }

        // Exercise TYPEBYTE_PLAY_AGAIN when boss was defeated and time remains
        if (gameOver && cycleNum % 2 === 0 && !shouldStop()) {
            const rematch = await host.request(
                { type: "TYPEBYTE_PLAY_AGAIN", roomCode },
                (m) => m.type === "GAME_STARTED" && m.isReplay === true
            );
            recordRtt(rematch.rttMs);
        }

        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        recordRtt(ended.rttMs);
    } finally {
        closeAll(sockets);
    }
}

async function runCodeBlockCycle(targetUrl, cycleNum, recordRtt, remainingMs, shouldStop) {
    const sockets = [];
    const playerCount = cycleNum % 2 === 0 ? 8 : 4;
    const host = await connectClient(targetUrl, `cb-host-${cycleNum}`);
    sockets.push(host);

    try {
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "CodeBlock" },
            (m) => m.type === "ROOM_CREATED"
        );
        recordRtt(created.rttMs);
        const roomCode = created.reply.roomCode;

        const players = [];
        for (let i = 0; i < playerCount; i++) {
            const c = await connectClient(targetUrl, `cb-p${i + 1}-${cycleNum}`);
            sockets.push(c);
            const joined = await c.request(
                { type: "JOIN_ROOM", roomCode, playerName: `SoakCB${i + 1}` },
                (m) => m.type === "JOIN_SUCCESS"
            );
            recordRtt(joined.rttMs);
            players.push({ client: c, playerId: joined.reply.playerId });
        }

        const langs = ["python", "javascript", "java"];
        const settingsRes = await host.request(
            {
                type: "UPDATE_SETTINGS",
                roomCode,
                settings: {
                    difficulty: "normal",
                    language: langs[cycleNum % langs.length],
                    timePerQuestion: 15,
                    questionsPerRound: 3,
                    roundTwists: true,
                },
            },
            (m) => m.type === "SETTINGS_UPDATED"
        );
        recordRtt(settingsRes.rttMs);

        for (let i = 1; i < players.length; i++) {
            const targetPlayer = players[i];
            const readyRes = await targetPlayer.client.request(
                { type: "PLAYER_READY", roomCode, ready: true },
                (m) =>
                    m.type === "PLAYER_READY_UPDATED" &&
                    m.playerId === targetPlayer.playerId &&
                    m.ready === true
            );
            recordRtt(readyRes.rttMs);
        }

        // Start CodeBlock (sent by lobby_host, i.e., players[0])
        const started = await players[0].client.request(
            { type: "CODEBLOCK_START", roomCode },
            (m) => m.type === "CODEBLOCK_PHASE" && m.phase === "instructions"
        );
        recordRtt(started.rttMs);

        // Exercise mid-game disconnect + CODEBLOCK_REJOIN
        players[1].client.close();
        await sleep(60);
        const rejoinedClient = await connectClient(targetUrl, `cb-rejoin-${cycleNum}`);
        sockets.push(rejoinedClient);
        const rejoinRes = await rejoinedClient.request(
            { type: "CODEBLOCK_REJOIN", roomCode, playerId: players[1].playerId },
            (m) => m.type === "JOIN_SUCCESS" && m.rejoined === true
        );
        recordRtt(rejoinRes.rttMs);
        players[1].client = rejoinedClient;

        // If enough time remains in the soak window, wait for Q1 (~20s) and lock answers
        if (remainingMs > 30000 && !shouldStop()) {
            await host.waitFor(
                (m) => m.type === "CODEBLOCK_PHASE" && m.phase === "question_active",
                26000
            );
            const options = ["A", "B", "C", "D"];
            for (let i = 0; i < players.length; i++) {
                const ans = await players[i].client.request(
                    {
                        type: "CODEBLOCK_ANSWER",
                        roomCode,
                        optionId: options[i % options.length],
                    },
                    (m) => m.type === "CODEBLOCK_ANSWER_LOCKED"
                );
                recordRtt(ans.rttMs);
            }
        }

        const returned = await host.request(
            { type: "CODEBLOCK_RETURN_TO_LOBBY", roomCode },
            (m) => m.type === "CODEBLOCK_PHASE" && m.phase === "lobby"
        );
        recordRtt(returned.rttMs);

        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        recordRtt(ended.rttMs);
    } finally {
        closeAll(sockets);
    }
}

async function runAltC4Cycle(targetUrl, cycleNum, recordRtt, shouldStop) {
    const sockets = [];
    let seq = 0;

    function sendAction(client, state, type, payload = {}) {
        const id = `soak-${cycleNum}-${++seq}`;
        return client.request(
            {
                v: 1,
                id,
                type,
                roomId: state.roomId,
                roundNo: state.round ? state.round.roundNo : 0,
                payload,
            },
            (m) => m.id === id
        );
    }

    const host = await connectClient(targetUrl, `ac4-host-${cycleNum}`);
    sockets.push(host);

    try {
        const handshakePromise = host.waitFor((m) => m.type === "joined");
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "AltC4" },
            (m) => m.type === "ROOM_CREATED"
        );
        recordRtt(created.rttMs);
        const roomCode = created.reply.roomCode;
        const handshake = await handshakePromise;
        const state = handshake.payload.lobbyState;

        const p1 = await connectClient(targetUrl, `ac4-p1-${cycleNum}`);
        const p2 = await connectClient(targetUrl, `ac4-p2-${cycleNum}`);
        sockets.push(p1, p2);

        const j1 = await p1.request(
            { type: "JOIN_ROOM", roomCode, playerName: "Alpha" },
            (m) => m.type === "JOIN_SUCCESS"
        );
        const j2 = await p2.request(
            { type: "JOIN_ROOM", roomCode, playerName: "Beta" },
            (m) => m.type === "JOIN_SUCCESS"
        );
        recordRtt(j1.rttMs);
        recordRtt(j2.rttMs);

        const settingsRes = await host.request(
            {
                type: "APPLY_ALT_C4_SETTINGS",
                roomCode,
                settings: { durationMinutes: 5, panels: 3, language: "java" },
            },
            (m) => m.type === "ALT_C4_SETTINGS_SHARED"
        );
        recordRtt(settingsRes.rttMs);

        const r1 = await sendAction(p1, state, "set_ready", { ready: true });
        const r2 = await sendAction(p2, state, "set_ready", { ready: true });
        recordRtt(r1.rttMs);
        recordRtt(r2.rttMs);

        const started = await sendAction(host, state, "start_round", {});
        recordRtt(started.rttMs);

        for (let i = 0; i < 5 && !shouldStop(); i++) {
            const hb = await sendAction(host, state, "heartbeat", {});
            recordRtt(hb.rttMs);
            await sleep(50);
        }

        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        recordRtt(ended.rttMs);
    } finally {
        closeAll(sockets);
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    const durationMs = Math.round(options.minutes * 60 * 1000);
    const intervalMs = Math.round(options.intervalSec * 1000);

    let spawnedServer = null;
    let targetUrl = options.url;
    let stopRequested = false;
    let fatalCrashReason = null;

    process.on("SIGINT", () => {
        if (!stopRequested) {
            console.log("\nSIGINT received — finishing current step and printing summary...");
            stopRequested = true;
        }
    });

    const stats = {
        cyclesTypeByte: 0,
        cyclesCodeBlock: 0,
        cyclesAltC4: 0,
        errors: [],
        allRttSamples: [],
        windowRttSamples: [],
        startRssMb: null,
        peakRssMb: null,
        endRssMb: null,
        persistentDropped: false,
    };

    function recordRtt(rttMs) {
        stats.allRttSamples.push(rttMs);
        stats.windowRttSamples.push(rttMs);
    }

    let persistentClient = null;
    let reporterTimer = null;

    try {
        if (!targetUrl) {
            console.log("No --url provided. Starting isolated local CodeBox server...");
            spawnedServer = await startLocalServer((reason) => {
                fatalCrashReason = reason;
                stopRequested = true;
            });
            targetUrl = spawnedServer.url;
        }

        if (options.logPath) {
            fs.writeFileSync(
                options.logPath,
                "timestamp,elapsed_sec,cycles_total,tb_cycles,cb_cycles,ac4_cycles,messages,errors,window_p95_ms,window_max_ms,server_rss_mb,persistent_ws\n"
            );
        }

        const startTime = Date.now();
        const deadline = startTime + durationMs;

        console.log("\nCodeBox Stability Soak Test");
        console.log(`Target:        ${targetUrl}`);
        console.log(`Duration:      ${options.minutes} min (${formatDuration(durationMs)})`);
        console.log(`Snapshot every:${options.intervalSec}s`);
        console.log(`RTT Limit:     < ${options.latencyLimitMs} ms`);
        if (options.logPath) {
            console.log(`CSV Log:       ${options.logPath}`);
        }
        console.log("");

        // Open one long-lived persistent WebSocket to verify it survives the full session
        persistentClient = await connectClient(targetUrl, "persistent-1h");
        persistentClient.ws.on("close", () => {
            if (!stopRequested && Date.now() < deadline) {
                stats.persistentDropped = true;
                stats.errors.push(
                    `[${formatDuration(Date.now() - startTime)}] Persistent WebSocket dropped unexpectedly`
                );
            }
        });

        if (spawnedServer) {
            stats.startRssMb = getProcessRssMb(spawnedServer.pid);
            stats.peakRssMb = stats.startRssMb;
        }

        async function logSnapshot() {
            const elapsedMs = Date.now() - startTime;
            if (persistentClient && persistentClient.ws.readyState === WebSocket.OPEN) {
                try {
                    const pingMs = await persistentClient.ping();
                    recordRtt(pingMs);
                } catch (err) {
                    stats.errors.push(`[${formatDuration(elapsedMs)}] Persistent ping failed: ${err.message}`);
                }
            }

            const rssMb = spawnedServer ? getProcessRssMb(spawnedServer.pid) : null;
            if (rssMb !== null) {
                if (stats.peakRssMb === null || rssMb > stats.peakRssMb) {
                    stats.peakRssMb = rssMb;
                }
                stats.endRssMb = rssMb;
            }

            const win = summarize(stats.windowRttSamples, options.latencyLimitMs);
            stats.windowRttSamples = [];

            const totalCycles = stats.cyclesTypeByte + stats.cyclesCodeBlock + stats.cyclesAltC4;
            const rssLabel = rssMb !== null ? `${rssMb.toFixed(1)} MB` : "N/A";
            const wsState =
                persistentClient && persistentClient.ws.readyState === WebSocket.OPEN ? "OPEN" : "CLOSED";

            console.log(
                `[${formatDuration(elapsedMs)} / ${formatDuration(durationMs)}] cycles=${totalCycles} (TB:${stats.cyclesTypeByte} CB:${stats.cyclesCodeBlock} AC4:${stats.cyclesAltC4}) msgs=${stats.allRttSamples.length} err=${stats.errors.length} | win p95=${win.p95.toFixed(2)}ms max=${win.max.toFixed(2)}ms | RSS=${rssLabel} | ws=${wsState}`
            );

            if (options.logPath) {
                const row = [
                    new Date().toISOString(),
                    Math.floor(elapsedMs / 1000),
                    totalCycles,
                    stats.cyclesTypeByte,
                    stats.cyclesCodeBlock,
                    stats.cyclesAltC4,
                    stats.allRttSamples.length,
                    stats.errors.length,
                    win.p95.toFixed(2),
                    win.max.toFixed(2),
                    rssMb !== null ? rssMb.toFixed(1) : "",
                    wsState,
                ].join(",");
                fs.appendFileSync(options.logPath, row + "\n");
            }
        }

        reporterTimer = setInterval(() => {
            void logSnapshot();
        }, intervalMs);

        let cycleIndex = 0;
        const shouldStop = () => stopRequested || Boolean(fatalCrashReason) || Date.now() >= deadline;

        while (!shouldStop()) {
            const modeSlot = cycleIndex % 3;
            const remainingMs = deadline - Date.now();
            try {
                if (modeSlot === 0) {
                    await runTypeByteCycle(targetUrl, cycleIndex, recordRtt, shouldStop);
                    stats.cyclesTypeByte += 1;
                } else if (modeSlot === 1) {
                    await runCodeBlockCycle(targetUrl, cycleIndex, recordRtt, remainingMs, shouldStop);
                    stats.cyclesCodeBlock += 1;
                } else {
                    await runAltC4Cycle(targetUrl, cycleIndex, recordRtt, shouldStop);
                    stats.cyclesAltC4 += 1;
                }
            } catch (err) {
                if (!stopRequested) {
                    const msg = `[${formatDuration(Date.now() - startTime)}] Cycle ${cycleIndex} failed: ${err.message}`;
                    stats.errors.push(msg);
                    console.error("  ERROR:", msg);
                }
            }
            cycleIndex += 1;
            if (!shouldStop()) {
                await sleep(250);
            }
        }

        clearInterval(reporterTimer);
        await logSnapshot();

        const totalElapsedMs = Date.now() - startTime;
        const overall = summarize(stats.allRttSamples, options.latencyLimitMs);
        const totalCycles = stats.cyclesTypeByte + stats.cyclesCodeBlock + stats.cyclesAltC4;
        const overRatio = overall.count > 0 ? overall.overLimit / overall.count : 0;

        console.log("\n================ STABILITY SOAK SUMMARY ================");
        console.log(`Elapsed Time:     ${formatDuration(totalElapsedMs)} (target: ${formatDuration(durationMs)})`);
        console.log(`Completed Cycles: ${totalCycles} (TypeByte=${stats.cyclesTypeByte}, CodeBlock=${stats.cyclesCodeBlock}, AltC4=${stats.cyclesAltC4})`);
        console.log(`Total WS Replies: ${overall.count}`);
        console.log(
            `Latency (ms):     min=${overall.min.toFixed(2)} avg=${overall.avg.toFixed(2)} p50=${overall.p50.toFixed(2)} p95=${overall.p95.toFixed(2)} p99=${overall.p99.toFixed(2)} max=${overall.max.toFixed(2)} (>=${options.latencyLimitMs}ms: ${overall.overLimit})`
        );
        if (stats.startRssMb !== null && stats.endRssMb !== null) {
            const delta = stats.endRssMb - stats.startRssMb;
            const sign = delta >= 0 ? "+" : "";
            console.log(
                `Server Memory:    start=${stats.startRssMb.toFixed(1)} MB | peak=${stats.peakRssMb.toFixed(1)} MB | end=${stats.endRssMb.toFixed(1)} MB (${sign}${delta.toFixed(1)} MB)`
            );
        }
        console.log(`Persistent WS:    ${stats.persistentDropped ? "DROPPED" : "STAYED CONNECTED"}`);
        console.log(`Server Crashes:   ${fatalCrashReason ? "YES - " + fatalCrashReason : "0"}`);
        console.log(`Cycle Errors:     ${stats.errors.length}`);
        console.log("========================================================");

        if (stats.errors.length > 0) {
            console.log("\nErrors recorded:");
            const shown = Math.min(stats.errors.length, 20);
            for (let i = 0; i < shown; i++) {
                console.log(`  - ${stats.errors[i]}`);
            }
        }

        const passed =
            !fatalCrashReason &&
            stats.errors.length === 0 &&
            !stats.persistentDropped &&
            totalCycles > 0 &&
            overall.p95 < options.latencyLimitMs &&
            overRatio <= 0.01;

        if (passed) {
            console.log("\nPASS: Zero crashes, zero errors, and latency stayed under limit.");
        } else {
            console.error("\nFAIL: Stability or latency criteria not met.");
            process.exitCode = 1;
        }

        if (options.reportPath) {
            const memSummary =
                stats.startRssMb !== null && stats.endRssMb !== null
                    ? `start=${stats.startRssMb.toFixed(1)} MB, peak=${stats.peakRssMb.toFixed(1)} MB, end=${stats.endRssMb.toFixed(1)} MB (${stats.endRssMb - stats.startRssMb >= 0 ? "+" : ""}${(stats.endRssMb - stats.startRssMb).toFixed(1)} MB)`
                    : "N/A (external server)";
            const mdLines = [
                "# CodeBox Stability Soak Test Report",
                "",
                `- **Date:** ${new Date().toISOString()}`,
                `- **Target:** \`${targetUrl}\``,
                `- **Duration:** ${formatDuration(totalElapsedMs)} (target: ${formatDuration(durationMs)})`,
                `- **Verdict:** **${passed ? "PASS" : "FAIL"}**`,
                "",
                "| Metric | Result |",
                "| --- | --- |",
                `| Completed Game Cycles | ${totalCycles} (TypeByte=${stats.cyclesTypeByte}, CodeBlock=${stats.cyclesCodeBlock}, Alt+C4=${stats.cyclesAltC4}) |`,
                `| Total WebSocket Replies | ${overall.count} |`,
                `| Round-Trip Latency | min=${overall.min.toFixed(2)} ms, avg=${overall.avg.toFixed(2)} ms, p50=${overall.p50.toFixed(2)} ms, p95=${overall.p95.toFixed(2)} ms, p99=${overall.p99.toFixed(2)} ms, max=${overall.max.toFixed(2)} ms (>=${options.latencyLimitMs}ms: ${overall.overLimit}) |`,
                `| Server Memory (RSS) | ${memSummary} |`,
                `| Persistent WebSocket | ${stats.persistentDropped ? "DROPPED" : "STAYED CONNECTED"} |`,
                `| Server Crashes | ${fatalCrashReason ? "YES — " + fatalCrashReason : "0"} |`,
                `| Cycle Errors | ${stats.errors.length} |`,
                "",
            ];
            if (options.logPath) {
                mdLines.push(`Minute-by-minute telemetry saved to \`${options.logPath}\`.`, "");
            }
            fs.writeFileSync(options.reportPath, mdLines.join("\n"));
            console.log(`Saved Markdown report to: ${options.reportPath}`);
        }
    } catch (error) {
        console.error("\nSoak test failed to run:", error.message);
        process.exitCode = 1;
    } finally {
        if (reporterTimer) clearInterval(reporterTimer);
        if (persistentClient) persistentClient.close();
        if (spawnedServer) {
            await spawnedServer.stop();
        }
    }
}

main();
