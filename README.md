# CodeBox

CodeBox is a multiplayer programming game in development for a school demonstration. The Tauri desktop app hosts a room; players connect from separate browser devices.

## Current status

Alt+C4 connects the shared lobby to server-authoritative puzzle rounds with a timer, shared chances, answer checking, role-specific views, pause/reconnect recovery, results, and return to the same lobby. The host plays round music and outcome sounds; players have local button sounds and private Programmer verdict cues. Rooms and resume tokens are held in memory and disappear when the server stops.

CodeBlock and TypeByte share the host menu and player join page. See the [Alt+C4 integration handoff](docs/altc4/shared-lobby-integration.md) for current verification and limits.

## Requirements and install

Use Node.js 24 LTS and npm. Install from the repository root so the checked-in root lockfile installs both app workspaces:

```bash
npm ci
```

## Alt+C4 documentation

The [Alt+C4 project guide](docs/altc4/README.md) contains the current task status,
source map, contracts, setup, verification history and remaining phase roadmap.
Start with the [Phase 3 specification](docs/altc4/README.md#phase-3-specification)
for T6 Server-Side Checking, or [run the current lobby](docs/altc4/README.md#run-and-verify).
