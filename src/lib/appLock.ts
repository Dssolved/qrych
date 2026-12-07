import * as LocalAuthentication from 'expo-local-authentication';

// Entry by fingerprint, face or the phone's PIN — off unless turned on in Settings (ROADMAP wave 12,
// DECISIONS 2026-12-07 «Безопасность»). No password of our own: the system prompt falls back to the phone's PIN.

/** Back after this long in the background, QRych asks again; short trips (share sheet, a file picker) don't. */
export const RELOCK_AFTER_MS = 5 * 60_000;

/** Came back to the front: was it away long enough to ask again? */
export const needsUnlockAgain = (backgroundAt: number | null, now: number) => backgroundAt != null && now - backgroundAt >= RELOCK_AFTER_MS;

/** The phone has a screen lock (fingerprint, face, PIN, pattern): without one there is nothing to ask. */
export async function lockAvailable(): Promise<boolean> {
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

/**
 * The system prompt. 'unavailable' — the phone's screen lock is gone since the switch was turned on: QRych
 * opens rather than locking its owner out (removing the lock took the PIN anyway).
 */
export async function askUnlock(promptMessage: string, cancelLabel: string): Promise<'ok' | 'failed' | 'unavailable'> {
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel });
    if (r.success) return 'ok';
    return r.error === 'not_enrolled' || r.error === 'passcode_not_set' || r.error === 'not_available' ? 'unavailable' : 'failed';
  } catch {
    return 'failed';
  }
}
