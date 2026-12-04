
CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  email text NOT NULL UNIQUE, password_hash text NOT NULL, role text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  name text NOT NULL, description text NOT NULL DEFAULT '', instructions text NOT NULL DEFAULT '',
  greeting text NOT NULL DEFAULT 'Hi! How can I help?', accent text NOT NULL DEFAULT '#cc5a41',
  allowed_origins text[] NOT NULL DEFAULT ARRAY[]::text[], status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id) ON DELETE CASCADE, title text NOT NULL,
  content text NOT NULL, source_kind text NOT NULL DEFAULT 'manual', source_url text,
  status text NOT NULL DEFAULT 'ready', chunk_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  bot_id uuid NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  ordinal integer NOT NULL, content text NOT NULL,
  UNIQUE(document_id, ordinal)
);
CREATE INDEX IF NOT EXISTS chunks_fts_idx ON chunks USING gin (to_tsvector('simple', content));
CREATE TABLE IF NOT EXISTS faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bot_id uuid NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id), question text NOT NULL, answer text NOT NULL,
  approved boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS feeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  url text NOT NULL, name text NOT NULL, status text NOT NULL DEFAULT 'pending',
  last_error text, last_synced_at timestamptz, last_attempted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE feeds ADD COLUMN IF NOT EXISTS last_attempted_at timestamptz;
CREATE TABLE IF NOT EXISTS connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK(channel IN ('messenger','whatsapp','telegram')),
  name text NOT NULL, external_id text NOT NULL, config_encrypted text NOT NULL,
  enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(channel, external_id)
);
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id), connection_id uuid REFERENCES connections(id),
  channel text NOT NULL, thread_key text NOT NULL, contact_name text NOT NULL DEFAULT 'Visitor',
  external_recipient text, mode text NOT NULL DEFAULT 'ai' CHECK(mode IN ('ai','human')),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  last_customer_at timestamptz, last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(bot_id, channel, thread_key)
);
CREATE INDEX IF NOT EXISTS conversations_ws_activity ON conversations(workspace_id, last_message_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK(sender IN ('user','ai','agent','system')),
  body text NOT NULL, references_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_id text, in_reply_to uuid REFERENCES messages(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS messages_external_idx ON messages(conversation_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS messages_ai_reply_idx ON messages(in_reply_to) WHERE sender = 'ai' AND in_reply_to IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id, created_at);
CREATE TABLE IF NOT EXISTS inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), channel text NOT NULL,
  provider_event_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(channel, provider_event_id)
);
CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued', attempts integer NOT NULL DEFAULT 0,
  run_after timestamptz NOT NULL DEFAULT now(), leased_until timestamptz,
  last_error text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_ready_idx ON jobs(status, run_after);
CREATE TABLE IF NOT EXISTS outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), connection_id uuid NOT NULL REFERENCES connections(id),
  conversation_id uuid NOT NULL REFERENCES conversations(id), message_id uuid NOT NULL REFERENCES messages(id),
  recipient text NOT NULL, body text NOT NULL, status text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
  provider_message_id text, error text, leased_until timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(message_id)
);
ALTER TABLE outbox ADD COLUMN IF NOT EXISTS leased_until timestamptz;
CREATE INDEX IF NOT EXISTS outbox_ready_idx ON outbox(status, next_attempt_at);
CREATE TABLE IF NOT EXISTS activity_events (
  id bigserial PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
  event_type text NOT NULL, entity_id uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_events_ws_id_idx ON activity_events(workspace_id,id);
CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
  user_id uuid REFERENCES users(id), action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);


-- Support operations, feedback and case management. All records are workspace scoped.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT ARRAY[]::text[];
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id),
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  contact_name text NOT NULL,
  contact_email text NOT NULL,
  subject text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','in_progress','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low','normal','high','urgent')),
  source text NOT NULL DEFAULT 'widget',
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_workspace_status_idx
  ON tickets(workspace_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS tickets_conversation_idx ON tickets(conversation_id);

CREATE TABLE IF NOT EXISTS ticket_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_notes_ticket_idx ON ticket_notes(ticket_id,created_at);

CREATE TABLE IF NOT EXISTS conversation_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversation_notes_conversation_idx
  ON conversation_notes(conversation_id,created_at DESC);

CREATE TABLE IF NOT EXISTS message_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  bot_id uuid NOT NULL REFERENCES bots(id),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  score smallint NOT NULL CHECK (score IN (-1,1)),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(message_id,visitor_id)
);
CREATE INDEX IF NOT EXISTS message_feedback_bot_idx ON message_feedback(bot_id,created_at DESC);

-- Staff accounts can be disabled without deleting their audit history.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
