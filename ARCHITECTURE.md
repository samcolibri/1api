# 1API — Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        CLIENTS                              │
│  Claude / AI Agent │ Dashboard │ Developer CLI │ Any Tool   │
└────────────────────────────┬────────────────────────────────┘
                             │  Authorization: Bearer <scoped_token>
                             │  (never the master key)
┌────────────────────────────▼────────────────────────────────┐
│                        GATEWAY                              │
│                                                             │
│  1. Validate token hash → load policy from DB               │
│  2. Check: expired? rate limited? resource allowed?         │
│  3. Route to correct module                                 │
│  4. Write audit record (non-bypassable, before response)    │
└──────────┬─────────────────────────────┬────────────────────┘
           │                             │
┌──────────▼──────────┐    ┌─────────────▼──────────────────┐
│   VAULT MODULE      │    │    DATA PATH                   │
│                     │    │                                │
│  Encrypted storage  │    │  Policy Engine                 │
│  for API keys,      │    │  ↓ which columns?              │
│  passwords, tokens  │    │  ↓ max rows?                   │
│                     │    │  ↓ read-only?                  │
│  AES-256-GCM        │    │                                │
│  PBKDF2 key derive  │    │  Resource Registry             │
│  Envelope encrypted │    │  ↓ slug → connector → table   │
│                     │    │                                │
│  Credentials NEVER  │    │  Connector Runtime             │
│  returned to caller │    │  ↓ executes safe query         │
└─────────────────────┘    │  ↓ Postgres / Drive / Notion  │
                           └────────────────────────────────┘
                                         │
                           ┌─────────────▼──────────────────┐
                           │      AUDIT LOG                 │
                           │  token_id, resource, action,   │
                           │  row_count, ip, timestamp      │
                           └────────────────────────────────┘
```

## Module Breakdown

### Gateway (`src/gateway/`)
The single enforcer. Every inbound request passes through three middleware layers in order:
1. `auth.middleware.ts` — hash the bearer token, look up in DB, load policy JSON
2. `rate-limiter.ts` — per-token request counting (Redis or in-memory fallback)
3. `request-router.ts` — routes `/v1/data/:slug` to Connector Runtime, all other paths to module handlers

### Policy Engine (`src/modules/policy/`)
Reads the policy JSONB stored on the token row and enforces:
- `allowed_resources: string[]` — which resource slugs this token can query
- `columns: Record<slug, string[]>` — column allowlist per resource
- `max_rows: number` — hard cap, enforced at SQL level (LIMIT)
- `actions: ('read' | 'write')[]` — write is disabled in v1
- `expires_at: timestamp` — checked on every request, not just at issue time

### Secret Broker / Vault (`src/modules/vault/`)
Stores connector DSNs and user API keys encrypted. Uses:
- AES-256-GCM with a random 12-byte IV per entry
- Master encryption key derived via PBKDF2 from `MASTER_ENCRYPTION_KEY` env var
- Envelope encryption: the data key is encrypted with the master key
- The plaintext credential is **never** returned in any API response — only used internally by Connector Runtime

### Connector Runtime (`src/modules/connectors/`)
Implements the `IConnector` interface:
```typescript
interface IConnector {
  introspect(): Promise<Resource[]>
  query(resource: Resource, policy: Policy): Promise<QueryResult>
  test(): Promise<boolean>
}
```
The Postgres connector:
1. Opens a connection pool using the decrypted DSN from Secret Broker
2. Runs `information_schema` queries to build the resource list
3. For data queries: builds parameterized SQL with `SELECT <allowed_cols> FROM <table> LIMIT <max_rows>`
4. Never executes raw user-supplied SQL

### Resource Registry (`src/modules/resources/`)
Maps a user-defined slug (`customers_readonly`) to:
- Which connector it belongs to
- Which table/view/path
- The published column policy
- Whether it's active

Resources must be explicitly published. Nothing is exposed by default when a connector is added.

### Token Service (`src/modules/tokens/`)
- Generates 32-byte random tokens via `crypto.randomBytes`
- Stores only `SHA-256(token)` hash in DB — plaintext shown once at creation
- Tokens carry a policy JSONB column — no separate policy table needed for v1
- Revocation: set `revoked_at = NOW()`, checked synchronously in auth middleware

### Audit Service (`src/modules/audit/`)
Called from auth middleware after every successful data access:
```typescript
await audit.log({
  token_id,
  resource_slug,
  action: 'read',
  row_count,
  ip_address,
  user_agent,
})
```
Writes are async (fire and forget to a queue) but failures are caught and logged to stderr — data access is never blocked by audit write failures.

## Database Schema (PostgreSQL)

```sql
users           — id, email, password_hash, master_key_id
vaults          — id, owner_id, encryption_key_envelope
vault_entries   — id, vault_id, type, label, encrypted_payload, is_active
connectors      — id, vault_id, type, label, config_encrypted, status, schema_snapshot
resources       — id, connector_id, slug, resource_path, columns_policy, is_exposed
tokens          — id, vault_id, label, token_hash, policy (jsonb), expires_at, revoked_at, use_count
audit_logs      — id, token_id, resource_slug, action, row_count, ip_address, created_at
```

## Security Decisions

| Decision | Rationale |
|----------|-----------|
| Opaque tokens, not JWTs | Revocation is instant. JWTs valid until expiry even after revoke. |
| AES-256-GCM not AES-CBC | Authenticated encryption — detects tampering of ciphertext |
| PBKDF2 for key derivation | Brute-force resistant even if DB is stolen |
| Column allowlist not blocklist | Safer default — new columns don't auto-expose |
| Parameterized SQL only | No raw SQL injection surface in Connector Runtime |
| Audit before response | Log can't be bypassed by response errors |

## Request Flow (Happy Path)

```
1. POST /v1/data/customers_readonly
   Headers: Authorization: Bearer tok_abc123xyz

2. Gateway: SHA-256("tok_abc123xyz") → look up tokens table
   Found. Not revoked. Not expired.

3. Policy Engine: policy.allowed_resources includes "customers_readonly"? YES
   policy.columns["customers_readonly"] = ["id", "name", "plan"]
   policy.max_rows = 100

4. Resource Registry: slug "customers_readonly"
   → connector_id: conn_456 (Postgres)
   → table: public.customers

5. Secret Broker: decrypt DSN for conn_456

6. Connector Runtime:
   SELECT id, name, plan FROM public.customers LIMIT 100

7. Audit: log token_id, "customers_readonly", "read", rows_returned=87, ip

8. Return: { data: [...87 rows...], meta: { total: 87, limited_by: "max_rows" } }
```
