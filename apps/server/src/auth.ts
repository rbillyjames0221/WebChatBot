
import type { FastifyReply, FastifyRequest } from 'fastify';
import { query } from './db.js';
import { config } from './config.js';
import { sessionToken, tokenHash, verifyPassword } from './security.js';

export type SignedInUser = { id: string; email: string; role: string; workspace_id: string };
export async function currentUser(req: FastifyRequest): Promise<SignedInUser | null> {
  const token = req.cookies?.webchatbot_session;
  if (!token) return null;
  const users = await query<SignedInUser>(
    'SELECT u.id,u.email,u.role,u.workspace_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true',
    [tokenHash(token)]);
  return users[0] || null;
}
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  const user = await currentUser(req);
  if (!user) return reply.code(401).send({ error: 'Sign in to access this workspace.' });
  if (!['owner','admin','agent','viewer'].includes(user.role))
    return reply.code(403).send({ error: 'Account role is not authorized.' });
  const write = ['POST','PATCH','PUT','DELETE'].includes(req.method);
  if (write && user.role === 'viewer')
    return reply.code(403).send({ error: 'This account has read-only access.' });
  if (write && user.role === 'agent' &&
      !/^\/api\/(tickets(?:\/|$)|conversations(?:\/|$)|playground(?:\/|$))/.test(req.url))
    return reply.code(403).send({ error: 'Only workspace administrators may change assistant configuration.' });
  (req as FastifyRequest & { admin: SignedInUser }).admin = user;
}
export function signedIn(req: FastifyRequest): SignedInUser {
  return (req as FastifyRequest & { admin: SignedInUser }).admin;
}
export async function login(email: string, password: string, reply: FastifyReply): Promise<SignedInUser | null> {
  const [row] = await query<SignedInUser & { password_hash: string }>('SELECT * FROM users WHERE email=$1 AND is_active=true', [email.toLowerCase()]);
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  const token = sessionToken();
  await query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')", [tokenHash(token), row.id]);
  reply.setCookie('webchatbot_session', token, {
    httpOnly: true, sameSite: 'lax', secure: config.nodeEnv === 'production',
    path: '/', maxAge: 7 * 24 * 60 * 60
  });
  return { id: row.id, email: row.email, role: row.role, workspace_id: row.workspace_id };
}
export async function logout(req: FastifyRequest, reply: FastifyReply) {
  if (req.cookies?.webchatbot_session)
    await query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash(req.cookies.webchatbot_session)]);
  reply.clearCookie('webchatbot_session', { path: '/' });
}
