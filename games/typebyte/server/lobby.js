// @ts-check
const { SUPPORTED_LANGUAGES } = require("./constants");

/**
 * Maps roomCode -> Map<playerId, language>
 * @type {Map<string, Map<string, string>>}
 */
const roomLanguages = new Map();

/**
 * Saves a player's chosen language for a TypeByte room. 
 *
 * @param {string} roomCode
 * @param {string} playerId 
 * @param {string} language 
 * @returns {string} normalized language id 
 */
function setRoomPlayerLanguage(roomCode, playerId, language) {
    const lang = typeof language === "string" 
               ? language.trim().toLowerCase()
               : "";
    
    if(!SUPPORTED_LANGUAGES.includes(lang)) {
        throw new Error(`Invalid language: ${lang}`);
    }

    let playersMap = roomLanguages.get(roomCode);
    if(!playersMap) {
        playersMap = new Map();
        roomLanguages.set(roomCode, playersMap);
    }

    playersMap.set(playerId, lang);
    return lang;
}

/**
 * Returns a player's chosen language or null if they haven't picked yet.
 *
 * @param {string} roomCode
 * @param {string} playerId 
 * @returns {string | null}
 */
function getRoomPlayerLanguage(roomCode, playerId) {
    const playersMap = roomLanguages.get(roomCode);
    if(!playersMap) {
        return null;
    }
    return playersMap.get(playerId) || null;
}

/**
 * Returns a new player list with each player's language attached.
 * Does not mutate the shared roomManager player objects.
 *
 * @param {string} roomCode
 * @param {Array<{ playerId: string, playerName: string, role: string }>} players
 */
function attachLanguages(roomCode, players) {
    const result = [];
    for(let i = 0; i < players.length; i++) {
        const p = players[i];
        result.push({
            playerId:   p.playerId,
            playerName: p.playerName,
            role:       p.role,
            language:   getRoomPlayerLanguage(roomCode, p.playerId),
        });
    }
    return result;
}

/**
 * Returns true only if at least one player is in the room
 * and every player has picked a language.
 *
 * @param {string} roomCode
 * @param {Array<{ playerId: string }>} players
 * @returns {boolean}
 */
function isAllPlayersHaveLanguage(roomCode, players) {
    if (players.length === 0) {
        return false;
    }

    for (let i = 0; i < players.length; i++) {
        if (!getRoomPlayerLanguage(roomCode, players[i].playerId)) {
            return false;
        }
    }

    return true;
}

/**
 * Removes a single player's language entry when they leave a TypeByte lobby.
 *
 * @param {string} roomCode
 * @param {string} playerId
 */
function removeRoomPlayerLanguage(roomCode, playerId) {
    const playersMap = roomLanguages.get(roomCode);
    if (playersMap) {
        playersMap.delete(playerId);
    }
}

/**
 * Cleans up stored languages when a room closes.
 *
 * @param {string} roomCode 
 */
function clearRoomLanguages(roomCode) {
    roomLanguages.delete(roomCode);
}

module.exports = {
    SUPPORTED_LANGUAGES,
    setRoomPlayerLanguage,
    getRoomPlayerLanguage,
    attachLanguages,
    isAllPlayersHaveLanguage,
    removeRoomPlayerLanguage,
    clearRoomLanguages,
};
