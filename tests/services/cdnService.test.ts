import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  CdnService,
  applyCdnCacheHeaders,
  computeMediaEtag,
} from '../../dist-app/services/cdnService.js';
import type {
  CdnMediaCategory,
  CdnConfig,
  CdnUrlOptions,
  CdnCachePolicy,
} from '../../dist-app/services/cdnService.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const CONTENT_ADDRESSED_KEY = 'media/sha256/ab/cd/abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789.jpg';
const LEGACY_KEY = 'legacy:some-uuid-here';
const SHA256_HASH = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function localConfig(overrides: Partial<CdnConfig> = {}): CdnConfig {
  return {
    provider: 'local',
    domain: '',
    pathPrefix: '/media',
    defaultTtlSeconds: 3600,
    immutableTtlSeconds: 31536000,
    signedUrlTtlSeconds: 3600,
    ...overrides,
  };
}

function cloudfrontConfig(overrides: Partial<CdnConfig> = {}): CdnConfig {
  return {
    provider: 'cloudfront',
    domain: 'cdn.example.com',
    pathPrefix: '/media',
    defaultTtlSeconds: 3600,
    immutableTtlSeconds: 31536000,
    signedUrlTtlSeconds: 3600,
    cloudfrontKeyPairId: 'KTEST123',
    cloudfrontPrivateKey: undefined, // signing not tested without real key
    ...overrides,
  };
}

function cloudflareConfig(overrides: Partial<CdnConfig> = {}): CdnConfig {
  return {
    provider: 'cloudflare',
    domain: 'cdn.example.com',
    pathPrefix: '/media',
    defaultTtlSeconds: 3600,
    immutableTtlSeconds: 31536000,
    signedUrlTtlSeconds: 3600,
    cloudflareSigningSecret: 'test-cloudflare-secret-key-for-hmac',
    ...overrides,
  };
}

