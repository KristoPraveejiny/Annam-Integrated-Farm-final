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

type TokenPayload = { role?: string; exp?: number };

/**
 * Decodes the stored JWT's payload.
 *
 * Not a security check — the server verifies the signature. This is only so the
 * client can route by role and stop showing a session that the server would
 * already reject.
 */
function readTokenPayload(): TokenPayload | null {
  try {
    const raw = localStorage.getItem('token');
    if (!raw) return null;
    const token = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
    const payload = token.split('.')[1];
    if (!payload) return null;
    // JWT uses base64url; atob needs plain base64.
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function forgetSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  try {
    sessionStorage.removeItem(SESSION_ACTIVE_KEY);
  } catch {
    // Storage can be unavailable (private mode); nothing to clean up then.
  }
}

/**
 * Marks the browsing session as live. sessionStorage dies with the tab, so this
 * is what makes closing the browser (or shutting the machine down) end the
 * session even though the token itself lives in localStorage.
 */
export const SESSION_ACTIVE_KEY = 'sessionActive';

export function markSessionActive() {
  try {
    sessionStorage.setItem(SESSION_ACTIVE_KEY, '1');
  } catch {
    // If sessionStorage is unavailable the token expiry check still applies.
  }
}

function hasActiveSession(): boolean {
  try {
    return sessionStorage.getItem(SESSION_ACTIVE_KEY) !== null;
  } catch {
    // Can't tell — don't log the user out over it.
    return true;
  }
}

/**
 * The token is the credential — the cached `user` object is only for display.
 * Requiring both would treat a validly signed-in person as signed out whenever
 * the `user` entry is missing or unparseable, which (with the dashboard auth
 * guard) would bounce them to the login page mid-session.
 *
 * A token past its `exp`, or one left over from a browser session that has since
 * been closed, is not a session: it is cleared here so the UI stops offering a
 * dashboard the server would refuse.
 */
export function isLoggedIn(): boolean {
  const payload = readTokenPayload();
  if (!payload) {
    if (localStorage.getItem('token')) forgetSession();
    return false;
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    forgetSession();
    return false;
  }
  if (!hasActiveSession()) {
    forgetSession();
    return false;
  }
  return true;
}

/** The role carried by the stored JWT, if any. */
export function getRoleFromToken(): string | undefined {
  return readTokenPayload()?.role;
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
