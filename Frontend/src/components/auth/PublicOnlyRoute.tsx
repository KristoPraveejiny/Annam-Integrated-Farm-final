import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { dashboardPathForRole, getCurrentRole, isLoggedIn } from '../../utils/auth';

/**
 * Wraps the sign-in flow pages (login, register, password reset, OTP).
 *
 * Once signed in these pages are meaningless, and reaching them is almost always
 * the browser Back button walking out of the dashboard. Redirecting to the user's
 * own dashboard keeps Back inside the app instead of dropping them on a login
 * form they have already completed.
 *
 * `replace` matters: it swaps the auth entry out of the history stack rather than
 * pushing a new one, so Back does not bounce between the two.
 *
 * Public pages (landing, marketplace, about) are deliberately NOT guarded — a
 * signed-in user is meant to browse them, and PublicHeader gives them a
 * "Back to dashboard" button there.
 */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  if (isLoggedIn()) {
    return <Navigate to={dashboardPathForRole(getCurrentRole())} replace />;
  }
  return <>{children}</>;
}