function mockReply(): { header: Function; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  return {
    header(name: string, value: string) {
      headers[name] = value;
    },
    headers,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CdnService', () => {
  // ── Constructor & Validation ─────────────────────────────────────────────

  describe('constructor', () => {
    it('should create with local provider defaults', () => {
      const cdn = new CdnService(localConfig());
      assert.equal(cdn.config.provider, 'local');
      assert.equal(cdn.config.pathPrefix, '/media');
      assert.equal(cdn.isEnabled(), false);
    });

    it('should create with cloudfront provider', () => {
      const cdn = new CdnService(cloudfrontConfig());
      assert.equal(cdn.config.provider, 'cloudfront');
      assert.equal(cdn.isEnabled(), true);
    });

    it('should create with cloudflare provider', () => {
      const cdn = new CdnService(cloudflareConfig());
      assert.equal(cdn.config.provider, 'cloudflare');
      assert.equal(cdn.isEnabled(), true);
    });

    it('should throw when cloudfront provider has no domain', () => {
      assert.throws(
        () => new CdnService(cloudfrontConfig({ domain: '' })),
        /CDN_DOMAIN is required/
      );
    });

    it('should throw when cloudflare provider has no domain', () => {
      assert.throws(
        () => new CdnService(cloudflareConfig({ domain: '' })),
        /CDN_DOMAIN is required/
      );
    });

    it('should normalize path prefix without leading slash', () => {
      const cdn = new CdnService(localConfig({ pathPrefix: 'assets' }));
      assert.equal(cdn.config.pathPrefix, '/assets');
    });

    it('should remove trailing slash from path prefix', () => {
      const cdn = new CdnService(localConfig({ pathPrefix: '/media/' }));
      assert.equal(cdn.config.pathPrefix, '/media');
    });
  });

  // ── fromEnv ──────────────────────────────────────────────────────────────

  describe('fromEnv', () => {
    const originalEnv: Record<string, string | undefined> = {};
    const envKeys = [
      'CDN_PROVIDER', 'CDN_DOMAIN', 'CDN_PATH_PREFIX',
      'CDN_DEFAULT_TTL', 'CDN_IMMUTABLE_TTL', 'CDN_SIGNED_URL_TTL',
      'CLOUDFRONT_KEY_PAIR_ID', 'CLOUDFRONT_PRIVATE_KEY', 'CDN_SIGNING_SECRET',
    ];

    beforeEach(() => {
      for (const key of envKeys) {
        originalEnv[key] = process.env[key];
        delete process.env[key];
      }
    });

    afterEach(() => {
      for (const key of envKeys) {
        if (originalEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = originalEnv[key];
        }
      }
    });

    it('should default to local provider', () => {
      const cdn = CdnService.fromEnv();
      assert.equal(cdn.config.provider, 'local');
      assert.equal(cdn.config.domain, '');
      assert.equal(cdn.config.pathPrefix, '/media');
    });

    it('should read cloudfront config from env', () => {
      process.env.CDN_PROVIDER = 'cloudfront';
      process.env.CDN_DOMAIN = 'cdn.test.io';
      process.env.CDN_PATH_PREFIX = '/assets';
      process.env.CDN_DEFAULT_TTL = '7200';
      process.env.CLOUDFRONT_KEY_PAIR_ID = 'KPID123';

      const cdn = CdnService.fromEnv();
      assert.equal(cdn.config.provider, 'cloudfront');
      assert.equal(cdn.config.domain, 'cdn.test.io');
      assert.equal(cdn.config.pathPrefix, '/assets');
      assert.equal(cdn.config.defaultTtlSeconds, 7200);
      assert.equal(cdn.config.cloudfrontKeyPairId, 'KPID123');
    });

    it('should read cloudflare config from env', () => {
      process.env.CDN_PROVIDER = 'cloudflare';
      process.env.CDN_DOMAIN = 'cdn.cf.io';
      process.env.CDN_SIGNING_SECRET = 'my-secret';

      const cdn = CdnService.fromEnv();
      assert.equal(cdn.config.provider, 'cloudflare');
      assert.equal(cdn.config.cloudflareSigningSecret, 'my-secret');
    });

    it('should default invalid provider to local', () => {
      process.env.CDN_PROVIDER = 'invalid-provider';

      const cdn = CdnService.fromEnv();
      assert.equal(cdn.config.provider, 'local');
    });
  });

  // ── categorize ───────────────────────────────────────────────────────────

  describe('categorize', () => {
    let cdn: CdnService;

    beforeEach(() => {
      cdn = new CdnService(localConfig());
    });

    it('should categorize signed access', () => {
      const category = cdn.categorize({ isSigned: true });
      assert.equal(category, 'signed-access');
    });

    it('should categorize signed access even with immutable flag', () => {
      const category = cdn.categorize({ isSigned: true, isImmutable: true });
      assert.equal(category, 'signed-access');
    });

    it('should categorize JSON metadata', () => {
      const category = cdn.categorize({ mimeType: 'application/json' });
      assert.equal(category, 'metadata-json');
    });

    it('should categorize immutable master by flag', () => {
      const category = cdn.categorize({
        objectKey: 'some-key',
        isImmutable: true,
      });
      assert.equal(category, 'immutable-master');
    });

    it('should categorize immutable master by content-addressed key', () => {
      const category = cdn.categorize({
        objectKey: CONTENT_ADDRESSED_KEY,
      });
      assert.equal(category, 'immutable-master');
    });

    it('should categorize immutable derivative', () => {
      const category = cdn.categorize({
        objectKey: CONTENT_ADDRESSED_KEY,
        isDerivative: true,
      });
      assert.equal(category, 'immutable-derivative');
    });

    it('should categorize mutable derivative', () => {
      const category = cdn.categorize({
        objectKey: 'derivatives/thumb/abc.jpg',
        isDerivative: true,
      });
      assert.equal(category, 'mutable-derivative');
    });

    it('should categorize non-content-addressed key as uncacheable', () => {
      const category = cdn.categorize({
        objectKey: 'random-file.jpg',
      });
      assert.equal(category, 'uncacheable');
    });

    it('should categorize null key as uncacheable', () => {
      const category = cdn.categorize({});
      assert.equal(category, 'uncacheable');
    });
  });

  // ── getCachePolicy ───────────────────────────────────────────────────────

  describe('getCachePolicy', () => {
    let cdn: CdnService;

    beforeEach(() => {
      cdn = new CdnService(localConfig());
    });

    it('should return immutable policy for master', () => {
      const policy = cdn.getCachePolicy('immutable-master');
      assert.ok(policy.cacheControl.includes('immutable'));
      assert.ok(policy.cacheControl.includes('31536000'));
      assert.equal(policy.vary, 'Accept-Encoding');
      assert.ok(policy.cdnCacheControl?.includes('immutable'));
      assert.ok(policy.surrogateCacheControl?.includes('31536000'));
    });

    it('should return immutable policy for derivative', () => {
      const policy = cdn.getCachePolicy('immutable-derivative');
      assert.ok(policy.cacheControl.includes('immutable'));
    });

    it('should return stale-while-revalidate for mutable derivative', () => {
      const policy = cdn.getCachePolicy('mutable-derivative');
      assert.ok(policy.cacheControl.includes('stale-while-revalidate'));
      assert.ok(policy.cacheControl.includes('3600'));
    });

    it('should return no-store for signed access', () => {
      const policy = cdn.getCachePolicy('signed-access');
      assert.ok(policy.cacheControl.includes('no-store'));
      assert.ok(policy.cacheControl.includes('private'));
    });

    it('should return short TTL for metadata', () => {
      const policy = cdn.getCachePolicy('metadata-json');
      assert.ok(policy.cacheControl.includes('max-age=60'));
      assert.ok(policy.vary.includes('Accept'));
    });

    it('should return no-store for uncacheable', () => {
      const policy = cdn.getCachePolicy('uncacheable');
      assert.ok(policy.cacheControl.includes('no-store'));
    });
  });

  // ── buildUrl ─────────────────────────────────────────────────────────────

  describe('buildUrl', () => {
    it('should build local URL (origin-relative path)', () => {
      const cdn = new CdnService(localConfig());
      const result = cdn.buildUrl({ objectKey: CONTENT_ADDRESSED_KEY });

      assert.ok(result.url.startsWith('/media/'));
      assert.ok(result.url.includes('sha256'));
      assert.equal(result.cdnProvider, 'local');
      assert.equal(result.isSigned, false);
    });

    it('should build cloudfront unsigned URL (no private key)', () => {
      const cdn = new CdnService(cloudfrontConfig({ cloudfrontPrivateKey: undefined }));
      const result = cdn.buildUrl({ objectKey: CONTENT_ADDRESSED_KEY });

      assert.ok(result.url.startsWith('https://cdn.example.com/media/'));
      assert.equal(result.cdnProvider, 'cloudfront');
      assert.equal(result.isSigned, false);
    });

    it('should build cloudflare signed URL', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({
        objectKey: CONTENT_ADDRESSED_KEY,
        expiresInSeconds: 600,
      });

      assert.ok(result.url.startsWith('https://cdn.example.com/media/'));
      assert.ok(result.url.includes('exp='));
      assert.ok(result.url.includes('sig='));
      assert.equal(result.cdnProvider, 'cloudflare');
      assert.equal(result.isSigned, true);
      assert.ok(result.expiresAt);
    });

    it('should include content-disposition for attachment', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({
        objectKey: CONTENT_ADDRESSED_KEY,
        disposition: 'attachment',
        filename: 'artwork.jpg',
      });

      assert.ok(result.url.includes('response-content-disposition='));
      assert.ok(result.url.includes('attachment'));
    });

    it('should normalize backslashes in object key', () => {
      const cdn = new CdnService(localConfig());
      const result = cdn.buildUrl({
        objectKey: 'media\\sha256\\ab\\cd\\hash.jpg',
      });

      assert.ok(result.url.includes('media/sha256/ab/cd/hash.jpg'));
      assert.ok(!result.url.includes('\\'));
    });

    it('should strip leading slashes from object key', () => {
      const cdn = new CdnService(localConfig());
      const result = cdn.buildUrl({ objectKey: '///media/test.jpg' });

      assert.ok(!result.url.includes('////'));
      assert.ok(result.url.startsWith('/media/media/'));
    });

    it('should return immutable cache-control for content-addressed keys', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({ objectKey: CONTENT_ADDRESSED_KEY });
      assert.ok(result.cacheControl.includes('immutable'));
    });

    it('should return uncacheable cache-control for non-content-addressed keys', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({
        objectKey: 'random-file.jpg',
        isImmutable: false,
      });
      assert.ok(result.cacheControl.includes('no-store'));
    });

    it('should override immutability detection with explicit flag', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({
        objectKey: 'random-file.jpg',
        isImmutable: true,
      });
      assert.ok(result.cacheControl.includes('immutable'));
    });
  });

  // ── Cloudflare Signature Verification ────────────────────────────────────

  describe('verifyCloudflareSignature', () => {
    it('should verify a valid signature', () => {
      const cdn = new CdnService(cloudflareConfig());
      const result = cdn.buildUrl({
        objectKey: CONTENT_ADDRESSED_KEY,
        expiresInSeconds: 600,
      });

      // Extract exp and sig from URL
      const url = new URL(result.url, 'https://cdn.example.com');
      const exp = parseInt(url.searchParams.get('exp')!, 10);
      const sig = url.searchParams.get('sig')!;
      const path = url.pathname;

      assert.ok(cdn.verifyCloudflareSignature(path, exp, sig));
    });

    it('should reject expired signature', () => {
      const cdn = new CdnService(cloudflareConfig());
      const pastTime = Math.floor(Date.now() / 1000) - 1000;
      const pathStr = '/media/test.jpg';

      // Create a valid signature for the past
      const sig = createHmac('sha256', 'test-cloudflare-secret-key-for-hmac')
        .update(`${pathStr}:${pastTime}`)
        .digest('hex');

      assert.equal(cdn.verifyCloudflareSignature(pathStr, pastTime, sig), false);
    });

    it('should reject tampered signature', () => {
      const cdn = new CdnService(cloudflareConfig());
      const exp = Math.floor(Date.now() / 1000) + 600;

      assert.equal(cdn.verifyCloudflareSignature('/media/test.jpg', exp, 'tamperedsig'), false);
    });

    it('should reject when no signing secret', () => {
      const cdn = new CdnService(cloudflareConfig({ cloudflareSigningSecret: undefined }));

      assert.equal(cdn.verifyCloudflareSignature('/media/test.jpg', Date.now() + 600, 'anysig'), false);
    });
  });

  // ── invalidationPaths ────────────────────────────────────────────────────

  describe('invalidationPaths', () => {
    it('should return path and wildcard variant', () => {
      const cdn = new CdnService(localConfig());
      const paths = cdn.invalidationPaths(CONTENT_ADDRESSED_KEY);

      assert.equal(paths.length, 2);
      assert.ok(paths[0]!.startsWith('/media/'));
      assert.ok(paths[0]!.includes('sha256'));
      assert.ok(paths[1]!.endsWith('?*'));
    });

    it('should normalize object key in paths', () => {
      const cdn = new CdnService(localConfig());
      const paths = cdn.invalidationPaths('media\\test\\file.jpg');

      assert.ok(paths[0]!.includes('media/test/file.jpg'));
    });
  });

  // ── isEnabled / getDomain ────────────────────────────────────────────────

  describe('isEnabled', () => {
    it('should return false for local', () => {
      const cdn = new CdnService(localConfig());
      assert.equal(cdn.isEnabled(), false);
    });

    it('should return true for cloudfront with domain', () => {
      const cdn = new CdnService(cloudfrontConfig());
      assert.equal(cdn.isEnabled(), true);
    });

    it('should return true for cloudflare with domain', () => {
      const cdn = new CdnService(cloudflareConfig());
      assert.equal(cdn.isEnabled(), true);
    });
  });

  describe('getDomain', () => {
    it('should return empty for local', () => {
      const cdn = new CdnService(localConfig());
      assert.equal(cdn.getDomain(), '');
    });

    it('should return domain for cloudfront', () => {
      const cdn = new CdnService(cloudfrontConfig());
      assert.equal(cdn.getDomain(), 'cdn.example.com');
    });
  });
});

