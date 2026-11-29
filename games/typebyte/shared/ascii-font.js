// @ts-check

/**
 * 3-row fixed-width ASCII block glyphs for the top-right room code badge.
 * Each character is an array of 3 strings with the exact same character width
 * (6 characters wide) so every room code aligns cleanly inside a monospace <pre>.
 * @type {Record<string, [string, string, string]>}
 */
export const ASCII_FONT = {
    // --- Filled from Figma ("CS2ASX") ---
    A: [
        "▄███▄",
        "██▄██",
        "██ ██",
    ],
    B: [
        "████▄",
        "██▄██",
        "██▄█▀",
    ],
    C: [
        "▄████",
        "██   ",
        "▀████",
    ],
    D: [
        "████▄ ",
        "██ ██",
        "████▀",
    ],
    E: [
        "█████",
        "██▄▄ ",
        "██▄▄▄",
    ],
    F: [
        "█████",
        "██▄▄ ",
        "██   ",
    ],
    G: [
        "▄█▀▀▀",
        "█  ▄▄",
        "▀█▄▄█",
    ],
    H: [
        "██ ██",
        "██▄██",
        "██ ██",
    ],
    I: [
        " ██ ",
        " ██ ",
        " ██ ",
    ],
    J: [
        "  ██",
        "  ██",
        "▄▄█▀",
    ],
    K: [
        "██ ██",
        "██▄█▀",
        "██ ██",
    ],
    L: [
        "██   ",
        "██   ",
        "██▄▄▄",
    ],
    M: [
        "█   █",
        "█▀▄▀█",
        "█   █",
    ],
    N: [
        "██  ██",
        "███▄██",
        "██ ▀██",
    ],
    O: [
        "▄███▄ ",
        "██ ██",
        "▀███▀",
    ],
    P: [      
        "▄███▄ ",
        "██▄█▀",
        "██   ",
    ],
    Q: [
        "▄███▄",
        "██ ██ ",
        "▀███▄▄",
    ],
    R: [
        "████ ",
        "██▄██",
        "██ ██",
    ],
    S: [    
        " ▄▄▄▄",
        "███▄▄",
        "▄▄██▀",
    ],
    T: [
        "▀▀██▀▀",
        "  ██  ",
        "  ██  ",
    ],
    U: [
        "██ ██",
        "██ ██",
        "▀███▀",
    ],
    V: [      
        "██ ██",
        "██▄██",
        " ▀█▀ ",
    ],
    W:[        
        "█   █",
        "█ ▄ █",
        "▀█▀█▀",
    ],
    X: [
        "██  ██",
        " ████ ",
        "██  ██",
    ],
    Y: [      
        "█▄ ▄█",
        "▀███▀",
        "  █  ",
    ],
    Z: [      
        "▀▀▀▀█",
        "  ▄█▀",
        "▄██▄▄",
    ],
    "0": [
        " ▄▀▀▄ ",
        "█ ▀▄ █",
        " ▀▄▄▀ ",
    ],
    "1": [
        "▄██",
        " ██",
        " ██",
    ],
    "2": [
        "█▀▀█▄",
        " ▄██▀",
        "███▄▄",
    ],
    "3": [      
        "████▄",
        " ▄▄██",
        "▄▄▄█▀",
    ],
    "4": [       
        "██  ██",
        "▀█████",
        "    ██",
    ],
    "5": [       
        "███▀▀▀",
        "▀▀███▄",
        "▄▄▄██▀",
    ],
    "6": [       
        "▄██▀▀▀",
        "██▄▄▄ ",
        "▀█▄▄█▀",
    ],
    "7": [       
        "██████",
        "  ▄██▀",
        " ██▀  ",
    ],
    "8": [       
        "▄████▄",
        "▄█▄▄█▄",
        "▀█▄▄█▀",
    ],
    "9": [       
        "▄█▀▀█▄",
        " ▀▀▀██",
        " ▄▄██▀",
    ],
};

const UNKNOWN_GLYPH = [       
    "▄█▀▀█▄",
    "  ▄█▀ ",
    "  ▄▄  ",
];

/**
 * Converts a room code string into a 3-line ASCII art string.
 *
 * @param {string} roomCode
 * @returns {string}
 */
export function formatAsciiRoomCode(roomCode) {
    if (typeof roomCode !== "string") {
        return "";
    }

    const clean = roomCode.trim().toUpperCase();
    if (clean.length === 0) {
        return "";
    }

    const rows = ["", "", ""];

    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        const glyph = ASCII_FONT[ch] || UNKNOWN_GLYPH;

        for (let row = 0; row < 3; row++) {
            if (i > 0) {
                rows[row] += " ";
            }
            rows[row] += glyph[row];
        }
    }

    return rows.join("\n");
}
