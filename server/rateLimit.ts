interface FailureBucket {
  count: number;
  firstFailedAt: number;
  lockedUntil: number;
}

interface RequestBucket {
  count: number;
  resetAt: number;
}

const MAX_AUTH_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

const authFailures = new Map<string, FailureBucket>();
const apiHits = new Map<string, RequestBucket>();

export function checkAuthLockout(key: string): { locked: boolean; retryAfterSec: number; remainingAttempts: number } {
  const now = Date.now();
  const bucket = authFailures.get(key);
  if (!bucket) {
    return { locked: false, retryAfterSec: 0, remainingAttempts: MAX_AUTH_FAILURES };
  }
  if (bucket.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
      remainingAttempts: 0,
    };
  }
  if (now - bucket.firstFailedAt > FAILURE_WINDOW_MS) {
    authFailures.delete(key);
    return { locked: false, retryAfterSec: 0, remainingAttempts: MAX_AUTH_FAILURES };
  }
  return {
    locked: false,
    retryAfterSec: 0,
    remainingAttempts: Math.max(0, MAX_AUTH_FAILURES - bucket.count),
  };
}

export function recordAuthFailure(key: string): { locked: boolean; retryAfterSec: number; remainingAttempts: number } {
  const now = Date.now();
  const existing = authFailures.get(key);
  if (!existing || now - existing.firstFailedAt > FAILURE_WINDOW_MS) {
    authFailures.set(key, { count: 1, firstFailedAt: now, lockedUntil: 0 });
    return { locked: false, retryAfterSec: 0, remainingAttempts: MAX_AUTH_FAILURES - 1 };
  }
  existing.count += 1;
  if (existing.count >= MAX_AUTH_FAILURES) {
    existing.lockedUntil = now + LOCKOUT_MS;
    return { locked: true, retryAfterSec: Math.ceil(LOCKOUT_MS / 1000), remainingAttempts: 0 };
  }
  return {
    locked: false,
    retryAfterSec: 0,
    remainingAttempts: Math.max(0, MAX_AUTH_FAILURES - existing.count),
  };
}

export function clearAuthFailures(key: string): void {
  authFailures.delete(key);
}

export function checkApiRateLimit(ip: string, limit = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = apiHits.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    apiHits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) {
    return false;
  }
  bucket.count += 1;
  return true;
}
