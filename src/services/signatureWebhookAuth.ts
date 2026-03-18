import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SignatureProvider } from '../types/licensingDealRoom.js';

export type SignatureWebhookProvider = SignatureProvider | 'OTHER';

export interface SignatureVerificationResult {
  ok: boolean;
  statusCode?: number;
  code?: string;
  reason?: string;
}

export interface SignatureProviderAdapter {
  provider: SignatureWebhookProvider;
  resolveSecret(): string | null;
  verify(input: {
    rawBody: Buffer;
    timestamp: string;
    signature: string;
    nowMs?: number;
  }): SignatureVerificationResult;
}

class HmacV1Adapter implements SignatureProviderAdapter {
  public provider: SignatureWebhookProvider;
  private readonly envNames: string[];

  constructor(provider: SignatureWebhookProvider, envNames: string[]) {
    this.provider = provider;
    this.envNames = envNames;
  }

  resolveSecret(): string | null {
    for (const envName of this.envNames) {
      const value = process.env[envName];
      if (typeof value === 'string' && value.trim().length > 0) return value;
    }
    const fallback = process.env.ARC_SIGNATURES_WEBHOOK_SECRET;
    if (typeof fallback === 'string' && fallback.trim().length > 0) return fallback;
    return null;
  }

  verify(input: {
    rawBody: Buffer;
    timestamp: string;
    signature: string;
    nowMs?: number;
  }): SignatureVerificationResult {
    const secret = this.resolveSecret();
    if (!secret) {
      return {
        ok: false,
        statusCode: 503,
        code: 'WEBHOOK_PROVIDER_NOT_CONFIGURED',
        reason: `No webhook secret configured for provider ${this.provider}`,
      };
    }

    const ts = Number.parseInt(input.timestamp, 10);
    if (!Number.isFinite(ts)) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_SIGNATURE',
        reason: 'Invalid webhook timestamp',
      };
    }

    const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
    const ageSec = nowSec - ts;
    if (ageSec > 300 || ageSec < -60) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_SIGNATURE',
        reason: 'Stale webhook timestamp',
      };
    }

    const expected = createHmac('sha256', secret)
      .update(`${input.timestamp}.${input.rawBody.toString('utf8')}`)
      .digest('hex');
    const received = normalizeSignature(input.signature);

    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_SIGNATURE',
        reason: 'Invalid webhook signature',
      };
    }

    return { ok: true };
  }
}

const ADAPTERS: Record<SignatureWebhookProvider, SignatureProviderAdapter> = {
  DOCUSIGN: new HmacV1Adapter('DOCUSIGN', [
    'ARC_SIGNATURES_DOCUSIGN_WEBHOOK_SECRET',
    'DOCUSIGN_WEBHOOK_SECRET',
  ]),
  ADOBESIGN: new HmacV1Adapter('ADOBESIGN', [
    'ARC_SIGNATURES_ADOBESIGN_WEBHOOK_SECRET',
    'ADOBESIGN_WEBHOOK_SECRET',
  ]),
  HELLOSIGN: new HmacV1Adapter('HELLOSIGN', [
    'ARC_SIGNATURES_HELLOSIGN_WEBHOOK_SECRET',
    'HELLOSIGN_WEBHOOK_SECRET',
  ]),
  OTHER: new HmacV1Adapter('OTHER', ['ARC_SIGNATURES_OTHER_WEBHOOK_SECRET']),
};

function normalizeSignature(signature: string): string {
  const trimmed = signature.trim();
  const v1 = trimmed.match(/v1=([0-9a-f]+)/i);
  return (v1?.[1] ?? trimmed).toLowerCase();
}

export function strictHeadersEnabled(): boolean {
  return process.env.ARC_SIGNATURES_WEBHOOK_STRICT_HEADERS !== '0';
}

export function getHeaderValue(headers: Record<string, unknown>, key: string): string | undefined {
  const value = headers[key];
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : undefined;
  return typeof value === 'string' ? value : undefined;
}

export function parseProvider(value: string | undefined): SignatureWebhookProvider | null {
  if (!value) return null;
  const normalized = value.toUpperCase();
  if (normalized === 'DOCUSIGN') return 'DOCUSIGN';
  if (normalized === 'ADOBESIGN') return 'ADOBESIGN';
  if (normalized === 'HELLOSIGN') return 'HELLOSIGN';
  if (normalized === 'OTHER') return 'OTHER';
  return null;
}

export function getProviderAdapter(provider: SignatureWebhookProvider): SignatureProviderAdapter {
  return ADAPTERS[provider] ?? ADAPTERS.OTHER;
}
