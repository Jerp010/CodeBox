const { createRoom, addPlayer, getRoom, endRoom } = require("../rooms/roomManager.js");

/* Import required modules */
const { WebSocketServer } = require("ws");
const http = require("http");

const express = require("express");
const path = require("path");

function hasFullAltC4Room(room) {
    const connectedPlayerCount = room.players.filter(player =>
        player.connection && player.connection.readyState === 1
    ).length;

    return connectedPlayerCount === room.maxPlayers;
}

/* Creates the HTTP server */

/* Initialize Express */
const app = express();

/* Locate the Player PWA directory */
const playerDirectory = path.join(__dirname, "../../apps/player");

/* Serve the Player PWA's static files */
app.use(express.static(playerDirectory));

/* Create the HTTP server */
const server = http.createServer(app);

/* Attach the WebSocket server to the HTTP server */
const wss = new WebSocketServer({ server });

/* Handle incoming client connections */
wss.on("connection", (ws) => {
  console.log("Client Connected");

  /* Send a welcome message to the newly connected client */
  ws.send("Welcome to CodeBox!");

  /* Handle incoming messages from this client */
  ws.on("message", (data) => {
      let roomRequest;

      try {
          roomRequest = JSON.parse(data.toString());

          if (roomRequest.type === "CREATE_ROOM") {
              const generatedRoom = createRoom(roomRequest.gameMode, ws);

              const response = {
                  type: "ROOM_CREATED",
                  roomCode: generatedRoom.roomCode,
                  roomId: generatedRoom.roomId,
                  gameMode: generatedRoom.gameMode,
                  maxPlayers: generatedRoom.maxPlayers
              };

              ws.send(JSON.stringify(response));
              console.log("Room Sent:", response);
          }

          else if (roomRequest.type === "JOIN_ROOM") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";

              const player = addPlayer(
                  roomCode,
                  ws,
                  roomRequest.playerName
              );

              const room = getRoom(roomCode);

              // Create a safe player list without WebSocket connections
              const players = room.players.map(player => ({
                  playerId: player.playerId,
                  playerName: player.playerName,
                  role: player.role
              }));

              // Send confirmation to the joining player
              const response = {
                  type: "JOIN_SUCCESS",
                  roomCode: room.roomCode,
                  gameMode: room.gameMode,
                  maxPlayers: room.maxPlayers,
                  playerId: player.playerId,
                  playerName: player.playerName,
                  role: player.role,
                  players: players
              };

              ws.send(JSON.stringify(response));

              // Notify the desktop host that a player joined
              if (
                  room.creatorConnection &&
                  room.creatorConnection.readyState === 1
              ) {
                  room.creatorConnection.send(JSON.stringify({
                      type: "PLAYER_JOINED",
                      player: {
                          playerId: player.playerId,
                          playerName: player.playerName,
                          role: player.role
                      },
                      players: players,
                      playerCount: players.length,
                      maxPlayers: room.maxPlayers
                  }));
              }

              if (room.gameMode === "AltC4" && player.role !== "lobby_host") {
                  const browserHost = room.players.find(candidate =>
                      candidate.role === "lobby_host"
                  );

                  if (
                      browserHost &&
                      browserHost.connection &&
                      browserHost.connection.readyState === 1
                  ) {
                      browserHost.connection.send(JSON.stringify({
                          type: "PLAYER_JOINED",
                          roomCode: room.roomCode,
                          players: players,
                          playerCount: players.length,
                          maxPlayers: room.maxPlayers
                      }));
                  }
              }

              console.log("Player Joined:", response);
          }

          else if (roomRequest.type === "OPEN_ALT_C4_CONFIG") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);

              if (!room) {
                  throw new Error("ROOM_NOT_FOUND");
              }
              if (room.gameMode !== "AltC4") {
                  throw new Error("INVALID_GAME_MODE");
              }
              if (room.status !== "waiting") {
                  throw new Error("ROOM_NOT_WAITING");
              }

              const player = room.players.find(candidate =>
                  candidate.connection === ws &&
                  candidate.playerId === roomRequest.playerId
              );

              if (!player) {
                  throw new Error("PLAYER_NOT_IN_ROOM");
              }
              if (player.role !== "lobby_host") {
                  throw new Error("UNAUTHORIZED");
              }
              if (!hasFullAltC4Room(room)) {
                  throw new Error("ROOM_NOT_FULL");
              }
              if (
                  !room.creatorConnection ||
                  room.creatorConnection.readyState !== 1
              ) {
                  throw new Error("HOST_UNAVAILABLE");
              }

              room.creatorConnection.send(JSON.stringify({
                  type: "OPEN_ALT_C4_CONFIG",
                  roomCode: room.roomCode,
                  playerId: player.playerId
              }));

              ws.send(JSON.stringify({
                  type: "ALT_C4_CONFIG_OPENED",
                  roomCode: room.roomCode
              }));
          }

          else if (roomRequest.type === "APPLY_ALT_C4_SETTINGS") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);

              if (!room) {
                  throw new Error("ROOM_NOT_FOUND");
              }
              if (room.creatorConnection !== ws) {
                  throw new Error("UNAUTHORIZED");
              }
              if (room.gameMode !== "AltC4") {
                  throw new Error("INVALID_GAME_MODE");
              }
              if (room.status !== "waiting") {
                  throw new Error("ROOM_NOT_WAITING");
              }
              if (!hasFullAltC4Room(room)) {
                  throw new Error("ROOM_NOT_FULL");
              }

              const settings = roomRequest.settings;
              if (
                  !settings ||
                  typeof settings !== "object" ||
                  Array.isArray(settings) ||
                  !Number.isInteger(settings.durationMinutes) ||
                  settings.durationMinutes < 2 ||
                  settings.durationMinutes > 15 ||
                  !Number.isInteger(settings.panels) ||
                  settings.panels < 3 ||
                  settings.panels > 5 ||
                  !["cpp", "java", "python"].includes(settings.language)
              ) {
                  throw new Error("INVALID_SETTINGS");
              }

              const browserHost = room.players.find(player =>
                  player.role === "lobby_host"
              );
              if (
                  !browserHost ||
                  !browserHost.connection ||
                  browserHost.connection.readyState !== 1
              ) {
                  throw new Error("BROWSER_HOST_UNAVAILABLE");
              }

              const validatedSettings = {
                  durationMinutes: settings.durationMinutes,
                  panels: settings.panels,
                  language: settings.language
              };

              browserHost.connection.send(JSON.stringify({
                  type: "ALT_C4_SETTINGS_APPLIED",
                  roomCode: room.roomCode,
                  settings: validatedSettings
              }));

              ws.send(JSON.stringify({
                  type: "ALT_C4_SETTINGS_SHARED",
                  roomCode: room.roomCode
              }));
          }

          else if (roomRequest.type === "END_ROOM") {
              const endedRoom = endRoom(roomRequest.roomCode, ws);

              ws.send(JSON.stringify({
                  type: "ROOM_ENDED",
                  roomCode: endedRoom.roomCode
              }));
          }

      } catch (error) {
          console.error("Request failed:", error.message);

          let responseType = "REQUEST_ERROR";

          if (roomRequest?.type === "JOIN_ROOM") {
              responseType = "JOIN_ERROR";
          }
          else if (roomRequest?.type === "END_ROOM") {
              responseType = "ROOM_END_ERROR";
          }
          else if (roomRequest?.type === "OPEN_ALT_C4_CONFIG") {
              responseType = "ALT_C4_CONFIG_ERROR";
          }
          else if (roomRequest?.type === "APPLY_ALT_C4_SETTINGS") {
              responseType = "ALT_C4_SETTINGS_ERROR";
          }

          ws.send(JSON.stringify({
              type: responseType,
              code: error.message
          }));
      }
  });

  /* Detect when the client disconnects */
  ws.on("close", () => {
    console.log("Client Disconnected");
  });

  /* Handle errors associated with this client connection */
  ws.on("error", (error) => {
    console.error(error);
  });
});

module.exports = { server, wss };
