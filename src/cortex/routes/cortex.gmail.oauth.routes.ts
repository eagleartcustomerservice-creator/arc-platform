import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexGmailOauthRoutes: FastifyPluginAsync = async (app) => {
  const enabled = process.env.GMAIL_OAUTH_ENABLED === 'true';
  if (!enabled) return;

  const clientId = process.env.GMAIL_OAUTH_CLIENT_ID as string;
  const clientSecret = process.env.GMAIL_OAUTH_CLIENT_SECRET as string;
  const redirectUri = process.env.GMAIL_OAUTH_REDIRECT_URI as string;
  const tokenPath = process.env.GMAIL_OAUTH_TOKEN_PATH as string;
  const scopes = (process.env.GMAIL_OAUTH_SCOPES ?? 'https://www.googleapis.com/auth/gmail.modify')
    .split(/\s+/g)
    .filter(Boolean);

  app.get(
    '/cortex/gmail/oauth/start',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', scopes.join(' '));
      url.searchParams.set('access_type', 'offline');
      url.searchParams.set('prompt', 'consent');
      return reply.redirect(url.toString());
    },
  );

  app.get(
    '/cortex/gmail/oauth/callback',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { code?: string };
      const code = typeof query.code === 'string' ? query.code.trim() : '';
      if (!code) {
        return reply.code(400).send({ ok: false, error: 'MISSING_CODE' });
      }

      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return reply.code(500).send({
          ok: false,
          error: `TOKEN_EXCHANGE_FAILED_${res.status}`,
          detail: txt,
        });
      }

      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        scope?: string;
        token_type?: string;
        expires_in?: number;
      };
      const tokenFile = {
        access_token: data.access_token ?? '',
        refresh_token: data.refresh_token,
        scope: data.scope,
        token_type: data.token_type,
        expiry_date: Date.now() + (data.expires_in ?? 3600) * 1000,
      };

      await fs.mkdir(path.dirname(tokenPath), { recursive: true });
      await fs.writeFile(tokenPath, JSON.stringify(tokenFile, null, 2), 'utf8');
      return reply.send({ ok: true, stored: tokenPath });
    },
  );
};

export default cortexGmailOauthRoutes;

