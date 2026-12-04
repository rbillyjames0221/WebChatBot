
import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { load } from 'cheerio';
import { config, WORKSPACE_ID } from './config.js';
import { query, transaction } from './db.js';

export type Evidence = { chunkId: string; title: string; text: string; score: number };
const collection = 'webchatbot_chunks';

export function splitIntoChunks(content: string, max = 850, overlap = 120): string[] {
  const text = content.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!text) return [];
  const result: string[] = [];
  let start = 0;
  while (start < text.length && result.length < 2000) {
    let end = Math.min(start + max, text.length);
    if (end < text.length) {
      const edge = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf(' ', end));
      if (edge > start + Math.floor(max * 0.65)) end = edge;
    }
    const part = text.slice(start, end).trim();
    if (part) result.push(part);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return result;
}

export async function addDocument(botId: string, title: string, content: string, kind: string, sourceUrl?: string) {
  const sanitized = content.replace(/\u0000/g, '').trim().slice(0, 2_000_000);
  if (sanitized.length < 5) throw new Error('Document has no extractable text.');
  const chunks = splitIntoChunks(sanitized);
  if (!chunks.length) throw new Error('Document contains no text.');
  const documentId = randomUUID();
  await transaction(async client => {
    await client.query('INSERT INTO documents(id,workspace_id,bot_id,title,content,source_kind,source_url,chunk_count) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [documentId, WORKSPACE_ID, botId, title.slice(0, 180), sanitized, kind, sourceUrl || null, chunks.length]);
    for (let n = 0; n < chunks.length; n++) {
      await client.query('INSERT INTO chunks(document_id,bot_id,ordinal,content) VALUES($1,$2,$3,$4)',
        [documentId, botId, n, chunks[n]]);
    }
    if (config.qdrantUrl && config.ollamaBaseUrl && config.ollamaEmbedModel) {
      await client.query('INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)', ['index-document', JSON.stringify({ documentId })]);
    }
  });
  return { id: documentId, title, chunkCount: chunks.length };
}

async function embedding(text: string): Promise<number[]> {
  const response = await fetch(config.ollamaBaseUrl.replace(/\/$/, '') + '/api/embed', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: config.ollamaEmbedModel, input: text }), signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Embedding provider HTTP ' + response.status);
  const json = await response.json() as { embeddings?: number[][]; embedding?: number[] };
  const vector = json.embeddings?.[0] || json.embedding;
  if (!Array.isArray(vector) || !vector.length) throw new Error('Embedding provider returned no vector.');
  return vector;
}
async function qdrant(path: string, method: string, body?: unknown): Promise<any> {
  const result = await fetch(config.qdrantUrl.replace(/\/$/, '') + path, {
    method, headers: {
      'content-type': 'application/json',
      ...(config.qdrantKey ? { 'api-key': config.qdrantKey } : {})
    }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000)
  });
  if (!result.ok) throw new Error('Vector store HTTP ' + result.status + ' (' + path + ')');
  return result.json();
}
let ensuredVectorSize = 0;
async function ensureCollection(size: number) {
  if (ensuredVectorSize === size) return;
  try {
    const info = await qdrant('/collections/' + collection, 'GET');
    const existing = info?.result?.config?.params?.vectors?.size;
    if (existing && existing !== size) throw new Error('Qdrant embedding dimension changed; reindex into a new collection.');
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('HTTP 404')) throw error;
    try {
      await qdrant('/collections/' + collection, 'PUT', { vectors: { size, distance: 'Cosine' } });
    } catch (createError) {
      if (!(createError instanceof Error) || !createError.message.includes('HTTP 409')) throw createError;
    }
  }
  ensuredVectorSize = size;
}
export async function indexDocument(documentId: string) {
  if (!config.qdrantUrl || !config.ollamaBaseUrl || !config.ollamaEmbedModel) return;
  const rows = await query<{ id: string; bot_id: string; content: string }>(
    'SELECT id,bot_id,content FROM chunks WHERE document_id=$1 ORDER BY ordinal', [documentId]);
  for (const row of rows) {
    const vector = await embedding(row.content);
    await ensureCollection(vector.length);
    await qdrant('/collections/' + collection + '/points?wait=true', 'PUT', {
      points: [{ id: row.id, vector, payload: { bot_id: row.bot_id, document_id: documentId } }]
    });
  }
}

