const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");

// Shorten the Alt+C4 recovery window for the expiry regression. The adapter
// reads this once at module load, before the engine registry is created.
process.env.CODEBOX_ALTC4_SEAT_RETENTION_MS = "3000";

const { server, wss, setPublicPlayerUrl } = require("./websocket");

let url;

function client(target) {
    const ws = new WebSocket(target);
    const messages = [];
    ws.on("message", (data) => {
        try {
            messages.push(JSON.parse(data.toString()));
        } catch {
            // The shared server still sends a plain-text welcome frame.
        }
    });
    return new Promise((resolve, reject) => {
        ws.once("open", () => resolve({ ws, messages }));
        ws.once("error", reject);
    });
}

async function wait(c, predicate, timeoutMs = 6000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const index = c.messages.findIndex(predicate);
        if (index !== -1) return c.messages.splice(index, 1)[0];
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(
        `Timed out waiting for message; received ${c.messages.map((m) => m.type).join(", ")}`
    );
}

async function request(c, data, type) {
    c.ws.send(JSON.stringify(data));
    return wait(c, (m) => m.type === type);
}

let sequence = 0;

async function action(c, state, type, payload = {}) {
    const id = `shared-${++sequence}`;
    c.ws.send(
        JSON.stringify({
            v: 1,
            id,
            type,
            roomId: state.roomId,
            roundNo: state.round?.roundNo || 0,
            payload,
        })
    );
    return wait(c, (m) => m.id === id);
}

function waitClose(c, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
        if (c.ws.readyState === WebSocket.CLOSED) {
            resolve(1005);
            return;
        }
        const timer = setTimeout(() => {
            reject(new Error("Timed out waiting for the socket to close"));
        }, timeoutMs);
        c.ws.once("close", (code) => {
            clearTimeout(timer);
            resolve(code);
        });
    });
}

before(async () => {
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    url = `ws://127.0.0.1:${server.address().port}`;
});

test("room creation includes the configured player-facing URL", async () => {
    const playerUrl = "https://games.example.ngrok.app";
    setPublicPlayerUrl(playerUrl);

    try {
        const host = await client(url);
        const room = await request(
            host,
            { type: "CREATE_ROOM", gameMode: "TypeByte" },
            "ROOM_CREATED"
        );
        assert.equal(room.playerUrl, playerUrl);
        host.ws.close();
    } finally {
        setPublicPlayerUrl(null);
    }
});

after(async () => {
    for (const ws of wss.clients) ws.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
});

test("only the desktop Host applies validated Alt+C4 settings while both browsers stay in lobby", async () => {
    const host = await client(url);
    const room = await request(
        host,
        { type: "CREATE_ROOM", gameMode: "AltC4" },
        "ROOM_CREATED"
    );

    const a = await client(url);
    const b = await client(url);
    await request(
        a,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Alpha" },
        "JOIN_SUCCESS"
    );
    await request(
        b,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Beta" },
        "JOIN_SUCCESS"
    );

    const settings = { durationMinutes: 5, panels: 3, language: "java" };

    // Browser players may neither open the host config nor apply settings.
    for (const player of [a, b]) {
        const denied = await request(
            player,
            { type: "APPLY_ALT_C4_SETTINGS", roomCode: room.roomCode, settings },
            "ALT_C4_SETTINGS_ERROR"
        );
        assert.equal(denied.code, "UNAUTHORIZED");

        const config = await request(
            player,
            { type: "OPEN_ALT_C4_CONFIG", roomCode: room.roomCode },
            "ALT_C4_CONFIG_ERROR"
        );
        assert.equal(config.code, "UNAUTHORIZED");
    }

    const applied = await request(
        host,
        { type: "APPLY_ALT_C4_SETTINGS", roomCode: room.roomCode, settings },
        "ALT_C4_SETTINGS_SHARED"
    );
    assert.deepEqual(applied.config, {
        durationSec: 300,
        panelCount: 3,
        language: "java",
    });
    assert.equal(applied.phase, "lobby");

    for (const patch of [
        { durationMinutes: 16 },
        { panels: 2 },
        { language: "javascript" },
    ]) {
        const invalid = await request(
            host,
            {
                type: "APPLY_ALT_C4_SETTINGS",
                roomCode: room.roomCode,
                settings: { ...settings, ...patch },
            },
            "ALT_C4_SETTINGS_ERROR"
        );
        assert.equal(invalid.code, "INVALID_SETTINGS");
    }
});

