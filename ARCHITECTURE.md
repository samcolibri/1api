# 1API — Architecture

## System Overview

```mermaid
graph TB
    subgraph Clients ["CLIENT LAYER"]
        A["🤖 Claude / AI Agent"]
        B["🖥  Dashboard (Next.js 14)"]
        C["⚡ Developer Tool / MCP Client"]
    end

    subgraph GW ["GATEWAY — packages/api/src/gateway/"]
        AUTH["admin-auth.middleware.ts\nx-admin-api-key validation"]
        GAUTH["auth.middleware.ts\nBearer token → hash → policy load"]
        RATE["rate-limiter.ts\nper-token request counting"]
        ROUTER["request-router.ts\nroutes to correct module"]
    end

    subgraph Modules ["MODULES — packages/api/src/modules/"]
        VAULT["vault/\nAES-256-GCM\nPBKDF2 key derivation"]
        TOKENS["tokens/\nopaque token generation\nSHA-256 hashing\nrevocation"]
        POLICY["policy/\ncolumn allowlist\nmax_rows\naction check"]
        RESOURCES["resources/\nresource registry\nslug → connector → table"]
        CONNECTORS["connectors/\nIConnector interface\nPostgres adapter"]
        AUDIT["audit/\nnon-bypassable\naccess logging"]
    end

    subgraph MCP ["MCP — packages/api/src/mcp/"]
        MCPH["mcp.handler.ts\nJSON-RPC 2.0 dispatcher"]
        MCPR["mcp.routes.ts\nPOST /mcp/:token"]
    end

    PG[("🐘 Your Postgres")]
    NEON[("🗄 Metadata DB\n(Neon Postgres)")]

    B -- "x-admin-api-key" --> AUTH
    A -- "Bearer scoped_token" --> GAUTH
    C -- "Bearer scoped_token via /mcp/:token" --> MCPR

    AUTH --> TOKENS
    AUTH --> VAULT
    GAUTH --> POLICY --> RESOURCES --> CONNECTORS --> PG
    GAUTH --> AUDIT
    MCPR --> MCPH --> POLICY
    MCPH --> RESOURCES
    MCPH --> AUDIT

    TOKENS --- NEON
    VAULT --- NEON
    RESOURCES --- NEON
    AUDIT --- NEON

    style Clients fill:#0A0A14,stroke:#374151,color:#9CA3AF
    style GW fill:#1A1A2E,stroke:#6366F1,color:#fff
    style Modules fill:#16103A,stroke:#7C3AED,color:#fff
    style MCP fill:#0F1A1F,stroke:#0EA5E9,color:#fff
```

---

## Module Breakdown

### `gateway/` — The Single Enforcer

Every inbound request passes through three middleware layers in strict order:

```mermaid
graph LR
    REQ["Incoming Request"] --> A["① auth.middleware.ts\nSHA-256 bearer token\nlookup DB → load policy JSON"]
    A --> B["② rate-limiter.ts\nper-token request count\n(in-memory)"]
    B --> C["③ request-router.ts\nroute /v1/data/:slug\nto Connector Runtime"]
    C --> MOD["Module Handler"]

    style REQ fill:#0A0A14,stroke:#374151,color:#9CA3AF
    style A fill:#1A1A2E,stroke:#6366F1,color:#fff
    style B fill:#1A1A2E,stroke:#6366F1,color:#fff
    style C fill:#1A1A2E,stroke:#6366F1,color:#fff
```

### `modules/policy/` — Policy Engine

Reads the policy JSONB stored on the token row and enforces:

| Field | Type | What it does |
|-------|------|-------------|
| `resources` | `Record<slug, ResourcePolicy>` | Which resource slugs this token can access |
| `actions` | `("query" \| "schema")[]` | What operations are allowed |
| `tables` | `Record<table, TablePolicy>` | Per-table column + row limits |
| `max_rows` | `number` | Hard cap enforced at SQL `LIMIT` |
| `columns` | `string[]` | Column allowlist — new columns don't auto-expose |
| `rate_limit_per_minute` | `number` | Per-token rate limit override |

### `modules/vault/` — Secret Broker

Stores connector DSNs and API keys encrypted. Architecture:

```mermaid
graph LR
    PLAIN["Plaintext DSN\npostgres://..."] -->|"AES-256-GCM\nrandom 12-byte IV"| CIPHER["Ciphertext\n+ IV\n+ Auth Tag"]
    MASTER["VAULT_MASTER_SECRET\n(env var)"] -->|"PBKDF2\n100,000 iterations"| KEY["Derived 256-bit key"]
    KEY --> CIPHER

    CIPHER -->|"stored in\nvault_secrets table"| DB[("Neon DB")]
    DB -->|"getSecret(name)\ninternal only"| CONN["Connector Runtime\nexecutes query"]

    CONN -. "❌ never returned\nto any API caller" .-> CALLER["API Response"]

    style PLAIN fill:#1A1A2E,stroke:#6366F1,color:#ccc
    style CIPHER fill:#16103A,stroke:#7C3AED,color:#ccc
    style CONN fill:#0F1A1F,stroke:#0EA5E9,color:#ccc
    style CALLER fill:#2D0A0A,stroke:#EF4444,color:#ccc
```

### `modules/connectors/` — Connector Runtime

Implements the `IConnector` interface:

```typescript
interface IConnector {
  introspect(): Promise<ConnectorSchema>   // → tables, columns, types
  executeRead(input: ReadQueryInput): Promise<ReadQueryResult>
  close(): Promise<void>
}
```

