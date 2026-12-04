
import type { FastifyReply, FastifyRequest } from 'fastify';
import { query } from './db.js';
import { config } from './config.js';
import { sessionToken, tokenHash, verifyPassword } from './security.js';

export type SignedInUser = { id: string; email: string; role: string; workspace_id: string };
export async function currentUser(req: FastifyRequest): Promise<SignedInUser | null> {
  const token = req.cookies?.webchatbot_session;
  if (!token) return null;
  const users = await query<SignedInUser>(
    'SELECT u.id,u.email,u.role,u.workspace_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',
    [tokenHash(token)]);
  return users[0] || null;
}
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  const user = await currentUser(req);
  if (!user) return reply.code(401).send({ error: 'Sign in to access this workspace.' });
  (req as FastifyRequest & { admin: SignedInUser }).admin = user;
}
export function signedIn(req: FastifyRequest): SignedInUser {
  return (req as FastifyRequest & { admin: SignedInUser }).admin;
}
export async function login(email: string, password: string, reply: FastifyReply): Promise<SignedInUser | null> {
  const [row] = await query<SignedInUser & { password_hash: string }>('SELECT * FROM users WHERE email=$1', [email.toLowerCase()]);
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
