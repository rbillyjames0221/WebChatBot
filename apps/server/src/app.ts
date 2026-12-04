
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import staticFiles from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { adminRoutes, publicRoutes } from './routes.js';
import { webhookRoutes } from './webhooks.js';
import { publicSupportRoutes, supportRoutes } from './support.js';

export async function buildApp() {
  const app = Fastify({ logger: true, bodyLimit: 2 * 1024 * 1024, trustProxy: false });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
  app.addHook('onRequest', async (req, reply) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
        req.url.startsWith('/api/') && req.headers.origin && req.headers.origin !== config.appOrigin)
      return reply.code(403).send({ error: 'Origin is not permitted.' });
  });
  app.setErrorHandler((error, _req, reply) => {
    const err = error as Error & { statusCode?: number; issues?: unknown[] };
    if (Array.isArray(err.issues)) return reply.code(400).send({ error: 'Invalid input', issues: err.issues });
    const code = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
    if (code >= 500) app.log.error(error);
    return reply.code(code).send({ error: code >= 500 ? 'Request could not be completed. See server logs.' : err.message });
  });
  app.get('/api/health', async () => ({ ok: true, service: 'webchatbot-api' }));
  await app.register(publicRoutes, { prefix: '/api' });
  await app.register(publicSupportRoutes, { prefix: '/api' });
  await app.register(adminRoutes, { prefix: '/api' });
  await app.register(supportRoutes, { prefix: '/api' });
  await app.register(webhookRoutes, { prefix: '/webhooks' });

  const webDist = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (existsSync(webDist)) {
    await app.register(staticFiles, { root: webDist, prefix: '/' });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/webhooks/'))
        return reply.type('text/html').sendFile('index.html');
      return reply.code(404).send({ error: 'Not found' });
    });
  }
  return app;
}
