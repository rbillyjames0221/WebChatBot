# WebChatBot

**WebChatBot** is an omnichannel, knowledge-grounded support chatbot platform. It includes a real, responsive administration dashboard and marketing website; a lightweight embeddable website chat widget; a shared AI/human inbox; document and Q&A management; opt-in web data feeds; AI playground; analytics; and initial connectors for **Facebook Messenger**, **WhatsApp Cloud API**, and **Telegram**.

> **Implementation status:** this repository is an early integrated implementation, not a security-certified or provider-approved production service. See [Scope and limitations](#scope-and-limitations) for verification requirements. It uses real database records rather than fabricated demo statistics.

## Stack

| System | Implementation |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, plain responsive CSS, Lucide |
| API | Node.js 22+, TypeScript, Fastify 5 |
| Durable data | PostgreSQL 17 |
| Semantic search | Qdrant + Ollama `nomic-embed-text`, optional |
| Grounded generation | Ollama or a configured OpenAI-compatible chat API |
| Background work | PostgreSQL leased jobs and outbound queue |
| Chat integration | Website widget; Meta Messenger and WhatsApp webhooks; Telegram Bot API |
| Design quality | `unslop-anything` detector + hand-maintained design chart |

### Working modules

- **Website:** product overview and navigation to the dashboard.
- **Dashboard:** overview with actual counts/activity, light/dark themes, responsive side navigation and mobile bottom navigation.
- **AI studio:** create/configure/pause assistants, add manual knowledge, upload PDF/DOCX/TXT/MD/CSV/JSON, manage approved answers, sync opt-in HTTPS feeds, test model responses.
- **RAG:** deterministic chunking, PostgreSQL full-text search, optional Qdrant embeddings, context-limited model prompts, responses with source references. Exact approved Q&A answers are prioritized.
- **Unified inbox:** channel/activity filters, messages and citations, human takeover/return-to-AI, outbound replies, private staff notes, searchable conversation tags and agent assignment.
- **Widget:** one-tag iframe loader, visitor history, suggestions, citations, mobile fullscreen chat, helpful/not-helpful response ratings, a support report form with explicit consent, and configurable greeting/accent.
- **Channel gateway:** authenticated Meta HMAC and Telegram secret webhooks, inbound deduplication, asynchronous responses, durable outbound delivery and basic channel-window policy.
- **Support operations:** public/customer and manual tickets, case status/priority, assignments, internal notes, CSV export, feedback analytics and a response-quality dashboard.
- **Staff access:** owner-provisioned agents, administrators and read-only viewers; server-enforced route permissions, password rotation, account deactivation and session revocation.
- **Operations:** provider configuration status, jobs/audit log, 14-day message counts, channel and delivery summaries.
- **CI:** type checks, unit tests, build and source-level `unslop-anything` quality check.

## Local quick start

**Requirements:** Node.js 22+, npm, Docker with Docker Compose. Ollama is optional for the initial UI but required for local AI generation and embedding.

1. Clone and configure:

   ```bash
   git clone https://github.com/rbillyjames0221/WebChatBot.git
   cd WebChatBot
   cp .env.example .env
   ```

   Set `BOOTSTRAP_ADMIN_EMAIL` and a **unique password of at least 12 characters** in `.env`. Generate an encryption key and put it in `APP_ENCRYPTION_KEY`:

   ```bash
   openssl rand -base64 32
   ```

2. Launch databases:

   ```bash
   docker compose up -d
   ```

   PostgreSQL listens on localhost:5434, and Qdrant on localhost:6333, for development only. Do not publish these ports directly on a production network.

3. Install dependencies, migrate schema, and run **both** API and worker:

   ```bash
   npm install
   npm run migrate
   npm run dev
   ```

   In a second terminal:

   ```bash
   npm run worker
   ```

4. Open `http://localhost:5173/` for the public website and `http://localhost:5173/app` to sign in using your bootstrap admin credentials.

The API listens on `http://localhost:4001`. `GET /api/health` is a simple process liveness check; it does not prove database, model or provider readiness.

### Configure local RAG

To use Ollama, ensure it is listening on `http://localhost:11434` and download the configured models:

```bash
ollama pull qwen2.5:7b
ollama pull nomic-embed-text
```

The example `.env` selects these by default. Set `OLLAMA_CHAT_MODEL` and `OLLAMA_EMBED_MODEL` to names already available in your Ollama installation. Existing document chunks remain text-searchable if embeddings fail. For a hosted/OpenAI-compatible chat API, configure `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, and `OPENAI_COMPAT_MODEL`; they override Ollama chat generation.

Without a working LLM, the assistant returns a **cited knowledge excerpt** instead of pretending generation worked. With no matching knowledge, it should decline rather than invent an answer.

### First assistant

1. Sign in to the dashboard. A starter **Support Assistant** exists by default.
2. Open **Knowledge base** and import a file or paste official text.
3. Add common exact answers in **Q&A library**.
4. Ask a question in **Playground**. Source references appear with responses.
5. Open **Widget builder**, customize its welcome and accent color, and preview an actual chat.
6. Copy the embed script from the widget builder into the site where you want to publish it.
7. Open **Inbox** to see the conversation, take over as a human, assign a teammate, add private notes, and tag the thread.
8. From the widget, click **File a report** to create a tracked support ticket. Visitors must consent before submitting contact information.
9. Open **Support tickets** to prioritize cases, assign a teammate, and resolve them. Use **Response quality** to review ratings and unanswered requests.
10. As owner, visit **Team access** to add agent, administrator, or viewer accounts. Share temporary passwords securely.

To publish the widget, use a public HTTPS hostname that serves `widget.js`, `widget.html` and the `/api` endpoints. If you use `allowed_origins`, list the exact website origins including scheme, e.g. `https://support.example.com`.

## Messaging channels

Every external channel uses a single existing assistant, but has its own encrypted credentials and provider webhook setup. Incoming messages are normalized into conversations in the same inbox. **Do not commit provider tokens.**

### Telegram

- Create a Telegram bot using BotFather; keep its token secure.
- Add a Telegram connection under **Integrations** with that token and its bot identifier.
- Expose the API via public HTTPS, configure `PUBLIC_BASE_URL`, then click **Register webhook**. This calls the Telegram `setWebhook` endpoint with a per-connection secret.
- Verify inbound and outbound delivery with a real Telegram account.

### Facebook Messenger

- Create a Meta developer app, connect your Facebook Page, obtain the required permissions and a Page access token.
- Configure `META_APP_SECRET` and `META_VERIFY_TOKEN` on the API.
- In the Meta app, configure the webhook `https://YOUR_HOST/webhooks/meta`, its verify token, appropriate subscribed events, and the Page subscription.
- Add a **Messenger** connection with the **Page ID** and **Page access token**.
- Page review, business verification and permissions are controlled by Meta; this project cannot provision them automatically.

### WhatsApp Cloud API

- Set up a WhatsApp Business Platform account, obtain the **Phone Number ID** and Cloud API access token.
- Configure Meta webhooks at `https://YOUR_HOST/webhooks/meta` with the same app-secret and verify-token procedure.
- Add a **WhatsApp** connection with the **Phone Number ID** and token; subscribe to the relevant messaging events.
- This application supports replies inside the customer-service messaging window; outbound templates, broadcasts, marketing, billing and business verification are **not** implemented.

**Meta platform rules:** the adapter blocks automatic outbound sends outside a 24-hour customer-service window for both Messenger and WhatsApp. Provider policies and eligible exemptions are nuanced and can change; verify approved messaging flows against the actual Meta app before production.

## Data feeds

Specify public hostnames in `FEED_ALLOWED_HOSTS`, comma-separated, for example:

```
FEED_ALLOWED_HOSTS=help.example.com,docs.example.com
```

Only approved HTTPS hostnames on standard port 443 can be added. The worker validates DNS resolution against protected ranges, rejects HTTP redirects, enforces limits, parses text/HTML and reindexes changed pages. No generic website crawler or JavaScript renderer is included in this release.

## Container deployment

The default `docker compose up -d` starts the two development dependencies only.

To build the server image and run the compiled API, web site and worker:

```bash
docker compose --profile application up -d --build
```

The API serves the compiled frontend at `http://localhost:4001`. It binds to loopback by default; place an HTTPS reverse proxy in front, then set `APP_ORIGIN` and `PUBLIC_BASE_URL` to the exact public HTTPS origin. Set `BOOTSTRAP_ADMIN_EMAIL`, a strong `BOOTSTRAP_ADMIN_PASSWORD`, and `APP_ENCRYPTION_KEY` in `.env` first. The image does not provide TLS termination or provider app approval.

## Development commands

```bash
npm run dev             # Start API and web frontend
npm run worker          # Start durable job/transport worker separately
npm run migrate         # Apply idempotent SQL schema / bootstrap admin
npm run typecheck       # Check frontend + server TypeScript
npm test                # Node server unit tests
npm run build           # Compile server and frontend
npm run unslop          # Static UX-pattern checks via unslop-anything
```

Run the project-installed source-level `unslop-anything` workflow from the root:

```bash
npx unslop-anything --project
npx unslop-anything detect --platform web --fail-on noticeable apps/web/src
```

Design preferences for contributors live in [`.unslop-anything/chart.md`](.unslop-anything/chart.md). The detector checks source patterns, **not live usability**. Verify responsive screens and interactions manually or with a browser-based E2E test.

## Scope and limitations

This repository provides a broad **foundation**, not an assertion that all features have passed production validation.

- One workspace per installation. Owner-managed staff roles (owner/admin/agent/viewer) have server-side permissions, but **enterprise multi-tenant isolation, self-service signup, MFA, invitations and a granular custom-permission system are not implemented**.
- A live model and Qdrant service are required for fully functioning semantic RAG; without them the safe lexical/excerpt path is used.
- Real Messenger/WhatsApp/Telegram end-to-end tests require valid external provider accounts, approved permissions, and HTTPS endpoints.
- Built-in ticket tracking and manual support reports are implemented, but **automated ticket workflows, SLA rules, CRM sync, voice, contact identity merge and attachment relay** are not included yet.
- Document-level permissions, source review/approval, citation-veracity evaluation, automated model benchmark suites, dead-letter queue UI, provider reconciliation and idempotent at-most-once external delivery are future production milestones.
- API and widget use application-level rate limits; before open public deployment also add gateway/WAF quotas and abusive automation detection. Do not assume page-origin allowlists alone enforce server authorization.
- Production requires TLS, reverse-proxy hardening, database backups, secret rotation, retention/deletion policy, abuse monitoring and independent security/performance validation.
- The workflow worker retries uncertain provider sends. If a provider accepted a message but its response was lost, a retry can produce a duplicate; reconcile via provider IDs/observability before claiming exactly-once delivery.
- This is **not deployed** until you provide infrastructure/credentials and intentionally deploy it.

See [architecture](docs/ARCHITECTURE.md), [developer workflow](docs/DEVELOPMENT.md), and [delivery checklist](docs/RELEASE_CHECKLIST.md).

MIT-related credit: the UI-quality workflow references the upstream [unslop-anything](https://github.com/erkamyaman/unslop-anything) project, which has its own MIT license. This repo invokes its npm tool rather than incorporating its code.
