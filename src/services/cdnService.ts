/**
 * CDN Service — Edge Caching & Signed URL Generation
 *
 * Provides a provider-agnostic CDN abstraction for media delivery:
 *   - CloudFront (AWS)  — RSA-SHA1 signed URLs via key pairs
 *   - Cloudflare (R2)   — HMAC-SHA256 signed URLs via shared secrets
 *   - Local             — Passthrough to origin (dev/test)
 *
 * Required env vars (when CDN_PROVIDER is set):
 *   CDN_PROVIDER            — 'cloudfront' | 'cloudflare' | 'local' (default: 'local')
 *   CDN_DOMAIN              — CDN domain (e.g., 'cdn.arcplatform.io')
 *   CDN_PATH_PREFIX         — Optional path prefix (default: '/media')
 *
 * CloudFront-specific:
 *   CLOUDFRONT_KEY_PAIR_ID  — CloudFront key pair ID for signed URLs
 *   CLOUDFRONT_PRIVATE_KEY  — PEM-encoded RSA private key (or base64)
 *
 * Cloudflare-specific:
 *   CDN_SIGNING_SECRET      — HMAC secret for Cloudflare signed URLs
 *
 * Integration:
 *   - Works alongside MediaSigningService (origin auth) and ObjectStorageService (storage)
 *   - CDN URLs point to edge; edge pulls from origin on cache miss
 *   - Content-addressed keys ensure immutable cache entries for master/derivative media
 */

import { createHash, createHmac, createSign } from 'crypto';

// ─── Types ───────────────────────────────────────────────────────────────────

export type CdnProvider = 'cloudfront' | 'cloudflare' | 'local';

export interface CdnConfig {
  provider: CdnProvider;
  domain: string;
  pathPrefix: string;
  defaultTtlSeconds: number;
  immutableTtlSeconds: number;
  signedUrlTtlSeconds: number;
  // CloudFront
  cloudfrontKeyPairId?: string;
  cloudfrontPrivateKey?: string;
  // Cloudflare
  cloudflareSigningSecret?: string;
}

export interface CdnUrlOptions {
  objectKey: string;
  isImmutable?: boolean;
  disposition?: 'inline' | 'attachment';
  filename?: string;
  expiresInSeconds?: number;
}

export interface CdnUrlResult {
  url: string;
  cdnProvider: CdnProvider;
  cacheControl: string;
  expiresAt?: string;
  isSigned: boolean;
}

export interface CdnCachePolicy {
  cacheControl: string;
  vary: string;
  cdnCacheControl?: string;
  surrogateCacheControl?: string;
}

export type CdnMediaCategory =
  | 'immutable-master'
  | 'immutable-derivative'
  | 'mutable-derivative'
  | 'signed-access'
  | 'metadata-json'
  | 'uncacheable';

// ─── Cache Policies ──────────────────────────────────────────────────────────

