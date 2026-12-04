
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}
export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, hash] = stored.split(':');
    const candidate = scryptSync(password, salt, 64);
    const original = Buffer.from(hash, 'hex');
    return candidate.length === original.length && timingSafeEqual(candidate, original);
  } catch { return false; }
}
export function sessionToken() { return randomBytes(32).toString('base64url'); }
export function tokenHash(token: string) { return createHash('sha256').update(token).digest('hex'); }

function encryptionKey(): Buffer {
  const key = Buffer.from(config.encryptionKey, 'base64');
  if (key.length !== 32) throw new Error('APP_ENCRYPTION_KEY must contain 32 random bytes encoded in base64.');
  return key;
}
export function seal(value: object): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
}
export function unseal<T = Record<string, string>>(encoded: string): T {
  const data = Buffer.from(encoded, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')) as T;
}
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function verifyMetaSignature(payload: Buffer, header: unknown): boolean {
  if (!config.metaAppSecret || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = 'sha256=' + createHmac('sha256', config.metaAppSecret).update(payload).digest('hex');
  return safeEqual(header, expected);
}
export function enforceOrigin(req: FastifyRequest, reply: FastifyReply): boolean {
  if (req.headers.origin && req.headers.origin !== config.appOrigin) {
    reply.code(403).send({ error: 'Origin is not permitted.' }); return false;
  }
  return true;
}
