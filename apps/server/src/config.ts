
import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

export const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
export const STARTER_BOT_ID = '00000000-0000-4000-8000-000000000002';

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4001),
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || 'postgres://webchatbot:webchatbot@localhost:5434/webchatbot',
  adminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
  adminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
  encryptionKey: process.env.APP_ENCRYPTION_KEY || '',
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || '',
  ollamaChatModel: process.env.OLLAMA_CHAT_MODEL || '',
  ollamaEmbedModel: process.env.OLLAMA_EMBED_MODEL || '',
  openAiBaseUrl: process.env.OPENAI_COMPAT_BASE_URL || '',
  openAiKey: process.env.OPENAI_COMPAT_API_KEY || '',
  openAiModel: process.env.OPENAI_COMPAT_MODEL || '',
  qdrantUrl: process.env.QDRANT_URL || '',
  qdrantKey: process.env.QDRANT_API_KEY || '',
  allowedFeedHosts: (process.env.FEED_ALLOWED_HOSTS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean),
  metaAppSecret: process.env.META_APP_SECRET || '',
  metaVerifyToken: process.env.META_VERIFY_TOKEN || '',
  metaVersion: process.env.META_GRAPH_VERSION || 'v24.0'
};
