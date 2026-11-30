# PR #25 UI and audio repair design

Scope: fix the verified loading/recovery, exit-modal, menu gesture, and audio-lifecycle defects in PR #25. Preserve QR codes from #26 and current gameplay/controllers. Implementation was authorized. Local commits are allowed; pushing remains on hold.

Approach: extend the existing menu and mode controllers. Keep one room-creation attempt active at a time. Capture the selected mode locally. Loading has a 2,200 ms minimum for successful creation, a visible Back to menu action, and a 10,000 ms failure deadline (implemented timeout). Recover immediately for a closed socket, socket errors, or explicit create failures. Cancellation before send removes the queued open listener; cancellation after send suppresses room presentation and ends a late-created room. Do not accept another create request on the same connection until the previous request has settled; reset pending state when that socket closes. This prevents a late response from being mistaken for a newer request without changing the server protocol.

TypeByte mounts its lobby and QR only after both ROOM_CREATED and the loading minimum have completed. Buffer joined/left/language updates received during that delay. Audio starts with the visible lobby. Cancel/end clears the pending mount and QR cleanup.

During loading, Escape acts as Back to menu and cannot open the exit modal. For active Alt+C4 rooms, one host modal handles lobby, rounds, and results. Resume/Escape closes it without ending a room or changing game pause state. Confirm sends the existing end-room request once; server confirmation returns the UI to the menu. Server failure preserves a usable room view and shows the error. Reuse the existing shared modal and restore focus to the invoking control.

Use named audio event handlers and remove the same references on teardown. Results-to-lobby restoration derives lobby music from connected host lobby state, not stale flags. Suspend is temporary; exit/end/pagehide is terminal for the old session. Do not restart old music after exit; preserve current autoplay and mute behavior.

Non-goals: new gameplay, backend protocol changes, dependency additions, broad audio rewrites, cosmetic cleanup, renaming audio files, a new lobby mute UI, or compatibility work for browsers without Element.closest().
