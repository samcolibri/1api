# 1API

> A scoped access gateway for AI agents and developer tools to safely query private data — without ever seeing your real credentials.

**Built with Claude + Codex as co-pilots.** See [HOW-WE-BUILT-IT.md](./HOW-WE-BUILT-IT.md) for the full story.

---

## What is 1API?

You have private data: a Postgres database, Google Drive files, Notion pages, API keys. You want Claude (or any AI, any tool, any teammate) to access it — but safely, with limits, and with a full audit trail.

1API sits between your data and everything that wants to use it:

```
Claude / Any AI / Developer Tool
         ↓  scoped token (24hrs, read-only, max 100 rows)
      1API Gateway
         ↓  policy check → audit log
   Your Postgres / Drive / Notion
         ↓
      Safe, filtered result
```

The AI never sees your database password. You decide which tables, which columns, how many rows. Revoke access instantly. See every query in the audit log.

---

## Core Concepts

### Connectors
Link a data source to 1API. Supported:
- **Postgres** (v1) — full schema introspection, read queries
- Google Drive (coming)
- Notion (coming)
- MySQL, S3, local files (roadmap)

### Resources
A named, safe slice of a connector. You publish a resource explicitly:
- `customers_readonly` → Postgres `public.customers`, columns: `[id, name, plan]`, max 100 rows
- `sales_docs` → Google Drive folder `/Sales/`
- `project_pages` → Notion database `abc123`

### Tokens
Short-lived capability tokens scoped to specific resources:
```json
{
  "label": "Claude session — expires Friday",
  "resources": ["customers_readonly"],
  "permissions": "read",
  "expires_in_days": 7,
  "max_rows": 100
}
```
Tokens are opaque random strings. Only hashes are stored. Revocation is instant.

### Gateway
Every request enters through the Gateway:
1. Validate token → load policy
2. Check expiry, rate limits, allowed resources
3. Route to Connector Runtime
4. Execute safe query
5. Write audit log
6. Return filtered result

### Audit Log
Every access logged: who (token), what (resource), when, how many rows returned, IP. Non-bypassable.

---

## API

All requests require: `Authorization: Bearer <token>`

### Connectors
```
POST   /v1/connectors/postgres        Connect a Postgres database
GET    /v1/connectors/:id/resources   List introspected tables/views
DELETE /v1/connectors/:id
```

### Resources
```
POST   /v1/resources/:id/publish      Publish a resource with column policy
GET    /v1/resources                  List published resources
PATCH  /v1/resources/:id/toggle       Enable / disable
```

### Tokens
```
POST   /v1/tokens                     Issue a scoped token
GET    /v1/tokens                     List active tokens
DELETE /v1/tokens/:id                 Revoke immediately
```

### Data
```
GET    /v1/data/:slug                 Query a published resource
POST   /v1/data/:slug/query           Filtered query with JSON body
```

### Vault
```
POST   /v1/vault/entries              Store an API key / credential
GET    /v1/vault/entries              List entries (labels only)
GET    /v1/vault/entries/:id          Retrieve decrypted value
DELETE /v1/vault/entries/:id
```

### Audit
```
GET    /v1/audit                      Paginated audit log
```

---

## The Demo (2 minutes)

```bash
# 1. Connect your Postgres
curl -X POST /v1/connectors/postgres \
  -d '{"label": "prod-db", "dsn": "postgres://..."}'

# 2. See what tables were found
curl /v1/connectors/conn_123/resources

# 3. Publish one table safely
curl -X POST /v1/resources/res_456/publish \
  -d '{"columns": ["id","name","plan"], "max_rows": 100}'

# 4. Issue a 7-day token for Claude
curl -X POST /v1/tokens \
  -d '{"label": "Claude", "resources": ["customers_readonly"], "expires_in_days": 7}'
# → returns: tok_abc123xyz (shown once)

# 5. Give token to Claude — Claude queries:
curl /v1/data/customers_readonly \
  -H "Authorization: Bearer tok_abc123xyz"

# 6. See the audit log
curl /v1/audit

# 7. Revoke — Claude is locked out instantly
curl -X DELETE /v1/tokens/tok_abc123xyz
```

---

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full diagrams.

```
packages/
├── api/                    Fastify backend (TypeScript)
│   └── src/
│       ├── gateway/        Auth middleware, rate limiter, router
│       ├── modules/
│       │   ├── vault/      AES-256-GCM encrypted credential storage
│       │   ├── connectors/ Connector interface + Postgres adapter
│       │   ├── policy/     Policy engine — column filter, max rows, TTL
│       │   ├── resources/  Resource registry — published data slices
│       │   ├── tokens/     Opaque token generation, hashing, revocation
│       │   └── audit/      Non-bypassable access log
│       └── db/             Drizzle ORM schema + migrations
└── dashboard/              Next.js 14 web UI
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js + TypeScript + Fastify |
| Database | PostgreSQL + Drizzle ORM |
| Encryption | AES-256-GCM (Node crypto), PBKDF2 key derivation |
| Validation | Zod |
| Cache / Rate limits | Redis (optional, Upstash) |
| Frontend | Next.js 14 + Tailwind + shadcn/ui |
| Deploy | Railway / Render |

---

## Security Model

- **Credentials never leave the server.** Connectors execute queries on behalf of tokens — the DSN is never returned to any caller.
- **Zero-knowledge vault.** AES-256-GCM encryption at rest, envelope key derived from master password via PBKDF2.
- **Opaque tokens, not JWTs.** Revocation is immediate — no expiry window exploit.
- **Explicit publish required.** No connector exposes anything by default. You publish each resource intentionally.
- **Column-level policy.** The policy engine strips non-allowed columns before data leaves the Connector Runtime.
- **Audit is non-bypassable.** Every data access writes an audit record via middleware, before the response is returned.

---

## Development

```bash
git clone https://gitlab.com/origin24/1api
cd 1api
cp .env.example .env
# fill in DATABASE_URL and MASTER_ENCRYPTION_KEY

npm install
npm run db:migrate
npm run dev
```

---

## Roadmap

- [x] Gateway + token model + policy engine
- [x] Vault (AES-256-GCM)
- [x] Postgres connector + schema introspection
- [x] Audit log
- [ ] Resource publishing UI
- [ ] Google Drive connector
- [ ] Notion connector
- [ ] MCP protocol support (AI-native tool descriptions)
- [ ] Chrome extension (autofill API keys)
- [ ] Team sharing + per-user scoping
- [ ] Stripe billing

---

## License

MIT
