import { invoke, isTauri } from "@tauri-apps/api/core";

function readConfiguredPort() {
    try {
        const stored = window.sessionStorage?.getItem("codebox_server_port");
        const parsed = Number.parseInt(String(stored || ""), 10);
        if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
            return parsed;
        }
    } catch {
        // Ignore storage errors
    }
    return 3000;
}

function getServerInfoBaseUrl(port) {
    const localHosts = ["localhost", "127.0.0.1", "tauri.localhost"];
    if (isTauri() || localHosts.includes(location.hostname)) {
        return `http://localhost:${port}`;
    }
    const protocol = location.protocol === "https:" ? "https:" : "http:";
    return `${protocol}//${location.hostname}:${port}`;
}

function initializeServerSettings() {
    const openButton = document.querySelector("#server-settings-button");
    const badgeDot   = document.querySelector("#server-status-dot");
    const badgeLabel = document.querySelector("#server-status-label");
    const dialog     = document.querySelector("#server-settings-dialog");
    if (!openButton || !dialog) return;

    const closeButton       = dialog.querySelector(".server-settings-close");
    const form              = dialog.querySelector("#server-settings-form");
    const modeDisplay       = dialog.querySelector("#server-live-mode");
    const joinUrlInput      = dialog.querySelector("#server-live-url");
    const copyUrlButton     = dialog.querySelector("#server-copy-url");
    const errorBanner       = dialog.querySelector("#server-ngrok-error");
    const tokenInput        = dialog.querySelector("#server-ngrok-token");
    const toggleTokenButton = dialog.querySelector("#server-toggle-token");
    const domainInput       = dialog.querySelector("#server-ngrok-domain");
    const portInput         = dialog.querySelector("#server-port");
    const envPathHint       = dialog.querySelector("#server-env-path");
    const formStatus        = dialog.querySelector("#server-form-status");
    const saveButton        = dialog.querySelector("#server-save-button");
    const desktopOnlyFields = dialog.querySelector("#server-desktop-config");
    const browserModeNote   = dialog.querySelector("#server-browser-note");

    let activePort = readConfiguredPort();
    let pollTimer = null;

    function setBadge(state, text) {
        if (badgeDot) {
            badgeDot.dataset.state = state;
        }
        if (badgeLabel) {
            badgeLabel.textContent = text;
        }
    }

    function setFormStatus(message, isError = false) {
        if (!formStatus) return;
        formStatus.textContent = message;
        formStatus.dataset.error = isError ? "true" : "false";
        formStatus.hidden = !message;
    }

    async function fetchServerInfo(port = activePort) {
        const res = await fetch(`${getServerInfoBaseUrl(port)}/api/server-info`, {
            cache: "no-store",
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
    }

    async function refreshLiveStatus() {
        try {
            const info = await fetchServerInfo(activePort);
            if (info.mode === "ngrok" && info.publicUrl) {
                setBadge("online", "Server: Online (ngrok)");
                if (modeDisplay) modeDisplay.textContent = "Online (ngrok)";
            } else if (info.mode === "cloudflare" && info.publicUrl) {
                setBadge("online", "Server: Online (Free)");
                if (modeDisplay) modeDisplay.textContent = "Online (Cloudflare Free Tunnel)";
            } else if (info.tunnelState === "starting") {
                setBadge("offline", "Server: Starting tunnel...");
                if (modeDisplay) modeDisplay.textContent = "Starting online tunnel (Wi-Fi ready)...";
            } else {
                setBadge("local", "Server: Local Wi-Fi");
                if (modeDisplay) modeDisplay.textContent = "Local Wi-Fi (LAN)";
            }

            if (joinUrlInput) {
                joinUrlInput.value = info.publicUrl || info.lanUrl || `http://localhost:${info.port || activePort}`;
            }

            if (errorBanner) {
                const notices = [];
                if (info.ngrokError) {
                    const fallbackLabel = info.mode === "cloudflare"
                        ? "Switched to free Cloudflare tunnel"
                        : "Falling back to Local Wi-Fi";
                    notices.push(`ngrok notice: ${info.ngrokError} (${fallbackLabel})`);
                }
                if (info.tunnelError && info.mode === "local") {
                    notices.push(`Online tunnel notice: ${info.tunnelError}`);
                }
                if (notices.length > 0) {
                    errorBanner.textContent = notices.join(" · ");
                    errorBanner.hidden = false;
                } else {
                    errorBanner.textContent = "";
                    errorBanner.hidden = true;
                }
            }
            return info;
        } catch {
            setBadge("offline", "Server: Connecting...");
            if (modeDisplay) modeDisplay.textContent = "Not connected";
            if (joinUrlInput) joinUrlInput.value = "";
            return null;
        }
    }

    async function loadDesktopConfig() {
        if (!isTauri()) {
            if (desktopOnlyFields) desktopOnlyFields.hidden = true;
            if (browserModeNote) browserModeNote.hidden = false;
            if (saveButton) saveButton.hidden = true;
            return;
        }

        if (desktopOnlyFields) desktopOnlyFields.hidden = false;
        if (browserModeNote) browserModeNote.hidden = true;
        if (saveButton) saveButton.hidden = false;

        try {
            const config = await invoke("get_server_config");
            if (config && Number.isInteger(config.port) && config.port !== activePort) {
                activePort = config.port;
                try {
                    window.sessionStorage?.setItem("codebox_server_port", String(activePort));
                } catch {
                    // Ignore storage errors
                }
            }

            const modeValue = config?.ngrokEnabled === false ? "local" : "ngrok";
            const modeRadio = form?.querySelector(`input[name="serverMode"][value="${modeValue}"]`);
            if (modeRadio) modeRadio.checked = true;

            if (tokenInput) tokenInput.value = config?.ngrokAuthtoken || "";
            if (domainInput) domainInput.value = config?.ngrokDomain || "";
            if (portInput) portInput.value = String(config?.port || 3000);
            if (envPathHint && config?.envPath) {
                envPathHint.textContent = `Config file: ${config.envPath}`;
                envPathHint.hidden = false;
            }
        } catch (error) {
            console.error("Failed to read desktop server config:", error);
            setFormStatus("Could not load saved server config.", true);
        }
    }

    async function waitForServerOnPort(port, maxAttempts = 25) {
        for (let i = 0; i < maxAttempts; i++) {
            try {
                const info = await fetchServerInfo(port);
                if (info && info.ok) return info;
            } catch {
                // Keep waiting for restarted server
            }
            await new Promise((resolve) => window.setTimeout(resolve, 350));
        }
        return null;
    }

    openButton.addEventListener("click", async () => {
        setFormStatus("");
        await loadDesktopConfig();
        await refreshLiveStatus();
        if (!dialog.open) {
            dialog.showModal();
        }
    });

    closeButton?.addEventListener("click", () => {
        dialog.close();
    });

    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) {
            dialog.close();
        }
    });

    copyUrlButton?.addEventListener("click", async () => {
        const value = joinUrlInput?.value?.trim();
        if (!value) return;
        try {
            await navigator.clipboard.writeText(value);
            copyUrlButton.textContent = "COPIED!";
            window.setTimeout(() => {
                copyUrlButton.textContent = "COPY";
            }, 1500);
        } catch {
            joinUrlInput.select();
        }
    });

    toggleTokenButton?.addEventListener("click", () => {
        if (!tokenInput) return;
        const showing = tokenInput.type === "text";
        tokenInput.type = showing ? "password" : "text";
        toggleTokenButton.textContent = showing ? "SHOW" : "HIDE";
    });

    form?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!isTauri()) return;

        const selectedMode = form.querySelector('input[name="serverMode"]:checked')?.value || "ngrok";
        const ngrokEnabled = selectedMode !== "local";
        const ngrokAuthtoken = (tokenInput?.value || "").trim();
        const ngrokDomain = (domainInput?.value || "").trim();
        const parsedPort = Number.parseInt(portInput?.value || "3000", 10);
        const port = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 3000;

        if (saveButton) saveButton.disabled = true;
        setFormStatus("Saving settings and restarting local server...");

        try {
            await invoke("save_server_config", {
                config: {
                    ngrokAuthtoken,
                    ngrokDomain,
                    ngrokEnabled,
                    port,
                },
            });

            activePort = port;
            try {
                window.sessionStorage?.setItem("codebox_server_port", String(port));
                window.sessionStorage?.removeItem("codebox_boot_reloads");
            } catch {
                // Ignore storage errors
            }

            const info = await waitForServerOnPort(port);
            if (!info) {
                setFormStatus("Server restarted, but did not respond in time. Try refreshing.", true);
                if (saveButton) saveButton.disabled = false;
                return;
            }

            // Reload cleanly so the main menu WebSocket and Alt+C4 bridge attach to the restarted server.
            window.location.reload();
        } catch (error) {
            console.error("Failed to save server config:", error);
            setFormStatus(`Failed to restart server: ${error}`, true);
            if (saveButton) saveButton.disabled = false;
        }
    });

    async function startInitialPolling() {
        if (isTauri()) {
            try {
                const config = await invoke("get_server_config");
                if (config && Number.isInteger(config.port) && config.port !== activePort) {
                    activePort = config.port;
                    try {
                        window.sessionStorage?.setItem("codebox_server_port", String(activePort));
                    } catch {
                        // Ignore storage errors
                    }
                    window.location.reload();
                    return;
                }
            } catch {
                // Ignore if IPC unavailable
            }
        }

        await refreshLiveStatus();
        // Refresh status periodically while on the main menu (e.g. while ngrok finishes connecting).
        pollTimer = window.setInterval(() => {
            const mainMenu = document.querySelector("#main-menu");
            if (mainMenu && !mainMenu.hidden) {
                void refreshLiveStatus();
            }
        }, 4000);
    }

    window.addEventListener("pagehide", () => {
        if (pollTimer) {
            window.clearInterval(pollTimer);
            pollTimer = null;
        }
    });

    void startInitialPolling();
}

initializeServerSettings();
