#!/usr/bin/env node
/**
 * CodeBox WebSocket Latency Verification Script
 *
 * Verifies that round-trip WebSocket messages stay consistently under 200 ms
 * across transport pings and real gameplay messages for TypeByte (8 players),
 * CodeBlock (8 players), and Alt+C4 (2 players).
 *
 * Usage:
 *   node scripts/verify-latency.cjs
 *   node scripts/verify-latency.cjs --url=ws://localhost:3000
 *   node scripts/verify-latency.cjs --url=wss://gecko-uphold-timothy.ngrok-free.dev
 *   node scripts/verify-latency.cjs --threshold=200 --pings=60 --out=latency-report.json
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { performance } = require("node:perf_hooks");
const WebSocket = require("ws");

function parseArgs(argv) {
    const options = {
        url: null,
        thresholdMs: 200,
        pingCount: 50,
        outPath: null,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith("--url=")) {
            options.url = arg.slice("--url=".length).trim();
        } else if (arg.startsWith("--threshold=")) {
            const parsed = Number(arg.slice("--threshold=".length));
            if (Number.isFinite(parsed) && parsed > 0) {
                options.thresholdMs = parsed;
            }
        } else if (arg.startsWith("--pings=")) {
            const parsed = Number(arg.slice("--pings=".length));
            if (Number.isInteger(parsed) && parsed > 0) {
                options.pingCount = parsed;
            }
        } else if (arg.startsWith("--out=")) {
            options.outPath = arg.slice("--out=".length).trim();
        } else if (arg === "--help" || arg === "-h") {
            console.log(
                "Usage: node scripts/verify-latency.cjs [--url=ws://...] [--threshold=200] [--pings=50] [--out=report.json]"
            );
            process.exit(0);
        }
    }

    return options;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function startLocalServer() {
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
        let stderrText = "";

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
                    url: `ws://127.0.0.1:${port}`,
                    stop() {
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
            stderrText += chunk.toString();
        });

        child.once("exit", (code) => {
            if (!started) {
                clearTimeout(startupTimer);
                reject(
                    new Error(
                        `Local server exited before startup (code ${code}). ${stderrText.trim()}`
                    )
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
        }

        ws.on("message", (raw) => {
            try {
                const parsed = JSON.parse(raw.toString());
                deliver(parsed);
            } catch {
                // Ignore the plain-text "Welcome to CodeBox!" greeting frame.
            }
        });

        const client = {
            label,
            ws,
            waitFor(predicate, timeoutMs = 10000) {
                for (let i = 0; i < queue.length; i++) {
                    if (predicate(queue[i])) {
                        return Promise.resolve(queue.splice(i, 1)[0]);
                    }
                }
                return new Promise((res, rej) => {
                    const timer = setTimeout(() => {
                        const idx = waiters.indexOf(entry);
                        if (idx !== -1) waiters.splice(idx, 1);
                        const seen = [];
                        for (let j = 0; j < queue.length; j++) {
                            seen.push(queue[j].type || "unknown");
                        }
                        rej(
                            new Error(
                                `[${label}] Timed out waiting for WS message (${timeoutMs}ms). Buffered: ${seen.join(", ")}`
                            )
                        );
                    }, timeoutMs);
                    const entry = { predicate, resolve: res, timer };
                    waiters.push(entry);
                });
            },
            async request(payload, predicate, timeoutMs = 10000) {
                const start = performance.now();
                const replyPromise = this.waitFor(predicate, timeoutMs);
                ws.send(JSON.stringify(payload));
                const reply = await replyPromise;
                const rttMs = performance.now() - start;
                return { reply, rttMs };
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
            reject(new Error(`[${label}] Timed out connecting to ${targetUrl}`));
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

function summarizeSamples(samples, thresholdMs) {
    if (samples.length === 0) {
        return {
            count: 0,
            min: 0,
            avg: 0,
            p50: 0,
            p95: 0,
            p99: 0,
            max: 0,
            overThreshold: 0,
        };
    }

    const sorted = samples.slice().sort((a, b) => a - b);
    let sum = 0;
    let overThreshold = 0;
    for (let i = 0; i < sorted.length; i++) {
        sum += sorted[i];
        if (sorted[i] >= thresholdMs) {
            overThreshold += 1;
        }
    }

    function percentile(p) {
        const index = Math.min(
            sorted.length - 1,
            Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
        );
        return sorted[index];
    }

    return {
        count: sorted.length,
        min: sorted[0],
        avg: sum / sorted.length,
        p50: percentile(50),
        p95: percentile(95),
        p99: percentile(99),
        max: sorted[sorted.length - 1],
        overThreshold,
    };
}

function fmt(n) {
    return n.toFixed(2);
}

async function measureTransportPings(targetUrl, pingCount) {
    const samples = [];
    const client = await connectClient(targetUrl, "ping-probe");
    try {
        // Warm up 2 pings so TLS/TCP handshake jitter doesn't skew results.
        await client.ping();
        await client.ping();

        for (let i = 0; i < pingCount; i++) {
            const rtt = await client.ping();
            samples.push(rtt);
            await sleep(25);
        }
    } finally {
        client.close();
    }
    return samples;
}

async function measureTypeByte(targetUrl) {
    const lobbySamples = [];
    const gameplaySamples = [];
    const sockets = [];
    const languages = ["python", "javascript", "java", "cpp"];

    const host = await connectClient(targetUrl, "tb-host");
    sockets.push(host);

    try {
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "TypeByte" },
            (m) => m.type === "ROOM_CREATED"
        );
        lobbySamples.push(created.rttMs);
        const roomCode = created.reply.roomCode;

        // Join max 8 players
        const players = [];
        for (let i = 0; i < 8; i++) {
            const p = await connectClient(targetUrl, `tb-p${i + 1}`);
            sockets.push(p);
            const joined = await p.request(
                { type: "JOIN_ROOM", roomCode, playerName: `TBPlayer${i + 1}` },
                (m) => m.type === "JOIN_SUCCESS"
            );
            lobbySamples.push(joined.rttMs);
            players.push({
                client: p,
                playerId: joined.reply.playerId,
                challenge: null,
            });
        }

        // All 8 players select languages
        for (let i = 0; i < players.length; i++) {
            const lang = languages[i % languages.length];
            const res = await players[i].client.request(
                { type: "SELECT_LANGUAGE", roomCode, language: lang },
                (m) => m.type === "LANGUAGE_SELECTED"
            );
            lobbySamples.push(res.rttMs);
        }

        // Start game & capture initial challenges for each player
        const startPromises = [];
        for (let i = 0; i < players.length; i++) {
            startPromises.push(
                players[i].client.waitFor((m) => m.type === "GAME_STARTED")
            );
        }

        const started = await host.request(
            { type: "START_GAME", roomCode },
            (m) => m.type === "GAME_STARTED"
        );
        gameplaySamples.push(started.rttMs);

        const playerStartMsgs = await Promise.all(startPromises);
        for (let i = 0; i < players.length; i++) {
            players[i].challenge = playerStartMsgs[i].challenge;
        }

        // Finish intro -> enters 3s cooldown -> wait for round start
        const roundStartPromise = host.waitFor((m) => m.type === "TYPEBYTE_ROUND_START", 10000);
        const introAck = await host.request(
            { type: "TYPEBYTE_INTRO_COMPLETE", roomCode },
            (m) => m.type === "TYPEBYTE_COOLDOWN_START"
        );
        gameplaySamples.push(introAck.rttMs);
        await roundStartPromise;

        // Measure 3 rounds of submissions from all 8 players (mix of correct and wrong)
        let matchEnded = false;
        for (let round = 0; round < 3 && !matchEnded; round++) {
            for (let i = 0; i < players.length; i++) {
                const p = players[i];
                if (!p.challenge) continue;

                const sendWrong = round === 1 && i % 3 === 0;
                const typed = sendWrong ? "broken_syntax(((" : p.challenge.syntax;

                if (!sendWrong) {
                    const sub = await p.client.request(
                        {
                            type: "TYPEBYTE_SUBMIT_CODE",
                            roomCode,
                            typed,
                            challengeId: p.challenge.id,
                        },
                        (m) => m.type === "TYPEBYTE_PLAYER_ATTACK"
                    );
                    gameplaySamples.push(sub.rttMs);
                    p.challenge = sub.reply.nextChallenge || null;
                    if (sub.reply.gameOver) {
                        matchEnded = true;
                        break;
                    }
                } else {
                    const bossAttackHostPromise = host.waitFor(
                        (m) => m.type === "TYPEBYTE_BOSS_ATTACK" && m.playerId === p.playerId
                    );
                    const sub = await p.client.request(
                        {
                            type: "TYPEBYTE_SUBMIT_CODE",
                            roomCode,
                            typed,
                            challengeId: p.challenge.id,
                        },
                        (m) => m.type === "TYPEBYTE_CHALLENGE_UPDATE"
                    );
                    gameplaySamples.push(sub.rttMs);
                    p.challenge = sub.reply.challenge || null;

                    const hostAttackMsg = await bossAttackHostPromise;
                    // Measure handoff RTT: Host sends handoff -> Player receives held boss attack
                    const handoffStart = performance.now();
                    const playerAttackPromise = p.client.waitFor(
                        (m) => m.type === "TYPEBYTE_BOSS_ATTACK" && m.attackId === hostAttackMsg.attackId
                    );
                    host.ws.send(
                        JSON.stringify({
                            type: "TYPEBYTE_BOSS_ATTACK_HANDOFF",
                            roomCode,
                            attackId: hostAttackMsg.attackId,
                        })
                    );
                    await playerAttackPromise;
                    gameplaySamples.push(performance.now() - handoffStart);
                }
            }
        }

        // Measure mid-game rejoin RTT
        const target = players[0];
        target.client.close();
        await sleep(80);
        const rejoining = await connectClient(targetUrl, "tb-rejoin");
        sockets.push(rejoining);
        const rejoined = await rejoining.request(
            { type: "TYPEBYTE_REJOIN", roomCode, playerId: target.playerId },
            (m) => m.type === "TYPEBYTE_REJOIN_SUCCESS"
        );
        gameplaySamples.push(rejoined.rttMs);

        // Clean up room
        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        lobbySamples.push(ended.rttMs);
    } finally {
        closeAll(sockets);
    }

    return { lobbySamples, gameplaySamples };
}

async function measureCodeBlock(targetUrl) {
    const samples = [];
    const sockets = [];
    const host = await connectClient(targetUrl, "cb-host");
    sockets.push(host);

    try {
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "CodeBlock" },
            (m) => m.type === "ROOM_CREATED"
        );
        samples.push(created.rttMs);
        const roomCode = created.reply.roomCode;

        // Join max 8 players
        const players = [];
        for (let i = 0; i < 8; i++) {
            const p = await connectClient(targetUrl, `cb-p${i + 1}`);
            sockets.push(p);
            const joined = await p.request(
                { type: "JOIN_ROOM", roomCode, playerName: `CBPlayer${i + 1}` },
                (m) => m.type === "JOIN_SUCCESS"
            );
            samples.push(joined.rttMs);
            players.push({ client: p, playerId: joined.reply.playerId });
        }

        // Update room settings a few times
        const langs = ["python", "javascript", "java"];
        for (let i = 0; i < langs.length; i++) {
            const targetLang = langs[i];
            const res = await host.request(
                {
                    type: "UPDATE_SETTINGS",
                    roomCode,
                    settings: {
                        difficulty: "normal",
                        language: targetLang,
                        timePerQuestion: 15,
                        questionsPerRound: 3,
                        roundTwists: true,
                    },
                },
                (m) => m.type === "SETTINGS_UPDATED" && m.settings && m.settings.language === targetLang
            );
            samples.push(res.rttMs);
        }

        // Toggle PLAYER_READY across non-leader players (players[1..7])
        // Match each player's own playerId + ready state so buffered broadcasts from other players aren't matched.
        for (let toggle = 0; toggle < 2; toggle++) {
            const readyState = toggle === 1;
            for (let i = 1; i < players.length; i++) {
                const targetPlayer = players[i];
                const res = await targetPlayer.client.request(
                    { type: "PLAYER_READY", roomCode, ready: readyState },
                    (m) =>
                        m.type === "PLAYER_READY_UPDATED" &&
                        m.playerId === targetPlayer.playerId &&
                        m.ready === readyState
                );
                samples.push(res.rttMs);
            }
        }

        // Start CodeBlock (sent by lobby_host, i.e., players[0]) -> enters instructions phase
        const started = await players[0].client.request(
            { type: "CODEBLOCK_START", roomCode },
            (m) => m.type === "CODEBLOCK_PHASE" && m.phase === "instructions"
        );
        samples.push(started.rttMs);

        // Return to lobby
        const returned = await host.request(
            { type: "CODEBLOCK_RETURN_TO_LOBBY", roomCode },
            (m) => m.type === "CODEBLOCK_PHASE" && m.phase === "lobby"
        );
        samples.push(returned.rttMs);

        // End room
        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        samples.push(ended.rttMs);
    } finally {
        closeAll(sockets);
    }

    return samples;
}

async function measureAltC4(targetUrl) {
    const samples = [];
    const sockets = [];
    let seq = 0;

    function sendAction(client, state, type, payload = {}) {
        const id = `lat-${++seq}`;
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

    const host = await connectClient(targetUrl, "ac4-host");
    sockets.push(host);

    try {
        const joinedPromise = host.waitFor((m) => m.type === "joined");
        const created = await host.request(
            { type: "CREATE_ROOM", gameMode: "AltC4" },
            (m) => m.type === "ROOM_CREATED"
        );
        samples.push(created.rttMs);
        const roomCode = created.reply.roomCode;
        const handshake = await joinedPromise;
        const state = handshake.payload.lobbyState;

        const p1 = await connectClient(targetUrl, "ac4-p1");
        const p2 = await connectClient(targetUrl, "ac4-p2");
        sockets.push(p1, p2);

        const j1 = await p1.request(
            { type: "JOIN_ROOM", roomCode, playerName: "Alpha" },
            (m) => m.type === "JOIN_SUCCESS"
        );
        const j2 = await p2.request(
            { type: "JOIN_ROOM", roomCode, playerName: "Beta" },
            (m) => m.type === "JOIN_SUCCESS"
        );
        samples.push(j1.rttMs, j2.rttMs);

        const settingsRes = await host.request(
            {
                type: "APPLY_ALT_C4_SETTINGS",
                roomCode,
                settings: { durationMinutes: 5, panels: 3, language: "java" },
            },
            (m) => m.type === "ALT_C4_SETTINGS_SHARED"
        );
        samples.push(settingsRes.rttMs);

        const r1 = await sendAction(p1, state, "set_ready", { ready: true });
        const r2 = await sendAction(p2, state, "set_ready", { ready: true });
        samples.push(r1.rttMs, r2.rttMs);

        // 20 Alt+C4 heartbeat round-trips
        for (let i = 0; i < 20; i++) {
            const hb = await sendAction(host, state, "heartbeat", {});
            samples.push(hb.rttMs);
            await sleep(15);
        }

        const ended = await host.request(
            { type: "END_ROOM", roomCode },
            (m) => m.type === "ROOM_ENDED"
        );
        samples.push(ended.rttMs);
    } finally {
        closeAll(sockets);
    }

    return samples;
}

function formatMarkdownReport({ timestamp, targetUrl, thresholdMs, passed, overall, groups }) {
    const overRatio = overall.count > 0 ? overall.overThreshold / overall.count : 1;
    const passPct = ((1 - overRatio) * 100).toFixed(2);
    const lines = [
        "# CodeBox WebSocket Latency Verification Report",
        "",
        `- **Date:** ${timestamp}`,
        `- **Target:** \`${targetUrl}\``,
        `- **Threshold:** \`< ${thresholdMs} ms\``,
        `- **Verdict:** **${passed ? "PASS" : "FAIL"}** (${overall.count - overall.overThreshold}/${overall.count} messages — ${passPct}% under ${thresholdMs} ms; \`p95 = ${fmt(overall.p95)} ms\`, \`max = ${fmt(overall.max)} ms\`)`,
        "",
        "| Category | Count | Min (ms) | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >= Limit | Result |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |",
    ];

    const names = Object.keys(groups);
    for (let i = 0; i < names.length; i++) {
        const name = names[i];
        const s = groups[name];
        const status =
            s.p95 < thresholdMs && s.overThreshold === 0
                ? "PASS"
                : s.p95 < thresholdMs
                  ? "WARN"
                  : "FAIL";
        lines.push(
            `| ${name} | ${s.count} | ${fmt(s.min)} | ${fmt(s.avg)} | ${fmt(s.p50)} | ${fmt(s.p95)} | ${fmt(s.p99)} | ${fmt(s.max)} | ${s.overThreshold} | ${status} |`
        );
    }

    const overallStatus =
        overall.p95 < thresholdMs && overall.overThreshold === 0
            ? "PASS"
            : passed
              ? "PASS (WARN)"
              : "FAIL";
    lines.push(
        `| **OVERALL** | **${overall.count}** | **${fmt(overall.min)}** | **${fmt(overall.avg)}** | **${fmt(overall.p50)}** | **${fmt(overall.p95)}** | **${fmt(overall.p99)}** | **${fmt(overall.max)}** | **${overall.overThreshold}** | **${overallStatus}** |`
    );
    lines.push("");
    return lines.join("\n");
}

function printRow(name, stats, thresholdMs) {
    const status = stats.p95 < thresholdMs && stats.overThreshold === 0 ? "PASS" : stats.p95 < thresholdMs ? "WARN" : "FAIL";
    console.log(
        `${name.padEnd(24)} | ${String(stats.count).padStart(5)} | ${fmt(stats.min).padStart(7)} | ${fmt(stats.avg).padStart(7)} | ${fmt(stats.p50).padStart(7)} | ${fmt(stats.p95).padStart(7)} | ${fmt(stats.p99).padStart(7)} | ${fmt(stats.max).padStart(7)} | ${String(stats.overThreshold).padStart(6)} | ${status}`
    );
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    let spawnedServer = null;
    let targetUrl = options.url;

    try {
        if (!targetUrl) {
            console.log("No --url provided. Starting isolated local CodeBox server...");
            spawnedServer = await startLocalServer();
            targetUrl = spawnedServer.url;
        }

        console.log(`\nCodeBox Latency Verification`);
        console.log(`Target:    ${targetUrl}`);
        console.log(`Threshold: < ${options.thresholdMs} ms\n`);

        console.log("1/4 Measuring WebSocket transport ping/pong...");
        const pingSamples = await measureTransportPings(targetUrl, options.pingCount);

        console.log("2/4 Measuring TypeByte (8 players, lobby + gameplay + rejoin)...");
        const tb = await measureTypeByte(targetUrl);

        console.log("3/4 Measuring CodeBlock (8 players, settings + ready + start)...");
        const cbSamples = await measureCodeBlock(targetUrl);

        console.log("4/4 Measuring Alt+C4 (2 players, settings + ready + heartbeats)...");
        const ac4Samples = await measureAltC4(targetUrl);

        const allSamples = [];
        const groups = [
            { name: "WS Ping/Pong", samples: pingSamples },
            { name: "TypeByte Lobby (8p)", samples: tb.lobbySamples },
            { name: "TypeByte Gameplay (8p)", samples: tb.gameplaySamples },
            { name: "CodeBlock (8p)", samples: cbSamples },
            { name: "Alt+C4 (2p)", samples: ac4Samples },
        ];

        for (let i = 0; i < groups.length; i++) {
            const list = groups[i].samples;
            for (let j = 0; j < list.length; j++) {
                allSamples.push(list[j]);
            }
        }

        console.log("\nCategory                 | Count |  Min ms |  Avg ms |  p50 ms |  p95 ms |  p99 ms |  Max ms | >=Lim  | Result");
        console.log("-------------------------+-------+---------+---------+---------+---------+---------+---------+--------+-------");

        const reportGroups = {};
        for (let i = 0; i < groups.length; i++) {
            const stats = summarizeSamples(groups[i].samples, options.thresholdMs);
            reportGroups[groups[i].name] = stats;
            printRow(groups[i].name, stats, options.thresholdMs);
        }

        const overall = summarizeSamples(allSamples, options.thresholdMs);
        console.log("-------------------------+-------+---------+---------+---------+---------+---------+---------+--------+-------");
        printRow("OVERALL", overall, options.thresholdMs);

        const overRatio = overall.count > 0 ? overall.overThreshold / overall.count : 1;
        const passed = overall.p95 < options.thresholdMs && overRatio <= 0.01;

        console.log("");
        if (passed) {
            console.log(
                `PASS: ${overall.count - overall.overThreshold}/${overall.count} messages (${((1 - overRatio) * 100).toFixed(2)}%) were under ${options.thresholdMs} ms (p95=${fmt(overall.p95)} ms, max=${fmt(overall.max)} ms).`
            );
        } else {
            console.error(
                `FAIL: Latency exceeded ${options.thresholdMs} ms threshold (p95=${fmt(overall.p95)} ms, max=${fmt(overall.max)} ms, >=limit=${overall.overThreshold}/${overall.count}).`
            );
        }

        if (options.outPath) {
            const report = {
                timestamp: new Date().toISOString(),
                targetUrl,
                thresholdMs: options.thresholdMs,
                passed,
                overall,
                groups: reportGroups,
            };
            const ext = path.extname(options.outPath).toLowerCase();
            if (ext === ".md") {
                fs.writeFileSync(options.outPath, formatMarkdownReport(report));
                console.log(`Saved Markdown report to: ${options.outPath}`);
            } else if (ext === ".log" || ext === ".txt") {
                const logLines = [
                    `Timestamp: ${report.timestamp}`,
                    `Target:    ${report.targetUrl}`,
                    `Threshold: < ${report.thresholdMs} ms`,
                    `Verdict:   ${passed ? "PASS" : "FAIL"} (${overall.count - overall.overThreshold}/${overall.count} under ${options.thresholdMs} ms, p95=${fmt(overall.p95)} ms, max=${fmt(overall.max)} ms)`,
                    "",
                    "Category                 | Count |  Min ms |  Avg ms |  p50 ms |  p95 ms |  p99 ms |  Max ms | >=Lim",
                    "-------------------------+-------+---------+---------+---------+---------+---------+---------+------",
                ];
                for (let i = 0; i < groups.length; i++) {
                    const s = reportGroups[groups[i].name];
                    logLines.push(
                        `${groups[i].name.padEnd(24)} | ${String(s.count).padStart(5)} | ${fmt(s.min).padStart(7)} | ${fmt(s.avg).padStart(7)} | ${fmt(s.p50).padStart(7)} | ${fmt(s.p95).padStart(7)} | ${fmt(s.p99).padStart(7)} | ${fmt(s.max).padStart(7)} | ${String(s.overThreshold).padStart(5)}`
                    );
                }
                logLines.push(
                    `OVERALL                  | ${String(overall.count).padStart(5)} | ${fmt(overall.min).padStart(7)} | ${fmt(overall.avg).padStart(7)} | ${fmt(overall.p50).padStart(7)} | ${fmt(overall.p95).padStart(7)} | ${fmt(overall.p99).padStart(7)} | ${fmt(overall.max).padStart(7)} | ${String(overall.overThreshold).padStart(5)}`
                );
                fs.writeFileSync(options.outPath, logLines.join("\n") + "\n");
                console.log(`Saved log report to: ${options.outPath}`);
            } else {
                fs.writeFileSync(options.outPath, JSON.stringify(report, null, 2));
                console.log(`Saved JSON report to: ${options.outPath}`);
            }
        }

        if (!passed) {
            process.exitCode = 1;
        }
    } catch (error) {
        console.error("\nLatency verification failed with error:", error.message);
        process.exitCode = 1;
    } finally {
        if (spawnedServer) {
            await spawnedServer.stop();
        }
    }
}

main();
