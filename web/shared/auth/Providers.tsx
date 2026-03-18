'use client';

import type { ReactNode } from 'react';
import { AuthProvider } from './AuthProvider';
import { ErrorBoundary } from '../components/ErrorBoundary';

/**
 * ARC Providers — Client-side wrapper for auth + error boundary.
 *
 * Used in each portal's root layout to bridge the server/client boundary.
 * Layouts export `metadata` (server) so they can't use hooks directly.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <AuthProvider
        apiBaseUrl={process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}
      >
        {children}
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default Providers;
