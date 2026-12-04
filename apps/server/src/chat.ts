
import { randomUUID } from 'node:crypto';
import { WORKSPACE_ID } from './config.js';
import { activity, query, transaction } from './db.js';
import { retrieve, type Evidence } from './knowledge.js';
import { answerWithEvidence } from './model.js';

export type Incoming = {
  botId: string; channel: 'web'|'playground'|'messenger'|'whatsapp'|'telegram';
  threadKey: string; body: string; connectionId?: string; recipient?: string;
  externalId?: string; eventId?: string; contactName?: string;
};
export async function acceptMessage(input: Incoming): Promise<{ conversationId: string; messageId: string } | null> {
  if (!input.body.trim() || input.body.length > 4000) throw new Error('Message must have between 1 and 4000 characters.');
  const [bot] = await query<{ id: string; status: string }>(
    'SELECT id,status FROM bots WHERE id=$1 AND workspace_id=$2', [input.botId, WORKSPACE_ID]);
  if (!bot || bot.status !== 'active') throw new Error('Assistant not available.');
  const result = await transaction(async client => {
    if (input.eventId) {
      const receipt = await client.query(
        'INSERT INTO inbound_events(channel,provider_event_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',
        [input.channel, input.eventId]);
      if (!receipt.rowCount) return null;
    }
    const convo = await client.query<{ id: string }>(
      "INSERT INTO conversations(workspace_id,bot_id,connection_id,channel,thread_key,contact_name,external_recipient,last_customer_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(bot_id,channel,thread_key) DO UPDATE SET last_customer_at=now(),last_message_at=now(),status='open' RETURNING id",
      [WORKSPACE_ID, input.botId, input.connectionId || null, input.channel, input.threadKey,
        input.contactName || 'Visitor', input.recipient || null]);
    const conversationId = convo.rows[0].id;
    const message = await client.query<{ id: string }>(
      'INSERT INTO messages(conversation_id,sender,body,external_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
      [conversationId, 'user', input.body.trim(), input.externalId || null]);
    if (!message.rowCount) return null;
    const messageId = message.rows[0].id;
    if (input.channel !== 'web' && input.channel !== 'playground') {
      await client.query('INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)',
        ['respond', JSON.stringify({ conversationId, messageId })]);
    }
    return { conversationId, messageId };
  });
  if (result) await activity('message.created', result.conversationId);
  return result;
}
type BotConversation = {
  id: string; bot_id: string; name: string; instructions: string;
  mode: string; status: string; connection_id: string | null; external_recipient: string | null;
};
export async function respondConversation(conversationId: string, inReplyTo: string) {
  const [convo] = await query<BotConversation>(
    'SELECT c.*,b.name,b.instructions FROM conversations c JOIN bots b ON b.id=c.bot_id WHERE c.id=$1',
    [conversationId]);
  if (!convo || convo.mode !== 'ai' || convo.status !== 'open') return null;
  const [userMessage] = await query<{ body: string }>(
    "SELECT body FROM messages WHERE id=$1 AND conversation_id=$2 AND sender='user'", [inReplyTo, conversationId]);
  if (!userMessage) return null;
  const question = userMessage.body;
  const [faq] = await query<{ question: string; answer: string }>(
    "SELECT question,answer FROM faqs WHERE bot_id=$1 AND approved=true AND regexp_replace(lower(trim(question)),'\\s+',' ','g')=regexp_replace(lower(trim($2)),'\\s+',' ','g') ORDER BY created_at DESC LIMIT 1",
    [convo.bot_id, question]);
  let evidence: Evidence[] = [];
  let response: string;
  if (faq) {
    response = faq.answer;
  } else {
    evidence = await retrieve(convo.bot_id, question);
    const recent = await query<{ sender: string; body: string }>(
      "SELECT sender,body FROM messages WHERE conversation_id=$1 AND id<>$2 AND sender IN ('user','ai','agent') ORDER BY created_at DESC LIMIT 8",
      [conversationId,inReplyTo]);
    response = await answerWithEvidence(convo, question, evidence, recent.reverse());
  }
  const references = faq ? [{ title: 'Approved Q&A', snippet: faq.question }] :
    evidence.map(e => ({ title: e.title, documentId: e.chunkId, snippet: e.text.slice(0, 180) }));
  const saved = await transaction(async client => {
    const current = await client.query<{ mode: string; status: string; connection_id: string | null; external_recipient: string | null }>(
      'SELECT mode,status,connection_id,external_recipient FROM conversations WHERE id=$1 FOR UPDATE', [conversationId]);
    if (current.rows[0]?.mode !== 'ai' || current.rows[0]?.status !== 'open') return null;
    const existing = await client.query("SELECT id FROM messages WHERE in_reply_to=$1 AND sender='ai'", [inReplyTo]);
    if (existing.rowCount) return null;
    const message = await client.query<{ id: string }>(
      'INSERT INTO messages(conversation_id,sender,body,references_json,in_reply_to) VALUES($1,$2,$3,$4::jsonb,$5) RETURNING id',
      [conversationId, 'ai', response, JSON.stringify(references), inReplyTo]);
    const messageId = message.rows[0].id;
    if (current.rows[0].connection_id && current.rows[0].external_recipient) {
      await client.query('INSERT INTO outbox(connection_id,conversation_id,message_id,recipient,body) VALUES($1,$2,$3,$4,$5)',
        [current.rows[0].connection_id, conversationId, messageId, current.rows[0].external_recipient, response]);
    }
    await client.query('UPDATE conversations SET last_message_at=now() WHERE id=$1', [conversationId]);
    return { messageId, body: response, references };
  });
  if (saved) await activity('message.created', conversationId);
  return saved;
}
export async function sendAgentMessage(conversationId: string, body: string) {
  if (!body.trim() || body.length > 4000) throw new Error('Message must have between 1 and 4000 characters.');
  const sent = await transaction(async client => {
    const current = await client.query<{ id: string; status: string; connection_id: string | null; external_recipient: string | null }>(
      'SELECT * FROM conversations WHERE id=$1 AND workspace_id=$2 FOR UPDATE', [conversationId, WORKSPACE_ID]);
    const convo = current.rows[0];
    if (!convo || convo.status !== 'open') throw new Error('Conversation is closed or missing.');
    const message = await client.query<{ id: string }>(
      'INSERT INTO messages(conversation_id,sender,body) VALUES($1,$2,$3) RETURNING id',
      [conversationId, 'agent', body.trim()]);
    if (convo.connection_id && convo.external_recipient)
      await client.query('INSERT INTO outbox(connection_id,conversation_id,message_id,recipient,body) VALUES($1,$2,$3,$4,$5)',
        [convo.connection_id, conversationId, message.rows[0].id, convo.external_recipient, body.trim()]);
    await client.query('UPDATE conversations SET last_message_at=now() WHERE id=$1', [conversationId]);
    return message.rows[0].id;
  });
  await activity('message.created', conversationId);
  return { id: sent };
}
