/**
 * Build-time environment validation for ARC frontend portals.
 *
 * Validates that required NEXT_PUBLIC_* variables are present and
 * well-formed so missing config is caught at build time rather than
 * producing silent runtime failures.
 */

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function validateEnv(): void {
  const url = process.env.NEXT_PUBLIC_API_URL;

  if (!url || url.trim() === '') {
    throw new Error(
      'Environment validation failed: NEXT_PUBLIC_API_URL is required but was not provided.',
    );
  }

  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    throw new Error(
      `Environment validation failed: NEXT_PUBLIC_API_URL must start with http:// or https:// (received "${url}").`,
    );
  }
}

// ---------------------------------------------------------------------------
// Typed exports
// ---------------------------------------------------------------------------

export const API_URL = process.env.NEXT_PUBLIC_API_URL!;

// ---------------------------------------------------------------------------
// Auto-validate on module load (skip in test environment)
// ---------------------------------------------------------------------------

if (process.env.NODE_ENV !== 'test') {
  validateEnv();
}
