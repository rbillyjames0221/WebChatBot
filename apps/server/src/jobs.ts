
import { query } from './db.js';
import { respondConversation } from './chat.js';
import { indexDocument, syncFeed, deleteVectorPoints } from './knowledge.js';
import { deliverOne } from './channels.js';

type Job = { id: string; type: string; payload: Record<string, string>; attempts: number };
export async function runJobOnce(): Promise<boolean> {
  const [job] = await query<Job>(
    "WITH next AS (SELECT id FROM jobs WHERE ((status='queued' AND run_after<=now()) OR (status='running' AND leased_until<now())) AND attempts<5 ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE jobs j SET status='running',leased_until=now()+interval '2 minutes',attempts=j.attempts+1 FROM next WHERE j.id=next.id RETURNING j.id,j.type,j.payload,j.attempts"
  );
  if (!job) return false;
  try {
    if (job.type === 'respond') await respondConversation(job.payload.conversationId, job.payload.messageId);
    else if (job.type === 'index-document') await indexDocument(job.payload.documentId);
    else if (job.type === 'sync-feed') await syncFeed(job.payload.feedId);
    else if (job.type === 'delete-embeddings') await deleteVectorPoints(job.payload.chunkIds as unknown as string[]);
    else throw new Error('Unsupported job: ' + job.type);
    await query("UPDATE jobs SET status='completed',leased_until=NULL,last_error=NULL WHERE id=$1", [job.id]);
  } catch (error) {
    console.error('Worker job failed:', job.id, error);
    await query(
      "UPDATE jobs SET status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'queued' END,leased_until=NULL,last_error=$2,run_after=now()+($3::integer * interval '1 second') WHERE id=$1",
      [job.id, String(error).slice(0, 600), Math.pow(2, job.attempts) * 15]);
  }
  return true;
}
export async function enqueueDueFeeds() {
  const rows = await query<{ id: string }>(
    "SELECT f.id FROM feeds f WHERE (f.last_attempted_at IS NULL OR f.last_attempted_at < now() - interval '24 hours') AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.type='sync-feed' AND j.payload->>'feedId'=f.id::text AND j.status IN ('queued','running')) LIMIT 50"
  );
  for (const row of rows) await query(
    'INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)', ['sync-feed', JSON.stringify({ feedId: row.id })]);
}
export async function workerTick(): Promise<void> {
  if (await runJobOnce()) return;
  await deliverOne();
}
