const {
    createRoom,
    addPlayer,
    getRoom,
    endRoom,
    startRoom,
    removePlayerByConnection,
    removeRoomByCreator,
    handleDisconnect
} = require("../rooms/roomManager.js");
const typebyteLobby = require("../../games/typebyte/server/lobby.js");
const typebyteWs = require("../../games/typebyte/server/wsHandlers.js");
const typebyteSession = require("../../games/typebyte/server/session.js");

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

const gamesDirectory = path.join(__dirname, "../../games");
app.use("/games", express.static(gamesDirectory));

/* Create the HTTP server */
const server = http.createServer(app);

/* Attach the WebSocket server to the HTTP server */
const wss = new WebSocketServer({ server });

// [CodeBlock] Server-authoritative 3-round game engine (Instructions -> Rounds -> Questions -> Reveal)
const codeblockEngine = require("../../games/codeblock/server/engine.js");

// helper functions for typebyte
function broadcastTypeByteReady(room) {
    if (room.gameMode !== "TypeByte") {
        return;
    }

    const payload = JSON.stringify({
        type: "TYPEBYTE_READY_STATUS",
        allReady: typebyteLobby.isAllPlayersHaveLanguage(room.roomCode, room.players),
    });

    for (let i = 0; i < room.players.length; i++) {
        const conn = room.players[i].connection;
        if (conn && conn.readyState === 1) {
            conn.send(payload);
        }
    }
}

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

              // [TypeByte] Mid-game nickname rejoin fallback
              const existingTypeByteRoom = getRoom(roomCode);
              if (typebyteWs.tryRejoinByName(existingTypeByteRoom, ws, roomRequest.playerName)) {
                  console.log("TypeByte Player Rejoined via JOIN_ROOM:", roomCode, roomRequest.playerName);
                  return;
              }

              const player = addPlayer(
                  roomCode,
                  ws,
                  roomRequest.playerName
              );

              const room = getRoom(roomCode);
              let activeTypeByteSnapshot = null;
              if (room.gameMode === "TypeByte" && room.status === "playing") {
                  activeTypeByteSnapshot = typebyteWs.joinActiveMatch(room, player);
              }

              // Create a safe player list without WebSocket connections
              const safePlayers = room.players.map(player => ({
                  playerId: player.playerId,
                  playerName: player.playerName,
                  role: player.role,
                  // [CodeBlock] Include ready state in lobby snapshots
                  ready: Boolean(player.ready)
              }));

              // typebyte setting needs language :'(
              const players = room.gameMode === "TypeByte"
                  ? typebyteLobby.attachLanguages(room.roomCode, safePlayers)
                  : safePlayers;

              // Send confirmation to the joining player
              const response = {
                  type: "JOIN_SUCCESS",
                  roomCode: room.roomCode,
                  gameMode: room.gameMode,
                  maxPlayers: room.maxPlayers,
                  playerId: player.playerId,
                  playerName: player.playerName,
                  role: player.role,
                  players: players,
                  midgame: room.gameMode === "TypeByte" && room.status === "playing",
                  ...(activeTypeByteSnapshot ? {
                      phase: activeTypeByteSnapshot.phase,
                      boss: activeTypeByteSnapshot.boss,
                      health: activeTypeByteSnapshot.health,
                      maxHealth: activeTypeByteSnapshot.maxHealth,
                      challenge: activeTypeByteSnapshot.challenge,
                      timerRemainingSeconds: activeTypeByteSnapshot.timerRemainingSeconds,
                      cooldownRemainingSeconds: activeTypeByteSnapshot.cooldownRemainingSeconds,
                      waitingForNextTurn: activeTypeByteSnapshot.waitingForNextTurn,
                  } : {}),
              };

              ws.send(JSON.stringify(response));
              broadcastTypeByteReady(room);

              // Notify the desktop host that a player joined
              const joinedBroadcast = JSON.stringify({
                  type: "PLAYER_JOINED",
                  roomCode: room.roomCode,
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

          // ---- only for typebyte ------
          else if (roomRequest.type === "SELECT_LANGUAGE") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(code);

              if(!room)                        throw new Error("ROOM_NOT_FOUND");
              if(room.gameMode !== "TypeByte") throw new Error("INVALID_GAME_MODE");
              if(room.status !== "waiting" && room.status !== "playing") {
                 throw new Error("ROOM_NOT_WAITING");
              }

              let player = null;
              for(let i = 0; i < room.players.length; i++) {
                  if(room.players[i].connection === ws) {
                      player = room.players[i];
                      break;
                  }
              }
              if(!player) throw new Error("PLAYER_NOT_FOUND");

              const lang = typebyteLobby.setRoomPlayerLanguage(
                  room.roomCode,
                  player.playerId,
                  roomRequest.language
              );

              const safePlayers = room.players.map(p => ({
                  playerId:   p.playerId,
                  playerName: p.playerName,
                  role:       p.role
              }));
              const players = typebyteLobby.attachLanguages(room.roomCode, safePlayers);

              // Confirm to the player who picked
              ws.send(JSON.stringify({
                  type:     "LANGUAGE_SELECTED",
                  playerId: player.playerId,
                  language: lang,
              }));

              if (room.status === "playing") {
                  typebyteWs.updateActiveMatchPlayerLanguage(room, player, lang, ws);
              }

              // update the desktop host lobby
              if(room.creatorConnection && room.creatorConnection.readyState === 1) {
                  room.creatorConnection.send(JSON.stringify({
                      type:       "PLAYER_LANGUAGE_UPDATED",
                      playerId:   player.playerId,
                      language:   lang,
                      players:    players,
                      maxPlayers: room.maxPlayers,
                  }));
              }

              broadcastTypeByteReady(room);
          }

          else if(roomRequest.type === "START_GAME") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const existingRoom = getRoom(code);

              if(existingRoom &&
                 existingRoom.gameMode === "TypeByte" &&
                 !typebyteLobby.isAllPlayersHaveLanguage(existingRoom.roomCode, existingRoom.players)
              ) {
                  throw new Error("PLAYERS_NOT_READY");
              }

              const room = startRoom(code, ws);

              const safePlayers = room.players.map(p => ({
                  playerId:   p.playerId,
                  playerName: p.playerName,
                  role:       p.role,
              }));

              const players = room.gameMode === "TypeByte"
                  ? typebyteLobby.attachLanguages(room.roomCode, safePlayers)
                  : safePlayers;

              if (room.gameMode === "TypeByte" && room.players.length > 0) {
                  typebyteWs.startMatch(room, false, getRoom);
              } else {
                  const payload = JSON.stringify({
                      type:     "GAME_STARTED",
                      roomCode: room.roomCode,
                      gameMode: room.gameMode,
                      players:  players,
                  });

                  if (room.creatorConnection && room.creatorConnection.readyState === 1) {
                      room.creatorConnection.send(payload);
                  }

                  for (let i = 0; i < room.players.length; i++) {
                      const conn = room.players[i].connection;
                      if (conn && conn.readyState === 1) {
                          conn.send(payload);
                      }
                  }
              }
          }

          else if (roomRequest.type === "TYPEBYTE_INTRO_COMPLETE") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              typebyteWs.handleIntroComplete(getRoom(code), ws, getRoom);
          }

          else if (roomRequest.type === "TYPEBYTE_SUBMIT_CODE") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              typebyteWs.handleSubmitCode(
                  getRoom(code),
                  ws,
                  roomRequest.typed,
                  roomRequest.challengeId,
                  getRoom
              );
          }

          else if (roomRequest.type === "TYPEBYTE_BOSS_ATTACK_HANDOFF") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              typebyteWs.handleBossAttackHandoff(getRoom(code), ws, roomRequest.attackId, getRoom);
          }

          else if (roomRequest.type === "TYPEBYTE_PLAY_AGAIN") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              typebyteWs.handlePlayAgain(getRoom(code), ws, getRoom);
          }

          else if (roomRequest.type === "TYPEBYTE_REJOIN") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              typebyteWs.handleRejoin(getRoom(code), ws, roomRequest.playerId);
              console.log("TypeByte Player Rejoined:", code, roomRequest.playerId);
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
              // [CodeBlock] Clean up any active CodeBlock game timers when room ends
              codeblockEngine.cleanupRoomGame(endedRoom.roomCode);

              ws.send(JSON.stringify({
                  type: "ROOM_ENDED",
                  roomCode: endedRoom.roomCode
              }));

              if(endedRoom.gameMode === "TypeByte") {
                  typebyteWs.cleanupRoom(endedRoom.roomCode);
              }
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
          // [CodeBlock & TypeByte] Dedicated error type for expired/invalid mid-game rejoin attempts
          else if (roomRequest?.type === "CODEBLOCK_REJOIN" || roomRequest?.type === "TYPEBYTE_REJOIN") {
              responseType = "REJOIN_ERROR";
          }
          else if (roomRequest?.type === "SELECT_LANGUAGE") {
              responseType = "LANGUAGE_ERROR";
          }
          else if(roomRequest?.type === "START_GAME") {
              responseType = "START_GAME_ERROR";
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

    // Transfer desktop-host privileges if it disconnects unexpectedly.
    const hostTransfer = removeRoomByCreator(ws);
    if (hostTransfer) {
      const { room, newHost } = hostTransfer;

      if (!newHost) {
        codeblockEngine.cleanupRoomGame(room.roomCode);
        if (room.gameMode === "TypeByte") {
          typebyteWs.cleanupRoom(room.roomCode);
        }
        handleDisconnect(ws);
        return;
      }

      if (room.gameMode === "TypeByte") {
        for (const player of room.players) {
          typebyteSession.updateSessionPlayerRole(
            room.roomCode,
            player.playerId,
            player.role
          );
        }
      }

      const safePlayers = room.players.map((player) => ({
        playerId: player.playerId,
        playerName: player.playerName,
        role: player.role,
        ready: Boolean(player.ready),
      }));
      const players = room.gameMode === "TypeByte"
        ? typebyteLobby.attachLanguages(room.roomCode, safePlayers)
        : safePlayers;

      const transferPayload = JSON.stringify({
        type: "HOST_PRIVILEGE_TRANSFERRED",
        roomCode: room.roomCode,
        newHostId: newHost.playerId,
        players,
        message: "The host disconnected. Host privileges were transferred.",
      });

      for (const player of room.players) {
        if (player.connection && player.connection.readyState === 1) {
          player.connection.send(transferPayload);
        }
      }

      console.log("Host Disconnected — Privileges Transferred:", room.roomCode, newHost.playerName);
      handleDisconnect(ws);
      return;
    }

    // [CodeBlock & TypeByte] Remove player in Lobby (with leader promotion) or mark disconnected mid-game
    const disconnectResult = removePlayerByConnection(ws);
    if (disconnectResult) {
      const { room, player, removed, inActiveGame, promotedLeader } = disconnectResult;

      if (removed) {
        if (room.gameMode === "TypeByte") {
          typebyteLobby.removeRoomPlayerLanguage(room.roomCode, player.playerId);
        }

        const safePlayers = room.players.map((p) => ({
          playerId: p.playerId,
          playerName: p.playerName,
          role: p.role,
          ready: Boolean(p.ready),
        }));

        const players = room.gameMode === "TypeByte"
          ? typebyteLobby.attachLanguages(room.roomCode, safePlayers)
          : safePlayers;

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

        if (room.gameMode === "TypeByte") {
          broadcastTypeByteReady(room);
        }

        console.log("Player Left Lobby:", room.roomCode, player.playerName);
      } else if (inActiveGame) {
        if (room.gameMode === "TypeByte") {
          typebyteWs.handlePlayerDisconnect(room, player.playerId);
        } else {
          codeblockEngine.handlePlayerDisconnect(room, ws, getRoom);
        }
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
