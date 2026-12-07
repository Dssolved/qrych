import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-local-authentication', () => ({ SecurityLevel: { NONE: 0 } }));

const { needsUnlockAgain, RELOCK_AFTER_MS } = await import('./appLock');

describe('asking again after the background', () => {
  it('asks after 5 minutes away, not after a short trip', () => {
    const away = 1_000_000;
    expect(needsUnlockAgain(away, away + 30_000)).toBe(false);
    expect(needsUnlockAgain(away, away + RELOCK_AFTER_MS - 1)).toBe(false);
    expect(needsUnlockAgain(away, away + RELOCK_AFTER_MS)).toBe(true);
    // never went to the background
    expect(needsUnlockAgain(null, away)).toBe(false);
  });
});
