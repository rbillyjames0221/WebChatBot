
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, pool, query } from '../src/db.js';
import { config, STARTER_BOT_ID } from '../src/config.js';

async function smoke() {
  await migrate();
  const app = await buildApp();
  try {
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().ok, true);

    const unauthenticated = await app.inject({ method: 'GET', url: '/api/bots' });
    assert.equal(unauthenticated.statusCode, 401, 'Admin data must reject anonymous sessions');
    const forbiddenOrigin = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin: 'https://attacker.example' },
      payload: { email: config.adminEmail, password: config.adminPassword }
    });
    assert.equal(forbiddenOrigin.statusCode, 403, 'Unknown browser origins must not submit admin changes');

    const login = await app.inject({
      method: 'POST', url: '/api/auth/login',
      payload: { email: config.adminEmail, password: config.adminPassword }
    });
    assert.equal(login.statusCode, 200, login.body);
    const cookieHeader = login.headers['set-cookie'];
    const cookie = (Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader || '').split(';')[0];
    assert.ok(cookie.startsWith('webchatbot_session='), 'Login must set session cookie');
    const authHeaders = { cookie };
    const bots = await app.inject({ method: 'GET', url: '/api/bots', headers: authHeaders });
    assert.equal(bots.statusCode, 200, bots.body);
    assert.ok(bots.json().bots.some((b: { id: string }) => b.id === STARTER_BOT_ID));

    const question = 'How do I submit a complaint?';
    const expectedAnswer = 'Use the verified official support contact form.';
    const faq = await app.inject({
      method: 'POST', url: '/api/bots/' + STARTER_BOT_ID + '/faqs',
      headers: authHeaders, payload: { question, answer: expectedAnswer, approved: true }
    });
    assert.equal(faq.statusCode, 200, faq.body);

    const questions = await app.inject({
      method: 'GET', url: '/api/public/bots/' + STARTER_BOT_ID + '/questions'
    });
    assert.equal(questions.statusCode, 200);
    assert.ok(questions.json().questions.includes(question));

    const document = await app.inject({
      method: 'POST', url: '/api/bots/' + STARTER_BOT_ID + '/documents',
      headers: authHeaders,
      payload: { title: 'Contact guide', content: 'You may contact our helpdesk using the official support contact form.' }
    });
    assert.equal(document.statusCode, 200, document.body);
    assert.ok(document.json().document.chunkCount > 0);
    const removed = await app.inject({
      method: 'DELETE',
      url: '/api/documents/' + document.json().document.id,
      headers: authHeaders
    });
    assert.equal(removed.statusCode, 200, removed.body);
    const remaining = await app.inject({
      method: 'GET',
      url: '/api/bots/' + STARTER_BOT_ID + '/documents',
      headers: authHeaders
    });
    assert.equal(remaining.statusCode, 200);
    assert.ok(!remaining.json().documents.some((entry: { id: string }) =>
      entry.id === document.json().document.id), 'Deleted knowledge must not remain available');

    const visitorId = randomUUID();
    const webMessage = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/message',
      payload: { visitorId, body: question }
    });
    assert.equal(webMessage.statusCode, 200, webMessage.body);
    assert.equal(webMessage.json().reply.body, expectedAnswer, 'Verified Q&A must take precedence');
    const conversationId: string = webMessage.json().conversationId;

    const history = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/history',
      payload: { visitorId }
    });
    assert.equal(history.statusCode, 200, history.body);
    assert.equal(history.json().messages.length, 2);
    assert.deepEqual(history.json().messages.map((x: { sender: string }) => x.sender), ['user','ai']);

    const takeover = await app.inject({
      method: 'PATCH', url: '/api/conversations/' + conversationId,
      headers: authHeaders, payload: { mode: 'human' }
    });
    assert.equal(takeover.statusCode, 200, takeover.body);
    assert.equal(takeover.json().conversation.mode, 'human');
    const reply = await app.inject({
      method: 'POST', url: '/api/conversations/' + conversationId + '/messages',
      headers: authHeaders, payload: { body: 'A real support agent is here now.' }
    });
    assert.equal(reply.statusCode, 200, reply.body);
    const updated = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/history',
      payload: { visitorId }
    });
    assert.equal(updated.json().messages.length, 3);
    assert.equal(updated.json().messages[2].sender, 'agent');

    const fakeMeta = await app.inject({
      method: 'POST', url: '/webhooks/meta', payload: { object: 'page', entry: [] }
    });
    assert.equal(fakeMeta.statusCode, 401, 'Unsigned Meta webhooks must be rejected');
    const missingTelegram = await app.inject({
      method: 'POST', url: '/webhooks/telegram/' + randomUUID(),
      payload: { update_id: 1 }
    });
    assert.equal(missingTelegram.statusCode, 404, 'Unconfigured Telegram endpoints must not process messages');

    const audit = await app.inject({ method: 'GET', url: '/api/audit', headers: authHeaders });
    assert.equal(audit.statusCode, 200);
    assert.ok(audit.json().audit.some((entry: { action: string }) => entry.action === 'conversation.update'));

    const feedWithoutAllowlist = await app.inject({
      method: 'POST', url: '/api/bots/' + STARTER_BOT_ID + '/feeds',
      headers: authHeaders, payload: { name: 'Unsafe internal host', url: 'https://localhost/private' }
    });
    assert.equal(feedWithoutAllowlist.statusCode, 400, 'SSRF-protected feed should reject internal hosts');


    const invalidTicket = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/tickets',
      payload: {
        visitorId, name: 'Test Visitor', email: 'test@example.org',
        subject: 'Form issue', description: 'The support form did not load.',
        consent: false
      }
    });
    assert.equal(invalidTicket.statusCode, 400, 'A customer must consent before filing a ticket.');

    const ticketCreated = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/tickets',
      payload: {
        visitorId, name: 'Test Visitor', email: 'test@example.org',
        subject: 'Form issue', description: 'The support form did not load.',
        consent: true
      }
    });
    assert.equal(ticketCreated.statusCode, 201, ticketCreated.body);
    const ticketId = ticketCreated.json().ticket.id as string;
    assert.ok(ticketCreated.json().ticket.number, 'Customer receives a report reference.');
    const ticketDetails = await app.inject({
      method: 'GET', url: '/api/tickets/' + ticketId, headers: authHeaders
    });
    assert.equal(ticketDetails.statusCode, 200, ticketDetails.body);
    assert.equal(ticketDetails.json().ticket.conversation_id, conversationId);

    const updatedTicket = await app.inject({
      method: 'PATCH', url: '/api/tickets/' + ticketId, headers: authHeaders,
      payload: { status: 'in_progress', priority: 'high', assignedTo: login.json().user.id }
    });
    assert.equal(updatedTicket.statusCode, 200, updatedTicket.body);
    assert.equal(updatedTicket.json().ticket.status, 'in_progress');

    const caseNote = await app.inject({
      method: 'POST', url: '/api/tickets/' + ticketId + '/notes', headers: authHeaders,
      payload: { body: 'Investigating customer form behavior. This note must stay private.' }
    });
    assert.equal(caseNote.statusCode, 200, caseNote.body);
    const caseAfterNote = await app.inject({
      method: 'GET', url: '/api/tickets/' + ticketId, headers: authHeaders
    });
    assert.equal(caseAfterNote.json().notes.length, 1);

    const privateConvoNote = await app.inject({
      method: 'POST', url: '/api/conversations/' + conversationId + '/notes',
      headers: authHeaders, payload: { body: 'Internal only: follow up with customer.' }
    });
    assert.equal(privateConvoNote.statusCode, 200, privateConvoNote.body);
    const withTags = await app.inject({
      method: 'PATCH', url: '/api/conversations/' + conversationId + '/labels',
      headers: authHeaders, payload: { tags: ['Needs review', 'Ticket opened'], assignedTo: login.json().user.id }
    });
    assert.equal(withTags.statusCode, 200, withTags.body);
    assert.deepEqual(withTags.json().conversation.tags, ['Needs review','Ticket opened']);
    const tagsOnly = await app.inject({
      method: 'PATCH', url: '/api/conversations/' + conversationId + '/labels',
      headers: authHeaders, payload: { tags: ['Escalated'] }
    });
    assert.equal(tagsOnly.statusCode, 200, tagsOnly.body);
    assert.equal(tagsOnly.json().conversation.assigned_to, login.json().user.id,
      'Tags-only patch must not clear agent assignment');

    const aiMessageId = webMessage.json().reply.messageId as string;
    const badFeedback = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/feedback',
      payload: { visitorId: randomUUID(), messageId: aiMessageId, score: -1 }
    });
    assert.equal(badFeedback.statusCode, 404, 'A different visitor cannot rate an unrelated thread.');
    const feedback = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/feedback',
      payload: { visitorId, messageId: aiMessageId, score: 1 }
    });
    assert.equal(feedback.statusCode, 200, feedback.body);
    const updatedFeedback = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/feedback',
      payload: { visitorId, messageId: aiMessageId, score: -1, comment: 'This did not help.' }
    });
    assert.equal(updatedFeedback.statusCode, 200, updatedFeedback.body);

    const quality = await app.inject({ method: 'GET', url: '/api/quality', headers: authHeaders });
    assert.equal(quality.statusCode, 200, quality.body);
    assert.equal(quality.json().summary.negative, 1, 'Repeated rating should update, not double count');
    assert.equal(quality.json().summary.positive, 0);
    const privateHistory = await app.inject({
      method: 'POST', url: '/api/public/bots/' + STARTER_BOT_ID + '/history',
      payload: { visitorId }
    });
    assert.equal(privateHistory.statusCode, 200);
    assert.ok(!privateHistory.json().messages.some((m: { body: string }) =>
      m.body.includes('Internal only')), 'Internal notes must never appear in public widget history');

    const caseList = await app.inject({ method: 'GET', url: '/api/tickets?status=in_progress', headers: authHeaders });
    assert.equal(caseList.statusCode, 200);
    assert.ok(caseList.json().tickets.some((t: { id: string }) => t.id === ticketId));
    const csv = await app.inject({ method: 'GET', url: '/api/tickets/export.csv', headers: authHeaders });
    assert.equal(csv.statusCode, 200);
    assert.ok(csv.body.includes('Form issue') && csv.headers['content-type']?.includes('text/csv'));


    const createdAgent = await app.inject({
      method:'POST', url:'/api/team', headers:authHeaders,
      payload:{email:'agent-unit@example.com',role:'agent',password:'strong-agent-temporary-password'}
    });
    assert.equal(createdAgent.statusCode,200,createdAgent.body);
    const agentId = createdAgent.json().user.id as string;
    assert.equal(createdAgent.json().user.role,'agent');
    assert.equal(createdAgent.body.includes('password_hash'),false,
      'Password hashes must never leave the staff API.');
    const agentLogin = await app.inject({
      method:'POST',url:'/api/auth/login',
      payload:{email:'agent-unit@example.com',password:'strong-agent-temporary-password'}
    });
    assert.equal(agentLogin.statusCode,200,agentLogin.body);
    const agentSetCookie = agentLogin.headers['set-cookie'];
    const agentCookie = (Array.isArray(agentSetCookie)?agentSetCookie[0]:agentSetCookie||'').split(';')[0];
    const agentHeaders = { cookie: agentCookie };
    const agentTickets = await app.inject({method:'GET',url:'/api/tickets',headers:agentHeaders});
    assert.equal(agentTickets.statusCode,200,'Support agent may inspect tickets.');
    const agentNote = await app.inject({
      method:'POST',url:'/api/tickets/'+ticketId+'/notes',headers:agentHeaders,
      payload:{body:'Follow-up update from a support agent.'}
    });
    assert.equal(agentNote.statusCode,200,'Support agent may update tickets.');
    const forbiddenConfig = await app.inject({
      method:'POST',url:'/api/bots',headers:agentHeaders,
      payload:{name:'Do not let agents create this assistant'}
    });
    assert.equal(forbiddenConfig.statusCode,403,'Support agents may not modify assistant configuration.');
    const agentCannotInvite = await app.inject({
      method:'POST',url:'/api/team',headers:agentHeaders,
      payload:{email:'attack@example.com',role:'admin',password:'another-long-secret'}
    });
    assert.equal(agentCannotInvite.statusCode,403,'Team administration is owner-only.');

    const createdViewer = await app.inject({
      method:'POST',url:'/api/team',headers:authHeaders,
      payload:{email:'viewer-unit@example.com',role:'viewer',password:'strong-viewer-temporary-password'}
    });
    assert.equal(createdViewer.statusCode,200,createdViewer.body);
    const viewerLogin = await app.inject({
      method:'POST',url:'/api/auth/login',
      payload:{email:'viewer-unit@example.com',password:'strong-viewer-temporary-password'}
    });
    assert.equal(viewerLogin.statusCode,200,viewerLogin.body);
    const viewerSetCookie = viewerLogin.headers['set-cookie'];
    const viewerCookie = (Array.isArray(viewerSetCookie)?viewerSetCookie[0]:viewerSetCookie||'').split(';')[0];
    const blockedViewer = await app.inject({
      method:'PATCH',url:'/api/tickets/'+ticketId,headers:{cookie:viewerCookie},
      payload:{priority:'urgent'}
    });
    assert.equal(blockedViewer.statusCode,403,'Read-only role must not mutate tickets.');

    const agentDisabled = await app.inject({
      method:'PATCH',url:'/api/team/'+agentId,headers:authHeaders,
      payload:{active:false}
    });
    assert.equal(agentDisabled.statusCode,200,agentDisabled.body);
    const revokedSession = await app.inject({method:'GET',url:'/api/tickets',headers:agentHeaders});
    assert.equal(revokedSession.statusCode,401,'Deactivating team account must revoke active sessions.');
    const disabledLogin = await app.inject({
      method:'POST',url:'/api/auth/login',
      payload:{email:'agent-unit@example.com',password:'strong-agent-temporary-password'}
    });
    assert.equal(disabledLogin.statusCode,401,'Deactivated users must not sign back in.');

    const ownerCannotDisable = await app.inject({
      method:'PATCH',url:'/api/team/'+login.json().user.id,headers:authHeaders,
      payload:{active:false}
    });
    assert.equal(ownerCannotDisable.statusCode,403,'Workspace owner cannot be deactivated.');

    console.log('PASS API integration: health, auth, origin defense, Q&A, documents, web chat, inbox takeover, agent reply, verified webhooks, audit, feed safety, tickets, ticket notes, feedback, labels, privacy and staff role enforcement');
  } finally {
    await app.close();
    await pool.end();
  }
}
smoke().catch(error => { console.error(error); process.exitCode = 1; });
