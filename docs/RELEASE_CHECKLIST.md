# Production readiness / scope checklist

This is a checklist, not a certification.

| Area | Implemented | Verification still required |
|---|---|---|
| Build foundation and UI | React/Vite, Fastify, PostgreSQL SQL schema, health endpoint | Green CI and actual browser/DB smoke tests |
| Admin | Bootstrap account, scrypt auth, HttpOnly session cookie | Password rotation, MFA, RBAC, multi-workspace permissions |
| Knowledge | File and manual ingestion, FAQ, opt-in HTTPS feeds, lexical/semantic retrieval | PDF/DOCX real-world corpus, cleanup, versioning, ACLs, safety review |
| AI | Local Ollama, OpenAI-compatible chat, safe fallback and references | Model benchmarking, toxicity, hallucination regression, groundedness evaluation |
| Widget | JS loader, iframe chat, history, references, responsive styles | Cross-site + keyboard/E2E, abuse prevention, customer consent and retention |
| Inbox | Stored conversations, human takeover, agent replies, SSE activity | Concurrent takeover tests, reply delivery status UI, assignment, notes and contact merge |
| Telegram | Secret-verified incoming and token-based outgoing | Register live bot, confirm callbacks, retry/backoff tests |
| Messenger | HMAC-verified inbound and outgoing API | App review, Page token scope, live echo/attachments, customer-window tests |
| WhatsApp | HMAC-verified incoming and Cloud API text replies | Meta WABA setup, template enforcement, billing and live conversation tests |
| Reliability | Worker leasing, retries, outbox, inbound event IDs | Provider reconciliation after uncertain acknowledgment, job deduplication, dead-letter UX |
| Security | Limited payloads, safe feed resolver, AES-GCM provider secrets | WAF, CSP, secure headers, audit hardening, vulnerability assessment |
| Privacy | Basic workspace audit history | Data retention/export/delete requests, DPIA/PIA, legal review, backup encryption |
| Observability | Activity stream and job log view | Metrics, traces, alert rules, database maintenance and restore drill |
| Deployment | Dockerized local services and build workflow | Public HTTPS, environment secrets, backups, scaling, load testing |

**Do not mark an area production-ready solely because code exists.** Provider credentials and external approvals are required for real integration checks. For user-facing public launch, run explicit end-to-end, stress, privacy and security tests and document results.

### Future feature milestones

- Multi-organization sign-up and full permissions model
- Visual workflow builder, reporting/ticket system, tags, SLA, agent assignment, saved replies
- Instagram and other connectors, attachments, media, voice/typing
- Scraping policies, schedule controls, content diff and approval, sitemap crawl
- Knowledge quality test sets, semantic reranker, citations to exact source pages, model routing
- Resilience: provider-specific idempotency, outbox reconciliation, deduplication under retries, dead letter replay
- Production CI/CD, monitoring, infrastructure-as-code, zero-downtime schema migrations
