const { createRoom, addPlayer, getRoom, endRoom } = require("../rooms/roomManager.js");

/* Import required modules */
const { WebSocketServer } = require("ws");
const http = require("http");

const express = require("express");
const path = require("path");

/* Creates the HTTP server */

/* Initialize Express */
const app = express();

/* Locate the Player PWA directory */
const playerDirectory = path.join(__dirname, "../../apps/player");

/* Serve the Player PWA's static files */
app.use(express.static(playerDirectory));

// [CodeBlock] Serve CodeBlock player lobby modules and SVG assets
const codeblockPlayerDirectory = path.join(__dirname, "../../games/codeblock/player");
app.use("/games/codeblock/player", express.static(codeblockPlayerDirectory));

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
                  role: player.role,
                  // [CodeBlock] Include ready state in lobby snapshots
                  ready: Boolean(player.ready)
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
              const joinedBroadcast = JSON.stringify({
                  type: "PLAYER_JOINED",
                  player: {
                      playerId: player.playerId,
                      playerName: player.playerName,
                      role: player.role
                  },
                  players: players,
                  playerCount: players.length,
                  maxPlayers: room.maxPlayers
              });

              if (
                  room.creatorConnection &&
                  room.creatorConnection.readyState === 1
              ) {
                  room.creatorConnection.send(joinedBroadcast);
              }

              // [CodeBlock] Notify already-joined players so their lobby pillars update live
              for (const existing of room.players) {
                  if (
                      existing.playerId !== player.playerId &&
                      existing.connection &&
                      existing.connection.readyState === 1
                  ) {
                      existing.connection.send(joinedBroadcast);
                  }
              }

              console.log("Player Joined:", response);
          }

          // [CodeBlock] Toggle player ready state and broadcast live to Host + all connected players
          else if (roomRequest.type === "PLAYER_READY") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);
              if (!room) {
                  throw new Error("ROOM_NOT_FOUND");
              }

              const targetPlayer = room.players.find((p) => p.connection === ws);
              if (!targetPlayer) {
                  throw new Error("PLAYER_NOT_FOUND");
              }

              targetPlayer.ready = Boolean(roomRequest.ready);

              const players = room.players.map((p) => ({
                  playerId: p.playerId,
                  playerName: p.playerName,
                  role: p.role,
                  ready: Boolean(p.ready)
              }));

              const readyEligible = players.filter((p) => p.role !== "lobby_host");
              const readyCount = readyEligible.filter((p) => p.ready).length;

              const readyBroadcast = JSON.stringify({
                  type: "PLAYER_READY_UPDATED",
                  roomCode: room.roomCode,
                  playerId: targetPlayer.playerId,
                  ready: targetPlayer.ready,
                  players: players,
                  readyCount: readyCount,
                  readyTotal: readyEligible.length,
                  maxPlayers: room.maxPlayers
              });

              if (
                  room.creatorConnection &&
                  room.creatorConnection.readyState === 1
              ) {
                  room.creatorConnection.send(readyBroadcast);
              }

              for (const existing of room.players) {
                  if (
                      existing.connection &&
                      existing.connection.readyState === 1
                  ) {
                      existing.connection.send(readyBroadcast);
                  }
              }

              console.log("Player Ready:", targetPlayer.playerName, targetPlayer.ready);
          }

          // [CodeBlock] Persist Host Lobby game settings on the room and broadcast to players
          else if (roomRequest.type === "UPDATE_SETTINGS") {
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

              const raw = roomRequest.settings || {};
              room.settings = {
                  difficulty: ["casual", "normal", "expert"].includes(raw.difficulty) ? raw.difficulty : "normal",
                  language: raw.language === "python" ? "python" : "python",
                  timePerQuestion: [15, 20, 30].includes(Number(raw.timePerQuestion)) ? Number(raw.timePerQuestion) : 20,
                  questionsPerRound: [3, 5].includes(Number(raw.questionsPerRound)) ? Number(raw.questionsPerRound) : 5,
                  roundTwists: typeof raw.roundTwists === "boolean" ? raw.roundTwists : true,
                  sfxEnabled: typeof raw.sfxEnabled === "boolean" ? raw.sfxEnabled : true,
                  musicEnabled: typeof raw.musicEnabled === "boolean" ? raw.musicEnabled : true
              };

              const settingsBroadcast = JSON.stringify({
                  type: "SETTINGS_UPDATED",
                  roomCode: room.roomCode,
                  settings: room.settings
              });

              if (room.creatorConnection && room.creatorConnection.readyState === 1) {
                  room.creatorConnection.send(settingsBroadcast);
              }
              for (const existing of room.players) {
                  if (existing.connection && existing.connection.readyState === 1) {
                      existing.connection.send(settingsBroadcast);
                  }
              }

              console.log("Room Settings Updated:", room.roomCode, room.settings);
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
