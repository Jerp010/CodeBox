# How to Connect Devices

CodeBox is **self-hosted** — there is no central 24/7 server. When you host a game, CodeBox automatically picks the best connection available in this order:

```text
1. ngrok (if you configured your own NGROK_AUTHTOKEN)
     ↓ (if not configured or unavailable)
2. Free Cloudflare Quick Tunnel (built into desktop releases — zero accounts, works across houses / Discord!)
     ↓ (if offline or cloudflared unavailable)
3. Same Wi-Fi / Local Network (LAN IP — works on home Wi-Fi or mobile hotspot)
```

---

## Option A: Zero-Setup Online Play (Default in Desktop Releases)

Best for playing with friends over Discord from different houses, or on school Wi-Fi where direct LAN connections are blocked.

- **Desktop App:** Just open **CodeBox**! Every Windows and Linux release installer bundles `cloudflared` automatically. Within ~2–4 seconds, the top-right badge turns green (**Server: Online (Free)**) and lobbies display a **SCAN TO JOIN** QR code with a free `https://<random-words>.trycloudflare.com` URL.
- **From Source:** Install [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (`sudo pacman -S cloudflared` on Arch, `winget install Cloudflare.cloudflared` on Windows) and run `npm start`.

> **Note:** Free Cloudflare Quick Tunnels assign a fresh random URL each time you restart CodeBox — players simply scan the new QR code or open the link from the **Server** button.

---

## Option B: Custom ngrok Tunnel (Optional — For a Static Domain)

Use this if you want your own custom static URL instead of a random Cloudflare link:

1. Create a free account at [ngrok.com](https://ngrok.com/) and copy your authtoken from the [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken).
2. Configure your token:
   - **Desktop App:** Click the **Server** button in the top-right corner of the Main Menu, keep **Auto Online**, paste your `NGROK_AUTHTOKEN` (and optional `NGROK_DOMAIN`), and click **Save & Restart Server**.
   - **From Source:** Copy `.env.example` to `.env`, set `NGROK_AUTHTOKEN=...`, and run `npm start`.
3. If ngrok fails or hits a free-tier limit, CodeBox automatically falls back to the free Cloudflare Quick Tunnel, then Local Wi-Fi.

> **Security Note:** Never commit `.env` or share your `NGROK_AUTHTOKEN`. In the desktop app, settings are saved only on your computer (`~/.config/com.codebox.host/.env` on Linux or `%APPDATA%\com.codebox.host\.env` on Windows).

---

## Option C: Same Wi-Fi / Local Network Only (LAN)

Best when playing offline or strictly on home Wi-Fi / a mobile hotspot:

- **Desktop App:** Click **Server** → choose **Local Wi-Fi Only (LAN)** → **Save & Restart Server**. CodeBox detects your local IP (`http://<HOST_IP>:3000`) and displays a scannable QR code in every lobby.
- **From Source:** Run `npm run start:local` (or `node server/server.js --local`). Players on the same Wi-Fi open the `Local Wi-Fi URL` printed in your terminal (or scan the lobby QR code).
- **Firewall Tip:** If phones on the same Wi-Fi cannot connect, allow inbound TCP port `3000`:
  - **Ubuntu / Debian:** `sudo ufw allow 3000/tcp`
  - **Fedora / Arch (`firewalld`):** `sudo firewall-cmd --add-port=3000/tcp`
  - **Windows:** Allow **Node.js** / TCP port `3000` in Windows Defender Firewall.
- **School / Public Wi-Fi Tip:** Many campus networks enable client isolation (blocking device-to-device traffic). Use **Option A (Free Cloudflare Tunnel)** or **Option B (ngrok)** instead.

---

## Option D: Single-Machine Local Testing

For solo testing on one computer:
1. Run `npm run start:local` (Terminal 1) and `npm run host:dev` (Terminal 2).
2. Open **Host** at `http://localhost:5173` and **Players** at `http://localhost:3000`.
3. For **Alt+C4**, open the two players in separate browser profiles or an incognito window so their saved sessions stay independent.
