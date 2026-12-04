
export type User = { id: string; email: string; role: string; workspace_id: string };
export type Bot = {
  id: string; name: string; description: string; instructions: string; greeting: string;
  accent: string; allowed_origins: string[]; status: 'active'|'paused';
  documents?: number; questions?: number; created_at: string;
};
export type Conversation = {
  id: string; bot_id: string; bot_name: string; channel: string; mode: 'ai'|'human';
  status: 'open'|'closed'; contact_name: string; last_message_at: string; preview: string | null;
  tags?: string[]; assigned_to?: string|null; assignee_email?: string|null;
};
export type Message = {
  id: string; sender: 'user'|'ai'|'agent'|'system'; body: string;
  references_json: Array<{ title: string; snippet?: string; documentId?: string }>; created_at: string;
};
export type Document = {
  id: string; title: string; source_kind: string; source_url: string|null; status: string;
  chunk_count: number; created_at: string;
};
export type FAQ = {
  id: string; question: string; answer: string; approved: boolean; created_at: string;
};
export type Feed = {
  id: string; name: string; url: string; status: string; last_error: string|null;
  last_synced_at: string|null;
};
export type Connection = {
  id: string; bot_id: string; bot_name: string; channel: 'messenger'|'whatsapp'|'telegram';
  name: string; external_id: string; enabled: boolean; created_at: string;
};
export type ViewProps = {
  botId: string; bots: Bot[]; revision: number;
  notify: (text: string) => void; refresh: () => void;
  navigate: (page: string) => void;
};