export async function retrieve(botId: string, question: string): Promise<Evidence[]> {
  const lexical = await query<{ id: string; title: string; content: string; score: number }>(
    "SELECT c.id,d.title,c.content,ts_rank_cd(to_tsvector('simple',c.content),plainto_tsquery('simple',$2)) AS score FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.bot_id=$1 AND to_tsvector('simple',c.content) @@ plainto_tsquery('simple',$2) ORDER BY score DESC LIMIT 7",
    [botId, question.slice(0, 500)]);
  const found = new Map<string, Evidence>();
  for (const row of lexical)
    found.set(row.id, { chunkId: row.id, title: row.title, text: row.content, score: Number(row.score) });
  if (config.qdrantUrl && config.ollamaBaseUrl && config.ollamaEmbedModel) {
    try {
      const vector = await embedding(question);
      const hits = await qdrant('/collections/' + collection + '/points/search', 'POST', {
        vector, limit: 7, with_payload: false,
        filter: { must: [{ key: 'bot_id', match: { value: botId } }] }
      }) as { result?: Array<{ id: string; score: number }> };
      const ids = (hits.result || []).map(hit => String(hit.id));
      if (ids.length) {
        const actual = await query<{ id: string; title: string; content: string }>(
          'SELECT c.id,d.title,c.content FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.id=ANY($1::uuid[]) AND c.bot_id=$2',
          [ids, botId]);
        for (const row of actual) {
          const rank = hits.result?.find(h => String(h.id) === row.id)?.score || 0;
          const prev = found.get(row.id);
          found.set(row.id, { chunkId: row.id, title: row.title, text: row.content, score: (prev?.score || 0) + Number(rank) + 1 });
        }
      }
    } catch (error) {
      console.warn('Semantic retrieval unavailable; lexical retrieval retained:', error);
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, 5);
}

const blocked = new BlockList();
for (const [range, prefix] of [
  ['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8],
  ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24],
  ['192.168.0.0',16], ['198.18.0.0',15], ['224.0.0.0',4], ['240.0.0.0',4]
] as const) blocked.addSubnet(range, prefix, 'ipv4');
for (const [range, prefix] of [['::',128], ['::1',128], ['fc00::',7], ['fe80::',10], ['ff00::',8]] as const)
  blocked.addSubnet(range, prefix, 'ipv6');

export function validateFeedUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || isIP(url.hostname))
    throw new Error('Feeds require a public HTTPS hostname on the standard port.');
  if (!config.allowedFeedHosts.includes(url.hostname.toLowerCase()))
    throw new Error('Hostname is not in FEED_ALLOWED_HOSTS.');
  return url;
}
export async function downloadFeed(rawUrl: string): Promise<{ title: string; content: string }> {
  const url = validateFeedUrl(rawUrl);
  const records = await lookup(url.hostname, { all: true });
  const safe = records.find(r => !blocked.check(r.address, r.family === 4 ? 'ipv4' : 'ipv6'));
  if (!safe) throw new Error('Feed host resolves only to disallowed IP addresses.');
  const html = await new Promise<string>((resolve, reject) => {
    const req = httpsRequest({
      hostname: safe.address, port: 443, servername: url.hostname, path: url.pathname + url.search,
      headers: { Host: url.host, Accept: 'text/html,text/plain;q=0.9', 'User-Agent': 'WebChatBot-Feed/1.0' },
      timeout: 10000, method: 'GET'
    }, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('Feed HTTP ' + res.statusCode)); return; }
      const kind = String(res.headers['content-type'] || '');
      if (!/text\/html|text\/plain|application\/xhtml\+xml/.test(kind)) {
        res.resume(); reject(new Error('Only text and HTML feeds are supported.')); return;
      }
      const parts: Buffer[] = []; let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1024 * 1024) { req.destroy(new Error('Feed exceeds 1 MiB limit.')); return; }
        parts.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Feed request timed out.')));
    req.on('error', reject);
    req.end();
  });
  const $ = load(html);
  $('script,style,nav,footer,header,noscript,form').remove();
  const title = ($('title').first().text() || url.hostname).trim();
  const content = ($('main').text() || $('article').text() || $('body').text() || html)
    .replace(/\s+/g, ' ').trim().slice(0, 400000);
  if (content.length < 30) throw new Error('Feed produced insufficient text.');
  return { title, content };
}

/**
 * Delete authoritative content and schedule deletion of derived Qdrant points
 * in the SAME PostgreSQL transaction. Retrieval always revalidates existence.
 */
export async function removeDocument(documentId: string): Promise<boolean> {
  return transaction(async client => {
    const record = await client.query<{ id: string }>(
      'SELECT id FROM documents WHERE id=$1 AND workspace_id=$2 FOR UPDATE', [documentId, WORKSPACE_ID]);
    if (!record.rowCount) return false;
    const chunks = await client.query<{ id: string }>(
      'SELECT id FROM chunks WHERE document_id=$1', [documentId]);
    await client.query('DELETE FROM documents WHERE id=$1 AND workspace_id=$2', [documentId, WORKSPACE_ID]);
    const chunkIds = chunks.rows.map(chunk => chunk.id);
    if (chunkIds.length) {
      await client.query('INSERT INTO jobs(type,payload) VALUES($1,$2::jsonb)',
        ['delete-embeddings', JSON.stringify({ chunkIds })]);
    }
    return true;
  });
}

export async function deleteVectorPoints(chunkIds: string[]) {
  if (!chunkIds.length) return;
  if (!config.qdrantUrl) throw new Error('Qdrant must be configured before deleting stored vectors.');
  for (let pos = 0; pos < chunkIds.length; pos += 96) {
    try {
      await qdrant('/collections/' + collection + '/points/delete?wait=true', 'POST', {
        points: chunkIds.slice(pos, pos + 96)
      });
    } catch (error) {
      // The collection may not exist on a first install with no embeddings.
      // In that case, there are no vector points to remove.
      if (error instanceof Error && error.message.includes('HTTP 404')) return;
      throw error;
    }
  }
}

export async function syncFeed(feedId: string) {
  const [feed] = await query<{ id: string; bot_id: string; url: string; name: string }>(
    'SELECT id,bot_id,url,name FROM feeds WHERE id=$1', [feedId]);
  if (!feed) throw new Error('Feed not found.');
  await query('UPDATE feeds SET last_attempted_at=now() WHERE id=$1', [feedId]);
  try {
    const { content } = await downloadFeed(feed.url);
    const [existing] = await query<{ id: string; content: string }>(
      'SELECT id,content FROM documents WHERE bot_id=$1 AND source_kind=$2 AND source_url=$3 LIMIT 1',
      [feed.bot_id, 'feed', feed.url]);
    if (!existing || existing.content !== content) {
      await addDocument(feed.bot_id, feed.name, content, 'feed', feed.url);
      if (existing) await removeDocument(existing.id);
    }
    await query("UPDATE feeds SET status='ready',last_synced_at=now(),last_error=NULL WHERE id=$1", [feedId]);
  } catch (error) {
    await query("UPDATE feeds SET status='error',last_error=$2 WHERE id=$1", [feedId, String(error).slice(0, 400)]);
    throw error;
  }
}
