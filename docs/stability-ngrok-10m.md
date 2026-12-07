# CodeBox Stability Soak Test Report

- **Date:** 2026-11-30T16:21:58.473Z
- **Target:** `wss://suave-yodel-patriarch.ngrok-free.dev`
- **Duration:** 10m 00s (target: 10m 00s)
- **Verdict:** **FAIL**

| Metric | Result |
| --- | --- |
| Completed Game Cycles | 51 (TypeByte=18, CodeBlock=16, Alt+C4=17) |
| Total WebSocket Replies | 1452 |
| Round-Trip Latency | min=64.94 ms, avg=102.57 ms, p50=86.83 ms, p95=165.49 ms, p99=309.34 ms, max=556.34 ms (>=200ms: 31) |
| Server Memory (RSS) | N/A (external server) |
| Persistent WebSocket | STAYED CONNECTED |
| Server Crashes | 0 |
| Cycle Errors | 2 |

Minute-by-minute telemetry saved to `stability-ngrok-10m.csv`.
