/**
 * UI-only showcase for public previews with no PostgreSQL or messaging credentials.
 * No demo input is sent to a real AI model, mailbox, or external provider.
 */
import type { Bot, Conversation, Document, FAQ, Feed, Connection, Message, User } from './types';

export const demoUser: User = {
  id: 'demo-admin', email: 'preview@webchatbot.example', role: 'preview', workspace_id: 'demo-workspace'
};
export const isShowcase = () => location.pathname.startsWith('/showcase');
const first = '00000000-0000-4000-8000-000000000002';
const two = '00000000-0000-4000-8000-000000000003';
const three = '00000000-0000-4000-8000-000000000004';
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

const bots: Bot[] = [
  { id: first, name: 'WebChatBot Support', description: 'Customer assistance, account questions and product documentation',
    instructions: 'Reply using only verified support knowledge.', greeting: 'Welcome! How can we help?',
    accent: '#1b6253', allowed_origins: [], status: 'active', documents: 3, questions: 3, created_at: ago(320) },
  { id: two, name: 'Admissions Assistant', description: 'Helps applicants with requirements and common enrollment questions',
    instructions: '', greeting: 'What can I help you find?', accent: '#1b6253', allowed_origins: [], status: 'active',
    documents: 2, questions: 4, created_at: ago(240) },
  { id: three, name: 'Help Center Guide', description: 'Handles technical documentation and verified knowledge',
    instructions: '', greeting: 'Welcome to the help center.', accent: '#1b6253', allowed_origins: [],
    status: 'paused', documents: 5, questions: 2, created_at: ago(200) }
];
const documents: Document[] = [
  { id: 'doc1', title: 'Customer service handbook', source_kind: 'upload', source_url: null, status: 'ready', chunk_count: 18, created_at: ago(12) },
  { id: 'doc2', title: 'Account and billing guide', source_kind: 'manual', source_url: null, status: 'ready', chunk_count: 12, created_at: ago(16) },
  { id: 'doc3', title: 'API and integration documentation', source_kind: 'feed', source_url: 'https://example.com/docs', status: 'ready', chunk_count: 26, created_at: ago(18) }
];
const faqs: FAQ[] = [
  { id: 'faq1', question: 'What are your support hours?', answer: 'Our team is available Monday to Friday, 9:00 AM to 5:00 PM.', approved: true, created_at: ago(10) },
  { id: 'faq2', question: 'How do I reset my password?', answer: 'Choose Forgot password on the sign-in screen and follow the email reset instructions.', approved: true, created_at: ago(12) },
  { id: 'faq3', question: 'Where can I download my invoices?', answer: 'Open Account Settings, then Billing to view and download invoices.', approved: true, created_at: ago(20) }
];
const feeds: Feed[] = [
  { id: 'feed1', name: 'Help center', url: 'https://docs.example.com/help', status: 'ready', last_error: null, last_synced_at: ago(1) },
  { id: 'feed2', name: 'API reference', url: 'https://docs.example.com/api', status: 'ready', last_error: null, last_synced_at: ago(6) },
  { id: 'feed3', name: 'Customer policies', url: 'https://help.example.com/policies', status: 'pending', last_error: null, last_synced_at: null }
];
const connections: Connection[] = [
  { id: 'connection1', bot_id: first, bot_name: 'WebChatBot Support', channel: 'messenger',
    name: 'Main Facebook Page', external_id: 'DEMO_PAGE_ID', enabled: true, created_at: ago(100) },
  { id: 'connection2', bot_id: first, bot_name: 'WebChatBot Support', channel: 'whatsapp',
    name: 'WhatsApp Support', external_id: 'DEMO_PHONE_ID', enabled: true, created_at: ago(90) },
  { id: 'connection3', bot_id: first, bot_name: 'WebChatBot Support', channel: 'telegram',
    name: 'Support Telegram Bot', external_id: 'DEMO_BOT_ID', enabled: true, created_at: ago(80) }
];
const conversations: Conversation[] = [
  { id: 'chat1', bot_id: first, bot_name: 'WebChatBot Support', channel: 'messenger', mode: 'human', status: 'open',
    contact_name: 'Avery Johnson', last_message_at: ago(.1), preview: 'Could you help me find the application form?',
    tags:['Application','High priority'], assigned_to:null },
  { id: 'chat2', bot_id: first, bot_name: 'WebChatBot Support', channel: 'whatsapp', mode: 'ai', status: 'open',
    contact_name: 'Morgan Taylor', last_message_at: ago(.6), preview: 'Thank you! That answers my question.' },
  { id: 'chat3', bot_id: first, bot_name: 'WebChatBot Support', channel: 'telegram', mode: 'ai', status: 'open',
    contact_name: 'Riley Chen', last_message_at: ago(1.5), preview: 'Where can I find my invoices?' },
  { id: 'chat4', bot_id: two, bot_name: 'Admissions Assistant', channel: 'web', mode: 'ai', status: 'open',
    contact_name: 'Website visitor', last_message_at: ago(3.5), preview: 'What documents are required for registration?' },
  { id: 'chat5', bot_id: first, bot_name: 'WebChatBot Support', channel: 'web', mode: 'human', status: 'closed',
    contact_name: 'Jordan Lee', last_message_at: ago(12), preview: 'Thanks for resolving this.' }
];
const messages: Record<string, Message[]> = Object.fromEntries(conversations.map(c => [c.id, [
  { id: c.id + 'm1', sender: 'user', body: c.id === 'chat1' ? 'Hi! Could you help me find the application form?' :
    'Hello! I need some help finding information about your services.', created_at: ago(1),
    references_json: [] },
  { id: c.id + 'm2', sender: 'ai', body: 'You can find the instructions in the customer service handbook. I can connect you with our support team if you need more help. [1]',
    created_at: ago(.5),
    references_json: [{ title: 'Customer service handbook', snippet: 'Our customer support team is available Monday through Friday, 9:00 AM to 5:00 PM.' }] },
  ...(c.mode === 'human' ? [{ id: c.id + 'm3', sender: 'agent' as const,
    body: 'Hello! I am here now. What part of the process can I help you with?',
    references_json: [], created_at: ago(.2) }] : [])
]]));


