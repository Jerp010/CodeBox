const { createRoom, addPlayer, getRoom, endRoom, startRoom } = require("../rooms/roomManager.js");
const typebyteLobby = require("../../games/typebyte/server/lobby.js");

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

const gamesDirectory = path.join(__dirname, "../../games");
app.use("/games", express.static(gamesDirectory));

/* Create the HTTP server */
const server = http.createServer(app);

/* Attach the WebSocket server to the HTTP server */
const wss = new WebSocketServer({ server });

// helper function for typebyte 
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

              const player = addPlayer(
                  roomCode,
                  ws,
                  roomRequest.playerName
              );

              const room = getRoom(roomCode);

              // Create a safe player list without WebSocket connections
              const safePlayers = room.players.map(player => ({
                  playerId: player.playerId,
                  playerName: player.playerName,
                  role: player.role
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
                  players: players
              };

              ws.send(JSON.stringify(response));
              broadcastTypeByteReady(room);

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

              console.log("Player Joined:", response);
          }

          // ---- only for typebyte ------
          else if (roomRequest.type === "SELECT_LANGUAGE") {
              const code = typeof roomRequest.roomCode === "string"
                  ? roomRequest.roomCode.trim().toUpperCase()
                  : "";
              const room = getRoom(code);

              if(!room)                        throw new Error("ROOM_NOT_FOUND");
              if(room.gameMode !== "TypeByte") throw new Error("INVALID_GAME_MODE");
              if(room.status !== "waiting")    throw new Error("ROOM_NOT_WAITING");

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

              const payload = JSON.stringify({
                  type:     "GAME_STARTED",
                  roomCode: room.roomCode,
                  gameMode: room.gameMode,
                  players:  players,
              });

              // notify desktop host
              if(room.creatorConnection && room.creatorConnection.readyState === 1){
                  room.creatorConnection.send(payload);
              }

              // notify every player
              for(let i = 0; i < room.players.length; i++) {
                  const conn = room.players[i].connection;
                  if(conn && conn.readyState === 1){
                      conn.send(payload);
                  }
              }
          }

          else if (roomRequest.type === "END_ROOM") {
              const endedRoom = endRoom(roomRequest.roomCode, ws);

              ws.send(JSON.stringify({
                  type: "ROOM_ENDED",
                  roomCode: endedRoom.roomCode
              }));

              if(endedRoom.gameMode === "TypeByte") {
                  typebyteLobby.clearRoomLanguages(endedRoom.roomCode);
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
  });

  /* Handle errors associated with this client connection */
  ws.on("error", (error) => {
    console.error(error);
  });
});

module.exports = { server, wss };