const CACHE_POLICIES: Record<CdnMediaCategory, CdnCachePolicy> = {
  'immutable-master': {
    cacheControl: 'public, max-age=31536000, immutable',
    vary: 'Accept-Encoding',
    cdnCacheControl: 'public, max-age=31536000, immutable',
    surrogateCacheControl: 'max-age=31536000',
  },
  'immutable-derivative': {
    cacheControl: 'public, max-age=31536000, immutable',
    vary: 'Accept-Encoding',
    cdnCacheControl: 'public, max-age=31536000, immutable',
    surrogateCacheControl: 'max-age=31536000',
  },
  'mutable-derivative': {
    cacheControl: 'public, max-age=3600, stale-while-revalidate=86400',
    vary: 'Accept-Encoding',
    cdnCacheControl: 'public, max-age=86400',
    surrogateCacheControl: 'max-age=86400',
  },
  'signed-access': {
    cacheControl: 'private, no-cache, no-store, must-revalidate',
    vary: 'Accept-Encoding',
  },
  'metadata-json': {
    cacheControl: 'public, max-age=60, stale-while-revalidate=300',
    vary: 'Accept-Encoding, Accept',
    cdnCacheControl: 'public, max-age=300',
  },
  uncacheable: {
    cacheControl: 'private, no-cache, no-store, must-revalidate',
    vary: 'Accept-Encoding',
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalizeObjectKey(key: string): string {
  return key.replace(/\\/g, '/').replace(/^\/+/, '');
}

function isContentAddressedKey(key: string): boolean {
  // Pattern: namespace/sha256/XX/YY/hash.ext
  return /^[a-z]+\/sha256\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{64}\.[a-z]+$/i.test(key);
}

function decodePemOrBase64(raw: string): string {
  // If it already looks like a PEM, return it
  if (raw.includes('-----BEGIN')) {
    return raw;
  }
  // Try base64 decode
  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    if (decoded.includes('-----BEGIN')) return decoded;
  } catch {
    // not base64, fall through
  }
  return raw;
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class CdnService {
  readonly config: CdnConfig;

  constructor(config: CdnConfig) {
    this.config = config;
    this.validateConfig();
  }

  /**
   * Create a CdnService from environment variables.
   */
  static fromEnv(): CdnService {
    const providerRaw = (process.env.CDN_PROVIDER || 'local').trim().toLowerCase();
    const provider: CdnProvider =
      providerRaw === 'cloudfront' ? 'cloudfront' : providerRaw === 'cloudflare' ? 'cloudflare' : 'local';

    return new CdnService({
      provider,
      domain: (process.env.CDN_DOMAIN || '').trim(),
      pathPrefix: (process.env.CDN_PATH_PREFIX || '/media').trim(),
      defaultTtlSeconds: parseInt(process.env.CDN_DEFAULT_TTL || '3600', 10) || 3600,
      immutableTtlSeconds: parseInt(process.env.CDN_IMMUTABLE_TTL || '31536000', 10) || 31536000,
      signedUrlTtlSeconds: parseInt(process.env.CDN_SIGNED_URL_TTL || '3600', 10) || 3600,
      cloudfrontKeyPairId: process.env.CLOUDFRONT_KEY_PAIR_ID,
      cloudfrontPrivateKey: process.env.CLOUDFRONT_PRIVATE_KEY,
      cloudflareSigningSecret: process.env.CDN_SIGNING_SECRET,
    });
  }

  /**
   * Determine the cache category for a media file.
   */
  categorize(params: {
    objectKey?: string | null;
    isImmutable?: boolean;
    isDerivative?: boolean;
    isSigned?: boolean;
    mimeType?: string;
  }): CdnMediaCategory {
    if (params.isSigned) return 'signed-access';

    if (params.mimeType === 'application/json') return 'metadata-json';

    const key = params.objectKey || '';
    const contentAddressed = isContentAddressedKey(key);

    if (params.isImmutable || (contentAddressed && !params.isDerivative)) {
      return 'immutable-master';
    }

    if (params.isDerivative) {
      return contentAddressed ? 'immutable-derivative' : 'mutable-derivative';
    }

    if (contentAddressed) return 'immutable-master';

    return 'uncacheable';
  }

  /**
   * Get cache headers for a given media category.
   */
  getCachePolicy(category: CdnMediaCategory): CdnCachePolicy {
    return CACHE_POLICIES[category];
  }

  /**
   * Build a CDN URL for an object key. Returns signed URL when the CDN
   * provider supports signing, otherwise returns an unsigned edge URL.
   */
  buildUrl(options: CdnUrlOptions): CdnUrlResult {
    const key = normalizeObjectKey(options.objectKey);
    const isImmutable = options.isImmutable ?? isContentAddressedKey(key);
    const expiresIn = options.expiresInSeconds ?? this.config.signedUrlTtlSeconds;

    const category: CdnMediaCategory = isImmutable ? 'immutable-master' : 'uncacheable';
    const policy = this.getCachePolicy(category);

    // Local provider — return origin-relative path
    if (this.config.provider === 'local') {
      const path = `${this.config.pathPrefix}/${key}`;
      return {
        url: path,
        cdnProvider: 'local',
        cacheControl: policy.cacheControl,
        isSigned: false,
      };
    }

    const scheme = 'https';
    const basePath = `${this.config.pathPrefix}/${key}`;

    // Build query params
    const queryParts: string[] = [];
    if (options.disposition === 'attachment' && options.filename) {
      queryParts.push(
        `response-content-disposition=${encodeURIComponent(`attachment; filename="${options.filename}"`)}`,
      );
    }

    // CloudFront signed URLs
    if (this.config.provider === 'cloudfront' && this.config.cloudfrontKeyPairId && this.config.cloudfrontPrivateKey) {
      return this.buildCloudFrontSignedUrl(basePath, scheme, expiresIn, queryParts, policy);
    }

    // Cloudflare signed URLs
    if (this.config.provider === 'cloudflare' && this.config.cloudflareSigningSecret) {
      return this.buildCloudflareSignedUrl(basePath, scheme, expiresIn, queryParts, policy);
    }

    // Unsigned edge URL
    const queryString = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    return {
      url: `${scheme}://${this.config.domain}${basePath}${queryString}`,
      cdnProvider: this.config.provider,
      cacheControl: policy.cacheControl,
      isSigned: false,
    };
  }

  /**
   * Build a CloudFront signed URL using RSA-SHA1 canned policy.
   */
  private buildCloudFrontSignedUrl(
    basePath: string,
    scheme: string,
    expiresInSeconds: number,
    queryParts: string[],
    policy: CdnCachePolicy,
  ): CdnUrlResult {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const queryString = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const resourceUrl = `${scheme}://${this.config.domain}${basePath}${queryString}`;

    // CloudFront canned policy
    const cannedPolicy = JSON.stringify({
      Statement: [
        {
          Resource: resourceUrl,
          Condition: {
            DateLessThan: {
              'AWS:EpochTime': expiresAt,
            },
          },
        },
      ],
    });

    const privateKey = decodePemOrBase64(this.config.cloudfrontPrivateKey!);
    const signer = createSign('RSA-SHA1');
    signer.update(cannedPolicy);
    const signature = signer.sign(privateKey, 'base64').replace(/\+/g, '-').replace(/=/g, '_').replace(/\//g, '~');

    const signedParams = [
      ...queryParts,
      `Expires=${expiresAt}`,
      `Signature=${signature}`,
      `Key-Pair-Id=${this.config.cloudfrontKeyPairId}`,
    ];

    return {
      url: `${scheme}://${this.config.domain}${basePath}?${signedParams.join('&')}`,
      cdnProvider: 'cloudfront',
      cacheControl: policy.cacheControl,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
      isSigned: true,
    };
  }

  /**
   * Build a Cloudflare-compatible signed URL using HMAC-SHA256.
   */
  private buildCloudflareSignedUrl(
    basePath: string,
    scheme: string,
    expiresInSeconds: number,
    queryParts: string[],
    policy: CdnCachePolicy,
  ): CdnUrlResult {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

    // Sign: path + expiration
    const signingPayload = `${basePath}:${expiresAt}`;
    const mac = createHmac('sha256', this.config.cloudflareSigningSecret!).update(signingPayload).digest('hex');

    const signedParams = [...queryParts, `exp=${expiresAt}`, `sig=${mac}`];

    return {
      url: `${scheme}://${this.config.domain}${basePath}?${signedParams.join('&')}`,
      cdnProvider: 'cloudflare',
      cacheControl: policy.cacheControl,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
      isSigned: true,
    };
  }

  /**
   * Verify a Cloudflare signed URL token.
   */
  verifyCloudflareSignature(path: string, exp: number, sig: string, nowMs: number = Date.now()): boolean {
    if (!this.config.cloudflareSigningSecret) return false;
    const nowSeconds = Math.floor(nowMs / 1000);
    if (exp < nowSeconds) return false;

    const expectedPayload = `${path}:${exp}`;
    const expectedMac = createHmac('sha256', this.config.cloudflareSigningSecret).update(expectedPayload).digest('hex');

    // Constant-time comparison
    if (sig.length !== expectedMac.length) return false;
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedMac, 'utf8');
    let diff = 0;
    for (let i = 0; i < sigBuf.length; i++) {
      diff |= sigBuf[i]! ^ expectedBuf[i]!;
    }
    return diff === 0;
  }

  /**
   * Generate cache invalidation paths for a given object key.
   * Returns paths suitable for CloudFront CreateInvalidation or Cloudflare purge API.
   */
  invalidationPaths(objectKey: string): string[] {
    const key = normalizeObjectKey(objectKey);
    return [`${this.config.pathPrefix}/${key}`, `${this.config.pathPrefix}/${key}?*`];
  }

  /**
   * Check if the CDN provider is configured (not local/passthrough).
   */
  isEnabled(): boolean {
    return this.config.provider !== 'local' && this.config.domain.length > 0;
  }

  /**
   * Get the CDN domain or empty string for local.
   */
  getDomain(): string {
    return this.config.domain;
  }

  private validateConfig(): void {
    if (this.config.provider === 'cloudfront') {
      if (!this.config.domain) {
        throw new Error('CDN_DOMAIN is required when CDN_PROVIDER=cloudfront');
      }
    }

    if (this.config.provider === 'cloudflare') {
      if (!this.config.domain) {
        throw new Error('CDN_DOMAIN is required when CDN_PROVIDER=cloudflare');
      }
    }

    // Normalize path prefix
    if (this.config.pathPrefix && !this.config.pathPrefix.startsWith('/')) {
      this.config.pathPrefix = '/' + this.config.pathPrefix;
    }
    // Remove trailing slash
    this.config.pathPrefix = this.config.pathPrefix.replace(/\/+$/, '');
  }
}

// ─── Cache Header Utility ────────────────────────────────────────────────────

/**
 * Apply CDN-aware cache headers to a Fastify reply.
 */
export function applyCdnCacheHeaders(
  reply: { header: (name: string, value: string) => void },
  category: CdnMediaCategory,
  etag?: string,
): void {
  const policy = CACHE_POLICIES[category];

  reply.header('Cache-Control', policy.cacheControl);
  reply.header('Vary', policy.vary);

  if (policy.cdnCacheControl) {
    reply.header('CDN-Cache-Control', policy.cdnCacheControl);
  }

  if (policy.surrogateCacheControl) {
    reply.header('Surrogate-Control', policy.surrogateCacheControl);
  }

  if (etag) {
    reply.header('ETag', `"${etag.replace(/"/g, '')}"`);
  }

  // Security headers for media responses
  reply.header('X-Content-Type-Options', 'nosniff');
}

/**
 * Compute an ETag for content-addressed media.
 * Uses the SHA-256 hash when available, otherwise computes from content length + timestamp.
 */
export function computeMediaEtag(params: {
  sha256?: string | null;
  objectKey?: string | null;
  sizeBytes?: number;
}): string {
  if (params.sha256) {
    return params.sha256.slice(0, 16);
  }
  if (params.objectKey) {
    return createHash('md5').update(params.objectKey).digest('hex').slice(0, 16);
  }
  return createHash('md5')
    .update(`${params.sizeBytes || 0}:${Date.now()}`)
    .digest('hex')
    .slice(0, 16);
}

export default CdnService;
