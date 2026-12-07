// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFolderSoundGate, recordBlocked, attemptRetry, handleTransition, clearBlockedOnClick, clearAll, isBlocked, isTransitionSuppressed } from './folderSoundGate.js';

describe('Folder Sound Gate', () => {
  let state;
  let playFolderSound;
  let button;
  let otherButton;
  let event;

  beforeEach(() => {
    state = createFolderSoundGate();
    playFolderSound = vi.fn();
    button = document.createElement('button');
    button.className = 'folder-trigger';
    button.setAttribute('data-mode', 'Test');
    otherButton = document.createElement('button');
    otherButton.className = 'folder-trigger';
    otherButton.setAttribute('data-mode', 'Other');
    document.body.append(button, otherButton);

    event = {
      target: button,
      currentTarget: button,
    };
  });

  afterEach(() => {
    button.remove();
    otherButton.remove();
    vi.restoreAllMocks();
  });

  it('records blocked button on NotAllowedError', () => {
    recordBlocked(state, button);
    expect(isBlocked(state, button)).toBe(true);
  });

  it('retries on next gesture on same button', () => {
    recordBlocked(state, button);
    event.target = button;
    const retried = attemptRetry(state, event, playFolderSound);
    expect(retried).toBe(true);
    expect(playFolderSound).toHaveBeenCalledWith(button);
    expect(isBlocked(state, button)).toBe(false);
    expect(isTransitionSuppressed(state, button)).toBe(true);
  });

  it('does not retry on gesture on different button', () => {
    recordBlocked(state, button);
    event.target = otherButton;
    const retried = attemptRetry(state, event, playFolderSound);
    expect(retried).toBe(false);
    expect(playFolderSound).not.toHaveBeenCalled();
    expect(isBlocked(state, button)).toBe(true);
  });

  it('suppresses matching transitionrun after retry', () => {
    recordBlocked(state, button);
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    vi.clearAllMocks();

    const suppressed = handleTransition(state, button, playFolderSound);
    expect(suppressed).toBe(true);
    expect(playFolderSound).not.toHaveBeenCalled();
    expect(isTransitionSuppressed(state, button)).toBe(false);
  });

  it('plays normally for non-suppressed transitionrun', () => {
    recordBlocked(state, button);
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    vi.clearAllMocks();

    const suppressed = handleTransition(state, otherButton, playFolderSound);
    expect(suppressed).toBe(false);
    expect(playFolderSound).toHaveBeenCalledWith(otherButton);
  });

  it('clearBlockedOnClick clears blocked but not suppression', () => {
    recordBlocked(state, button);
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    // Now simulate click on same button (new attempt)
    clearBlockedOnClick(state);
    expect(isBlocked(state, button)).toBe(false);
    expect(isTransitionSuppressed(state, button)).toBe(true); // Still suppressed for transitionrun
  });

  it('clearAll clears both blocked and suppression', () => {
    recordBlocked(state, button);
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    clearAll(state);
    expect(isBlocked(state, button)).toBe(false);
    expect(isTransitionSuppressed(state, button)).toBe(false);
  });

  it('new activation clears suppression at start of attemptRetry', () => {
    recordBlocked(state, button);
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    expect(isTransitionSuppressed(state, button)).toBe(true);

    // New activation on other button - suppression cleared at start
    event.target = otherButton;
    recordBlocked(state, otherButton); // other button gets blocked
    const retried = attemptRetry(state, event, playFolderSound);
    // The old suppression should be cleared
    expect(isTransitionSuppressed(state, button)).toBe(false);
    // But otherButton is now blocked, not retried (target is otherButton but blocked is otherButton)
    // Actually, attemptRetry clears suppression FIRST, then checks if target matches blockedButton
    // Since blockedButton is now otherButton and target is otherButton, it should retry
    expect(retried).toBe(true);
    expect(playFolderSound).toHaveBeenCalledWith(otherButton);
    expect(isTransitionSuppressed(state, otherButton)).toBe(true);
  });

  it('pointerdown->click->transitionrun ordering: retry on pointerdown, suppress transitionrun', () => {
    // 1. Click fails with NotAllowedError
    recordBlocked(state, button);
    // 2. pointerdown (gesture) on same button -> retry + set suppression
    event.target = button;
    const retried = attemptRetry(state, event, playFolderSound);
    expect(retried).toBe(true);
    expect(isTransitionSuppressed(state, button)).toBe(true);
    vi.clearAllMocks();
    // 3. click handler clears blocked only
    clearBlockedOnClick(state);
    expect(isBlocked(state, button)).toBe(false);
    expect(isTransitionSuppressed(state, button)).toBe(true);
    // 4. transitionrun fires -> suppressed
    const suppressed = handleTransition(state, button, playFolderSound);
    expect(suppressed).toBe(true);
    expect(playFolderSound).not.toHaveBeenCalled();
  });

  it('keydown->click (no transition) ordering: retry on keydown, no transition suppression needed', () => {
    // 1. Click fails with NotAllowedError
    recordBlocked(state, button);
    // 2. keydown (gesture) on same button -> retry + set suppression
    event.target = button;
    const retried = attemptRetry(state, event, playFolderSound);
    expect(retried).toBe(true);
    expect(isTransitionSuppressed(state, button)).toBe(true);
    vi.clearAllMocks();
    // 3. click handler clears blocked only
    clearBlockedOnClick(state);
    // 4. No transitionrun for keyboard activation, but suppression remains
    // Next pointer activation will clear it at start of attemptRetry
    expect(isTransitionSuppressed(state, button)).toBe(true);
    clearAll(state); // room transition clears it
    expect(isTransitionSuppressed(state, button)).toBe(false);
  });

  it('unrelated gesture after blocked does not replay', () => {
    recordBlocked(state, button);
    // Unrelated gesture (e.g., click on empty space)
    event.target = document.body;
    const retried = attemptRetry(state, event, playFolderSound);
    expect(retried).toBe(false);
    expect(playFolderSound).not.toHaveBeenCalled();
    expect(isBlocked(state, button)).toBe(true);
  });

  it('post-transition gesture on same button plays normally (no retry)', () => {
    // Normal play (not blocked)
    playFolderSound(button);
    // transitionrun plays again (normal behavior)
    handleTransition(state, button, playFolderSound);
    expect(playFolderSound).toHaveBeenCalledTimes(2);

    // Now simulate a new gesture after transition completes
    event.target = button;
    attemptRetry(state, event, playFolderSound);
    // Should not retry because nothing was blocked
    expect(playFolderSound).toHaveBeenCalledTimes(2);
  });
});