/** configure dotenv to target .env file (or CODEBOX_ENV_PATH for packaged desktop builds) */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const envPath = process.env.CODEBOX_ENV_PATH
    ? path.resolve(process.env.CODEBOX_ENV_PATH)
    : path.resolve(__dirname, "../.env");
require("dotenv").config({
    path: envPath,
    override: Boolean(process.env.CODEBOX_ENV_PATH),
});

/** entry point */
const { server, setPublicPlayerUrl, setServerStatus } = require("./networking/websocket.js");
const ngrok = require("@ngrok/ngrok");

const CLOUDFLARE_URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const CLOUDFLARE_START_TIMEOUT_MS = 20000;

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

function resolveCloudflaredBinary() {
    if (process.env.CODEBOX_CLOUDFLARED_BIN) {
        const explicit = path.resolve(process.env.CODEBOX_CLOUDFLARED_BIN);
        if (fs.existsSync(explicit)) {
            return explicit;
        }
    }

    const binName = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
    const bundledPath = path.resolve(__dirname, "../runtime", binName);
    if (fs.existsSync(bundledPath)) {
        return bundledPath;
    }

    return binName;
}

const port = parsePort(process.env.PORT);
const localFlag = process.argv.includes("--local");
const tunnelMode = String(process.env.TUNNEL_MODE || "").trim().toLowerCase();
const ngrokDisabledByEnv = String(process.env.NGROK_ENABLED || "").trim().toLowerCase() === "false";
const localOnly = localFlag || tunnelMode === "local" || (ngrokDisabledByEnv && tunnelMode !== "auto");
const ngrokToken = String(process.env.NGROK_AUTHTOKEN || "").trim();
const ngrokDomain = String(process.env.NGROK_DOMAIN || "").trim();

let activeNgrokListener = null;
let activeCloudflaredChild = null;
let shuttingDown = false;

function stopCloudflared() {
    if (!activeCloudflaredChild) return Promise.resolve();
    const child = activeCloudflaredChild;
    activeCloudflaredChild = null;

    if (child.exitCode !== null || child.signalCode !== null) {
        return Promise.resolve();
    }

    return new Promise((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(killTimer);
            resolve();
        };

        child.once("exit", finish);

        try {
            child.kill("SIGTERM");
        } catch {
            finish();
            return;
        }

        const killTimer = setTimeout(() => {
            try {
                child.kill("SIGKILL");
            } catch {
                // Process already exited
            }
            setTimeout(finish, 50);
        }, 300);
        killTimer.unref?.();
    });
}

async function tryStartNgrok(listenPort) {
    const forwardOptions = {
        addr: listenPort,
        authtoken: ngrokToken,
    };
    if (ngrokDomain) {
        forwardOptions.domain = ngrokDomain;
    }

    const listener = await ngrok.forward(forwardOptions);
    activeNgrokListener = listener;
    return listener.url();
}

function tryStartCloudflareTunnel(listenPort) {
    return new Promise((resolve, reject) => {
        const binary = resolveCloudflaredBinary();
        let child;
        try {
            child = spawn(
                binary,
                ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${listenPort}`],
                {
                    stdio: ["ignore", "pipe", "pipe"],
                    windowsHide: true,
                }
            );
        } catch (error) {
            reject(error);
            return;
        }

        activeCloudflaredChild = child;
        let settled = false;
        let recentOutput = "";

        const timeout = setTimeout(() => {
            if (settled) return;
            settled = true;
            void stopCloudflared();
            reject(new Error("Cloudflare Quick Tunnel timed out while starting."));
        }, CLOUDFLARE_START_TIMEOUT_MS);
        timeout.unref?.();

        function inspectChunk(chunk) {
            if (settled) return;
            const text = chunk.toString("utf8");
            recentOutput = (recentOutput + text).slice(-2000);
            const match = text.match(CLOUDFLARE_URL_PATTERN);
            if (match && match[0]) {
                settled = true;
                clearTimeout(timeout);
                resolve(match[0]);
            }
        }

        child.stdout?.on("data", inspectChunk);
        child.stderr?.on("data", inspectChunk);

        child.on("error", (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            activeCloudflaredChild = null;
            if (error.code === "ENOENT") {
                reject(new Error("cloudflared is not installed on this machine."));
            } else {
                reject(error);
            }
        });

        child.on("exit", (code) => {
            if (activeCloudflaredChild === child) {
                activeCloudflaredChild = null;
            }
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            reject(new Error(`cloudflared exited early (code ${code ?? "unknown"}).`));
        });
    });
}

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`CodeBox server shutting down (${signal})...`);

    await stopCloudflared();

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

if (process.env.CODEBOX_MANAGED === "1") {
    // When launched by Tauri with a piped stdin, closing the pipe (on app exit,
    // restart, or crash) triggers clean shutdown of both server and cloudflared.
    process.stdin.resume();
    process.stdin.on("end", () => { void shutdown("PARENT_EXIT"); });
    process.stdin.on("close", () => { void shutdown("PARENT_EXIT"); });
}

server.listen(port, "0.0.0.0", () => {
    const lanUrl = detectLanPlayerUrl(port);
    setPublicPlayerUrl(lanUrl);
    setServerStatus({
        mode: "local",
        tunnelState: localOnly ? "local" : "starting",
        port,
        publicUrl: lanUrl,
        lanUrl,
        ngrokError: null,
        tunnelError: null,
    });

    console.log(`CodeBox server is running on port ${port}`);
    console.log(`Local Wi-Fi URL: ${lanUrl}`);

    if (localOnly) {
        console.log("Running in Local Wi-Fi mode (online tunnels disabled).");
        return;
    }

    // Tunnel priority: 1) ngrok (if token set) -> 2) Cloudflare Quick Tunnel (free, zero accounts) -> 3) Local Wi-Fi (LAN)
    (async function startOnlineTunnel() {
        let ngrokErrorMessage = null;

        if (ngrokToken && !ngrokDisabledByEnv) {
            try {
                const liveUrl = await tryStartNgrok(port);
                setPublicPlayerUrl(liveUrl);
                setServerStatus({
                    mode: "ngrok",
                    tunnelState: "ready",
                    port,
                    publicUrl: liveUrl,
                    lanUrl,
                    ngrokError: null,
                    tunnelError: null,
                });
                console.log(`Live at (ngrok): ${liveUrl}`);
                return;
            } catch (error) {
                ngrokErrorMessage = error.message || "Failed to start ngrok tunnel.";
                console.error("NGROK FAILED:", ngrokErrorMessage);
                console.log("Trying free Cloudflare Quick Tunnel fallback...");
            }
        }

        try {
            const cfUrl = await tryStartCloudflareTunnel(port);
            setPublicPlayerUrl(cfUrl);
            setServerStatus({
                mode: "cloudflare",
                tunnelState: "ready",
                port,
                publicUrl: cfUrl,
                lanUrl,
                ngrokError: ngrokErrorMessage,
                tunnelError: null,
            });
            console.log(`Live at (Cloudflare Quick Tunnel): ${cfUrl}`);
        } catch (error) {
            const cfError = error.message || "Cloudflare Quick Tunnel unavailable.";
            console.log(`Cloudflare tunnel unavailable (${cfError}). Using Local Wi-Fi (${lanUrl}).`);
            setServerStatus({
                mode: "local",
                tunnelState: "local",
                port,
                publicUrl: lanUrl,
                lanUrl,
                ngrokError: ngrokErrorMessage,
                tunnelError: cfError,
            });
        }
    })();
});
