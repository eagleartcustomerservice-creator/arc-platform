/**
 * MFA Gating Middleware
 *
 * Requires multi-factor authentication verification for sensitive routes.
 * Works with creator portal cookie-based sessions.
 *
 * Usage:
 *   fastify.post('/payouts/request', {
 *     preHandler: [requireMfaVerified()]
 *   }, handler);
 *
 * The middleware checks `request.creatorSession.mfa_verified` which is set
 * when the user completes MFA during login (via POST /auth/creator/mfa-verify).
 *
 * Sensitive routes that should use this gate:
 *   - POST /payouts/request (payout requests)
 *   - POST /payouts/stripe/connect/* (Stripe Connect onboarding)
 *   - POST /payouts/crypto/wallet (wallet management)
 *   - Financial export endpoints
 */

import type { FastifyRequest, FastifyReply } from 'fastify';

/**
 * Require that the current session has MFA verified.
 * Returns 403 MFA_REQUIRED if not verified.
 *
 * Only applies to cookie-based sessions (creatorSession).
 * JWT-based auth (Bearer token) is not gated by this middleware
 * since JWT tokens carry capabilities directly.
 */
export function requireMfaVerified() {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const creatorSession = (req as any).creatorSession;

    // If no creator session (e.g., using JWT auth), skip MFA gate
    // JWT-based auth is already validated by capabilities
    if (!creatorSession) {
      return;
    }

    // Check MFA verification status on the session
    if (!creatorSession.mfaVerified) {
      return reply.code(403).send({
        ok: false,
        error: 'MFA_REQUIRED',
        reason: 'Multi-factor authentication required for this action. Please verify your identity.',
      });
    }
  };
}

/**
 * Check if MFA is verified on the current session (non-blocking).
 * Returns true if verified or if not using cookie-based sessions.
 */
export function isMfaVerified(req: FastifyRequest): boolean {
  const creatorSession = (req as any).creatorSession;
  if (!creatorSession) return true; // JWT-based auth, no session to check
  return creatorSession.mfaVerified === true;
}