The Postgres connector:
1. Opens a connection pool using the **decrypted DSN from Vault** (never exposed)
2. Runs `information_schema` queries to build the resource schema
3. For data queries: builds parameterized SQL — `SELECT <allowed_cols> FROM <table> LIMIT <max_rows>`
4. **Never executes raw user-supplied SQL**

### `modules/tokens/` — Token Service

```mermaid
graph TD
    CREATE["POST /v1/tokens\n{name, policy, expires_in_seconds}"] --> GEN["crypto.randomBytes(32)\n→ oneapi_<base64url>"]
    GEN --> HASH["HMAC-SHA256(token)\n→ token_hash stored in DB"]
    GEN --> SHOW["token returned ONCE\nto caller"]

    SHOW -. "never stored,\nnever recoverable" .-> LOST["plaintext gone"]

    VALIDATE["Incoming Request\nBearer tok_..."] --> HASH2["HMAC-SHA256(tok_...)\nlookup by hash"]
    HASH2 --> CHECK["revoked_at IS NULL\nexpires_at > NOW()"]
    CHECK --> CTX["TokenContext\n{tokenId, policy, expiresAt}"]

    style SHOW fill:#052E16,stroke:#10B981,color:#ccc
    style LOST fill:#2D0A0A,stroke:#EF4444,color:#ccc
```

### `modules/audit/` — Non-Bypassable Audit Log

```typescript
await auditService.logAccess({
  tokenId,       // which token made the request
  resource,      // which resource slug
  action,        // "query" | "schema"
  rowCount,      // rows returned
  ip,            // caller IP
  metadata       // {status, table, error?}
});
```

Called inside `finally` blocks — the audit write happens whether the query succeeded or failed. **Data access is never blocked by audit write failures** (errors logged to stderr).

---

## Database Schema

```mermaid
erDiagram
    tokens {
        uuid id PK
        text name
        text token_hash UK
        jsonb policy
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    vault_secrets {
        uuid id PK
        text name UK
        text ciphertext
        text iv
        text auth_tag
        timestamptz created_at
        timestamptz updated_at
    }

    resources {
        uuid id PK
        text name UK
        text connector_type
        text dsn_secret_name FK
        jsonb schema_snapshot
        timestamptz updated_at
        timestamptz created_at
    }

    audit_logs {
        uuid id PK
        uuid token_id FK
        text resource
        text action
        int row_count
        text ip
        jsonb metadata
        timestamptz created_at
    }

    tokens ||--o{ audit_logs : "generates"
    vault_secrets ||--o{ resources : "dsn_secret_name"
```

---

## Request Flow (Happy Path)

```mermaid
sequenceDiagram
    autonumber
    participant Agent as 🤖 Agent
    participant GW as Gateway
    participant PE as Policy Engine
    participant Vault as 🔒 Vault
    participant DB as 🐘 Postgres
    participant AL as 📋 Audit

    Agent->>GW: GET /v1/data/customers-readonly?table=customers
    Note over Agent,GW: Authorization: Bearer tok_abc123xyz

    GW->>GW: HMAC-SHA256("tok_abc123xyz") → lookup tokens table
    Note over GW: revoked_at IS NULL ✓ · expires_at > NOW() ✓

    GW->>PE: assertAllowed(policy, "customers-readonly", "query", "customers")
    PE-->>GW: ✓ columns=["id","name","plan"] · max_rows=100

    GW->>Vault: getSecret("resource:customers-readonly:dsn")
    Vault-->>GW: postgres://... (internal only)

    GW->>DB: SELECT id,name,plan FROM customers LIMIT 100
    DB-->>GW: 87 rows

    GW->>AL: logAccess({tokenId, "customers-readonly", "query", 87, ip})
    Note over AL: finally block — runs even on error

    GW-->>Agent: {resource, table, columns, row_count: 87, rows: [...]}
```

---

## Security Decisions

| Decision | Rationale |
|----------|-----------|
| Opaque tokens, not JWTs | Revocation is instant — JWTs valid until expiry even after revoke |
| AES-256-GCM not AES-CBC | Authenticated encryption — detects tampering of ciphertext |
| PBKDF2 for key derivation | Brute-force resistant even if DB dump is stolen |
| Column **allow**list not blocklist | Safer default — new columns don't auto-expose |
| Parameterized SQL only | Zero SQL injection surface in Connector Runtime |
| Hash-only token storage | Plaintext shown once at creation, never stored |
| `GET /vault/entries/:name` removed | Credentials never returned via API to any caller |
| Audit before response | Log cannot be bypassed by response errors or disconnects |

---

## MCP Protocol

`POST /mcp/:token` implements the **MCP Streamable HTTP Transport (2024-11-05)**:

```mermaid
graph LR
    CLIENT["Claude Desktop\n/ Cursor"] -->|"POST /mcp/TOKEN\nContent-Type: application/json"| MCP["MCP Handler\nJSON-RPC 2.0"]

    MCP -->|"initialize"| INIT["← protocolVersion\ncapabilities\nserverInfo"]
    MCP -->|"tools/list"| TOOLS["← list_resources\nget_schema\nquery_table\n(built from policy)"]
    MCP -->|"tools/call"| EXEC["validate → query → audit → respond"]

    style CLIENT fill:#0A0A14,stroke:#374151,color:#9CA3AF
    style MCP fill:#1A1A2E,stroke:#6366F1,color:#fff
```

Tools are generated **dynamically from the token's policy** — if the token only allows `query` (not `schema`), `get_schema` is not listed. If a resource is not in the policy, it doesn't appear.
