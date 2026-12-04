import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const host = 'http://127.0.0.1:4001';
const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const directory = 'docs/screenshots';
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1540, height: 970 } });
const page = await context.newPage();

async function call(method, path, data) {
  const response = await context.request.fetch(host + '/api' + path, { method, ...(data ? { data } : {}) });
  if (!response.ok()) throw Error(method + ' ' + path + ': HTTP ' + response.status() + ' ' + (await response.text()).slice(0, 300));
  return response.json();
}
async function snap(name, path, target, targetPage = page) {
  await targetPage.goto(host + path, { waitUntil: 'domcontentloaded', timeout: 30000 });
  // App initializes its active route from the URL hash at module load time.
  // A same-document hash navigation does not reconstruct that state; reload intentionally.
  await targetPage.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await targetPage.locator(target).first().waitFor({ state: 'visible', timeout: 20000 });
  await targetPage.waitForTimeout(1050);
  await targetPage.screenshot({ path: directory + '/' + name + '.png', fullPage: true, animations: 'disabled' });
  console.log('SCREENSHOT: ' + name);
}
try {
  await snap('01-landing-page', '/', '.hero h1');
  await call('POST', '/auth/login', { email, password });
  const bots = (await call('GET', '/bots')).bots;
  const id = bots[0].id;
  await call('PATCH', '/bots/' + id, {
    name: 'WebChatBot Support', description: 'Customer assistance, account questions and product documentation',
    greeting: 'Welcome! How can we help you today?'
  });
  for (const [title, content] of [
    ['Customer service handbook', 'Our customer support team is available Monday through Friday from 9:00 AM to 5:00 PM. You can reach us using a support request form. Please include your order reference, a short description and screenshots where available. Requests are usually acknowledged within one business day.'],
    ['Account and billing guide', 'You can reset your password by selecting Forgot password on the sign-in page. Invoices are available under Account Settings, Billing. To dispute a charge, contact billing support with the invoice number and a description of the concern.'],
    ['Integration instructions', 'Embed the WebChatBot website chat using the JavaScript snippet from the Widget builder. Facebook Messenger, WhatsApp and Telegram require provider tokens and webhook configuration.']
  ]) await call('POST', '/bots/' + id + '/documents', { title, content });
  for (const [question, answer] of [
    ['What are your support hours?', 'Our support team is available Monday through Friday, 9:00 AM to 5:00 PM.'],
    ['How do I reset my password?', 'Choose Forgot password on the sign-in page and follow the email reset instructions.'],
    ['Where can I download invoices?', 'Visit Account Settings > Billing to view and download your invoices.']
  ]) await call('POST', '/bots/' + id + '/faqs', { question, answer, approved: true });
  await call('POST', '/bots', { name: 'Admissions Assistant', description: 'Guides prospective applicants through process and requirements.' });
  await call('POST', '/bots', { name: 'Help Center Guide', description: 'Searches technical documentation and verified FAQs.' });

  let firstConversation = null;
  let firstVisitorId = null;
  let firstAiMessageId = null;
  for (const message of ['What are your support hours?', 'How do I reset my password?', 'Where can I download invoices?', 'How do I connect Telegram?']) {
    const visitorId = randomUUID();
    const answer = await call('POST', '/public/bots/' + id + '/message', { visitorId, body: message });
    if (!firstConversation) {
      firstConversation = answer.conversationId;
      firstVisitorId = visitorId;
      firstAiMessageId = answer.reply.messageId;
    }
  }
  await call('PATCH', '/conversations/' + firstConversation, { mode: 'human' });
  await call('POST', '/conversations/' + firstConversation + '/messages', { body: 'Hello! A support agent is here to help with the details.' });
  const ticket = await call('POST','/public/bots/'+id+'/tickets',{
    visitorId:firstVisitorId,name:'Avery Johnson',email:'avery@example.com',
    subject:'Application form is not loading',
    description:'When I open the application form, it does not complete loading. Please help.',
    consent:true
  });
  await call('PATCH','/tickets/'+ticket.ticket.id,{priority:'high',status:'in_progress'});
  await call('POST','/tickets/'+ticket.ticket.id+'/notes',{body:'Reproduced the issue and assigned the case to support.'});
  await call('POST','/conversations/'+firstConversation+'/notes',{body:'Staff-only: follow up on the submitted application form.'});
  await call('PATCH','/conversations/'+firstConversation+'/labels',{tags:['Application','High priority']});
  await call('POST','/public/bots/'+id+'/feedback',{
    visitorId:firstVisitorId,messageId:firstAiMessageId,score:-1,comment:'This response needs clearer application steps.'
  });
  await call('POST','/team',{
    email:'agent.demo@example.com',role:'agent',password:'synthetic-screenshot-agent-password'
  });

  const shots = [
    ['02-overview-dashboard', '/app#overview', '.stat-grid'],
    ['03-inbox', '/app#inbox', '.inbox-shell'],
    ['04-assistants', '/app#assistants', '.bot-grid'],
    ['05-knowledge', '/app#knowledge', '.data-list'],
    ['06-faq', '/app#questions', '.faq-list'],
    ['07-integrations', '/app#channels', '.form-stack'],
    ['08-widget-builder', '/app#widget', '.widget-preview-panel'],
    ['09-analytics', '/app#analytics', '.two-columns'],
    ['17-support-tickets', '/app#tickets', '.ticket-board'],
    ['18-quality-dashboard', '/app#quality', '.quality-stats'],
    ['19-team-management', '/app#team', '.team-member-list']
  ];
  for (const shot of shots) await snap(...shot);
  await snap('10-open-conversation', '/app#inbox', '.inbox-row');
  await page.locator('.inbox-row').first().click();
  await page.locator('.message-bubble').first().waitFor();
  await page.screenshot({ path: directory + '/11-conversation-detail.png', fullPage: true, animations: 'disabled' });
  await snap('20-ticket-queue','/app#tickets','.ticket-card');
  await page.locator('.ticket-card').first().click();
  await page.locator('.ticket-description').first().waitFor();
  await page.screenshot({ path: directory + '/21-ticket-detail.png', fullPage: true, animations: 'disabled' });

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const login = await mobile.request.post(host + '/api/auth/login', { data: { email, password } });
  if (!login.ok()) throw Error('Mobile login failed.');
  const mobilePage = await mobile.newPage();
  await snap('12-mobile-dashboard', '/app#overview', '.stat-grid', mobilePage);
  await snap('13-mobile-inbox', '/app#inbox', '.inbox-row', mobilePage);
  await mobilePage.locator('.inbox-row').first().click();
  await mobilePage.locator('.message-bubble').first().waitFor();
  await mobilePage.screenshot({ path: directory + '/14-mobile-conversation.png', fullPage: true, animations: 'disabled' });
  await snap('22-mobile-ticket-queue','/app#tickets','.ticket-board',mobilePage);
  await mobilePage.locator('.ticket-card').first().click();
  await mobilePage.locator('.ticket-description').first().waitFor();
  await mobilePage.screenshot({ path: directory + '/23-mobile-ticket-detail.png', fullPage: true, animations: 'disabled' });
  await mobilePage.goto(host + '/app#widget', { waitUntil: 'domcontentloaded' });
  await mobilePage.reload({ waitUntil: 'domcontentloaded' });
  await mobilePage.locator('.widget-preview-panel').waitFor();
  await mobilePage.waitForTimeout(1000);
  await mobilePage.screenshot({ path: directory + '/15-mobile-widget.png', fullPage: true, animations: 'disabled' });

  await snap('16-dark-mode', '/app#overview', '.stat-grid');
  await page.getByRole('button', { name: 'Enable dark theme' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: directory + '/16-dark-mode.png', fullPage: true, animations: 'disabled' });
  await page.goto(host+'/widget.html?bot='+encodeURIComponent(id)+'&preview=1',{waitUntil:'domcontentloaded'});
  await page.locator('#open-report').waitFor();
  await page.waitForFunction(() => {
    const text = document.getElementById('greeting')?.textContent;
    return Boolean(text && !text.includes('Connecting'));
  }, null, { timeout: 12000 });
  await page.locator('#open-report').click();
  await page.locator('#report-form').waitFor({state:'visible'});
  await page.screenshot({ path:directory+'/24-widget-report-form.png',fullPage:true,animations:'disabled' });
  console.log('SCREENSHOT: 24-widget-report-form');

  const names = [
    '01-landing-page', '02-overview-dashboard', '03-inbox', '04-assistants',
    '05-knowledge', '06-faq', '07-integrations', '08-widget-builder',
    '09-analytics', '10-open-conversation', '11-conversation-detail',
    '12-mobile-dashboard', '13-mobile-inbox', '14-mobile-conversation',
    '15-mobile-widget', '16-dark-mode',
    '17-support-tickets', '18-quality-dashboard', '19-team-management',
    '20-ticket-queue', '21-ticket-detail', '22-mobile-ticket-queue',
    '23-mobile-ticket-detail', '24-widget-report-form'
  ];
  let markdown = '# WebChatBot — running application screenshots\n\n';
  markdown += 'Actual Playwright screenshots from the compiled frontend and API with an ephemeral PostgreSQL database and synthetic demo content. NOT design renders. No live messaging provider was connected. Not proof of production readiness.\n\n';
  for (const name of names) markdown += '## ' + name.replace(/^[0-9]+-/, '').replaceAll('-', ' ') + '\n\n![' + name + '](' + name + '.png)\n\n';
  await writeFile(directory + '/README.md', markdown);
  await mobile.close();
  console.log('Captured ' + names.length + ' screenshots');
} finally {
  await context.close();
  await browser.close();
}
