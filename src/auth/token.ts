import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { normalizeCaps } from './caps.js';
import { CAPABILITIES } from './capabilities.js';

export interface Actor {
  actor_person_id: string;
  roles: string[];
  caps: string[];
  jti?: string;
  iat?: number;
  session_id?: string;
  ip_ref?: string;
  device_ref?: string;
  tier?: string;
  email?: string;
  exp?: number;
}

type JwtRecord = Record<string, unknown> & {
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  nbf?: unknown;
  jti?: unknown;
  type?: unknown;
};

interface AccessTokenPayload extends JwtRecord {
  sub: string;
  roles?: string[];
  caps: string[];
  sid?: string;
  tier?: string;
  email?: string;
}

const DEV_SECRET = 'arc-core-dev-secret-change-in-production';
const JWT_SECRET = process.env.JWT_SECRET || DEV_SECRET;

// Warn loudly if using the dev secret in production
if (process.env.NODE_ENV === 'production' && JWT_SECRET === DEV_SECRET) {
  console.error(
    '[CRITICAL] JWT_SECRET is not set — using insecure dev fallback. Set JWT_SECRET in production environment.',
  );
  process.exit(1);
}
if (JWT_SECRET.length < 32 && process.env.NODE_ENV === 'production') {
  console.error('[CRITICAL] JWT_SECRET must be at least 32 characters in production.');
  process.exit(1);
}

const JWT_ALGORITHM = 'HS256' as const;
const ALLOWED_CAPS = new Set<string>(Object.values(CAPABILITIES));

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function parseExpiresInSeconds(expiresIn: string | number): number {
  if (typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0) {
    return Math.floor(expiresIn);
  }

  if (typeof expiresIn === 'string') {
    const trimmed = expiresIn.trim().toLowerCase();
    if (/^\d+$/.test(trimmed)) {
      return Number(trimmed);
    }

    const match = trimmed.match(/^(\d+)([smhd])$/);
    if (match) {
      const value = Number(match[1]);
      const unit = match[2];
      if (unit === 's') return value;
      if (unit === 'm') return value * 60;
      if (unit === 'h') return value * 60 * 60;
      if (unit === 'd') return value * 60 * 60 * 24;
    }
  }

  throw new Error(`INVALID_EXPIRES_IN: ${String(expiresIn)}`);
}

function safeSigEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function signHs256(payload: JwtRecord, expiresIn: string | number): string {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + parseExpiresInSeconds(expiresIn);

  const header = { alg: JWT_ALGORITHM, typ: 'JWT' };
  const body: JwtRecord = { ...payload, iat: now, exp };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(body));
  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', JWT_SECRET).update(unsigned).digest('base64url');

  return `${unsigned}.${signature}`;
}

function verifyHs256(token: string): JwtRecord | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, signature] = parts;
  if (!encodedHeader || !encodedPayload || !signature) return null;

  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac('sha256', JWT_SECRET).update(unsigned).digest('base64url');
  if (!safeSigEqual(signature, expectedSig)) return null;

  try {
    const header = JSON.parse(base64UrlDecode(encodedHeader)) as Record<string, unknown>;
    if (header.alg !== JWT_ALGORITHM) return null;

    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as JwtRecord;
    const now = Math.floor(Date.now() / 1000);

    if (typeof payload.exp === 'number' && now >= payload.exp) return null;
    if (typeof payload.nbf === 'number' && now < payload.nbf) return null;

    return payload;
  } catch {
    return null;
  }
}

export function verifyAccessToken(token: string): Actor | null {
  const decoded = verifyHs256(token) as AccessTokenPayload | null;
  if (!decoded || typeof decoded.sub !== 'string' || decoded.sub.length === 0) {
    return null;
  }

  let roles: string[] = [];
  if (decoded.roles !== undefined) {
    if (!Array.isArray(decoded.roles)) {
      return null;
    }
    if (decoded.roles.some((role) => typeof role !== 'string' || role.trim().length === 0)) {
      return null;
    }
    roles = decoded.roles.map((role) => role.trim());
  }

  if (!Array.isArray(decoded.caps)) {
    return null;
  }

  if (decoded.caps.length === 0) {
    return null;
  }

  if (decoded.caps.some((cap) => typeof cap !== 'string' || cap.trim().length === 0)) {
    return null;
  }

  const caps = normalizeCaps(decoded.caps);
  if (caps.length === 0) {
    return null;
  }
  if (caps.some((cap) => !ALLOWED_CAPS.has(cap))) {
    return null;
  }

  if (typeof decoded.exp !== 'number') {
    return null;
  }

  return {
    actor_person_id: decoded.sub,
    roles,
    caps,
    jti: typeof decoded.jti === 'string' ? decoded.jti : undefined,
    iat: typeof decoded.iat === 'number' ? decoded.iat : undefined,
    session_id: typeof decoded.sid === 'string' ? decoded.sid : undefined,
    tier: typeof decoded.tier === 'string' ? decoded.tier : undefined,
    email: typeof decoded.email === 'string' ? decoded.email : undefined,
    exp: decoded.exp,
    ip_ref: undefined,
    device_ref: undefined,
  };
}

export function generateToken(
  personId: string,
  caps: string[],
  roles?: string[],
  tier?: string,
  email?: string,
  expiresIn: string = '24h',
  sessionId?: string,
): string {
  const normalizedCaps = normalizeCaps(caps);
  if (normalizedCaps.length === 0) {
    throw new Error('CAPS_REQUIRED');
  }

  let normalizedRoles: string[] | undefined;
  if (roles) {
    normalizedRoles = roles.map((role) => role.trim()).filter((role) => role.length > 0);
  }

  const payload: AccessTokenPayload = {
    sub: personId,
    jti: randomUUID(),
    caps: normalizedCaps,
    sid: sessionId,
    tier,
    email,
  };

  if (normalizedRoles) {
    payload.roles = normalizedRoles;
  }

  return signHs256(payload, expiresIn);
}

export function generateRefreshToken(personId: string): string {
  return signHs256({ sub: personId, type: 'refresh' }, '30d');
}

export function verifyRefreshToken(token: string): string | null {
  const decoded = verifyHs256(token);
  if (!decoded) {
    return null;
  }

  if (decoded.type !== 'refresh') {
    return null;
  }

  if (typeof decoded.sub !== 'string') {
    return null;
  }

  return decoded.sub;
}
