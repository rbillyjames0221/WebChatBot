
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { WORKSPACE_ID } from './config.js';
import { query, transaction, activity, audit } from './db.js';
import { requireAdmin, signedIn } from './auth.js';
import { hashPassword } from './security.js';

const uuid = z.string().uuid();
const nonempty = (limit: number) => z.string().trim().min(1).max(limit);
const customerTicket = z.object({
  visitorId: uuid,
  name: nonempty(120),
  email: z.string().trim().email().max(254),
  subject: nonempty(180),
  description: nonempty(5000),
  consent: z.literal(true)
}).strict();
const ticketStatus = z.enum(['open','in_progress','resolved','closed']);
const ticketPriority = z.enum(['low','normal','high','urgent']);
const ticketChange = z.object({
  status: ticketStatus.optional(),
  priority: ticketPriority.optional(),
  assignedTo: uuid.nullable().optional()
}).strict();
const internalNote = z.object({ body: nonempty(4000) }).strict();

function notFound(message = 'Record not found.'): Error {
  return Object.assign(new Error(message), { statusCode: 404 });
}
function forbidden(message = 'This action requires administrator permissions.'): Error {
  return Object.assign(new Error(message), { statusCode: 403 });
}
function ensureAdmin(req: FastifyRequest) {
  if (!['owner','admin'].includes(signedIn(req).role)) throw forbidden();
}
async function findTicket(id: string) {
  const [ticket] = await query<{ id: string; workspace_id: string }>(
    'SELECT id,workspace_id FROM tickets WHERE id=$1 AND workspace_id=$2', [uuid.parse(id),WORKSPACE_ID]);
  if (!ticket) throw notFound('Ticket not found.');
  return ticket;
}
async function findConversation(id: string) {
  const [item] = await query<{ id: string }>(
    'SELECT id FROM conversations WHERE id=$1 AND workspace_id=$2',[uuid.parse(id),WORKSPACE_ID]);
  if (!item) throw notFound('Conversation not found.');
}

export async function publicSupportRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string } }>('/public/bots/:id/tickets',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const botId = uuid.parse(req.params.id);
      const input = customerTicket.parse(req.body);
      const [bot] = await query<{ id: string }>(
        "SELECT id FROM bots WHERE id=$1 AND status='active' AND workspace_id=$2", [botId,WORKSPACE_ID]);
      if (!bot) return reply.code(404).send({ error: 'Assistant not available.' });
      const ticket = await transaction(async client => {
        const conversations = await client.query<{ id: string }>(
          "SELECT id FROM conversations WHERE bot_id=$1 AND channel='web' AND thread_key=$2 AND workspace_id=$3 LIMIT 1",
          [botId,input.visitorId,WORKSPACE_ID]);
        const conversationId = conversations.rows[0]?.id ?? null;
        const result = await client.query<{ id: string; ticket_number: string; status: string }>(
          "INSERT INTO tickets(workspace_id,bot_id,conversation_id,contact_name,contact_email,subject,description,source) VALUES($1,$2,$3,$4,$5,$6,$7,'widget') RETURNING id,ticket_number::text,status",
          [WORKSPACE_ID,botId,conversationId,input.name,input.email,input.subject,input.description]);
        if (conversationId) {
          await client.query(
            'INSERT INTO messages(conversation_id,sender,body) VALUES($1,$2,$3)',
            [conversationId,'system','Support request #' + result.rows[0].ticket_number + ' received. A support agent can follow up on this report.']);
          await client.query('UPDATE conversations SET last_message_at=now() WHERE id=$1',[conversationId]);
        }
        return result.rows[0];
      });
      await activity('ticket.created',ticket.id);
      return reply.code(201).send({ ticket: { id: ticket.id, number: ticket.ticket_number, status: ticket.status } });
    }
  );

  app.post<{ Params: { id: string } }>('/public/bots/:id/feedback',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const botId = uuid.parse(req.params.id);
      const input = z.object({
        visitorId: uuid, messageId: uuid, score: z.union([z.literal(1),z.literal(-1)]),
        comment: z.string().trim().max(500).default('')
      }).strict().parse(req.body);
      const [match] = await query<{ conversation_id: string }>(
        "SELECT c.id AS conversation_id FROM conversations c JOIN messages m ON m.conversation_id=c.id WHERE c.bot_id=$1 AND c.workspace_id=$2 AND c.channel='web' AND c.thread_key=$3 AND m.id=$4 AND m.sender='ai'",
        [botId,WORKSPACE_ID,input.visitorId,input.messageId]);
      if (!match) return reply.code(404).send({ error: 'Assistant response not found for this visitor.' });
      const [saved] = await query<{ id: string }>(
        "INSERT INTO message_feedback(workspace_id,bot_id,conversation_id,message_id,visitor_id,score,comment) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(message_id,visitor_id) DO UPDATE SET score=excluded.score,comment=excluded.comment,updated_at=now() RETURNING id",
        [WORKSPACE_ID,botId,match.conversation_id,input.messageId,input.visitorId,input.score,input.comment]);
      await activity('feedback.created',saved.id);
      return { received: true };
    }
  );
}

