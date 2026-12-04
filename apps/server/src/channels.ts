
import { randomBytes } from 'node:crypto';
import { config, WORKSPACE_ID } from './config.js';
import { query } from './db.js';
import { acceptMessage, type Incoming } from './chat.js';
import { seal, unseal } from './security.js';

export type Platform = 'messenger'|'whatsapp'|'telegram';
export type ChannelConfig = { token: string; webhookSecret?: string };
export type Connection = {
  id: string; bot_id: string; name: string; channel: Platform;
  external_id: string; config_encrypted: string; enabled: boolean;
};
export type ProviderEvent = {
  channel: Platform; externalAccount: string; sender: string;
  externalId: string; eventId: string; body: string; contactName?: string;
};
export function parseMeta(payload: any): ProviderEvent[] {
  const events: ProviderEvent[] = [];
  if (payload?.object === 'page') {
    for (const entry of payload.entry || []) {
      for (const item of entry.messaging || []) {
        if (!item.sender?.id || (!item.message?.text && !item.postback?.payload) || item.message?.is_echo) continue;
        const id = item.message?.mid || item.postback?.mid;
        if (!id) continue;
        events.push({
          channel: 'messenger', externalAccount: String(entry.id),
          sender: String(item.sender.id), externalId: String(id), eventId: 'messenger:' + id,
          body: String(item.message?.text || item.postback?.payload).slice(0, 4000)
        });
      }
    }
  }
  if (payload?.object === 'whatsapp_business_account') {
    for (const entry of payload.entry || [])
      for (const change of entry.changes || []) {
        const value = change.value || {};
        const account = value.metadata?.phone_number_id;
        for (const item of value.messages || []) {
          const text = item.text?.body || item.button?.text ||
            item.interactive?.button_reply?.title || item.interactive?.list_reply?.title;
          if (!account || !item.from || !item.id || !text) continue;
          const contact = (value.contacts || []).find((c: any) => c.wa_id === item.from);
          events.push({
            channel: 'whatsapp', externalAccount: String(account), sender: String(item.from),
            externalId: String(item.id), eventId: 'whatsapp:' + item.id,
            body: String(text).slice(0, 4000), contactName: contact?.profile?.name
          });
        }
      }
  }
  return events;
}
export function parseTelegram(body: any, connectionId: string): ProviderEvent | null {
  const item = body?.message || body?.edited_message || body?.callback_query?.message;
  const text = body?.message?.text || body?.edited_message?.text || body?.callback_query?.data;
  const sender = body?.message?.from || body?.edited_message?.from || body?.callback_query?.from;
  if (body?.update_id == null || item?.chat?.id == null || !text || !sender || sender.is_bot) return null;
  return {
    channel: 'telegram', externalAccount: connectionId, sender: String(item.chat.id),
    externalId: String(body.update_id), eventId: 'telegram:' + connectionId + ':' + body.update_id,
    body: String(text).slice(0, 4000), contactName: sender.first_name || sender.username || 'Telegram user'
  };
}
export async function persistProviderEvents(events: ProviderEvent[]): Promise<number> {
  let processed = 0;
  for (const event of events) {
    const [conn] = await query<Connection>(
      'SELECT * FROM connections WHERE channel=$1 AND external_id=$2 AND enabled=true',
      [event.channel, event.externalAccount]);
    if (!conn) continue;
    const input: Incoming = {
      botId: conn.bot_id, channel: event.channel, connectionId: conn.id,
      threadKey: conn.id + ':' + event.sender, recipient: event.sender,
      externalId: event.externalId, eventId: event.eventId,
      contactName: event.contactName || event.channel + ' contact', body: event.body
    };
    const result = await acceptMessage(input);
    if (result) processed++;
  }
  return processed;
}
export async function createConnection(botId: string, input: {
  channel: Platform; name: string; externalId: string; token: string;
}) {
  const webhookSecret = input.channel === 'telegram' ? randomBytes(24).toString('hex') : undefined;
  const encrypted = seal({ token: input.token, webhookSecret });
  const [row] = await query<{ id: string; channel: string; name: string; external_id: string; enabled: boolean }>(
    'INSERT INTO connections(workspace_id,bot_id,channel,name,external_id,config_encrypted) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,channel,name,external_id,enabled',
    [WORKSPACE_ID, botId, input.channel, input.name, input.externalId, encrypted]);
  return row;
}
export async function registerTelegramWebhook(connectionId: string) {
  const [connection] = await query<Connection>(
    "SELECT * FROM connections WHERE id=$1 AND channel='telegram' AND workspace_id=$2",
    [connectionId, WORKSPACE_ID]);
  if (!connection) throw new Error('Telegram connection not found.');
  if (!config.publicBaseUrl.startsWith('https://'))
    throw new Error('PUBLIC_BASE_URL must be an HTTPS public hostname to register Telegram webhooks.');
  const secrets = unseal<ChannelConfig>(connection.config_encrypted);
  if (!secrets.webhookSecret) throw new Error('Telegram webhook secret missing.');
  const address = 'https://api.telegram.org/bot' + secrets.token + '/setWebhook';
  const response = await fetch(address, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      url: config.publicBaseUrl.replace(/\/$/, '') + '/webhooks/telegram/' + connection.id,
      secret_token: secrets.webhookSecret,
      allowed_updates: ['message', 'callback_query']
    }), signal: AbortSignal.timeout(15000)
  });
  const result = await response.json() as { ok: boolean; description?: string };
  if (!response.ok || !result.ok) throw new Error(result.description || 'Telegram webhook registration failed.');
  return { registered: true };
}
async function providerSend(connection: Connection, recipient: string, text: string): Promise<string> {
  const secrets = unseal<ChannelConfig>(connection.config_encrypted);
  let address = '';
  let body: unknown;
  let headers: Record<string, string> = { 'content-type': 'application/json' };
  if (connection.channel === 'telegram') {
    address = 'https://api.telegram.org/bot' + secrets.token + '/sendMessage';
    body = { chat_id: recipient, text: text.slice(0, 4096) };
  } else if (connection.channel === 'messenger') {
    address = 'https://graph.facebook.com/' + config.metaVersion + '/' + connection.external_id + '/messages';
    headers.authorization = 'Bearer ' + secrets.token;
    body = { messaging_type: 'RESPONSE', recipient: { id: recipient }, message: { text: text.slice(0, 2000) } };
  } else {
    address = 'https://graph.facebook.com/' + config.metaVersion + '/' + connection.external_id + '/messages';
    headers.authorization = 'Bearer ' + secrets.token;
    body = { messaging_product: 'whatsapp', to: recipient, type: 'text', text: { body: text.slice(0, 4096) } };
  }
  const response = await fetch(address, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20000)
  });
  const raw = await response.json() as any;
  if (!response.ok || raw.ok === false || raw.error)
    throw new Error('Provider HTTP ' + response.status + ': ' + (raw.description || raw.error?.message || 'delivery failed'));
  return String(raw.message_id || raw.result?.message_id || raw.messages?.[0]?.id || raw.recipient_id || '');
}
export async function deliverOne(): Promise<boolean> {
  const [row] = await query<{
    id: string; recipient: string; body: string; conversation_id: string;
    channel: Platform; config_encrypted: string; external_id: string; bot_id: string;
    name: string; enabled: boolean; mode: string; status: string; sender: string;
    last_customer_at: string | null; connection_id: string; attempts: number;
  }>(
    "WITH next AS (SELECT id FROM outbox WHERE ((status='queued' AND next_attempt_at<=now()) OR (status='sending' AND leased_until<now())) AND attempts<5 ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE outbox o SET status='sending',leased_until=now()+interval '90 seconds',attempts=o.attempts+1 FROM next WHERE o.id=next.id RETURNING o.id,o.recipient,o.body,o.conversation_id,o.connection_id,o.attempts",
    []);
  if (!row) return false;
  const [details] = await query<{
    channel: Platform; config_encrypted: string; external_id: string; bot_id: string; name: string;
    enabled: boolean; mode: string; status: string; sender: string; last_customer_at: string|null; id: string;
  }>(
    'SELECT co.channel,co.config_encrypted,co.external_id,co.bot_id,co.name,co.enabled,c.mode,c.status,c.last_customer_at,m.sender,co.id FROM connections co JOIN conversations c ON c.connection_id=co.id JOIN outbox o ON o.conversation_id=c.id JOIN messages m ON m.id=o.message_id WHERE o.id=$1',
    [row.id]);
  if (!details) { await query("UPDATE outbox SET status='failed',error='Connection missing' WHERE id=$1", [row.id]); return true; }
  if (!details.enabled || details.status !== 'open' || (details.sender === 'ai' && details.mode !== 'ai')) {
    await query("UPDATE outbox SET status='cancelled',error='Conversation closed or ownership changed' WHERE id=$1", [row.id]);
    return true;
  }
  if ((details.channel === 'messenger' || details.channel === 'whatsapp') &&
      (!details.last_customer_at || Date.now() - new Date(details.last_customer_at).getTime() >= 24 * 60 * 60 * 1000)) {
    await query("UPDATE outbox SET status='blocked',error='Outside the channel customer-service window' WHERE id=$1", [row.id]);
    return true;
  }
  try {
    const externalId = await providerSend({ ...details, channel: details.channel, config_encrypted: details.config_encrypted } as Connection, row.recipient, row.body);
    await query("UPDATE outbox SET status='sent',provider_message_id=$2,error=NULL,leased_until=NULL WHERE id=$1", [row.id, externalId]);
  } catch (error) {
    const message = String(error).slice(0, 500);
    const retry = row.attempts < 5 && !/\bHTTP 4\d\d\b/.test(message);
    await query(
      "UPDATE outbox SET status=$2,error=$3,leased_until=NULL,next_attempt_at=now()+($4::integer * interval '1 second') WHERE id=$1",
      [row.id, retry ? 'queued' : 'failed', message, Math.pow(2, row.attempts) * 10]);
  }
  return true;
}
