'use client';

import { useEffect, type ReactNode } from 'react';
import useAuth from '../hooks/useAuth';

/**
 * ARC RouteGuard — Role-based route protection
 *
 * Wraps protected pages. If the user is not authenticated,
 * redirects to /login. If they lack the required capability,
 * shows a styled 403 page.
 */

export interface RouteGuardProps {
  children: ReactNode;
  /** Required capability (from ROUTE_MAP caps). If omitted, just checks auth. */
  requiredCap?: string;
  /** Required identity types (e.g., ['admin', 'platform_operator']) */
  requiredRoles?: string[];
  /** Custom login path */
  loginPath?: string;
}

export function RouteGuard({
  children,
  requiredCap,
  requiredRoles,
  loginPath = '/login',
}: RouteGuardProps) {
  const { actor, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      window.location.href = loginPath;
    }
  }, [isLoading, isAuthenticated, loginPath]);

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-arc-black flex items-center justify-center">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path fill="var(--arc-gold-1)" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }

  // Not authenticated — redirect will happen via useEffect
  if (!isAuthenticated) {
    return null;
  }

  // Role check
  if (requiredRoles && actor && !requiredRoles.includes(actor.identity_type)) {
    return <AccessDenied reason="Your account role does not have access to this area." />;
  }

  // Capability check
  if (requiredCap && actor && !actor.caps?.includes(requiredCap)) {
    return <AccessDenied reason={`Missing required permission: ${requiredCap}`} />;
  }

  return <>{children}</>;
}

function AccessDenied({ reason }: { reason: string }) {
  return (
    <div className="min-h-screen bg-arc-black flex flex-col items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="w-16 h-16 rounded-full bg-arc-danger-dim border border-arc-danger/30 flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8 text-arc-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display mb-2">Access Denied</h1>
        <p className="text-sm text-arc-text-2 mb-6">{reason}</p>
        <a
          href="/"
          className="inline-flex items-center px-5 py-2 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors"
        >
          Return Home
        </a>
      </div>
    </div>
  );
}

export default RouteGuard;
