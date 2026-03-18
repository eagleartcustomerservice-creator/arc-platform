import { describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('env validation', () => {
  let originalApiUrl: string | undefined;

  beforeEach(() => {
    originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
  });

  afterEach(() => {
    // Restore original value (or delete if it was undefined)
    if (originalApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
    }
  });

  it('validateEnv() succeeds with a valid https URL', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.arc.art';
    const { validateEnv } = await import('@arc/shared/lib/env');
    expect(() => validateEnv()).not.toThrow();
  });

  it('validateEnv() succeeds with a valid http URL', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000';
    const { validateEnv } = await import('@arc/shared/lib/env');
    expect(() => validateEnv()).not.toThrow();
  });

  it('validateEnv() throws when NEXT_PUBLIC_API_URL is missing', async () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    const { validateEnv } = await import('@arc/shared/lib/env');
    expect(() => validateEnv()).toThrow('NEXT_PUBLIC_API_URL is required');
  });

  it('validateEnv() throws when NEXT_PUBLIC_API_URL is empty string', async () => {
    process.env.NEXT_PUBLIC_API_URL = '';
    const { validateEnv } = await import('@arc/shared/lib/env');
    expect(() => validateEnv()).toThrow('NEXT_PUBLIC_API_URL is required');
  });

  it('validateEnv() throws for non-URL value', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'not-a-url';
    const { validateEnv } = await import('@arc/shared/lib/env');
    expect(() => validateEnv()).toThrow('must start with http:// or https://');
  });

  it('API_URL export reflects the environment value', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.arc.art';
    // Re-import to pick up the new env value
    const mod = await import('@arc/shared/lib/env');
    // API_URL is set at module-evaluation time from process.env, so call
    // validateEnv to confirm it is valid first
    expect(() => mod.validateEnv()).not.toThrow();
    // The const is assigned at import-time; since env is set before import it should match
    expect(mod.API_URL).toBe('https://api.arc.art');
  });
});