export async function supportRoutes(app: FastifyInstance) {
  app.addHook('preHandler',requireAdmin);

  app.get('/tickets',async req => {
    const filters = z.object({
      status: z.enum(['open','in_progress','resolved','closed','all']).default('all'),
      search: z.string().trim().max(140).default('')
    }).parse(req.query);
    const tickets = await query(
      "SELECT t.id,t.ticket_number::text,t.bot_id,t.conversation_id,t.contact_name,t.contact_email,t.subject,t.description,t.status,t.priority,t.source,t.assigned_to,t.created_at,t.updated_at,b.name AS bot_name,u.email AS assignee_email,(SELECT count(*)::integer FROM ticket_notes n WHERE n.ticket_id=t.id) AS note_count FROM tickets t JOIN bots b ON b.id=t.bot_id LEFT JOIN users u ON u.id=t.assigned_to WHERE t.workspace_id=$1 AND ($2='all' OR t.status=$2) AND ($3='' OR t.subject ILIKE '%' || $3 || '%' OR t.contact_name ILIKE '%' || $3 || '%' OR t.contact_email ILIKE '%' || $3 || '%') ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,t.updated_at DESC LIMIT 200",
      [WORKSPACE_ID,filters.status,filters.search]);
    return { tickets };
  });

  app.get('/tickets/export.csv',async (req,reply) => {
    ensureAdmin(req);
    const tickets = await query<{
      ticket_number: string; subject: string; contact_name: string; contact_email: string;
      status: string; priority: string; source: string; created_at: string; updated_at: string;
    }>(
      "SELECT ticket_number::text,subject,contact_name,contact_email,status,priority,source,created_at::text,updated_at::text FROM tickets WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 10000",
      [WORKSPACE_ID]);
    const escape = (value: unknown) => {
      // Avoid spreadsheet CSV formula injection when CSVs are opened in Excel or Sheets.
      const raw = String(value ?? '');
      const protectedText = /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return '"' + protectedText.replace(/"/g,'""') + '"';
    };
    const headers=['ticket_number','subject','contact_name','contact_email','status','priority','source','created_at','updated_at'];
    const csv=[headers.map(escape).join(','),...tickets.map(t=>headers.map(k=>escape(t[k as keyof typeof t])).join(','))].join('\r\n');
    return reply.type('text/csv; charset=utf-8').header('content-disposition','attachment; filename="webchatbot-tickets.csv"').send('\ufeff'+csv);
  });

  app.get<{ Params: { id: string } }>('/tickets/:id',async req => {
    await findTicket(req.params.id);
    const [ticket] = await query(
      "SELECT t.*,t.ticket_number::text AS number,b.name AS bot_name,u.email AS assignee_email FROM tickets t JOIN bots b ON b.id=t.bot_id LEFT JOIN users u ON u.id=t.assigned_to WHERE t.id=$1 AND t.workspace_id=$2",
      [req.params.id,WORKSPACE_ID]);
    const notes = await query(
      'SELECT n.id,n.body,n.created_at,u.email AS author FROM ticket_notes n JOIN users u ON u.id=n.author_id WHERE n.ticket_id=$1 ORDER BY n.created_at ASC',
      [req.params.id]);
    return { ticket, notes };
  });

  app.post('/tickets',async req => {
    const input = z.object({
      botId: uuid, conversationId: uuid.nullable().optional(),
      name: nonempty(120), email: z.string().email().max(254),
      subject: nonempty(180), description: nonempty(5000),
      priority: ticketPriority.default('normal')
    }).strict().parse(req.body);
    const [bot] = await query<{ id: string }>('SELECT id FROM bots WHERE id=$1 AND workspace_id=$2',[input.botId,WORKSPACE_ID]);
    if (!bot) throw notFound('Assistant not found.');
    if (input.conversationId) {
      const [convo] = await query<{ id: string }>(
        'SELECT id FROM conversations WHERE id=$1 AND bot_id=$2 AND workspace_id=$3',
        [input.conversationId,input.botId,WORKSPACE_ID]);
      if (!convo) throw notFound('Conversation not found for this assistant.');
    }
    const [ticket] = await query(
      "INSERT INTO tickets(workspace_id,bot_id,conversation_id,contact_name,contact_email,subject,description,priority,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'agent') RETURNING id,ticket_number::text,status",
      [WORKSPACE_ID,input.botId,input.conversationId||null,input.name,input.email,input.subject,input.description,input.priority]);
    await activity('ticket.created',ticket.id as string);
    await audit(signedIn(req).id,'ticket.create',{ ticketId: ticket.id });
    return { ticket };
  });

  app.patch<{ Params: { id: string } }>('/tickets/:id',async req => {
    await findTicket(req.params.id);
    const input=ticketChange.parse(req.body);
    const changes=Object.entries(input);
    if (!changes.length) throw Object.assign(new Error('No changes supplied.'), { statusCode: 400 });
    if (input.assignedTo) {
      const [assignee]=await query<{ id: string }>(
        'SELECT id FROM users WHERE id=$1 AND workspace_id=$2',
        [input.assignedTo,WORKSPACE_ID]);
      if (!assignee) throw notFound('Assignee not found.');
    }
    const cols:Record<string,string>={status:'status',priority:'priority',assignedTo:'assigned_to'};
    const sql='UPDATE tickets SET '+changes.map(([k],i)=>cols[k]+'=$'+(i+1)).join(',')+',updated_at=now() WHERE id=$'+(changes.length+1)+' AND workspace_id=$'+(changes.length+2)+' RETURNING id,ticket_number::text,status,priority,assigned_to';
    const [ticket]=await query(sql,[...changes.map(([,v])=>v),uuid.parse(req.params.id),WORKSPACE_ID]);
    await activity('ticket.updated',req.params.id);
    await audit(signedIn(req).id,'ticket.update',{ ticketId: req.params.id, ...input });
    return { ticket };
  });

  app.post<{ Params: { id: string } }>('/tickets/:id/notes',async req => {
    await findTicket(req.params.id);
    const input=internalNote.parse(req.body);
    const [note]=await query(
      'INSERT INTO ticket_notes(ticket_id,author_id,body) VALUES($1,$2,$3) RETURNING id,body,created_at',
      [req.params.id,signedIn(req).id,input.body]);
    await activity('ticket.note.created',req.params.id);
    return { note };
  });

  app.get<{ Params: { id: string } }>('/conversations/:id/notes',async req => {
    await findConversation(req.params.id);
    return { notes: await query(
      'SELECT n.id,n.body,n.created_at,u.email AS author FROM conversation_notes n JOIN users u ON u.id=n.author_id WHERE n.conversation_id=$1 ORDER BY n.created_at DESC LIMIT 100',
      [req.params.id]) };
  });
  app.post<{ Params: { id: string } }>('/conversations/:id/notes',async req => {
    await findConversation(req.params.id);
    const input=internalNote.parse(req.body);
    const [note]=await query(
      'INSERT INTO conversation_notes(conversation_id,author_id,body) VALUES($1,$2,$3) RETURNING id,body,created_at',
      [req.params.id,signedIn(req).id,input.body]);
    await activity('conversation.note.created',req.params.id);
    return { note };
  });
  app.patch<{ Params: { id: string } }>('/conversations/:id/labels',async req => {
    await findConversation(req.params.id);
    const input=z.object({
      tags: z.array(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,28}$/)).max(12).optional(),
      assignedTo: uuid.nullable().optional()
    }).strict().parse(req.body);
    if (input.tags === undefined && input.assignedTo === undefined) throw Object.assign(new Error('No changes supplied.'), { statusCode: 400 });
    if (input.assignedTo) {
      const [assignee]=await query<{ id: string }>(
        'SELECT id FROM users WHERE id=$1 AND workspace_id=$2',
        [input.assignedTo,WORKSPACE_ID]);
      if (!assignee) throw notFound('Assignee not found.');
    }
    const [conversation]=await query(
      'UPDATE conversations SET tags=COALESCE($1,tags),assigned_to=CASE WHEN $2::boolean THEN $3::uuid ELSE assigned_to END WHERE id=$4 AND workspace_id=$5 RETURNING id,tags,assigned_to',
      [input.tags===undefined?null:Array.from(new Set(input.tags)),input.assignedTo!==undefined,input.assignedTo??null,req.params.id,WORKSPACE_ID]);
    await activity('conversation.updated',req.params.id);
    await audit(signedIn(req).id,'conversation.labels',{ conversationId: req.params.id });
    return { conversation };
  });
  app.get('/team',async () => ({
    team: await query('SELECT id,email,role,is_active,created_at FROM users WHERE workspace_id=$1 ORDER BY created_at',[WORKSPACE_ID])
  }));
  app.post('/team',async req => {
    if(signedIn(req).role!=='owner')throw forbidden('Only the workspace owner can add team members.');
    const input=z.object({
      email: z.string().trim().email().max(254),
      role: z.enum(['admin','agent','viewer']),
      password: z.string().min(12).max(128)
    }).strict().parse(req.body);
    const [user]=await query(
      'INSERT INTO users(workspace_id,email,password_hash,role,is_active) VALUES($1,$2,$3,$4,true) RETURNING id,email,role,is_active,created_at',
      [WORKSPACE_ID,input.email.toLowerCase(),hashPassword(input.password),input.role]);
    await audit(signedIn(req).id,'team.create',{userId:user.id,role:input.role});
    await activity('team.created',user.id as string);
    return { user };
  });
  app.patch<{Params:{id:string}}>('/team/:id',async req => {
    if(signedIn(req).role!=='owner')throw forbidden('Only the workspace owner may change team accounts.');
    const memberId=uuid.parse(req.params.id);
    const input=z.object({
      role: z.enum(['admin','agent','viewer']).optional(),
      active: z.boolean().optional(),
      newPassword: z.string().min(12).max(128).optional()
    }).strict().parse(req.body);
    if(input.role===undefined&&input.active===undefined&&input.newPassword===undefined)
      throw Object.assign(new Error('No changes supplied.'),{statusCode:400});
    const [existing]=await query<{id:string;role:string}>(
      'SELECT id,role FROM users WHERE id=$1 AND workspace_id=$2',
      [memberId,WORKSPACE_ID]);
    if(!existing)throw notFound('Team member not found.');
    if(existing.role==='owner'&&(input.role!==undefined || input.active===false))
      throw forbidden('The workspace owner cannot be reassigned or deactivated.');
    const changes: Array<[string,unknown]>=[];
    if(input.role!==undefined)changes.push(['role',input.role]);
    if(input.active!==undefined)changes.push(['is_active',input.active]);
    if(input.newPassword!==undefined)changes.push(['password_hash',hashPassword(input.newPassword)]);
    const [user]=await query(
      'UPDATE users SET '+changes.map(([field],index)=>field+'=

  app.get('/quality',async () => {
    const [summary]=await query<{
      positive: string; negative: string; rated: string; unanswered: string; tickets_open: string;
    }>(
      "SELECT (SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=1)::text AS positive,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=-1)::text AS negative,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1)::text AS rated,(SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.workspace_id=$1 AND m.sender='ai' AND m.body ILIKE '%couldn''t find a reliable answer%')::text AS unanswered,(SELECT count(*) FROM tickets WHERE workspace_id=$1 AND status IN ('open','in_progress'))::text AS tickets_open",
      [WORKSPACE_ID]);
    const latest=await query(
      "SELECT f.id,f.score,f.comment,f.created_at,m.body AS answer,c.contact_name,c.channel,b.name AS bot_name FROM message_feedback f JOIN messages m ON m.id=f.message_id JOIN conversations c ON c.id=f.conversation_id JOIN bots b ON b.id=f.bot_id WHERE f.workspace_id=$1 ORDER BY f.created_at DESC LIMIT 30",
      [WORKSPACE_ID]);
    return {
      summary: Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,Number(value)])),
      latest
    };
  });
}
+(index+1)).join(',')+
        ' WHERE id=

  app.get('/quality',async () => {
    const [summary]=await query<{
      positive: string; negative: string; rated: string; unanswered: string; tickets_open: string;
    }>(
      "SELECT (SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=1)::text AS positive,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=-1)::text AS negative,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1)::text AS rated,(SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.workspace_id=$1 AND m.sender='ai' AND m.body ILIKE '%couldn''t find a reliable answer%')::text AS unanswered,(SELECT count(*) FROM tickets WHERE workspace_id=$1 AND status IN ('open','in_progress'))::text AS tickets_open",
      [WORKSPACE_ID]);
    const latest=await query(
      "SELECT f.id,f.score,f.comment,f.created_at,m.body AS answer,c.contact_name,c.channel,b.name AS bot_name FROM message_feedback f JOIN messages m ON m.id=f.message_id JOIN conversations c ON c.id=f.conversation_id JOIN bots b ON b.id=f.bot_id WHERE f.workspace_id=$1 ORDER BY f.created_at DESC LIMIT 30",
      [WORKSPACE_ID]);
    return {
      summary: Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,Number(value)])),
      latest
    };
  });
}
+(changes.length+1)+' AND workspace_id=

  app.get('/quality',async () => {
    const [summary]=await query<{
      positive: string; negative: string; rated: string; unanswered: string; tickets_open: string;
    }>(
      "SELECT (SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=1)::text AS positive,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=-1)::text AS negative,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1)::text AS rated,(SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.workspace_id=$1 AND m.sender='ai' AND m.body ILIKE '%couldn''t find a reliable answer%')::text AS unanswered,(SELECT count(*) FROM tickets WHERE workspace_id=$1 AND status IN ('open','in_progress'))::text AS tickets_open",
      [WORKSPACE_ID]);
    const latest=await query(
      "SELECT f.id,f.score,f.comment,f.created_at,m.body AS answer,c.contact_name,c.channel,b.name AS bot_name FROM message_feedback f JOIN messages m ON m.id=f.message_id JOIN conversations c ON c.id=f.conversation_id JOIN bots b ON b.id=f.bot_id WHERE f.workspace_id=$1 ORDER BY f.created_at DESC LIMIT 30",
      [WORKSPACE_ID]);
    return {
      summary: Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,Number(value)])),
      latest
    };
  });
}
+(changes.length+2)+
        ' RETURNING id,email,role,is_active,created_at',
      [...changes.map(([,value])=>value),memberId,WORKSPACE_ID]);
    if(input.active===false || input.newPassword!==undefined)
      await query('DELETE FROM sessions WHERE user_id=$1',[memberId]);
    await audit(signedIn(req).id,'team.update',{userId:memberId,fields:Object.keys(input)});
    await activity('team.updated',memberId);
    return { user };
  });

  app.get('/quality',async () => {
    const [summary]=await query<{
      positive: string; negative: string; rated: string; unanswered: string; tickets_open: string;
    }>(
      "SELECT (SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=1)::text AS positive,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1 AND score=-1)::text AS negative,(SELECT count(*) FROM message_feedback f WHERE f.workspace_id=$1)::text AS rated,(SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.workspace_id=$1 AND m.sender='ai' AND m.body ILIKE '%couldn''t find a reliable answer%')::text AS unanswered,(SELECT count(*) FROM tickets WHERE workspace_id=$1 AND status IN ('open','in_progress'))::text AS tickets_open",
      [WORKSPACE_ID]);
    const latest=await query(
      "SELECT f.id,f.score,f.comment,f.created_at,m.body AS answer,c.contact_name,c.channel,b.name AS bot_name FROM message_feedback f JOIN messages m ON m.id=f.message_id JOIN conversations c ON c.id=f.conversation_id JOIN bots b ON b.id=f.bot_id WHERE f.workspace_id=$1 ORDER BY f.created_at DESC LIMIT 30",
      [WORKSPACE_ID]);
    return {
      summary: Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,Number(value)])),
      latest
    };
  });
}
