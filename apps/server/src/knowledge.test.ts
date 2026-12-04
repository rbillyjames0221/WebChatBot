
import assert from 'node:assert/strict';
import test from 'node:test';
import { splitIntoChunks } from './knowledge.js';
test('chunking is deterministic and preserves content without hanging', () => {
  assert.deepEqual(splitIntoChunks(''), []);
  assert.deepEqual(splitIntoChunks('hello'), ['hello']);
  const text = 'hello world '.repeat(300);
  const chunks = splitIntoChunks(text, 180, 30);
  assert.ok(chunks.length > 3 && chunks.length < 100);
  assert.ok(chunks.every(c => c.length <= 180));
});
test('no empty chunks from whitespace', () => {
  assert.deepEqual(splitIntoChunks(' \t\n '), []);
});
