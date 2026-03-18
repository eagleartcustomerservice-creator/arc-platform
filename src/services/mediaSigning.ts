import { createHmac, timingSafeEqual } from 'crypto';

export type SignedMediaDisposition = 'inline' | 'attachment';

export interface SignedMediaPayload {
  file_id: string;
  object_key: string;
  disposition: SignedMediaDisposition;
  exp: number; // unix seconds
}

function safeCompare(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function decodePayload(encodedPayload: string): SignedMediaPayload | null {
  try {
    const raw = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<SignedMediaPayload>;

    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.file_id !== 'string' || parsed.file_id.trim().length === 0) return null;
    if (typeof parsed.object_key !== 'string' || parsed.object_key.trim().length === 0) return null;
    if (parsed.disposition !== 'inline' && parsed.disposition !== 'attachment') return null;
    if (typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) return null;

    return {
      file_id: parsed.file_id,
      object_key: parsed.object_key,
      disposition: parsed.disposition,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export class MediaSigningService {
  private readonly secret: string;

  constructor(secret: string) {
    const normalized = secret.trim();
    if (!normalized) {
      throw new Error('MEDIA_SIGNING_SECRET is required to sign media URLs');
    }
    this.secret = normalized;
  }

  static fromEnv(): MediaSigningService {
    const secret =
      (process.env.MEDIA_SIGNING_SECRET || '').trim() ||
      (process.env.JWT_SECRET || '').trim() ||
      'arc-core-dev-media-signing-secret-change-in-production';

    return new MediaSigningService(secret);
  }

  issueToken(params: {
    fileId: string;
    objectKey: string;
    disposition?: SignedMediaDisposition;
    expiresInSeconds?: number;
    nowMs?: number;
  }): { token: string; expiresAt: string; expiresInSeconds: number } {
    const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
    const expiresInSeconds = Math.max(60, Math.min(24 * 60 * 60, Math.floor(params.expiresInSeconds ?? 300)));

    const payload: SignedMediaPayload = {
      file_id: params.fileId,
      object_key: params.objectKey,
      disposition: params.disposition || 'inline',
      exp: nowSeconds + expiresInSeconds,
    };

    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = createHmac('sha256', this.secret).update(encodedPayload).digest('base64url');
    const token = `${encodedPayload}.${signature}`;

    return {
      token,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
      expiresInSeconds,
    };
  }

  verifyToken(token: string, nowMs: number = Date.now()): SignedMediaPayload | null {
    const segments = token.split('.');
    if (segments.length !== 2) return null;

    const [encodedPayload, providedSignature] = segments;
    if (!encodedPayload || !providedSignature) return null;

    const expectedSignature = createHmac('sha256', this.secret).update(encodedPayload).digest('base64url');
    if (!safeCompare(providedSignature, expectedSignature)) return null;

    const payload = decodePayload(encodedPayload);
    if (!payload) return null;

    const nowSeconds = Math.floor(nowMs / 1000);
    if (payload.exp < nowSeconds) return null;

    return payload;
  }
}

export default MediaSigningService;
