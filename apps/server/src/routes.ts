
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config, WORKSPACE_ID } from './config.js';
import { query, activity, audit } from './db.js';
import { currentUser, login, logout, requireAdmin, signedIn } from './auth.js';
import { acceptMessage, respondConversation, sendAgentMessage } from './chat.js';
import { addDocument, removeDocument, validateFeedUrl } from './knowledge.js';
import { createConnection, registerTelegramWebhook } from './channels.js';

const id = z.string().uuid();
const text = (max = 4000) => z.string().trim().min(1).max(max);
const botFields = z.object({
  name: text(90).optional(), description: z.string().max(500).optional(),
  instructions: z.string().max(6000).optional(), greeting: z.string().max(350).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  status: z.enum(['active','paused']).optional(),
  allowed_origins: z.array(z.string().url()).max(15).optional()
}).strict();
function problem(statusCode: number, message: string): Error {
  return Object.assign(new Error(message), { statusCode });
}
async function botExists(botId: string) {
  const [bot] = await query<{ id: string }>(
    'SELECT id FROM bots WHERE id=$1 AND workspace_id=$2', [id.parse(botId), WORKSPACE_ID]);
  if (!bot) throw problem(404, 'Assistant not found.');
}
async function conversationExists(convoId: string) {
  const [c] = await query<{ id: string }>(
    'SELECT id FROM conversations WHERE id=$1 AND workspace_id=$2', [id.parse(convoId), WORKSPACE_ID]);
  if (!c) throw problem(404, 'Conversation not found.');
}

