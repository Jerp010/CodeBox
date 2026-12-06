const os = require("node:os");
const path = require("node:path");
const envPath = process.env.CODEBOX_ENV_PATH
    ? path.resolve(process.env.CODEBOX_ENV_PATH)
    : path.resolve(__dirname, "../.env");
require("dotenv").config({ path: envPath });

/** entry point */
const { server, setPublicPlayerUrl, setServerStatus } = require("./networking/websocket.js");
const ngrok = require("@ngrok/ngrok");

function parsePort(rawValue) {
    const parsed = Number.parseInt(String(rawValue || ""), 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
        return parsed;
    }
    return 3000;
}

function isVirtualInterface(name) {
    const lower = String(name || "").toLowerCase();
    return (
        lower.startsWith("docker") ||
        lower.startsWith("br-") ||
        lower.startsWith("veth") ||
        lower.startsWith("virbr") ||
        lower.startsWith("vmnet") ||
        lower.startsWith("vboxnet") ||
        lower.startsWith("tailscale") ||
        lower.startsWith("wg")
    );
}

function isPrivateLanIp(ip) {
    if (ip.startsWith("192.168.") || ip.startsWith("10.")) {
        return true;
    }
    if (ip.startsWith("172.")) {
        const secondOctet = Number.parseInt(ip.split(".")[1], 10);
        return secondOctet >= 16 && secondOctet <= 31;
    }
    return false;
}

function detectLanPlayerUrl(port) {
    const interfaces = os.networkInterfaces();
    const interfaceNames = Object.keys(interfaces);
    let preferredIp = null;
    let fallbackIp = null;

    for (let i = 0; i < interfaceNames.length; i++) {
        const name = interfaceNames[i];
        const entries = interfaces[name] || [];
        const virtual = isVirtualInterface(name);

        for (let j = 0; j < entries.length; j++) {
            const entry = entries[j];
            if (!entry || entry.family !== "IPv4" || entry.internal) {
                continue;
            }
            if (!virtual && isPrivateLanIp(entry.address)) {
                preferredIp = entry.address;
                break;
            }
            if (!fallbackIp) {
                fallbackIp = entry.address;
            }
        }

        if (preferredIp) {
            break;
        }
    }

    const hostIp = preferredIp || fallbackIp;
    return hostIp ? `http://${hostIp}:${port}` : `http://localhost:${port}`;
}

const port = parsePort(process.env.PORT);
const localFlag = process.argv.includes("--local");
const ngrokDisabledByEnv = String(process.env.NGROK_ENABLED || "").trim().toLowerCase() === "false";
const ngrokToken = String(process.env.NGROK_AUTHTOKEN || "").trim();
const ngrokDomain = String(process.env.NGROK_DOMAIN || "").trim();

let activeNgrokListener = null;
let shuttingDown = false;

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`CodeBox server shutting down (${signal})...`);

    try {
        if (activeNgrokListener && typeof activeNgrokListener.close === "function") {
            await activeNgrokListener.close();
        }
    } catch (error) {
        console.error("Failed to close ngrok listener:", error.message);
    }

    server.close(() => {
        process.exit(0);
    });

    const forceTimer = setTimeout(() => process.exit(0), 2000);
    forceTimer.unref?.();
}

process.on("SIGINT", () => { void shutdown("SIGINT"); });
process.on("SIGTERM", () => { void shutdown("SIGTERM"); });

server.listen(port, "0.0.0.0", () => {
    const lanUrl = detectLanPlayerUrl(port);
    setPublicPlayerUrl(lanUrl);
    setServerStatus({
        mode: "local",
        port,
        publicUrl: lanUrl,
        lanUrl,
        ngrokError: null,
    });

    console.log(`CodeBox server is running on port ${port}`);
    console.log(`Local Wi-Fi URL: ${lanUrl}`);

    if (localFlag || ngrokDisabledByEnv) {
        console.log("Running in Local Wi-Fi mode (ngrok disabled).");
        return;
    }

    if (!ngrokToken) {
        console.log("Running in Local Wi-Fi mode (no NGROK_AUTHTOKEN configured).");
        return;
    }

    (async function startNgrokTunnel() {
        try {
            const forwardOptions = {
                addr: port,
                authtoken: ngrokToken,
            };
            if (ngrokDomain) {
                forwardOptions.domain = ngrokDomain;
            }

            const listener = await ngrok.forward(forwardOptions);
            activeNgrokListener = listener;
            const liveUrl = listener.url();

            setPublicPlayerUrl(liveUrl);
            setServerStatus({
                mode: "ngrok",
                port,
                publicUrl: liveUrl,
                lanUrl,
                ngrokError: null,
            });
            console.log(`Live at: ${liveUrl}`);
        } catch (error) {
            setServerStatus({
                mode: "local",
                port,
                publicUrl: lanUrl,
                lanUrl,
                ngrokError: error.message || "Failed to start ngrok tunnel.",
            });
            console.error("NGROK FAILED: ", error.message);
        }
    })();
});
