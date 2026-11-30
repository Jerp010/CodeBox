# CodeBox Stability Soak Test Report

- **Date:** 2026-11-30T14:24:56.724Z
- **Target:** `ws://127.0.0.1:37833`
- **Duration:** 1h 00m 01s (target: 1h 00m 00s)
- **Verdict:** **PASS**

| Metric | Result |
| --- | --- |
| Completed Game Cycles | 460 (TypeByte=154, CodeBlock=153, Alt+C4=153) |
| Total WebSocket Replies | 12746 |
| Round-Trip Latency | min=0.01 ms, avg=0.29 ms, p50=0.19 ms, p95=0.83 ms, p99=1.30 ms, max=8.53 ms (>=200ms: 0) |
| Server Memory (RSS) | start=73.9 MB, peak=92.4 MB, end=91.8 MB (+17.8 MB) |
| Persistent WebSocket | STAYED CONNECTED |
| Server Crashes | 0 |
| Cycle Errors | 0 |

Minute-by-minute telemetry saved to `stability-1h.csv`.
