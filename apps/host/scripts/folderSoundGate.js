/**
 * Folder Sound Gate - Pure helper for deduplicating folder button sounds.
 * 
 * A folder button activation consists of: click -> transitionrun (if pointer)
 * If playFolderSound fails with NotAllowedError on click, we store the button
 * and replay once on the next gesture (pointerdown/keydown) on the SAME button.
 * The matching transitionrun is suppressed to avoid double-play.
 * 
 * Gates are cleared on: new activation (start of resumeMenuAudio), room transitions.
 */

/** @typedef {{ blockedButton: Element | null, suppressTransitionFor: Element | null }} FolderSoundState */

/**
 * Creates a new folder sound gate state.
 * @returns {FolderSoundState}
 */
export function createFolderSoundGate() {
  return { blockedButton: null, suppressTransitionFor: null };
}

/**
 * Called when folder sound play fails with NotAllowedError.
 * Records the button for retry on next gesture.
 * @param {FolderSoundState} state
 * @param {Element} button
 */
export function recordBlocked(state, button) {
  state.blockedButton = button;
}

/**
 * Called on gesture (pointerdown/keydown) to attempt retry.
 * Clears suppression at start (new activation supersedes prior unconsumed one).
 * If the gesture targets the blocked button, replays sound and sets suppression.
 * @param {FolderSoundState} state
 * @param {Event} event
 * @param {(button: Element) => void} playFolderSound - Function to play sound for button
 * @returns {boolean} True if retry was attempted
 */
export function attemptRetry(state, event, playFolderSound) {
  // New activation supersedes any unconsumed prior suppression
  state.suppressTransitionFor = null;

  if (!state.blockedButton) return false;

  const target = event.target instanceof Element ? event.target.closest('.folder-trigger[data-mode]') : null;
  if (target === state.blockedButton) {
    const button = state.blockedButton;
    state.blockedButton = null;
    state.suppressTransitionFor = button;
    playFolderSound(button);
    return true;
  }
  return false;
}

/**
 * Called on transitionrun event.
 * If this transition matches the suppressed button, consume suppression and skip play.
 * Otherwise play normally.
 * @param {FolderSoundState} state
 * @param {Element} button
 * @param {(button: Element) => void} playFolderSound
 * @returns {boolean} True if transition was suppressed (not played)
 */
export function handleTransition(state, button, playFolderSound) {
  if (state.suppressTransitionFor === button) {
    state.suppressTransitionFor = null;
    return true; // suppressed
  }
  playFolderSound(button);
  return false; // played
}

/**
 * Called on click (new attempt).
 * Clears blocked button only. Does NOT clear suppressTransitionFor -
 * the matching transitionrun fires after click and must still be suppressed.
 * @param {FolderSoundState} state
 */
export function clearBlockedOnClick(state) {
  state.blockedButton = null;
}

/**
 * Clears all gate state (room transitions).
 * @param {FolderSoundState} state
 */
export function clearAll(state) {
  state.blockedButton = null;
  state.suppressTransitionFor = null;
}

/**
 * Checks if a button is currently blocked.
 * @param {FolderSoundState} state
 * @param {Element} button
 * @returns {boolean}
 */
export function isBlocked(state, button) {
  return state.blockedButton === button;
}

/**
 * Checks if a button's transition is suppressed.
 * @param {FolderSoundState} state
 * @param {Element} button
 * @returns {boolean}
 */
export function isTransitionSuppressed(state, button) {
  return state.suppressTransitionFor === button;
}