test("TypeByte accepts a mid-match join, applies a late language, and transfers host on disconnect", async () => {
    const host = await client(url);
    const room = await request(
        host,
        { type: "CREATE_ROOM", gameMode: "TypeByte" },
        "ROOM_CREATED"
    );

    const player = await client(url);
    const joined = await request(
        player,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "TypeByte One" },
        "JOIN_SUCCESS"
    );
    assert.equal(joined.role, "lobby_host");

    await request(
        player,
        { type: "SELECT_LANGUAGE", roomCode: room.roomCode, language: "python" },
        "LANGUAGE_SELECTED"
    );
    await request(
        host,
        { type: "START_GAME", roomCode: room.roomCode },
        "GAME_STARTED"
    );

    const midgame = await client(url);
    const midgameJoin = await request(
        midgame,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "TypeByte Midgame" },
        "JOIN_SUCCESS"
    );
    assert.equal(midgameJoin.midgame, true);
    assert.equal(midgameJoin.gameMode, "TypeByte");

    const rejoinSnapshot = wait(midgame, (m) => m.type === "TYPEBYTE_REJOIN_SUCCESS");
    await request(
        midgame,
        { type: "SELECT_LANGUAGE", roomCode: room.roomCode, language: "javascript" },
        "LANGUAGE_SELECTED"
    );
    const snapshot = await rejoinSnapshot;
    assert.equal(snapshot.language, "javascript");
    assert.equal(snapshot.roomCode, room.roomCode);

    // PR #23's intended takeover: the remaining connected player inherits the host seat.
    const transferEvent = wait(player, (m) => m.type === "HOST_PRIVILEGE_TRANSFERRED");
    host.ws.close();
    const transfer = await transferEvent;
    assert.equal(transfer.roomCode, room.roomCode);
    assert.equal(transfer.newHostId, joined.playerId);
});

test("a normal CodeBlock lobby still accepts players and live-ready updates", async () => {
    const host = await client(url);
    const room = await request(
        host,
        { type: "CREATE_ROOM", gameMode: "CodeBlock" },
        "ROOM_CREATED"
    );

    const leader = await client(url);
    const leaderJoin = await request(
        leader,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Leader" },
        "JOIN_SUCCESS"
    );
    assert.equal(leaderJoin.role, "lobby_host");

    const second = await client(url);
    const joined = await request(
        second,
        { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Second" },
        "JOIN_SUCCESS"
    );
    assert.equal(joined.gameMode, "CodeBlock");

    const ready = await request(
        second,
        { type: "PLAYER_READY", roomCode: room.roomCode, ready: true },
        "PLAYER_READY_UPDATED"
    );
    assert.equal(ready.readyCount, 1);
    assert.equal(ready.readyTotal, 1);
    assert.equal(ready.players.find((p) => p.playerId === joined.playerId).ready, true);
});

test("an Alt+C4 Host can resume inside the recovery window", async () => {
    const host = await client(url);
    const created = await request(
        host,
        { type: "CREATE_ROOM", gameMode: "AltC4" },
        "ROOM_CREATED"
    );
    const hostHandshake = await wait(host, (m) => m.type === "joined");
    assert.equal(hostHandshake.payload.joinCode, created.roomCode);

    const a = await client(url);
    const b = await client(url);
    await request(a, { type: "JOIN_ROOM", roomCode: created.roomCode, playerName: "Alpha" }, "JOIN_SUCCESS");
    await request(b, { type: "JOIN_ROOM", roomCode: created.roomCode, playerName: "Beta" }, "JOIN_SUCCESS");
    const state = hostHandshake.payload.lobbyState;

    await request(
        host,
        {
            type: "APPLY_ALT_C4_SETTINGS",
            roomCode: created.roomCode,
            settings: { durationMinutes: 5, panels: 3, language: "java" },
        },
        "ALT_C4_SETTINGS_SHARED"
    );
    await action(a, state, "set_ready", { ready: true });
    await action(b, state, "set_ready", { ready: true });
    const started = await action(host, state, "start_round");
    assert.equal(started.type, "round_started");

    // The host drops mid-round. The adapter must keep the seat rather than
    // promoting Alpha or Beta, so the host can still resume.
    await new Promise((resolve) => {
        host.ws.once("close", resolve);
        host.ws.close();
    });

    const returning = await client(url);
    const resumed = await action(
        returning,
        { roomId: "", round: null },
        "resume",
        { resumeToken: hostHandshake.payload.resumeToken }
    );
    assert.equal(resumed.type, "resumed", JSON.stringify(resumed.payload));
    assert.equal(resumed.payload.joinCode, created.roomCode);
    assert.equal(resumed.payload.participantId, hostHandshake.payload.participantId);

    const ended = await request(
        returning,
        { type: "END_ROOM", roomCode: created.roomCode },
        "ROOM_ENDED"
    );
    assert.equal(ended.roomCode, created.roomCode);
});

test("an expired Alt+C4 Host retires the room and code even with a player connected", async () => {
    const host = await client(url);
    const created = await request(
        host,
        { type: "CREATE_ROOM", gameMode: "AltC4" },
        "ROOM_CREATED"
    );

    const player = await client(url);
    await request(
        player,
        { type: "JOIN_ROOM", roomCode: created.roomCode, playerName: "Still Here" },
        "JOIN_SUCCESS"
    );

    const playerClosed = waitClose(player);
    await new Promise((resolve) => {
        host.ws.once("close", resolve);
        host.ws.close();
    });

    // No promotion: the browser player's session expires with the host's window.
    const closeCode = await playerClosed;
    assert.equal(closeCode, 4002);

    const rejoin = await client(url);
    const denied = await request(
        rejoin,
        { type: "JOIN_ROOM", roomCode: created.roomCode, playerName: "Too Late" },
        "JOIN_ERROR"
    );
    assert.equal(denied.code, "ROOM_NOT_FOUND");
});
