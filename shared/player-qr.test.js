/** @vitest-environment jsdom */

import QRCode from "qrcode";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlayerJoinUrl, mountPlayerQr } from "./player-qr.js";

describe("player QR codes", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    it("creates a room-specific player portal URL and QR code", async () => {
        const playerUrl = "https://games.example.ngrok.app";
        const roomCode = "a1b2c3";
        const joinUrl =
            "https://games.example.ngrok.app/?roomCode=A1B2C3";
        const toDataURL = vi.spyOn(QRCode, "toDataURL");
        const container = document.createElement("div");

        expect(createPlayerJoinUrl(playerUrl, roomCode)).toBe(joinUrl);

        const cleanup = mountPlayerQr(
            container,
            playerUrl,
            roomCode,
            "typebyte"
        );
        await vi.waitFor(() => {
            expect(container.querySelector(".player-qr").hidden).toBe(false);
        });

        expect(container.querySelector("img").src).toMatch(
            /^data:image\/png;base64,/
        );
        expect(toDataURL).toHaveBeenCalledWith(
            joinUrl,
            expect.objectContaining({ errorCorrectionLevel: "H" })
        );
        cleanup();
        expect(container.querySelector(".player-qr")).toBeNull();
    });

    it("does not render a QR code when the public URL or room code is invalid", () => {
        const container = document.createElement("div");

        expect(createPlayerJoinUrl("", "ABC123")).toBeNull();
        expect(createPlayerJoinUrl("ws://games.example.ngrok.app", "ABC123"))
            .toBeNull();
        expect(createPlayerJoinUrl("https://games.example.ngrok.app", "bad"))
            .toBeNull();

        mountPlayerQr(container, null, "ABC123", "codeblock");
        expect(container.childElementCount).toBe(0);
    });
});
