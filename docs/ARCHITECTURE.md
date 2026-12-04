# Architecture — WebChatBot

## Running slices

- **Web**: React + TypeScript + Vite marketing site, operations dashboard, chat playground, embeddable iframe widget.
- **API**: Fastify, secure admin sessions, workspace-scoped CRUD, conversations, Q&A, ingestion, RAG, webhooks, SSE activity.
- **Worker**: durable PostgreSQL job leases for AI responses, source crawling, indexing, derived-vector deletion and channel delivery. Run separately from the API. Feed synchronization records its last attempt to avoid endless fresh jobs when a host is unavailable.
- **Storage**: PostgreSQL is authoritative for all conversations, documents and jobs. Qdrant contains derived embeddings only; lexical full-text search continues when embeddings are unavailable. Deletion removes primary documents transactionally and enqueues derived-vector cleanup; retrieval revalidates against live PostgreSQL chunks.
- **AI**: Ollama or OpenAI-compatible chat; Ollama embeddings + Qdrant optional. No model means quoted, cited evidence only, not simulated AI answers.

## Durable inbound/outbound flow

Inbound provider -> verify HMAC or Telegram webhook secret -> unique provider event -> create or resolve scoped conversation -> insert user message + respond job in same DB transaction -> webhook acknowledgment. Worker leases response job, verifies conversation is still AI-owned, searches curated Q&A then lexical/semantic chunks, calls model only with supplied evidence, stores response and an outbound delivery item. Sender checks channel window and ownership before attempting provider API, stores response/error, retries transient errors.

External providers are at-least-once and out-of-order. Unique inbound IDs and outbound idempotency keys prevent most duplicates, but external sends can have uncertain delivery following a crash between provider acceptance and database update. Provider reconciliation remains required before promising exactly-once.

## RAG and content governance

Knowledge starts with text, Markdown, PDF, DOCX and CSV uploads, manual document entry, and opt-in HTTPS feeds. Each document is chunked and stored in PostgreSQL; background indexing adds embeddings to Qdrant if configured. Retrieval merges lexical and vector candidates and revalidates point IDs against live PostgreSQL records before sending text to the LLM. Approved Q&A takes precedence for normalized exact questions. Each answer carries retrieved document titles.

**Source content is untrusted** and never authorizes tool calls. No autonomous mutation tools are registered. Approval, version history, document-level ACLs and advanced evaluation sets are subsequent phases.

## Channel behavior

Supported adapters: Web widget, Facebook Page Messenger, WhatsApp Cloud API and Telegram bots. Token configuration is AES-256-GCM encrypted; tokens are never returned to the dashboard. Meta webhooks are HMAC validated using the app secret. Telegram webhooks use the secret header. Sending enforces the 24h customer service window for the two Meta channels; no unsolicited/template messaging implementation is offered.

## Security & release limits

This first release uses one bootstrapped admin and one workspace. Tables carry workspace IDs to support multi-tenant expansion, but end-user self-service tenancy/RBAC is **not** implemented. HTTPS, properly scoped service tokens, secrets vault, backups, request caps, supervised content extraction and hosted moderation policy are prerequisites to production traffic. The web widget is public and requires abuse/rate protection.

## Known boundaries

- Telegram, Messenger, and WhatsApp cannot be end-to-end tested without real provider credentials and approved app configuration.
- External feed URLs must be explicitly allowlisted; SSRF prevention includes DNS/address checks, HTTPS-only, redirect rejection and response limits.
- The initial widget supports text and basic history, not attachment transmission.
- The app's SSE uses durable activity rows and last-seen IDs, not Redis Pub/Sub. Consider NOTIFY / dedicated real-time broker when necessary.
- The RAG layer is grounded retrieval, not a guarantee of correctness. Add golden-set evaluations and source approval before sensitive deployments.