const sampleTickets = [
  { id: 'sample-ticket-1', ticket_number:'1042', bot_id:first, bot_name:'WebChatBot Support',
    conversation_id:'chat1', contact_name:'Avery Johnson', contact_email:'avery@example.com',
    subject:'Application form is not loading', description:'When I open the application form, the page does not finish loading. Could someone investigate the issue?',
    status:'open', priority:'high', source:'widget', assigned_to:null, assignee_email:null,
    note_count:2, created_at:ago(1.4), updated_at:ago(.2) },
  { id:'sample-ticket-2', ticket_number:'1041', bot_id:first, bot_name:'WebChatBot Support',
    conversation_id:'chat3', contact_name:'Riley Chen', contact_email:'riley@example.com',
    subject:'Billing document request', description:'I need assistance accessing the latest billing document for my account.',
    status:'in_progress', priority:'normal', source:'agent', assigned_to:'demo-admin',
    assignee_email:'preview@webchatbot.example', note_count:1, created_at:ago(5),updated_at:ago(2) },
  { id:'sample-ticket-3', ticket_number:'1040', bot_id:two, bot_name:'Admissions Assistant',
    conversation_id:null, contact_name:'Morgan Lee', contact_email:'morgan@example.com',
    subject:'Confirm registration requirements', description:'Could the admissions team confirm the documents required for enrollment?',
    status:'resolved', priority:'low', source:'widget', assigned_to:null, assignee_email:null,
    note_count:1, created_at:ago(22), updated_at:ago(11) }
];
const sampleNotes = [
  { id:'sample-note-1', body:'Reproduced the issue and requested additional screenshots from the customer.',
    author:'preview@webchatbot.example', created_at:ago(.5) },
  { id:'sample-note-2', body:'Assigned to support to investigate the application form.',
    author:'preview@webchatbot.example', created_at:ago(1) }
];
const sampleQuality = {
  summary: {positive:27,negative:4,rated:31,unanswered:3,tickets_open:2},
  latest:[
    {id:'s-feedback-1',score:-1,comment:'This did not answer my question about the application form.',
      answer:'You can find the application guide in the help center.',contact_name:'Avery Johnson',
      channel:'messenger',bot_name:'WebChatBot Support',created_at:ago(.9)},
    {id:'s-feedback-2',score:1,comment:'Clear steps, thank you!',
      answer:'Choose Forgot password on the sign-in page and follow the email reset instructions.',
      contact_name:'Morgan Taylor',channel:'whatsapp',bot_name:'WebChatBot Support',created_at:ago(3.1)},
    {id:'s-feedback-3',score:1,comment:'',
      answer:'Open Account Settings, then Billing to download your invoices.',
      contact_name:'Riley Chen',channel:'telegram',bot_name:'WebChatBot Support',created_at:ago(6.5)}
  ]
};

