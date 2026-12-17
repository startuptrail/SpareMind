# SpareMind v0.2.1

A self-hosted foundation for a multi-agent workspace, focused on secure persistent memory.

## Implemented in this release
- PostgreSQL memory create, read, search, update and permanent deletion.
- Scopes: shared, openai, anthropic, gemini, and meta.
- The meta scope is future-only; it does not connect Meta AI or imply an official Meta API.
- Relevance ranking: PostgreSQL full-text rank, tag matches, title matches, then updated_at.
- Single-admin sessions, HTTP-only/SameSite cookies, login rate limiting and session-backed CSRF.
- Provider-key presence flags only; secret values never reach the browser.
- Content Security Policy and browser UI without inline event handlers.

## Not implemented
Live model orchestration, Meta AI API, Discord bot, multi-user accounts, and live PostgreSQL/deployment end-to-end tests. Provider keys can be configured for future server-side adapters, but this release does not call providers.

## Requirements
Node.js 20+ and PostgreSQL 12+.

## Local setup
```bash
cp .env.example .env
# Set DATABASE_URL, SESSION_SECRET (32+ chars), ADMIN_PASSWORD (16+ chars)
npm install
npm run build
npm start
```
The server creates the memories table and indexes at startup. The session store creates its table. Open http://localhost:3000.
For local PostgreSQL without TLS, set PGSSL=disable.

## API
All memory endpoints require an authenticated admin session. Mutating requests require X-CSRF-Token from GET /api/csrf.
- GET /api/health
- GET /api/csrf
- POST /api/auth/login { "password": "..." }
- GET /api/auth/me
- POST /api/auth/logout
- GET /api/providers (configured flags only; never returns keys)
- GET /api/memories?q=...&agent=openai&limit=8
- GET /api/memories/:id
- POST /api/memories
- PATCH /api/memories/:id
- DELETE /api/memories/:id

Memory body: { "scope":"shared", "title":"Decision", "content":"Use PostgreSQL.", "tags":["architecture"] }

## Security
Never commit .env, API keys, database credentials or session secrets. Set secrets in Render environment settings. Use HTTPS in production. Rotate any accidentally committed secret; deleting it in a later commit does not remove it from Git history.

## Test status
npm run build checks TypeScript compilation. npm test runs unit tests. A successful build is not a substitute for live PostgreSQL, deployment, browser, or provider integration tests.