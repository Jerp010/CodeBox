const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const asciiFontUrl = pathToFileURL(
    path.join(__dirname, "../shared/ascii-font.js")
).href;

test("ASCII_FONT defines every uppercase letter A-Z and digit 0-9 with 3 equal-width rows", async () => {
    const { ASCII_FONT } = await import(asciiFontUrl);
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        const glyph = ASCII_FONT[ch];
        assert.ok(Array.isArray(glyph), `Missing glyph for ${ch}`);
        assert.equal(glyph.length, 3, `Glyph ${ch} must have exactly 3 rows`);
        assert.equal(glyph[0].length, glyph[1].length, `Glyph ${ch} row 0 and 1 width mismatch`);
        assert.equal(glyph[1].length, glyph[2].length, `Glyph ${ch} row 1 and 2 width mismatch`);
        assert.ok(glyph[0].length > 0, `Glyph ${ch} must not be empty`);
    }
});

test("formatAsciiRoomCode renders Figma CS2ASX art case-insensitively", async () => {
    const { formatAsciiRoomCode } = await import(asciiFontUrl);
    const rendered = formatAsciiRoomCode("cs2asx");
    const expected = [
        "▄█████ ▄█████ ████▄  ▄████▄ ▄█████ ██  ██",
        "██     ▀▀▀▄▄▄  ▄██▀  ██▄▄██ ▀▀▀▄▄▄  ████ ",
        "▀█████ █████▀ ███▄▄  ██  ██ █████▀ ██  ██",
    ].join("\n");

    assert.equal(rendered, expected);
});

test("formatAsciiRoomCode handles empty and unknown characters safely", async () => {
    const { formatAsciiRoomCode } = await import(asciiFontUrl);
    assert.equal(formatAsciiRoomCode(""), "");
    assert.equal(formatAsciiRoomCode("   "), "");

    const unknown = formatAsciiRoomCode("!");
    const lines = unknown.split("\n");
    assert.equal(lines.length, 3);
    assert.equal(lines[0].length, lines[1].length);
    assert.equal(lines[1].length, lines[2].length);
});