// ─── applyCdnCacheHeaders ────────────────────────────────────────────────────

describe('applyCdnCacheHeaders', () => {
  it('should set Cache-Control for immutable master', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'immutable-master');

    assert.ok(reply.headers['Cache-Control']?.includes('immutable'));
    assert.ok(reply.headers['Cache-Control']?.includes('31536000'));
    assert.equal(reply.headers['Vary'], 'Accept-Encoding');
    assert.ok(reply.headers['CDN-Cache-Control']?.includes('immutable'));
    assert.ok(reply.headers['Surrogate-Control']?.includes('31536000'));
    assert.equal(reply.headers['X-Content-Type-Options'], 'nosniff');
  });

  it('should set Cache-Control for signed access', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'signed-access');

    assert.ok(reply.headers['Cache-Control']?.includes('no-store'));
    assert.ok(reply.headers['Cache-Control']?.includes('private'));
    assert.equal(reply.headers['CDN-Cache-Control'], undefined);
    assert.equal(reply.headers['Surrogate-Control'], undefined);
  });

  it('should set ETag when provided', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'immutable-master', 'abc123');

    assert.equal(reply.headers['ETag'], '"abc123"');
  });

  it('should strip quotes from existing ETag', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'immutable-master', '"already-quoted"');

    assert.equal(reply.headers['ETag'], '"already-quoted"');
  });

  it('should not set ETag when not provided', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'immutable-master');

    assert.equal(reply.headers['ETag'], undefined);
  });

  it('should set stale-while-revalidate for mutable derivatives', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'mutable-derivative');

    assert.ok(reply.headers['Cache-Control']?.includes('stale-while-revalidate'));
    assert.ok(reply.headers['CDN-Cache-Control']?.includes('86400'));
  });

  it('should set Vary with Accept for metadata', () => {
    const reply = mockReply();
    applyCdnCacheHeaders(reply, 'metadata-json');

    assert.ok(reply.headers['Vary']?.includes('Accept'));
    assert.ok(reply.headers['Cache-Control']?.includes('max-age=60'));
  });

  it('should always set X-Content-Type-Options', () => {
    const categories: CdnMediaCategory[] = [
      'immutable-master', 'immutable-derivative', 'mutable-derivative',
      'signed-access', 'metadata-json', 'uncacheable',
    ];

    for (const cat of categories) {
      const reply = mockReply();
      applyCdnCacheHeaders(reply, cat);
      assert.equal(reply.headers['X-Content-Type-Options'], 'nosniff', `Missing nosniff for ${cat}`);
    }
  });
});

