const { createRoom, addPlayer, getRoom, endRoom, removePlayerByConnection, removeRoomByCreator, handleDisconnect } = require("../rooms/roomManager.js");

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

// [CodeBlock] Server-authoritative 3-round game engine (Instructions -> Rounds -> Questions -> Reveal)
const codeblockEngine = require("../../games/codeblock/server/engine.js");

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

              // [CodeBlock] Normalize settings via CodeBlock engine (supports python, javascript, java)
              room.settings = codeblockEngine.normalizeSettings(roomRequest.settings || {});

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

          // [CodeBlock] Start full 3-round game (Instructions -> Rounds -> Questions -> Reveal)
          else if (roomRequest.type === "CODEBLOCK_START") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);
              if (!room) throw new Error("ROOM_NOT_FOUND");
              codeblockEngine.startCodeBlockGame(room, ws, getRoom);
              console.log("CodeBlock Started:", room.roomCode);
          }

          // [CodeBlock] Lock a player's A/B/C/D answer during active question
          else if (roomRequest.type === "CODEBLOCK_ANSWER") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);
              if (!room) throw new Error("ROOM_NOT_FOUND");
              codeblockEngine.submitCodeBlockAnswer(room, ws, roomRequest.optionId, getRoom);
          }

          // [CodeBlock] Return Host & Players back to Lobby and reset ready states
          else if (roomRequest.type === "CODEBLOCK_RETURN_TO_LOBBY") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);
              if (!room) throw new Error("ROOM_NOT_FOUND");
              codeblockEngine.returnCodeBlockToLobby(room, ws);
              console.log("CodeBlock Returned to Lobby:", room.roomCode);
          }

          // [CodeBlock] Auto-rejoin a disconnected player into an active CodeBlock match
          else if (roomRequest.type === "CODEBLOCK_REJOIN") {
              const roomCode = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(roomCode);
              if (!room) throw new Error("ROOM_NOT_FOUND");
              codeblockEngine.rejoinCodeBlockPlayer(room, ws, roomRequest.playerId);
              console.log("CodeBlock Player Rejoined:", room.roomCode, roomRequest.playerId);
          }

          else if (roomRequest.type === "END_ROOM") {
              const endedRoom = endRoom(roomRequest.roomCode, ws);
              // [CodeBlock] Clean up any active CodeBlock game timers when room ends
              codeblockEngine.cleanupRoomGame(endedRoom.roomCode);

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
          // [CodeBlock] Dedicated error type for expired/invalid mid-game rejoin attempts
          else if (roomRequest?.type === "CODEBLOCK_REJOIN") {
              responseType = "REJOIN_ERROR";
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

    // [CodeBlock] Close room if Desktop Host disconnected
    const closedRoom = removeRoomByCreator(ws);
    if (closedRoom) {
      codeblockEngine.cleanupRoomGame(closedRoom.roomCode);
      console.log("Host Disconnected — Room Closed:", closedRoom.roomCode);
      handleDisconnect(ws);
      return;
    }

    // [CodeBlock] Remove player in Lobby (with leader promotion) or mark disconnected mid-game
    const disconnectResult = removePlayerByConnection(ws);
    if (disconnectResult) {
      const { room, player, removed, inActiveGame, promotedLeader } = disconnectResult;

      if (removed) {
        const players = room.players.map((p) => ({
          playerId: p.playerId,
          playerName: p.playerName,
          role: p.role,
          ready: Boolean(p.ready),
        }));

        const leftBroadcast = JSON.stringify({
          type: "PLAYER_LEFT",
          roomCode: room.roomCode,
          player: {
            playerId: player.playerId,
            playerName: player.playerName,
            role: player.role,
          },
          newLobbyHostId: promotedLeader ? promotedLeader.playerId : room.lobbyHost,
          players,
          playerCount: players.length,
          maxPlayers: room.maxPlayers,
        });

        if (room.creatorConnection && room.creatorConnection.readyState === 1) {
          room.creatorConnection.send(leftBroadcast);
        }
        for (const existing of room.players) {
          if (existing.connection && existing.connection.readyState === 1) {
            existing.connection.send(leftBroadcast);
          }
        }

        console.log("Player Left Lobby:", room.roomCode, player.playerName);
      } else if (inActiveGame) {
        codeblockEngine.handlePlayerDisconnect(room, ws, getRoom);
        console.log("Player Disconnected Mid-Game:", room.roomCode, player.playerName);
      }
    }

    handleDisconnect(ws);
  });

  /* Handle errors associated with this client connection */
  ws.on("error", (error) => {
    console.error(error);
  });
});

module.exports = { server, wss };