export async function publicRoutes(app: FastifyInstance) {
  app.post('/auth/login', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req, reply) => {
    const input = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await login(input.email, input.password, reply);
    if (!user) return reply.code(401).send({ error: 'Incorrect email or password.' });
    return { user };
  });
  app.post('/auth/logout', async (req, reply) => {
    await logout(req, reply);
    return { ok: true };
  });
  app.get('/auth/me', async req => ({ user: await currentUser(req) }));

  app.get<{ Params: { id: string } }>('/public/bots/:id', async (req, reply) => {
    const [bot] = await query<{ id: string; name: string; greeting: string; accent: string; allowed_origins: string[]; status: string }>(
      'SELECT id,name,greeting,accent,allowed_origins,status FROM bots WHERE id=$1', [id.parse(req.params.id)]);
    if (!bot || bot.status !== 'active') return reply.code(404).send({ error: 'Assistant not available.' });
    return bot;
  });
  app.get<{ Params: { id: string } }>('/public/bots/:id/questions', async req => {
    const rows = await query<{ question: string }>(
      "SELECT f.question FROM faqs f JOIN bots b ON b.id=f.bot_id WHERE b.id=$1 AND b.status='active' AND f.approved=true ORDER BY f.created_at DESC LIMIT 6",
      [id.parse(req.params.id)]);
    return { questions: rows.map(r => r.question) };
  });
  app.post<{ Params: { id: string } }>(
    '/public/bots/:id/message',
    { config: { rateLimit: { max: 18, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const input = z.object({ visitorId: id, body: text() }).parse(req.body);
      const [bot] = await query<{ id: string; allowed_origins: string[]; status: string }>(
        'SELECT id,allowed_origins,status FROM bots WHERE id=$1', [id.parse(req.params.id)]);
      if (!bot || bot.status !== 'active') throw problem(404, 'Assistant not available.');
      // Public bot IDs + random visitor IDs are capability identifiers, NOT authentication.
      // An iframe loader checks origin allowlists for normal browser embeds. Server-side
      // abuse prevention must also enforce rate limits and monitoring; parentOrigin is untrusted.
      const incoming = await acceptMessage({
        botId: bot.id, channel: 'web', threadKey: input.visitorId,
        body: input.body, contactName: 'Website visitor'
      });
      if (!incoming) throw problem(409, 'Repeated message.');
      const result = await respondConversation(incoming.conversationId, incoming.messageId);
      return reply.send({ conversationId: incoming.conversationId, reply: result });
    }
  );
  app.post<{ Params: { id: string } }>(
    '/public/bots/:id/history',
    { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
    async req => {
      const input = z.object({ visitorId: id }).parse(req.body);
      const rows = await query<{ id: string; sender: string; body: string; references_json: unknown; created_at: string }>(
        "SELECT m.id,m.sender,m.body,m.references_json,m.created_at FROM conversations c JOIN messages m ON m.conversation_id=c.id WHERE c.bot_id=$1 AND c.channel='web' AND c.thread_key=$2 ORDER BY m.created_at ASC LIMIT 100",
        [id.parse(req.params.id), input.visitorId]);
      return { messages: rows };
    }
  );
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAdmin);
  app.get('/overview', async () => {
    const [stats] = await query<{
      bots: string; documents: string; faqs: string; open_conversations: string;
      needs_human: string; failed_deliveries: string; active_tickets: string; rated_answers: string;
    }>("SELECT (SELECT count(*) FROM bots WHERE workspace_id=$1)::text AS bots, (SELECT count(*) FROM documents WHERE workspace_id=$1)::text AS documents, (SELECT count(*) FROM faqs WHERE workspace_id=$1 AND approved)::text AS faqs, (SELECT count(*) FROM conversations WHERE workspace_id=$1 AND status='open')::text AS open_conversations, (SELECT count(*) FROM conversations WHERE workspace_id=$1 AND mode='human' AND status='open')::text AS needs_human, (SELECT count(*) FROM outbox o JOIN conversations c ON c.id=o.conversation_id WHERE c.workspace_id=$1 AND o.status IN ('failed','blocked'))::text AS failed_deliveries,(SELECT count(*) FROM tickets WHERE workspace_id=$1 AND status IN ('open','in_progress'))::text AS active_tickets,(SELECT count(*) FROM message_feedback WHERE workspace_id=$1)::text AS rated_answers",
      [WORKSPACE_ID]);
    const recent = await query(
      'SELECT event_type,entity_id,created_at FROM activity_events WHERE workspace_id=$1 ORDER BY id DESC LIMIT 12',
      [WORKSPACE_ID]);
    return { stats: Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, Number(value)])), recent };
  });
  app.get('/bots', async () => ({
    bots: await query(
      'SELECT b.*,(SELECT count(*)::integer FROM documents d WHERE d.bot_id=b.id) AS documents,(SELECT count(*)::integer FROM faqs f WHERE f.bot_id=b.id) AS questions FROM bots b WHERE b.workspace_id=$1 ORDER BY b.created_at',
      [WORKSPACE_ID])
  }));
  app.post('/bots', async req => {
    const input = botFields.extend({ name: text(90) }).parse(req.body);
    const [bot] = await query(
      "INSERT INTO bots(workspace_id,name,description,instructions,greeting,accent) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [WORKSPACE_ID, input.name, input.description || '', input.instructions || '',
        input.greeting || 'Hi! How can I help?', input.accent || '#cc5a41']);
    await activity('bot.created', bot.id as string);
    await audit(signedIn(req).id, 'bot.create', { botId: bot.id });
    return { bot };
  });
  app.patch<{ Params: { id: string } }>('/bots/:id', async req => {
    await botExists(req.params.id);
    const changes = botFields.parse(req.body);
    const entries = Object.entries(changes).filter(([,v]) => v !== undefined);
    if (!entries.length) throw problem(400, 'No changes provided.');
    const columns = entries.map(([key], index) => key + '=$' + (index + 1));
    const args = entries.map(([,value]) => value);
    const sql = 'UPDATE bots SET ' + columns.join(',') + ',updated_at=now() WHERE id=$' +
      (args.length + 1) + ' AND workspace_id=$' + (args.length + 2) + ' RETURNING *';
    const [bot] = await query(sql, [...args, req.params.id, WORKSPACE_ID]);
    await activity('bot.updated', req.params.id);
    await audit(signedIn(req).id, 'bot.update', { botId: req.params.id, fields: Object.keys(changes) });
    return { bot };
  });

  app.get<{ Params: { id: string } }>('/bots/:id/documents', async req => {
    await botExists(req.params.id);
    return { documents: await query(
      'SELECT id,title,source_kind,source_url,status,chunk_count,created_at,updated_at FROM documents WHERE bot_id=$1 ORDER BY created_at DESC',
      [req.params.id]) };
  });
  app.post<{ Params: { id: string } }>('/bots/:id/documents', async req => {
    await botExists(req.params.id);
    const input = z.object({ title: text(180), content: text(2_000_000) }).parse(req.body);
    const document = await addDocument(req.params.id, input.title, input.content, 'manual');
    await activity('document.added', document.id);
    return { document };
  });
  app.post<{ Params: { id: string } }>('/bots/:id/upload', async req => {
    await botExists(req.params.id);
    const file = await req.file();
    if (!file) throw problem(400, 'Choose a PDF, DOCX, text, Markdown, CSV, or JSON file.');
    const name = file.filename.split(/[\\/]/).pop() || 'Document';
    const ext = name.toLowerCase().split('.').pop();
    const bytes = await file.toBuffer();
    let content = '';
    if (['txt','md','csv','json'].includes(ext || '')) {
      content = bytes.toString('utf8');
    } else if (ext === 'pdf') {
      const imported = await import('pdf-parse');
      const pdfParse = imported.default;
      content = (await pdfParse(bytes)).text;
    } else if (ext === 'docx') {
      const mammoth = await import('mammoth');
      content = (await mammoth.extractRawText({ buffer: bytes })).value;
    } else {
      throw problem(400, 'Unsupported document type.');
    }
    const document = await addDocument(req.params.id, name, content, 'upload');
    await activity('document.added', document.id);
    return { document };
  });
  app.delete<{ Params: { id: string } }>('/documents/:id', async req => {
    const removed = await removeDocument(id.parse(req.params.id));
    if (!removed) throw problem(404, 'Document not found.');
    await activity('document.deleted', req.params.id);
    return { deleted: true };
  });

  app.get<{ Params: { id: string } }>('/bots/:id/faqs', async req => {
    await botExists(req.params.id);
    return { faqs: await query('SELECT * FROM faqs WHERE bot_id=$1 ORDER BY created_at DESC', [req.params.id]) };
  });
  app.post<{ Params: { id: string } }>('/bots/:id/faqs', async req => {
    await botExists(req.params.id);
    const input = z.object({ question: text(600), answer: text(8000), approved: z.boolean().default(true) }).parse(req.body);
    const [faq] = await query(
      'INSERT INTO faqs(bot_id,workspace_id,question,answer,approved) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [req.params.id, WORKSPACE_ID, input.question, input.answer, input.approved]);
    await activity('faq.created', faq.id as string);
    return { faq };
  });
  app.patch<{ Params: { id: string } }>('/faqs/:id', async req => {
    const changes = z.object({
      question: text(600).optional(), answer: text(8000).optional(), approved: z.boolean().optional()
    }).strict().parse(req.body);
    const entries = Object.entries(changes);
    if (!entries.length) throw problem(400, 'No changes provided.');
    const values = entries.map(([,value]) => value);
    const sql = 'UPDATE faqs SET ' + entries.map(([key],index) => key + '=$' + (index+1)).join(',') +
      ' WHERE id=$' + (values.length+1) + ' AND workspace_id=$' + (values.length+2) + ' RETURNING *';
    const [faq] = await query(sql, [...values, id.parse(req.params.id), WORKSPACE_ID]);
    if (!faq) throw problem(404, 'Q&A not found.');
    await activity('faq.updated', req.params.id);
    return { faq };
  });
  app.delete<{ Params: { id: string } }>('/faqs/:id', async req => {
    const rows = await query('DELETE FROM faqs WHERE id=$1 AND workspace_id=$2 RETURNING id',
      [id.parse(req.params.id), WORKSPACE_ID]);
    if (!rows.length) throw problem(404, 'Q&A not found.');
    await activity('faq.deleted', req.params.id);
    return { deleted: true };
  });

  app.get<{ Params: { id: string } }>('/bots/:id/feeds', async req => {
    await botExists(req.params.id);
    return { feeds: await query('SELECT * FROM feeds WHERE bot_id=$1 ORDER BY created_at DESC', [req.params.id]) };
  });
  app.post<{ Params: { id: string } }>('/bots/:id/feeds', async req => {
    await botExists(req.params.id);
    const input = z.object({ name: text(100), url: z.string().url().max(1000) }).parse(req.body);
    try { validateFeedUrl(input.url); }
    catch (error) { throw problem(400, String(error)); }
    const [feed] = await query(
      'INSERT INTO feeds(workspace_id,bot_id,name,url) VALUES($1,$2,$3,$4) RETURNING *',
      [WORKSPACE_ID, req.params.id, input.name, input.url]);
    await query('INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)',
      ['sync-feed', JSON.stringify({ feedId: feed.id })]);
    await activity('feed.created', feed.id as string);
    return { feed };
  });
  app.post<{ Params: { id: string } }>('/feeds/:id/sync', async req => {
    const [feed] = await query<{ id: string }>('SELECT id FROM feeds WHERE id=$1 AND workspace_id=$2',
      [id.parse(req.params.id), WORKSPACE_ID]);
    if (!feed) throw problem(404, 'Feed not found.');
    await query('INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)',
      ['sync-feed', JSON.stringify({ feedId: feed.id })]);
    return { queued: true };
  });
  app.delete<{ Params: { id: string } }>('/feeds/:id', async req => {
    const rows = await query('DELETE FROM feeds WHERE id=$1 AND workspace_id=$2 RETURNING id',
      [id.parse(req.params.id), WORKSPACE_ID]);
    if (!rows.length) throw problem(404, 'Feed not found.');
    return { deleted: true };
  });

  app.get('/connections', async () => ({
    connections: await query(
      'SELECT c.id,c.bot_id,c.channel,c.name,c.external_id,c.enabled,c.created_at,b.name AS bot_name FROM connections c JOIN bots b ON b.id=c.bot_id WHERE c.workspace_id=$1 ORDER BY c.created_at DESC',
      [WORKSPACE_ID])
  }));
  app.post('/connections', async req => {
    const input = z.object({
      botId: id, channel: z.enum(['messenger','whatsapp','telegram']),
      name: text(100), externalId: text(120), token: text(2000)
    }).parse(req.body);
    await botExists(input.botId);
    const connection = await createConnection(input.botId, input);
    await activity('connection.created', connection.id);
    await audit(signedIn(req).id, 'connection.create', { channel: input.channel, connectionId: connection.id });
    return { connection };
  });
  app.patch<{ Params: { id: string } }>('/connections/:id', async req => {
    const input = z.object({ enabled: z.boolean() }).parse(req.body);
    const [connection] = await query(
      'UPDATE connections SET enabled=$1 WHERE id=$2 AND workspace_id=$3 RETURNING id,channel,name,external_id,enabled',
      [input.enabled, id.parse(req.params.id), WORKSPACE_ID]);
    if (!connection) throw problem(404, 'Connection not found.');
    return { connection };
  });
  app.post<{ Params: { id: string } }>('/connections/:id/register-telegram', async req => ({
    result: await registerTelegramWebhook(id.parse(req.params.id))
  }));

  app.get('/conversations', async req => {
    const filters = z.object({ status: z.enum(['open','closed','all']).default('open') }).parse(req.query);
    const rows = await query(
      "SELECT c.id,c.bot_id,c.channel,c.mode,c.status,c.contact_name,c.last_message_at,c.tags,c.assigned_to,u.email AS assignee_email,b.name AS bot_name,(SELECT m.body FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) AS preview FROM conversations c JOIN bots b ON b.id=c.bot_id LEFT JOIN users u ON u.id=c.assigned_to WHERE c.workspace_id=$1 AND ($2='all' OR c.status=$2) ORDER BY c.last_message_at DESC LIMIT 100",
      [WORKSPACE_ID, filters.status]);
    return { conversations: rows };
  });
  app.get<{ Params: { id: string } }>('/conversations/:id/messages', async req => {
    await conversationExists(req.params.id);
    return { messages: await query(
      'SELECT id,sender,body,references_json,created_at FROM messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT 300',
      [req.params.id])
    };
  });
  app.post<{ Params: { id: string } }>('/conversations/:id/messages', async req => {
    await conversationExists(req.params.id);
    const input = z.object({ body: text() }).parse(req.body);
    const message = await sendAgentMessage(req.params.id, input.body);
    return { message };
  });
  app.patch<{ Params: { id: string } }>('/conversations/:id', async req => {
    await conversationExists(req.params.id);
    const input = z.object({
      mode: z.enum(['ai','human']).optional(), status: z.enum(['open','closed']).optional()
    }).strict().parse(req.body);
    const changes = Object.entries(input);
    if (!changes.length) throw problem(400, 'No changes provided.');
    const values = changes.map(([,value]) => value);
    const sql = 'UPDATE conversations SET ' + changes.map(([key],i) => key + '=$' + (i+1)).join(',') +
      ' WHERE id=$' + (values.length+1) + ' RETURNING id,mode,status';
    const [conversation] = await query(sql, [...values, req.params.id]);
    await activity('conversation.updated', req.params.id);
    await audit(signedIn(req).id, 'conversation.update', { conversationId: req.params.id, ...input });
    return { conversation };
  });

  app.post<{ Params: { id: string } }>('/playground/:id', async req => {
    await botExists(req.params.id);
    const input = z.object({ body: text(), sessionId: id.default(() => randomUUID()) }).parse(req.body);
    const incoming = await acceptMessage({
      botId: req.params.id, channel: 'playground',
      threadKey: signedIn(req).id + ':' + input.sessionId, body: input.body, contactName: 'Test playground'
    });
    if (!incoming) throw problem(409, 'Duplicate message');
    const answer = await respondConversation(incoming.conversationId, incoming.messageId);
    return { sessionId: input.sessionId, answer };
  });
  app.get('/analytics', async () => {
    const daily = await query(
      "SELECT to_char(date_trunc('day',m.created_at),'YYYY-MM-DD') AS date,count(*)::integer AS messages FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.workspace_id=$1 AND m.created_at>=now()-interval '14 days' GROUP BY 1 ORDER BY 1",
      [WORKSPACE_ID]);
    const channels = await query(
      'SELECT channel,count(*)::integer AS conversations FROM conversations WHERE workspace_id=$1 GROUP BY channel ORDER BY conversations DESC',
      [WORKSPACE_ID]);
    const delivery = await query(
      'SELECT o.status,count(*)::integer AS count FROM outbox o JOIN conversations c ON c.id=o.conversation_id WHERE c.workspace_id=$1 GROUP BY o.status',
      [WORKSPACE_ID]);
    return { daily, channels, delivery };
  });
  app.get('/jobs', async () => ({
    jobs: await query('SELECT id,type,status,attempts,last_error,created_at FROM jobs ORDER BY created_at DESC LIMIT 40')
  }));
  app.get('/audit', async () => ({
    audit: await query('SELECT action,detail,created_at FROM audit_logs WHERE workspace_id=$1 ORDER BY id DESC LIMIT 70', [WORKSPACE_ID])
  }));
  app.get('/settings', async () => ({
    provider: {
      ollama: Boolean(config.ollamaBaseUrl && config.ollamaChatModel),
      openaiCompatible: Boolean(config.openAiBaseUrl && config.openAiModel),
      embeddings: Boolean(config.ollamaBaseUrl && config.ollamaEmbedModel && config.qdrantUrl),
      metaWebhooks: Boolean(config.metaAppSecret && config.metaVerifyToken),
      encryptConfigured: Boolean(config.encryptionKey),
      allowedFeedHosts: config.allowedFeedHosts,
      publicBaseUrl: config.publicBaseUrl
    }
  }));
  app.get('/events', async (req, reply) => {
    const user = signedIn(req);
    const q = req.query as Record<string, string>;
    const from = req.headers['last-event-id'] || q.since;
    let cursor = Number(from || 0);
    if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;
    if (!from) {
      const [latest] = await query<{ id: string }>(
        'SELECT COALESCE(MAX(id),0)::text AS id FROM activity_events WHERE workspace_id=$1', [user.workspace_id]);
      cursor = Number(latest.id);
    }
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive', 'x-accel-buffering': 'no'
    });
    reply.raw.write(': connected\n\n');
    let running = false;
    const tick = async () => {
      if (running || reply.raw.destroyed) return;
      running = true;
      try {
        const rows = await query<{ id: string; event_type: string; entity_id: string }>(
          'SELECT id::text,event_type,entity_id FROM activity_events WHERE workspace_id=$1 AND id>$2 ORDER BY id ASC LIMIT 100',
          [user.workspace_id, cursor]);
        for (const e of rows) {
          cursor = Number(e.id);
          reply.raw.write('id: ' + e.id + '\nevent: change\ndata: ' +
            JSON.stringify({ type: e.event_type, entityId: e.entity_id }) + '\n\n');
        }
      } catch (error) { app.log.error(error); }
      finally { running = false; }
    };
    const interval = setInterval(() => { void tick(); reply.raw.write(': heartbeat\n\n'); }, 2500);
    req.raw.on('close', () => clearInterval(interval));
  });
}
