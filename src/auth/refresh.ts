import { randomBytes, randomUUID, createHash } from 'crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function mintRefreshToken(params: { person_id: string; session_id: string; now?: Date; ttlDays?: number }) {
  const now = params.now ?? new Date();
  const ttlDays = params.ttlDays ?? 30;
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const token = randomBytes(32).toString('base64url');
  const jti = randomUUID();
  const token_hash = hashToken(token);

  return {
    token,
    jti,
    token_hash,
    issued_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    session_id: params.session_id,
    person_id: params.person_id,
  };
}
