/**
 * Next.js Middleware — Artist Portal Route Protection
 *
 * Server-side session gate for the creator console.
 * Checks for arc_sid cookie before allowing access to protected pages.
 * Redirects unauthenticated users to /login.
 *
 * This runs on the Edge runtime before any page renders,
 * preventing sensitive UI from flashing before redirect.
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Paths that don't require authentication */
const PUBLIC_PATHS = new Set(['/login']);

/** Path prefixes that are always public (assets, API routes, etc.) */
const PUBLIC_PREFIXES = ['/_next', '/favicon', '/public', '/api'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip public prefixes (static assets, Next.js internals)
  if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const hasSid = request.cookies.has('arc_sid');

  // Public paths — always allow through.
  // Note: We do NOT redirect /login → / when arc_sid exists, because
  // the cookie is httpOnly and can't be cleared client-side. During logout
  // the server-side clear is fire-and-forget, so the cookie may still be
  // present when the browser requests /login. The React session check
  // (GET /auth/creator/me) is the authoritative source for auth state.
  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  // All other paths require session cookie
  if (!hasSid) {
    const loginUrl = new URL('/login', request.url);
    // Preserve the intended destination for post-login redirect
    if (pathname !== '/') {
      loginUrl.searchParams.set('redirect', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
