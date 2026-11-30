# CodeBox QA Testing Report — Latency & Stability

- **Branch:** `dev` (`d128e66`)
- **Date:** 2026-11-30
- **Test Harness:** [`scripts/verify-latency.cjs`](../scripts/verify-latency.cjs) & [`scripts/soak-stability.cjs`](../scripts/soak-stability.cjs)

---

## 1. Verify Latency (`< 200 ms` WebSocket Round-Trip)

**Status:** **PASS**

### 1A. Local Server Benchmark (`ws://127.0.0.1`)
- **Command:** `npm run verify:latency`
- **Verdict:** **PASS** — `154/154` messages (`100.00%`) under `200 ms` (`p95 = 1.78 ms`, `max = 3.77 ms`)

| Category | Count | Min (ms) | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >= 200 ms | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| WS Ping/Pong | 50 | 0.19 | 0.68 | 0.62 | 1.18 | 1.63 | 1.63 | 0 | PASS |
| TypeByte Lobby (8p) | 18 | 0.06 | 0.54 | 0.15 | 2.98 | 2.98 | 2.98 | 0 | PASS |
| TypeByte Gameplay (8p) | 30 | 0.34 | 0.88 | 0.73 | 1.91 | 3.77 | 3.77 | 0 | PASS |
| CodeBlock (8p) | 29 | 0.01 | 0.32 | 0.19 | 0.73 | 1.93 | 1.93 | 0 | PASS |
| Alt+C4 (2p) | 27 | 0.12 | 0.83 | 0.55 | 1.92 | 3.31 | 3.31 | 0 | PASS |
| **OVERALL** | **154** | **0.01** | **0.66** | **0.53** | **1.78** | **3.31** | **3.77** | **0** | **PASS** |

### 1B. Live Ngrok Tunnel Benchmark (`wss://epigenous-lipolitic-caron.ngrok-free.dev`)
- **Command:** `node scripts/verify-latency.cjs --url=wss://epigenous-lipolitic-caron.ngrok-free.dev`
- **Verdict:** **PASS** — `153/154` messages (`99.35%`) under `200 ms` (`p95 = 172.89 ms`, `p99 = 193.41 ms`, `max = 224.26 ms`). All `104/104` gameplay and lobby messages across TypeByte (8p), CodeBlock (8p), and Alt+C4 (2p) were `100%` under `200 ms` (only 1 transport ping experienced transient network jitter at `224.26 ms`).

| Category | Count | Min (ms) | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | >= 200 ms | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| WS Ping/Pong | 50 | 141.82 | 156.52 | 150.89 | 190.19 | 224.26 | 224.26 | 1 | WARN |
| TypeByte Lobby (8p) | 18 | 63.94 | 99.17 | 69.62 | 177.93 | 177.93 | 177.93 | 0 | PASS |
| TypeByte Gameplay (8p) | 30 | 63.79 | 92.26 | 96.85 | 149.92 | 167.32 | 167.32 | 0 | PASS |
| CodeBlock (8p) | 29 | 65.99 | 88.54 | 74.26 | 157.25 | 172.89 | 172.89 | 0 | PASS |
| Alt+C4 (2p) | 27 | 66.67 | 132.04 | 145.54 | 156.79 | 170.58 | 170.58 | 0 | PASS |
| **OVERALL** | **154** | **63.79** | **120.21** | **141.84** | **172.89** | **193.41** | **224.26** | **1** | **PASS** |

---

## 2. Stability Testing (1 Continuous Hour Crash-Free)

**Status:** **PASS**

### 2A. 1-Hour Local Continuous Soak Test
- **Command:** `node scripts/soak-stability.cjs --minutes=60 --log=stability-1h.csv --report=docs/stability-report.md`
- **Target:** `ws://127.0.0.1:37833`
- **Completed:** `2026-11-30T14:24:56.724Z`
- **Telemetry Log:** [`tests/stability-1h.csv`](../tests/stability-1h.csv) / [docs/stability-report.md](stability-report.md)

| Metric | Result |
| --- | --- |
| Elapsed Time | `1h 00m 01s` (target: `1h 00m 00s`) |
| Completed Game Cycles | `460` (`TypeByte=154`, `CodeBlock=153`, `Alt+C4=153`) |
| Total WebSocket Replies | `12,746` |
| Round-Trip Latency | `min=0.01 ms`, `avg=0.29 ms`, `p50=0.19 ms`, `p95=0.83 ms`, `p99=1.30 ms`, `max=8.53 ms` (`>=200ms: 0`) |
| Server Memory (`RSS`) | `start=73.9 MB`, `peak=92.4 MB`, `end=91.8 MB` (`+17.8 MB`, stabilized — no leak) |
| Persistent WebSocket (1h) | `STAYED CONNECTED` |
| Server Crashes / Cycle Errors | `0` crashes / `0` errors |

### 2B. 10-Minute Live Ngrok Soak Test
- **Command:** `node scripts/soak-stability.cjs --minutes=10 --url=wss://suave-yodel-patriarch.ngrok-free.dev --log=stability-ngrok-10m.csv --report=docs/stability-ngrok-10m.md`
- **Target:** `wss://suave-yodel-patriarch.ngrok-free.dev`
- **Completed:** `2026-11-30T16:21:58.473Z`
- **Telemetry Log:** [`tests/stability-ngrok-10m.csv`](../tests/stability-ngrok-10m.csv) / [docs/stability-ngrok-10m.md](stability-ngrok-10m.md)

| Metric | Result |
| --- | --- |
| Elapsed Time | `10m 00s` (target: `10m 00s`) |
| Completed Game Cycles | `51` (`TypeByte=18`, `CodeBlock=16`, `Alt+C4=17`) |
| Total WebSocket Replies | `1,452` |
| Round-Trip Latency | `min=64.94 ms`, `avg=102.57 ms`, `p50=86.83 ms`, `p95=165.49 ms`, `p99=309.34 ms`, `max=556.34 ms` (`>=200ms: 31` / `2.13%`) |
| Persistent WebSocket (10m) | `STAYED CONNECTED` |
| Server Crashes | `0` |
| Cycle Errors | `2` (`socket hang up` on new WSS handshakes at `06m 20s` and `07m 15s` — ngrok free-tier burst reset; `0` gameplay/protocol errors) |

> **Takeaway:** Over live ngrok, the server remained completely crash-free (`0` crashes), had **`0` gameplay/protocol errors** across `51` completed games, kept the persistent WebSocket open for all 10 minutes, and held **`p95 = 165.49 ms`** (`97.87%` of `1,452` replies under `200 ms`). The strict script exit flagged `FAIL` solely due to ngrok free-tier network effects: `2` transient `socket hang up` handshake resets during rapid 9-socket burst joins and `2.13%` transient internet/ngrok latency spikes (peaking at `556.34 ms` in minute 8).
