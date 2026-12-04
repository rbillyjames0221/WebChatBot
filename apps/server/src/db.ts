
import pg, { type PoolClient, type QueryResultRow } from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config, STARTER_BOT_ID, WORKSPACE_ID } from './config.js';
import { hashPassword } from './security.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 16, idleTimeoutMillis: 30000 });

export async function query<T extends QueryResultRow = QueryResultRow>(sql: string, args: unknown[] = []): Promise<T[]> {
  const result = await pool.query<T>(sql, args);
  return result.rows;
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate() {
  const filename = fileURLToPath(new URL('../schema.sql', import.meta.url));
  const schema = readFileSync(filename, 'utf8');
  await pool.query(schema);
  await query('INSERT INTO workspaces(id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING', [WORKSPACE_ID, 'Default workspace']);
  await query("INSERT INTO bots(id,workspace_id,name,description,instructions) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
    [STARTER_BOT_ID, WORKSPACE_ID, 'Support Assistant', 'Your first grounded AI assistant', 'Answer only using the approved knowledge. If the answer is not found, offer a human handoff.']);
  const existing = await query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (Number(existing[0]?.count) === 0) {
    if (!config.adminEmail || config.adminPassword.length < 12) {
      throw new Error('Set BOOTSTRAP_ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters before first launch.');
    }
    await query('INSERT INTO users(workspace_id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [WORKSPACE_ID, config.adminEmail.toLowerCase(), hashPassword(config.adminPassword)]);
  }
}

export async function activity(kind: string, entityId?: string, workspaceId = WORKSPACE_ID) {
  await query('INSERT INTO activity_events(workspace_id,event_type,entity_id) VALUES($1,$2,$3)', [workspaceId, kind, entityId || null]);
}

export async function audit(userId: string | null, action: string, detail: Record<string, unknown> = {}) {
  await query('INSERT INTO audit_logs(workspace_id,user_id,action,detail) VALUES($1,$2,$3,$4::jsonb)',
    [WORKSPACE_ID, userId, action, JSON.stringify(detail)]);
}
