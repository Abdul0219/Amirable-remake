// Pure authentication state helpers (lockout, attempt accounting, permissions).

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

export interface LockableUser {
  failedAttempts?: number;
  lockedUntil?: string;
}

export interface LockoutStatus {
  locked: boolean;
  remainingMs: number;
}

/** Check whether an account is currently within its lockout window. */
export function checkLockout(user: LockableUser, now = Date.now()): LockoutStatus {
  if (!user.lockedUntil) return { locked: false, remainingMs: 0 };
  const until = Date.parse(user.lockedUntil);
  if (Number.isNaN(until)) return { locked: false, remainingMs: 0 };
  const remainingMs = until - now;
  return remainingMs > 0 ? { locked: true, remainingMs } : { locked: false, remainingMs: 0 };
}

/** Produce the updated lockout fields after a failed password attempt. */
export function recordFailedAttempt(user: LockableUser, now = Date.now()): Pick<LockableUser, 'failedAttempts' | 'lockedUntil'> {
  // An expired lockout resets the counter so the account gets a fresh window.
  const lockExpired = Boolean(user.lockedUntil) && !checkLockout(user, now).locked;
  const effective = lockExpired ? 0 : (user.failedAttempts || 0);
  const attempts = effective + 1;
  if (attempts >= MAX_FAILED_ATTEMPTS) {
    return { failedAttempts: attempts, lockedUntil: new Date(now + LOCKOUT_MS).toISOString() };
  }
  return { failedAttempts: attempts, lockedUntil: undefined };
}

/** Produce the updated lockout fields after a successful sign-in. */
export function clearFailedAttempts(): Pick<LockableUser, 'failedAttempts' | 'lockedUntil'> {
  return { failedAttempts: 0, lockedUntil: undefined };
}

/**
 * Central permission check. Admins always pass; other roles use the configured
 * role-permission matrix. Used by navigation and should gate sensitive actions.
 */
export function hasPermission(
  user: { role?: string } | null | undefined,
  rolePermissions: Record<string, string[]>,
  permission: string
): boolean {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  const perms = rolePermissions[user.role || ''];
  return Array.isArray(perms) && perms.includes(permission);
}
