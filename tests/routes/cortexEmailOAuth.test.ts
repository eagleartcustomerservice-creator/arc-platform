import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import cortexGmailOauthRoutes from '../../dist-app/src/cortex/routes/cortex.gmail.oauth.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

let app: FastifyInstance;
const previousEnv: Partial<Record<string, string | undefined>> = {};

describe('Cortex Gmail OAuth Routes', () => {
  before(async () => {
    for (const key of [
      'GMAIL_OAUTH_ENABLED',
      'GMAIL_OAUTH_CLIENT_ID',
      'GMAIL_OAUTH_CLIENT_SECRET',
      'GMAIL_OAUTH_REDIRECT_URI',
      'GMAIL_OAUTH_TOKEN_PATH',
      'GMAIL_OAUTH_SCOPES',
    ] as const) {
      previousEnv[key] = process.env[key];
    }

    process.env.GMAIL_OAUTH_ENABLED = 'true';
    process.env.GMAIL_OAUTH_CLIENT_ID = 'client_id_test';
    process.env.GMAIL_OAUTH_CLIENT_SECRET = 'client_secret_test';
    process.env.GMAIL_OAUTH_REDIRECT_URI = 'http://127.0.0.1:8787/v1/cortex/gmail/oauth/callback';
    process.env.GMAIL_OAUTH_TOKEN_PATH = '/tmp/cortex_oauth_test_tokens.json';
    process.env.GMAIL_OAUTH_SCOPES = 'https://www.googleapis.com/auth/gmail.modify';

    app = Fastify({ logger: false });

    app.addHook('onRequest', async (request) => {
      (request as any).actor = {
        actor_person_id: 'person_test',
        person_id: 'person_test',
        caps: [
          CAPABILITIES.OPS_ADMIN_READ,
          CAPABILITIES.OPS_ADMIN_WRITE,
        ],
      };
    });

    await app.register(cortexGmailOauthRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('GET /cortex/gmail/oauth/start redirects to Google OAuth', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/cortex/gmail/oauth/start',
    });

    assert.equal(response.statusCode, 302);
    assert.match(response.headers.location || '', /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  });

  it('GET /cortex/gmail/oauth/callback validates missing code', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/cortex/gmail/oauth/callback',
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'MISSING_CODE');
  });
});
