import Fastify from 'fastify';
import authPlugin from './auth/plugin.js';
import authPublicRoutes from './routes/auth.js';

export async function buildKernel() {
  const app = Fastify({ logger: true });

  await app.register(authPlugin);

  // Public routes only
  app.get('/health', async () => ({
    ok: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.2.0',
  }));

  await app.register(authPublicRoutes);

  app.setErrorHandler((err, _req, reply) => {
    if (reply.sent) return;

    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 401) {
      return reply.code(401).send({
        ok: false,
        error: 'AUTH_REQUIRED',
        reason: 'Authentication required',
      });
    }
    if (status === 403) {
      return reply.code(403).send({
        ok: false,
        error: 'FORBIDDEN',
        reason: 'Forbidden',
      });
    }

    return reply.code(status).send({
      ok: false,
      error: 'SERVER_ERROR',
      reason: 'Unexpected error',
    });
  });

  return app;
}
