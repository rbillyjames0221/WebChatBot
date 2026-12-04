
import type { FastifyInstance } from 'fastify';
import { config } from './config.js';
import { query } from './db.js';
import { parseMeta, parseTelegram, persistProviderEvents, type Connection } from './channels.js';
import { safeEqual, unseal, verifyMetaSignature } from './security.js';

export async function webhookRoutes(server: FastifyInstance) {
  // Scope raw JSON parsing to signature-sensitive webhook endpoints only.
  server.removeContentTypeParser('application/json');
  server.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  server.get('/meta', async (req, reply) => {
    const q = req.query as Record<string, string>;
    if (q['hub.mode'] === 'subscribe' && config.metaVerifyToken &&
        safeEqual(q['hub.verify_token'] || '', config.metaVerifyToken)) {
      return reply.type('text/plain').send(q['hub.challenge'] || '');
    }
    return reply.code(403).send('Verification failed');
  });
  server.post('/meta', async (req, reply) => {
    const raw = req.body as Buffer;
    if (!Buffer.isBuffer(raw) || !verifyMetaSignature(raw, req.headers['x-hub-signature-256'])) {
      return reply.code(401).send({ error: 'Invalid Meta webhook signature' });
    }
    let data: unknown;
    try { data = JSON.parse(raw.toString('utf8')); }
    catch { return reply.code(400).send({ error: 'Invalid JSON' }); }
    const events = parseMeta(data);
    await persistProviderEvents(events);
    return reply.send({ received: true });
  });
  server.post<{ Params: { id: string } }>('/telegram/:id', async (req, reply) => {
    const [conn] = await query<Connection>(
      "SELECT * FROM connections WHERE id=$1 AND channel='telegram' AND enabled=true", [req.params.id]);
    if (!conn) return reply.code(404).send({ error: 'Webhook not found' });
    const credentials = unseal<{ token: string; webhookSecret: string }>(conn.config_encrypted);
    const received = req.headers['x-telegram-bot-api-secret-token'];
    if (!credentials.webhookSecret || typeof received !== 'string' ||
        !safeEqual(received, credentials.webhookSecret))
      return reply.code(401).send({ error: 'Invalid webhook secret' });
    let data: unknown;
    try { data = JSON.parse((req.body as Buffer).toString('utf8')); }
    catch { return reply.code(400).send({ error: 'Invalid JSON' }); }
    const event = parseTelegram(data, conn.id);
    if (event) await persistProviderEvents([event]);
    return reply.send({ received: true });
  });
}
