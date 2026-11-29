const { test } = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { server, wss } = require("./websocket");

function connectClient(url) {
    return new Promise((resolve, reject) => {
        const client = new WebSocket(url);
        client.once("open", () => resolve(client));
        client.once("error", reject);
    });
}

function waitForMessage(client, type) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            cleanup();
            reject(new Error(`Timed out waiting for ${type}`));
        }, 5000);

        function cleanup() {
            clearTimeout(timeout);
            client.off("message", onMessage);
            client.off("error", onError);
        }

        function onMessage(data) {
            let response;

            try {
                response = JSON.parse(data.toString());
            } catch {
                return;
            }

            if (response.type === type) {
                cleanup();
                resolve(response);
            }
        }

        function onError(error) {
            cleanup();
            reject(error);
        }

        client.on("message", onMessage);
        client.on("error", onError);
    });
}

function sendAndWait(client, request, responseType) {
    const response = waitForMessage(client, responseType);
    client.send(JSON.stringify(request));
    return response;
}

test("only desktop Host applies validated Alt+C4 settings while both browsers stay in lobby", async (t) => {
    await new Promise(resolve => server.listen(0, resolve));
    t.after(async () => {
        for (const client of wss.clients) client.terminate();
        await new Promise(resolve => server.close(resolve));
    });
    const url = `ws://127.0.0.1:${server.address().port}`;
    const host = await connectClient(url);
    const room = await sendAndWait(host, { type: "CREATE_ROOM", gameMode: "AltC4" }, "ROOM_CREATED");
    const a = await connectClient(url), b = await connectClient(url);
    await sendAndWait(a, { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Alpha" }, "JOIN_SUCCESS");
    await sendAndWait(b, { type: "JOIN_ROOM", roomCode: room.roomCode, playerName: "Beta" }, "JOIN_SUCCESS");
    const settings = { durationMinutes: 5, panels: 3, language: "java" };
    for (const player of [a, b]) {
        const denied = await sendAndWait(player, { type: "APPLY_ALT_C4_SETTINGS", roomCode: room.roomCode, settings }, "ALT_C4_SETTINGS_ERROR");
        assert.equal(denied.code, "UNAUTHORIZED");
        const config = await sendAndWait(player, { type: "OPEN_ALT_C4_CONFIG", roomCode: room.roomCode }, "ALT_C4_CONFIG_ERROR");
        assert.equal(config.code, "UNAUTHORIZED");
    }
    const applied = await sendAndWait(host, { type: "APPLY_ALT_C4_SETTINGS", roomCode: room.roomCode, settings }, "ALT_C4_SETTINGS_SHARED");
    assert.deepEqual(applied.config, { durationSec: 300, panelCount: 3, language: "java" });
    assert.equal(applied.phase, "lobby");
    for (const patch of [{ durationMinutes: 16 }, { panels: 2 }, { language: "javascript" }]) {
        const invalid = await sendAndWait(host, { type: "APPLY_ALT_C4_SETTINGS", roomCode: room.roomCode, settings: { ...settings, ...patch } }, "ALT_C4_SETTINGS_ERROR");
        assert.equal(invalid.code, "INVALID_SETTINGS");
    }
});