const days = Array.from({ length: 13 }, (_, index) => {
  const date = new Date(Date.now() - (12 - index) * 24 * 3600_000).toISOString().slice(0, 10);
  return { date, messages: [9, 14, 11, 18, 27, 24, 19, 32, 29, 23, 38, 31, 46][index] };
});
export async function demoApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    if (path === '/auth/logout') return { ok: true } as T;
    if (method === 'POST' && path.startsWith('/playground/')) return {
      sessionId: 'sample', answer: {
        messageId: 'sample-reply', body: 'The official help guide provides the steps for this request. [1]\n\n(This is a sample answer, not generated by an AI model.)',
        references: [{ title: 'Customer service handbook', snippet: 'Please include a reference and relevant details.' }]
      }
    } as T;
    throw new Error('This is a read-only UI preview. Live actions require the full WebChatBot backend.');
  }
  let value: unknown = null;
  const clean = path.split('?')[0];
  if (clean === '/auth/me') value = { user: demoUser };
  else if (clean === '/bots') value = { bots };
  else if (clean === '/overview') value = {
    stats: { bots: bots.length, documents: documents.length, faqs: faqs.length, open_conversations: 4, needs_human: 2, failed_deliveries: 0, active_tickets: 2, rated_answers: 31 },
    recent: [
      { event_type: 'message.created', entity_id: 'chat1', created_at: ago(.1) },
      { event_type: 'conversation.updated', entity_id: 'chat1', created_at: ago(.3) },
      { event_type: 'document.added', entity_id: 'doc1', created_at: ago(1.1) },
      { event_type: 'feed.synced', entity_id: 'feed1', created_at: ago(1.8) },
      { event_type: 'bot.created', entity_id: two, created_at: ago(3.2) }
    ]
  };
  else if (/^\/bots\/[^/]+\/documents$/.test(clean)) value = { documents };
  else if (/^\/bots\/[^/]+\/faqs$/.test(clean)) value = { faqs };
  else if (/^\/bots\/[^/]+\/feeds$/.test(clean)) value = { feeds };
  else if (clean === '/connections') value = { connections };
  else if (clean === '/team') value = { team:[
    {id:'demo-admin',email:'preview@webchatbot.example',role:'owner',is_active:true,created_at:ago(460)},
    {id:'demo-team-2',email:'agent.one@example.com',role:'agent',is_active:true,created_at:ago(200)},
    {id:'demo-team-3',email:'agent.two@example.com',role:'agent',is_active:true,created_at:ago(150)},
    {id:'demo-team-4',email:'manager@example.com',role:'admin',is_active:true,created_at:ago(100)}
  ] };
  else if (clean === '/quality') value = sampleQuality;
  else if (clean === '/tickets') {
    const q = new URLSearchParams(path.split('?')[1] || '');
    const status=q.get('status')||'all'; const search=(q.get('search')||'').toLowerCase();
    value={ tickets:sampleTickets.filter(t=>(status==='all'||t.status===status)&&
      [t.subject,t.contact_name,t.contact_email].join(' ').toLowerCase().includes(search)) };
  } else if (/^\/tickets\/[^/]+$/.test(clean)) {
    const ticket=sampleTickets.find(t=>t.id===clean.split('/')[2]);
    if(!ticket)throw new Error('Preview ticket not found.');
    value={ticket,notes:sampleNotes.slice(0,ticket.note_count)};
  } else if (/^\/conversations\/[^/]+\/notes$/.test(clean)) {
    value={ notes:sampleNotes };
  }
  else if (clean === '/conversations') {
    const status = new URLSearchParams(path.split('?')[1] || '').get('status') || 'open';
    value = { conversations: conversations.filter(c => status === 'all' || c.status === status) };
  } else if (/^\/conversations\/[^/]+\/messages$/.test(clean)) {
    const conversationId = clean.split('/')[2];
    value = { messages: messages[conversationId] || [] };
  } else if (clean === '/analytics') {
    value = { daily: days,
      channels: [{ channel: 'web', conversations: 16 }, { channel: 'messenger', conversations: 12 },
        { channel: 'whatsapp', conversations: 9 }, { channel: 'telegram', conversations: 7 }],
      delivery: [{ status: 'sent', count: 62 }, { status: 'queued', count: 2 }] };
  } else if (clean === '/jobs') {
    value = { jobs: [
      { id: 'job1', type: 'sync-feed', status: 'completed', attempts: 1, last_error: null, created_at: ago(.5) },
      { id: 'job2', type: 'respond', status: 'completed', attempts: 1, last_error: null, created_at: ago(1.5) },
      { id: 'job3', type: 'index-document', status: 'completed', attempts: 1, last_error: null, created_at: ago(4) }
    ] };
  } else if (clean === '/audit') {
    value = { audit: [{ action: 'conversation.update', detail: {}, created_at: ago(.3) },
      { action: 'bot.create', detail: {}, created_at: ago(3.2) }] };
  } else if (clean === '/settings') {
    value = { provider: {
      ollama: false, openaiCompatible: false, embeddings: false, metaWebhooks: false,
      encryptConfigured: false, allowedFeedHosts: [], publicBaseUrl: location.origin
    } };
  } else {
    throw new Error('Preview content is not available for this section.');
  }
  return Promise.resolve(value as T);
}
