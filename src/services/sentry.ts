/**
 * Sentry Error Tracking — lightweight integration (zero npm dependencies).
 *
 * Uses Sentry's HTTP envelope API directly via native fetch.
 * Conditional on SENTRY_DSN environment variable being set.
 *
 * Features:
 *   - Error/exception capture with stack traces
 *   - Breadcrumb trail (max 25)
 *   - User context (person_id, role)
 *   - Tags and extra data
 *   - Transaction/span context
 *   - Rate limiting (50 events/minute)
 *   - Fastify error hook integration
 *
 * Pattern: matches the conditional loader used by Stripe and Email services.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

interface SentryDsn {
  protocol: string;
  publicKey: string;
  host: string;
  projectId: string;
}

interface Breadcrumb {
  type: string;
  category: string;
  message: string;
  level: 'debug' | 'info' | 'warning' | 'error' | 'fatal';
  timestamp: number;
  data?: Record<string, any>;
}

interface SentryUser {
  id?: string;
  email?: string;
  username?: string;
  ip_address?: string;
}

export interface CaptureOptions {
  level?: 'debug' | 'info' | 'warning' | 'error' | 'fatal';
  tags?: Record<string, string>;
  extra?: Record<string, any>;
  user?: SentryUser;
  transaction?: string;
  fingerprint?: string[];
}

export interface SentryServiceInterface {
  isEnabled(): boolean;
  captureException(error: Error, options?: CaptureOptions): string | null;
  captureMessage(message: string, options?: CaptureOptions): string | null;
  addBreadcrumb(breadcrumb: Omit<Breadcrumb, 'timestamp'>): void;
  setUser(user: SentryUser | null): void;
  setTag(key: string, value: string): void;
  flush(): Promise<void>;
}

// ── DSN Parser ────────────────────────────────────────────────────────────────

function parseDsn(dsn: string): SentryDsn | null {
  try {
    // Format: https://<key>@<host>/<project-id>
    const url = new URL(dsn);
    const publicKey = url.username;
    const host = url.hostname;
    const projectId = url.pathname.replace(/^\//, '');
    return { protocol: url.protocol.replace(':', ''), publicKey, host, projectId };
  } catch {
    return null;
  }
}

// ── UUID Generator ────────────────────────────────────────────────────────────

function generateEventId(): string {
  // 32-char hex string (Sentry event ID format)
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ── Rate Limiter ──────────────────────────────────────────────────────────────

class RateLimiter {
  private timestamps: number[] = [];
  constructor(private maxPerMinute: number) {}

  allow(): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    this.timestamps = this.timestamps.filter((t) => t > cutoff);
    if (this.timestamps.length >= this.maxPerMinute) return false;
    this.timestamps.push(now);
    return true;
  }
}

// ── Stack Trace Parser ────────────────────────────────────────────────────────

interface SentryFrame {
  filename?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
}

function parseStackTrace(stack: string | undefined): SentryFrame[] {
  if (!stack) return [];
  const lines = stack.split('\n').slice(1); // Skip the "Error: message" line
  return lines
    .map((line) => {
      const match = line.match(/at\s+(?:(.+?)\s+)?\(?(?:(.+?):(\d+):(\d+)|(.+))\)?/);
      if (!match) return { filename: line.trim() };
      return {
        function: match[1] || '<anonymous>',
        filename: match[2] || match[5] || '<unknown>',
        lineno: match[3] ? parseInt(match[3]) : undefined,
        colno: match[4] ? parseInt(match[4]) : undefined,
        in_app: !(match[2] || '').includes('node_modules'),
      };
    })
    .reverse(); // Sentry expects frames oldest → newest
}

// ── Sentry Service Implementation ─────────────────────────────────────────────

class SentryServiceImpl implements SentryServiceInterface {
  private dsn: SentryDsn;
  private envelopeUrl: string;
  private breadcrumbs: Breadcrumb[] = [];
  private user: SentryUser | null = null;
  private tags: Record<string, string> = {};
  private rateLimiter = new RateLimiter(50);
  private pendingRequests: Promise<any>[] = [];
  private log: any;

  constructor(dsnString: string, log: any) {
    const parsed = parseDsn(dsnString);
    if (!parsed) throw new Error(`Invalid Sentry DSN: ${dsnString}`);
    this.dsn = parsed;
    this.envelopeUrl = `${this.dsn.protocol}://${this.dsn.host}/api/${this.dsn.projectId}/envelope/`;
    this.log = log;

    // Default tags
    this.tags = {
      environment: process.env.NODE_ENV || 'development',
      service: 'arc-core',
      runtime: `node-${process.version}`,
    };

    log.info({ project: this.dsn.projectId }, 'Sentry error tracking initialized');
  }

  isEnabled(): boolean {
    return true;
  }

  captureException(error: Error, options: CaptureOptions = {}): string | null {
    if (!this.rateLimiter.allow()) return null;

    const eventId = generateEventId();
    const now = Date.now() / 1000; // Sentry uses Unix seconds

    const event = {
      event_id: eventId,
      timestamp: now,
      platform: 'node',
      level: options.level || 'error',
      logger: 'arc-core',
      server_name: process.env.HOSTNAME || 'arc-api',
      environment: this.tags.environment,
      release: process.env.npm_package_version || '1.0.0',
      transaction: options.transaction,
      tags: { ...this.tags, ...options.tags },
      extra: options.extra,
      user: options.user || this.user,
      fingerprint: options.fingerprint,
      breadcrumbs: { values: this.breadcrumbs.slice(-25) },
      exception: {
        values: [
          {
            type: error.name || 'Error',
            value: error.message,
            stacktrace: {
              frames: parseStackTrace(error.stack),
            },
          },
        ],
      },
    };

    this.sendEnvelope(event);
    this.breadcrumbs = []; // Reset after capture
    return eventId;
  }

  captureMessage(message: string, options: CaptureOptions = {}): string | null {
    if (!this.rateLimiter.allow()) return null;

    const eventId = generateEventId();
    const now = Date.now() / 1000;

    const event = {
      event_id: eventId,
      timestamp: now,
      platform: 'node',
      level: options.level || 'info',
      logger: 'arc-core',
      server_name: process.env.HOSTNAME || 'arc-api',
      environment: this.tags.environment,
      release: process.env.npm_package_version || '1.0.0',
      transaction: options.transaction,
      tags: { ...this.tags, ...options.tags },
      extra: options.extra,
      user: options.user || this.user,
      fingerprint: options.fingerprint,
      breadcrumbs: { values: this.breadcrumbs.slice(-25) },
      message: { formatted: message },
    };

    this.sendEnvelope(event);
    return eventId;
  }

  addBreadcrumb(bc: Omit<Breadcrumb, 'timestamp'>): void {
    this.breadcrumbs.push({
      ...bc,
      timestamp: Date.now() / 1000,
    });
    if (this.breadcrumbs.length > 50) {
      this.breadcrumbs = this.breadcrumbs.slice(-25);
    }
  }

  setUser(user: SentryUser | null): void {
    this.user = user;
  }

  setTag(key: string, value: string): void {
    this.tags[key] = value;
  }

  async flush(): Promise<void> {
    await Promise.allSettled(this.pendingRequests);
    this.pendingRequests = [];
  }

  private sendEnvelope(event: Record<string, any>): void {
    const header = JSON.stringify({
      event_id: event.event_id,
      sent_at: new Date().toISOString(),
      dsn: `${this.dsn.protocol}://${this.dsn.publicKey}@${this.dsn.host}/${this.dsn.projectId}`,
    });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify(event);
    const envelope = `${header}\n${itemHeader}\n${payload}`;

    const req = fetch(this.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': [
          'Sentry sentry_version=7',
          `sentry_client=arc-core/1.0.0`,
          `sentry_key=${this.dsn.publicKey}`,
        ].join(', '),
      },
      body: envelope,
    }).catch((err) => {
      this.log.debug({ error: err.message }, 'Sentry send failed (non-fatal)');
    });

    this.pendingRequests.push(req);

    // Clean up resolved promises
    if (this.pendingRequests.length > 100) {
      this.pendingRequests = this.pendingRequests.slice(-50);
    }
  }
}

// ── Stub (when SENTRY_DSN not configured) ─────────────────────────────────────

class SentryServiceStub implements SentryServiceInterface {
  isEnabled(): boolean {
    return false;
  }
  captureException(): null {
    return null;
  }
  captureMessage(): null {
    return null;
  }
  addBreadcrumb(): void {}
  setUser(): void {}
  setTag(): void {}
  async flush(): Promise<void> {}
}

// ── Conditional Loader ────────────────────────────────────────────────────────

export function createSentryService(log: any): SentryServiceInterface {
  const dsn = process.env.SENTRY_DSN;
  if (dsn) {
    try {
      return new SentryServiceImpl(dsn, log);
    } catch (err: any) {
      log.warn({ error: err.message }, 'Sentry initialization failed, using stub');
    }
  }
  log.info('Sentry disabled (no SENTRY_DSN configured)');
  return new SentryServiceStub();
}

// ── Fastify Plugin ────────────────────────────────────────────────────────────

import type { FastifyPluginAsync } from 'fastify';

export const sentryPlugin: FastifyPluginAsync = async (fastify) => {
  const sentry = createSentryService(fastify.log);
  fastify.decorate('sentry', sentry);

  // Capture unhandled errors
  fastify.addHook('onError', async (request, _reply, error) => {
    sentry.captureException(error, {
      tags: {
        method: request.method,
        url: request.url,
        route: request.routeOptions?.url || request.url,
      },
      extra: {
        request_id: (request as any).id,
        params: request.params,
        query: request.query,
      },
      user: (request as any).actor
        ? {
            id: (request as any).actor.person_id,
            username: (request as any).actor.role,
          }
        : undefined,
      transaction: `${request.method} ${request.routeOptions?.url || request.url}`,
    });
  });

  // Add breadcrumbs for request lifecycle
  fastify.addHook('onRequest', async (request) => {
    sentry.addBreadcrumb({
      type: 'http',
      category: 'http.request',
      message: `${request.method} ${request.url}`,
      level: 'info',
      data: {
        method: request.method,
        url: request.url,
        ip: request.ip,
      },
    });

    // Set user context from auth
    if ((request as any).actor) {
      sentry.setUser({
        id: (request as any).actor.person_id,
        username: (request as any).actor.role,
        ip_address: request.ip,
      });
    }
  });

  // Flush on server close
  fastify.addHook('onClose', async () => {
    await sentry.flush();
  });
};
