'use client';

import type { ReactNode } from 'react';
import { useAuthProvider, AuthContext } from '../hooks/useAuth';
import { configureApi } from '../lib/api-client';

/**
 * ARC AuthProvider — wraps a portal with authentication context.
 *
 * Place at the top of each portal's root layout (inside <body>).
 * Provides `useAuth()` to every descendant component.
 */

export interface AuthProviderProps {
  children: ReactNode;
  /** Override API base URL (defaults to NEXT_PUBLIC_API_URL) */
  apiBaseUrl?: string;
}

export function AuthProvider({ children, apiBaseUrl }: AuthProviderProps) {
  // Configure API base URL once on mount
  if (apiBaseUrl) {
    configureApi({ baseUrl: apiBaseUrl });
  }

  const auth = useAuthProvider();

  return (
    <AuthContext.Provider value={auth}>
      {children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;
