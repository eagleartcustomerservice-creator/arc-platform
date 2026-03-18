/**
 * CDN Cache Headers Plugin — Fastify onSend Hook
 *
 * Automatically applies CDN-aware cache headers to media responses based on:
 *   - Content type (immutable vs mutable)
 *   - Content-addressed storage keys
 *   - Signed vs public access
 *   - Derivative vs master media
 *
 * Integrates with CdnService cache policies to provide:
 *   - Cache-Control (browser)
 *   - CDN-Cache-Control (Cloudflare/modern CDNs)
 *   - Surrogate-Control (Varnish/Fastly/CloudFront)
 *   - ETag (content-addressed)
 *   - Vary (encoding, accept)
 *   - X-Content-Type-Options: nosniff
 *
 * The plugin decorates each reply with a `cdnCategory` property that
 * route handlers can set to override automatic categorization.
 */

import { FastifyPluginAsync } from 'fastify';
import { CdnService, CdnMediaCategory, applyCdnCacheHeaders } from '../services/cdnService.js';

// Paths that should receive CDN headers
const MEDIA_PATH_PATTERNS = [/^\/public\/media\//, /^\/ops\/media\/[^/]+\/download/, /^\/cdn\//];

function isMediaPath(url: string): boolean {
  for (const pattern of MEDIA_PATH_PATTERNS) {
    if (pattern.test(url)) return true;
  }
  return false;
}

declare module 'fastify' {
  interface FastifyReply {
    cdnCategory?: CdnMediaCategory;
    cdnEtag?: string;
  }
}

const cdnCachePlugin: FastifyPluginAsync = async (fastify) => {
  const cdn = CdnService.fromEnv();

  // Decorate reply with CDN-related properties
  fastify.decorateReply('cdnCategory', undefined);
  fastify.decorateReply('cdnEtag', undefined);

  // Apply CDN cache headers on outgoing responses for media paths
  fastify.addHook('onSend', async (request, reply, payload) => {
    const url = request.url || '';

    // Only apply to media delivery paths
    if (!isMediaPath(url)) {
      return payload;
    }

    // Use explicitly set category, or fall back to auto-detection
    const category: CdnMediaCategory = reply.cdnCategory || detectCategory(request, reply);
    const etag = reply.cdnEtag || undefined;

    applyCdnCacheHeaders(reply, category, etag);

    return payload;
  });

  // Expose CDN service on the Fastify instance for route handlers
  fastify.decorate('cdnService', cdn);
};

function detectCategory(request: any, reply: any): CdnMediaCategory {
  const url: string = request.url || '';

  // Signed access (token in query)
  if (url.includes('token=')) {
    return 'signed-access';
  }

  // Ops downloads are private
  if (url.includes('/ops/media/') && url.includes('/download')) {
    return 'uncacheable';
  }

  // Public media — check if content-addressed
  if (url.includes('/public/media/')) {
    // Content-addressed objects are immutable
    const contentType = reply.getHeader?.('content-type') || '';
    if (typeof contentType === 'string' && contentType.includes('application/json')) {
      return 'metadata-json';
    }
    // Default to immutable for public media (served via signed URLs)
    return 'signed-access';
  }

  // CDN-served paths are immutable by convention
  if (url.startsWith('/cdn/')) {
    return 'immutable-master';
  }

  return 'uncacheable';
}

export default cdnCachePlugin;
