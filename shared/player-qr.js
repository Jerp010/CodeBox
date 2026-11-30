import QRCode from "qrcode";
import "./player-qr.css";

export function createPlayerJoinUrl(publicUrl, roomCode) {
    if (typeof publicUrl !== "string" || !publicUrl.trim()) {
        return null;
    }

    const normalizedRoomCode =
        typeof roomCode === "string" ? roomCode.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{6}$/.test(normalizedRoomCode)) {
        return null;
    }

    try {
        const baseUrl = new URL(publicUrl);
        if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") {
            return null;
        }

        const playerUrl = new URL("/", baseUrl);
        playerUrl.searchParams.set("roomCode", normalizedRoomCode);
        return playerUrl.toString();
    } catch {
        return null;
    }
}

export function mountPlayerQr(container, publicUrl, roomCode, gameMode) {
    const joinUrl = createPlayerJoinUrl(publicUrl, roomCode);
    if (!joinUrl) {
        return () => {};
    }

    const panel = document.createElement("section");
    panel.className = `player-qr player-qr--${gameMode}`;
    panel.hidden = true;
    panel.setAttribute("aria-label", `Scan to join room ${roomCode}`);

    const label = document.createElement("span");
    label.className = "player-qr-label";
    label.textContent = "SCAN TO JOIN";

    const image = document.createElement("img");
    image.alt = `Scan to open the player portal for room ${roomCode}`;

    panel.append(label, image);
    container.appendChild(panel);

    let mounted = true;
    QRCode.toDataURL(joinUrl, {
        errorCorrectionLevel: "H",
        margin: 2,
        width: 240,
        color: {
            dark: "#000000",
            light: "#ffffff",
        },
    }).then((dataUrl) => {
        if (!mounted) {
            return;
        }
        image.src = dataUrl;
        panel.hidden = false;
    }).catch((error) => {
        panel.remove();
        console.error("Failed to generate player QR code:", error);
    });

    return () => {
        mounted = false;
        panel.remove();
    };
}