// ─── computeMediaEtag ────────────────────────────────────────────────────────

describe('computeMediaEtag', () => {
  it('should use sha256 prefix when available', () => {
    const etag = computeMediaEtag({ sha256: SHA256_HASH });
    assert.equal(etag.length, 16);
    assert.equal(etag, SHA256_HASH.slice(0, 16));
  });

  it('should use object key hash when no sha256', () => {
    const etag = computeMediaEtag({ objectKey: 'media/test.jpg' });
    assert.equal(etag.length, 16);
  });

  it('should generate deterministic etag for same object key', () => {
    const etag1 = computeMediaEtag({ objectKey: 'media/test.jpg' });
    const etag2 = computeMediaEtag({ objectKey: 'media/test.jpg' });
    assert.equal(etag1, etag2);
  });

  it('should generate different etag for different object keys', () => {
    const etag1 = computeMediaEtag({ objectKey: 'media/test1.jpg' });
    const etag2 = computeMediaEtag({ objectKey: 'media/test2.jpg' });
    assert.notEqual(etag1, etag2);
  });

  it('should fall back to size-based etag', () => {
    const etag = computeMediaEtag({ sizeBytes: 12345 });
    assert.equal(etag.length, 16);
  });

  it('should prefer sha256 over objectKey', () => {
    const etag = computeMediaEtag({
      sha256: SHA256_HASH,
      objectKey: 'media/test.jpg',
    });
    assert.equal(etag, SHA256_HASH.slice(0, 16));
  });
});
