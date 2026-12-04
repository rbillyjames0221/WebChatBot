# Developer runbook

## Start

This is an npm workspace with `apps/web` and `apps/server`. Node.js 22+ is supported.

```bash
cp .env.example .env
# Add strong BOOTSTRAP_ADMIN_PASSWORD, real BOOTSTRAP_ADMIN_EMAIL, APP_ENCRYPTION_KEY
docker compose up -d
npm install
npm run migrate
npm run dev
# separately
npm run worker
```

Frontend `http://localhost:5173`, API `http://localhost:4001`, database `127.0.0.1:5434`, Qdrant `127.0.0.1:6333`. API routes run from /api; webhook routes from /webhooks. First migration creates an admin and starter assistant.

## Authentication

Dashboard uses a Secure (production HTTPS only), HttpOnly, SameSite=Lax session cookie. The server stores only the SHA-256 hash of a high-entropy session token. Password hashes use scrypt with random salt. No password reset or invitations are present yet. Create/rotate credentials using deliberate admin procedures; do not log sessions.

## API shape

- `GET /api/health`: liveness
- `POST /api/auth/login`, `/logout`, `GET /api/auth/me`
- `GET|POST /api/bots`, `PATCH /api/bots/:id`
- `GET|POST /api/bots/:id/documents`, `POST /api/bots/:id/upload`, `DELETE /api/documents/:id`
- `GET|POST /api/bots/:id/faqs`, `PATCH|DELETE /api/faqs/:id`
- `GET|POST /api/bots/:id/feeds`, `POST /api/feeds/:id/sync`, `DELETE /api/feeds/:id`
- `GET|POST /api/connections`, `PATCH /api/connections/:id`, `POST /api/connections/:id/register-telegram`
- `GET /api/conversations`, `GET /api/conversations/:id/messages`, `POST /api/conversations/:id/messages`, `PATCH /api/conversations/:id`
- `POST /api/playground/:id`, `GET /api/overview`, `/analytics`, `/jobs`, `/audit`, `/settings`, `/events`
- `GET /api/public/bots/:id`, `GET /api/public/bots/:id/questions`, `POST /api/public/bots/:id/message`, `POST /api/public/bots/:id/history`
- `GET|POST /webhooks/meta`, `POST /webhooks/telegram/:id`

Admin routes require a logged-in session, except auth, health and public bot APIs. Error objects have an `error` string.

## Tests and review

```bash
npm run typecheck
npm test
npm run build
npm run unslop
```

Test suites currently cover chunk splitting, password security and provider parsing. Add integration tests for PostgreSQL transactional behavior, stored outbound queue jobs and real providers. The CI workflow executes these stages using GitHub Actions.

## Operations notes

- Run exactly one API instance and at least one worker for basic development.
- Jobs are leased with `FOR UPDATE SKIP LOCKED`; abandoned leases become eligible for retry.
- Outbound delivery is at-least-once, not exactly-once. External calls may succeed during a crash before local receipt commits.
- Qdrant stores derived vectors, not primary knowledge. PostgreSQL rechecks every retrieved point against live chunk records.
- The widget loader uses a browser frame; widget messages share the same API and database as messaging channels.
- Feed fetches must be approved in `FEED_ALLOWED_HOSTS`; no redirects/HTTP/private-address fetches should be allowed.
- Record real delivery errors. Do not print token-bearing provider URLs in logs. Telegram API token is part of its endpoint URL, so sanitize diagnostics.


## Staff roles, tickets and feedback

New installations bootstrap an owner. This owner may provision staff in the Team access dashboard with a unique temporary password (minimum 12 characters). Agents can reply to conversations, create/update cases, manage internal notes, labels and assignments. Administrators can configure assistants and provider channels. Viewers have read-only dashboard access. Owner-only team changes revoke sessions after password resets or account deactivation.

Additional routes:

- `POST /api/public/bots/:id/tickets`: customer support report with explicit consent, name, email, subject, description, and visitor session UUID.
- `POST /api/public/bots/:id/feedback`: thumbs-up/thumbs-down for a specific assistant message belonging to that visitor.
- `GET|POST /api/tickets`, `GET|PATCH /api/tickets/:id`, `GET /api/tickets/export.csv`, `POST /api/tickets/:id/notes`.
- `GET|POST /api/conversations/:id/notes`, `PATCH /api/conversations/:id/labels`.
- `GET|POST /api/team`, `PATCH /api/team/:id`, `GET /api/quality`.

Public report data and ratings should not be exercised against real customers without privacy notices, retention policy, spam controls and production hardening. The Vercel `/showcase` is synthetic and cannot mutate the real backend.
