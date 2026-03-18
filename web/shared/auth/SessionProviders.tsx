'use client';

import type { ReactNode } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SessionAuthContext, useSessionAuthProvider } from '../hooks/useSessionAuth';

/**
 * ARC Session Providers — Client-side wrapper for cookie-based session auth.
 *
 * Used by the artist portal (creator console) to replace JWT-based Providers.
 * Server-managed sessions with httpOnly cookies — no localStorage.
 */
export function SessionProviders({ children }: { children: ReactNode }) {
  const sessionAuth = useSessionAuthProvider();

  return (
    <ErrorBoundary>
      <SessionAuthContext.Provider value={sessionAuth}>
        {children}
      </SessionAuthContext.Provider>
    </ErrorBoundary>
  );
}

export default SessionProviders;
