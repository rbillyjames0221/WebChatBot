
import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword, safeEqual } from './security.js';
test('passwords are salted and compared without plain text storage', () => {
  const a = hashPassword('a long safe password');
  const b = hashPassword('a long safe password');
  assert.notEqual(a, b);
  assert.equal(verifyPassword('a long safe password', a), true);
  assert.equal(verifyPassword('incorrect', a), false);
});
test('constant time comparison handles mismatched lengths', () => {
  assert.equal(safeEqual('a', 'abc'), false);
  assert.equal(safeEqual('correct', 'correct'), true);
});
