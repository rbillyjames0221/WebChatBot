
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMeta, parseTelegram } from './channels.js';

test('Messenger echo ignored and dedupable message parsed', () => {
  const payload = { object: 'page', entry: [{ id: 'page123', messaging: [
    { sender: { id: 'john' }, message: { mid: 'm1', text: 'Hi' } },
    { sender: { id: 'john' }, message: { mid: 'm2', text: 'Ignore me', is_echo: true } }
  ] }] };
  const messages = parseMeta(payload);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].externalAccount, 'page123');
  assert.equal(messages[0].body, 'Hi');
});
test('WhatsApp status updates are not messages', () => {
  const payload = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { statuses: [{ id: 'one' }] } }] }] };
  assert.deepEqual(parseMeta(payload), []);
});
test('Telegram handles chat-scoped identity and secret endpoint key', () => {
  const received = parseTelegram({ update_id: 20, message: { chat: { id: 101 }, from: { first_name: 'Jay' }, text: 'Hello' } }, 'con1');
  assert.equal(received?.sender, '101');
  assert.equal(received?.eventId, 'telegram:con1:20');
});
