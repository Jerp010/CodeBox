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

test("relays Alt+C4 settings from the desktop host to the lobby host", async (t) => {
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, resolve);
    });

    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `ws://127.0.0.1:${address.port}`;

    t.after(async () => {
        for (const client of wss.clients) {
            client.terminate();
        }

        await new Promise(resolve => wss.close(resolve));
        await new Promise((resolve, reject) => {
            server.close(error => error ? reject(error) : resolve());
        });
    });

    const desktopHost = await connectClient(url);
    const room = await sendAndWait(desktopHost, {
        type: "CREATE_ROOM",
        gameMode: "AltC4"
    }, "ROOM_CREATED");

    const browserHost = await connectClient(url);
    const hostJoinEvent = waitForMessage(desktopHost, "PLAYER_JOINED");
    const hostJoin = await sendAndWait(browserHost, {
        type: "JOIN_ROOM",
        roomCode: room.roomCode,
        playerName: "Browser Host"
    }, "JOIN_SUCCESS");
    await hostJoinEvent;

    const blockedStart = await sendAndWait(browserHost, {
        type: "OPEN_ALT_C4_CONFIG",
        roomCode: room.roomCode,
        playerId: hostJoin.playerId
    }, "ALT_C4_CONFIG_ERROR");
    assert.equal(blockedStart.code, "ROOM_NOT_FULL");

    const settings = {
        durationMinutes: 9,
        panels: 4,
        language: "python"
    };
    const blockedSettings = await sendAndWait(desktopHost, {
        type: "APPLY_ALT_C4_SETTINGS",
        roomCode: room.roomCode,
        settings
    }, "ALT_C4_SETTINGS_ERROR");
    assert.equal(blockedSettings.code, "ROOM_NOT_FULL");

    const secondPlayer = await connectClient(url);
    const hostPlayerUpdateEvent = waitForMessage(browserHost, "PLAYER_JOINED");
    const secondJoin = await sendAndWait(secondPlayer, {
        type: "JOIN_ROOM",
        roomCode: room.roomCode,
        playerName: "Player Two"
    }, "JOIN_SUCCESS");
    const hostPlayerUpdate = await hostPlayerUpdateEvent;
    assert.equal(hostPlayerUpdate.roomCode, room.roomCode);
    assert.equal(hostPlayerUpdate.playerCount, 2);

    const relayEvent = waitForMessage(desktopHost, "OPEN_ALT_C4_CONFIG");
    const browserAck = await sendAndWait(browserHost, {
        type: "OPEN_ALT_C4_CONFIG",
        roomCode: room.roomCode,
        playerId: hostJoin.playerId
    }, "ALT_C4_CONFIG_OPENED");
    const relay = await relayEvent;

    assert.equal(browserAck.roomCode, room.roomCode);
    assert.equal(relay.roomCode, room.roomCode);
    assert.equal(relay.playerId, hostJoin.playerId);

    const settingsEvent = waitForMessage(
        browserHost,
        "ALT_C4_SETTINGS_APPLIED"
    );
    const settingsAck = await sendAndWait(desktopHost, {
        type: "APPLY_ALT_C4_SETTINGS",
        roomCode: room.roomCode,
        settings
    }, "ALT_C4_SETTINGS_SHARED");
    const appliedSettings = await settingsEvent;

    assert.equal(settingsAck.roomCode, room.roomCode);
    assert.equal(appliedSettings.roomCode, room.roomCode);
    assert.deepEqual(appliedSettings.settings, settings);

    const invalidSettings = await sendAndWait(desktopHost, {
        type: "APPLY_ALT_C4_SETTINGS",
        roomCode: room.roomCode,
        settings: {
            durationMinutes: 16,
            panels: 4,
            language: "python"
        }
    }, "ALT_C4_SETTINGS_ERROR");
    assert.equal(invalidSettings.code, "INVALID_SETTINGS");

    const rejectedRequest = await sendAndWait(secondPlayer, {
        type: "OPEN_ALT_C4_CONFIG",
        roomCode: room.roomCode,
        playerId: secondJoin.playerId
    }, "ALT_C4_CONFIG_ERROR");

    assert.equal(rejectedRequest.code, "UNAUTHORIZED");

    const rejectedSettings = await sendAndWait(secondPlayer, {
        type: "APPLY_ALT_C4_SETTINGS",
        roomCode: room.roomCode,
        settings
    }, "ALT_C4_SETTINGS_ERROR");
    assert.equal(rejectedSettings.code, "UNAUTHORIZED");

    const hostTransferEvent = waitForMessage(
        browserHost,
        "HOST_PRIVILEGE_TRANSFERRED"
    );
    desktopHost.close();
    const hostTransfer = await hostTransferEvent;

    assert.equal(hostTransfer.roomCode, room.roomCode);
    assert.equal(hostTransfer.newHostId, hostJoin.playerId);

    const typebyteRoom = await sendAndWait(desktopHost, {
        type: "CREATE_ROOM",
        gameMode: "TypeByte"
    }, "ROOM_CREATED");

    const typebyteHostJoinEvent = waitForMessage(desktopHost, "PLAYER_JOINED");
    const firstTypeBytePlayer = await connectClient(url);
    await sendAndWait(firstTypeBytePlayer, {
        type: "JOIN_ROOM",
        roomCode: typebyteRoom.roomCode,
        playerName: "TypeByte One"
    }, "JOIN_SUCCESS");
    await typebyteHostJoinEvent;

    await sendAndWait(firstTypeBytePlayer, {
        type: "SELECT_LANGUAGE",
        roomCode: typebyteRoom.roomCode,
        language: "python"
    }, "LANGUAGE_SELECTED");

    await sendAndWait(desktopHost, {
        type: "START_GAME",
        roomCode: typebyteRoom.roomCode
    }, "GAME_STARTED");

    const midgameJoinEvent = waitForMessage(desktopHost, "PLAYER_JOINED");
    const midgamePlayer = await connectClient(url);
    const midgameJoin = await sendAndWait(midgamePlayer, {
        type: "JOIN_ROOM",
        roomCode: typebyteRoom.roomCode,
        playerName: "TypeByte Midgame"
    }, "JOIN_SUCCESS");
    await midgameJoinEvent;

    assert.equal(midgameJoin.midgame, true);
    assert.equal(midgameJoin.gameMode, "TypeByte");
    assert.equal(midgameJoin.playerName, "TypeByte Midgame");

    const midgameRejoin = waitForMessage(midgamePlayer, "TYPEBYTE_REJOIN_SUCCESS");
    await sendAndWait(midgamePlayer, {
        type: "SELECT_LANGUAGE",
        roomCode: typebyteRoom.roomCode,
        language: "javascript"
    }, "LANGUAGE_SELECTED");
    const midgameSnapshot = await midgameRejoin;

    assert.equal(midgameSnapshot.language, "javascript");
    assert.equal(midgameSnapshot.roomCode, typebyteRoom.roomCode);
});
