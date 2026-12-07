# Running & Building CodeBox from Source

Follow this guide if you want to run CodeBox directly from the repository, contribute code, or build desktop installers locally on **Windows** or **Linux**.

---

## Prerequisites

### Required (Browser Host + Server)
- **Node.js 20+** (**Node.js 24 LTS** recommended) and **npm**
- *(Optional, for zero-account online tunnels when running from source)* **[`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)**:
  - **Windows:** `winget install Cloudflare.cloudflared`
  - **Arch Linux:** `sudo pacman -S cloudflared`
  - **Ubuntu / Debian / Fedora:** Download from [Cloudflare Downloads](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)

### Optional — Only for Native Tauri Desktop App (`tauri dev` / `tauri build`)
Skip this section if you only run the Host in a regular browser (`npm run host:dev`).

- **Rust** (`1.90+`, via [rustup.rs](https://rustup.rs/))
- **Windows:** Microsoft Edge WebView2 (pre-installed on Windows 10/11) and Microsoft C++ Build Tools
- **Linux:** GTK 3, WebKitGTK 4.1, and GStreamer audio plugins:
  - **Arch / Manjaro:**
    ```bash
    sudo pacman -S webkit2gtk-4.1 gst-plugins-base gst-plugins-good gst-plugin-pipewire base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg
    ```
  - **Ubuntu / Debian:**
    ```bash
    sudo apt install libwebkit2gtk-4.1-dev gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-pipewire build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
    ```
  - **Fedora:**
    ```bash
    sudo dnf install webkit2gtk4.1-devel gstreamer1-plugins-base gstreamer1-plugins-good pipewire-gstreamer openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel
    ```

---

## 1. Clone, Install & Build

Install from the **repository root** so the root lockfile installs both the `apps/host` and `apps/player` workspaces:

```bash
git clone https://github.com/Jerp010/CodeBox.git
cd CodeBox
npm ci
npm run build
```

*(Re-run `npm run player:build` after editing `apps/player/`, and `npm run altc4:server:build` after editing TypeScript files in `games/altc4/`.)*

---

## 2. Run in Development

### Terminal 1 — Start the Server
- **Auto Online (ngrok → Free Cloudflare → Local Wi-Fi):**
  ```bash
  npm start
  ```
- **Local Wi-Fi Only (no tunnels):**
  ```bash
  npm run start:local
  ```

### Terminal 2 — Start the Host Screen
- **Browser Host (fastest on Windows & Linux):**
  ```bash
  npm run host:dev
  ```
  Open `http://localhost:5173` in Chrome, Edge, or Firefox (press `F11` for fullscreen).

- **Native Desktop App (Tauri — auto-starts the server if none is running):**
  ```bash
  cd apps/host
  npx tauri dev
  ```

---

## 3. Build Desktop Installers Locally

To stage the self-contained server bundle (`node` + runtime packages + `cloudflared` if installed) and build native installers for your current OS:

```bash
npm run tauri:build
```

Built installers are written to `apps/host/src-tauri/target/release/bundle/`.

> **Cross-Distro Linux Note:** Local Linux builds bundle your system `node` binary. For portable cross-distro `.AppImage` / `.deb` releases, use the automated GitHub Actions workflow in `.github/workflows/release.yml` (triggered on `v*` tags or via **Run workflow**).
