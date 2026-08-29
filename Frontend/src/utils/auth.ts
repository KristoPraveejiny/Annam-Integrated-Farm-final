// Small helpers for reading the signed-in user out of localStorage, so pages
// that are shared between guests and logged-in users behave consistently.

export type StoredUser = {
  id?: string;
  full_name?: string;
  email?: string;
  role?: string;
};

export function getStoredUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The token is the credential — the cached `user` object is only for display.
 * Requiring both would treat a validly signed-in person as signed out whenever
 * the `user` entry is missing or unparseable, which (with the dashboard auth
 * guard) would bounce them to the login page mid-session.
 */
export function isLoggedIn(): boolean {
  return Boolean(localStorage.getItem('token'));
}

/**
 * Reads the role out of the stored JWT payload.
 *
 * Not a security check — the server verifies the signature. This is only so
 * routing still picks the right dashboard when the cached `user` object is
 * missing, since the token always carries the role.
 */
export function getRoleFromToken(): string | undefined {
  try {
    const raw = localStorage.getItem('token');
    if (!raw) return undefined;
    const token = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
    const payload = token.split('.')[1];
    if (!payload) return undefined;
    // JWT uses base64url; atob needs plain base64.
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json)?.role;
  } catch {
    return undefined;
  }
}

/** The signed-in user's role, preferring the cached object and falling back to the token. */
export function getCurrentRole(): string | undefined {
  return getStoredUser()?.role || getRoleFromToken();
}

/**
 * Dashboard landing route for a role. Mirrors the redirect the login page uses,
 * so "Back to dashboard" always lands where signing in would have.
 */
export function dashboardPathForRole(role?: string): string {
  if (!role) return '/dashboard/farmer-worker';
  if (role === 'worker') return '/dashboard/farmer-worker';
  return `/dashboard/${role.replace('_', '-')}`;
}
