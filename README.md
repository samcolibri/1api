<p align="center">
  <img src="assets/banner.svg" alt="1API — Scoped Data Gateway for AI Agents" width="100%">
</p>

<p align="center">
  <a href="https://gitlab.com/origin24/1api/-/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-A78BFA?style=flat-square" alt="MIT License"/>
  </a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Node.js-20+-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Fastify-4.x-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify"/>
  <img src="https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL"/>
  <img src="https://img.shields.io/badge/Built_with-Claude_%2B_Codex-7C3AED?style=flat-square" alt="Built with Claude + Codex"/>
</p>

<p align="center">
  <strong>Give AI agents safe, audited, revocable access to your private data.</strong><br/>
  No raw credentials. Column-level policy. Instant revocation. Every query logged.
</p>

<p align="center">
  <a href="#-the-problem">Problem</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-core-concepts">Concepts</a> ·
  <a href="#-quick-demo">Demo</a> ·
  <a href="#-mcp-integration">MCP</a> ·
  <a href="#-api-reference">API</a> ·
  <a href="#-security">Security</a> ·
  <a href="#️-how-we-built-this">Story</a> ·
  <a href="#-roadmap">Roadmap</a>
</p>

---

## 🚨 The Problem

Every developer using AI agents hits this wall:

```
❌  Paste DATABASE_URL into Cursor    → AI sees root credentials forever
❌  Build a custom API proxy          → weeks of work, one-off, no audit
❌  Don't give the AI access          → the AI is useless for your data
```

There's no **"give Claude safe, scoped, revocable access to my database"** button.

Until now.

---

## 🏗 Architecture

```mermaid
graph TB
    subgraph Clients ["CLIENT LAYER"]
        A["🤖 Claude / AI Agent"]
        B["🖥  Dashboard (Next.js)"]
        C["⚡ Developer / MCP Client"]
    end

    subgraph Gateway ["GATEWAY — single enforcer"]
        direction LR
        GW_AUTH["① Token Auth\nSHA-256 hash lookup"]
        GW_POLICY["② Policy Engine\ncolumns · rows · actions"]
        GW_RATE["③ Rate Limiter\nper-token"]
    end

    subgraph DataPath ["DATA PATH"]
        REG["Resource Registry\nslug → connector → table"]
        CONN["Connector Runtime\nparameterized SQL only"]
        PG[("🐘 Postgres\n(your DB)")]
    end

    subgraph Security ["SECURITY LAYER"]
        VAULT["🔒 Vault\nAES-256-GCM encrypted\ncredentials never returned"]
        AUDIT[("📋 Audit Log\nnon-bypassable\nevery query logged")]
    end

    A -- "Bearer scoped_token\n(24hr, read-only, 100 rows)" --> GW_AUTH
    B -- "x-admin-api-key" --> GW_AUTH
    C -- "Bearer scoped_token" --> GW_AUTH

    GW_AUTH --> GW_POLICY --> GW_RATE --> REG
    REG --> CONN --> PG

    GW_AUTH -.->|"decrypt DSN\ninternal only"| VAULT
    GW_RATE -->|"write access log"| AUDIT

    style Gateway fill:#1A1A2E,stroke:#6366F1,color:#fff
    style Security fill:#16103A,stroke:#7C3AED,color:#fff
    style DataPath fill:#0F1A1F,stroke:#0EA5E9,color:#fff
    style Clients fill:#0A0A14,stroke:#374151,color:#fff
```

---

## ⚙️ Core Concepts

### 🔑 Tokens — Scoped, Expiring, Opaque

Tokens are the only thing agents ever see. They carry a **policy** that defines exactly what the token can access.

```json
{
  "name": "claude-session-may",
  "expires_in_seconds": 86400,
  "policy": {
    "resources": {
      "customers-readonly": {
        "actions": ["query", "schema"],
        "max_rows": 100,
        "tables": {
          "customers": { "columns": ["id", "name", "plan"] }
        }
      }
    }
  }
}
```

Tokens are **32-byte random strings**. Only the SHA-256 hash is stored. Revocation fires in milliseconds.

---

### 🔄 Token Lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Active : POST /v1/tokens\n(shown once, never again)

    Active --> Active : query / schema\n(policy enforced every call)
    Active --> Revoked : DELETE /v1/tokens/:id\n(instant lockout)
    Active --> Expired : expires_at reached\n(automatic)

    Revoked --> [*]
    Expired --> [*]

    note right of Active
        Token hash in DB
        Plaintext gone
        Rate limited per-token
    end note
```

---

### 🛡 Vault — Credentials Never Leave

Your database DSN is encrypted with AES-256-GCM and stored in the vault. The Connector Runtime decrypts it internally to run queries — **the plaintext is never returned to any API caller.**

```mermaid
graph LR
    subgraph "What You Store"
        DSN["postgres://user:password@host/db"]
    end
    subgraph "What's in the DB"
        ENC["🔐 AES-256-GCM ciphertext\n+ IV + Auth Tag\n(PBKDF2 derived key)"]
    end
    subgraph "What Agents See"
        RESULT["✅ Filtered rows\nmax_rows enforced\ncolumn allowlist applied"]
    end

    DSN -->|"encrypt on store"| ENC
    ENC -->|"decrypt internally\nConnector Runtime only"| RESULT

    style "What You Store" fill:#1A1A2E,stroke:#6366F1,color:#ccc
    style "What's in the DB" fill:#16103A,stroke:#7C3AED,color:#ccc
    style "What Agents See" fill:#0F1A1F,stroke:#10B981,color:#ccc
```

---

### 📋 Audit Log — Non-Bypassable

Every data access is logged **before the response is returned** — it cannot be skipped by errors, timeouts, or client disconnects.

| Field | Example |
|-------|---------|
| `token_id` | `uuid-of-token` |
| `resource` | `customers-readonly` |
| `action` | `query` |
| `row_count` | `87` |
| `ip` | `203.0.113.42` |
| `created_at` | `2026-05-01T02:38:00Z` |

---

## 🔀 Request Flow

```mermaid
sequenceDiagram
    autonumber
    participant Agent as 🤖 AI Agent
    participant GW as Gateway
    participant PE as Policy Engine
    participant Vault as 🔒 Vault
    participant DB as 🐘 Postgres
    participant AL as 📋 Audit Log

    Agent->>GW: GET /v1/data/customers-readonly?table=customers
    Note over Agent,GW: Authorization: Bearer tok_abc123xyz

    GW->>GW: SHA-256(token) → lookup DB
    Note over GW: Not revoked. Not expired. ✓

    GW->>PE: assertAllowed(policy, "customers-readonly", "query")
    PE-->>GW: ✓ columns=["id","name","plan"], max_rows=100

    GW->>Vault: getSecret("resource:customers-readonly:dsn")
    Note over Vault: Decrypt AES-256-GCM internally
    Vault-->>GW: postgres://... (internal only, never returned)

    GW->>DB: SELECT id,name,plan FROM customers LIMIT 100
    DB-->>GW: 87 rows

    GW->>AL: log(token_id, resource, "query", 87, ip)
    Note over AL: Written before response. Non-bypassable.

    GW-->>Agent: {"rows": [...87...], "row_count": 87}
```

---

## ⚡ Quick Demo

From zero to Claude querying your database in 2 minutes:

```bash
# 0. Start the server
cd ~/projects/1api && npm run dev

# 1. Connect your Postgres
curl -s -X POST http://localhost:3000/v1/connectors/postgres \
  -H "x-admin-api-key: YOUR_ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "mydb", "dsn": "postgres://user:pass@host/db"}'

# 2. See what tables were discovered
curl -s http://localhost:3000/v1/resources \
  -H "x-admin-api-key: YOUR_ADMIN_KEY" | jq '.resources[].name'

# 3. Issue a scoped 24-hour token for Claude
TOKEN=$(curl -s -X POST http://localhost:3000/v1/tokens \
  -H "x-admin-api-key: YOUR_ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "claude-session",
    "expires_in_seconds": 86400,
    "policy": {
      "resources": {
        "mydb": {
          "actions": ["query", "schema"],
          "max_rows": 100
        }
      }
    }
  }' | jq -r '.token')

echo "Give Claude this token: $TOKEN"

# 4. Claude queries your data (with the scoped token)
curl -s "http://localhost:3000/v1/data/mydb?table=users&limit=5" \
  -H "Authorization: Bearer $TOKEN" | jq .

# 5. Check the audit log — see exactly what Claude accessed
curl -s http://localhost:3000/v1/audit \
  -H "x-admin-api-key: YOUR_ADMIN_KEY" | jq '.entries[:5]'

# 6. Revoke — Claude is locked out instantly
curl -s -X DELETE http://localhost:3000/v1/tokens/TOKEN_ID \
  -H "x-admin-api-key: YOUR_ADMIN_KEY"

# 7. Verify revocation (returns 401 immediately)
curl -s "http://localhost:3000/v1/data/mydb?table=users" \
  -H "Authorization: Bearer $TOKEN"
# → {"code":"unauthorized","error":"Invalid or expired token"}
```

---

## 🤖 MCP Integration

1API speaks the **Model Context Protocol** — the standard for AI agent tools. Add it to Claude Desktop or Cursor with one config line:

**Claude Desktop** (`~/Library/Application Support/Claude/claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "1api": {
      "url": "http://localhost:3000/mcp/YOUR_SCOPED_TOKEN"
    }
  }
}
```

**Cursor** (`.cursor/mcp.json`):
```json
{
  "mcpServers": {
    "1api": {
      "url": "http://localhost:3000/mcp/YOUR_SCOPED_TOKEN"
    }
  }
}
```

Once connected, Claude sees your data as native tools:

```
🔧 list_resources   — list database resources available to this token
🔧 get_schema       — get table/column schema for a resource
🔧 query_table      — query rows (policy-enforced, max_rows capped, columns filtered)
```

The token in the URL scopes everything. Claude can only see what the token allows. Every call is audited.

---

## 📡 API Reference

All admin routes require `x-admin-api-key`. All data/MCP routes require `Authorization: Bearer <scoped_token>`.

### Connectors
```
POST   /v1/connectors/postgres          Connect a Postgres database
GET    /v1/connectors/:name/resources   List introspected tables/views
```

### Resources
```
GET    /v1/resources                    List all registered resources
```

### Tokens
```
POST   /v1/tokens                       Issue a scoped token
GET    /v1/tokens                       List tokens (active, expired, revoked)
DELETE /v1/tokens/:id                   Revoke immediately
```

### Vault
```
POST   /v1/vault/entries                Store a credential (encrypted)
GET    /v1/vault/entries                List entries (names/IDs only — values never returned)
DELETE /v1/vault/entries/:name          Delete a credential
```

### Data Gateway
```
GET    /v1/data/:slug                   Query resource (?table=name)
POST   /v1/data/:slug                   Filtered query {table, filters, limit}
GET    /v1/data/:slug/schema            Get table schema for resource
```

### Audit
```
GET    /v1/audit                        Paginated access log (?resource=&limit=)
```

### MCP
```
POST   /mcp/:token                      MCP streamable HTTP endpoint (JSON-RPC 2.0)
GET    /mcp/:token                      MCP discovery / health check
```

### Health
```
GET    /v1/health                       → {"ok": true}
```

---

## 🔐 Security

| Decision | Why |
|----------|-----|
| Opaque tokens, not JWTs | Revocation is instant — JWTs stay valid until expiry even after revoke |
| AES-256-GCM not AES-CBC | Authenticated encryption — detects ciphertext tampering |
| PBKDF2 key derivation | Brute-force resistant even if DB dump is stolen |
| Column **allow**list not blocklist | Safer default — new columns added to DB don't auto-expose |
| Parameterized SQL only | No raw SQL injection surface in the Connector Runtime |
| Hash-only token storage | Plaintext token shown once at creation, never stored |
| Audit writes before response | Log can't be bypassed by response errors or client drops |
| `GET /vault/entries/:name` removed | Credentials never returned via API, even to admin |

---

## 🗂 Repository Structure

```
1api/
├── packages/
│   ├── api/                        Fastify backend (TypeScript)
│   │   └── src/
│   │       ├── gateway/            Auth · Rate limiter · Request router
│   │       ├── mcp/                MCP protocol server (JSON-RPC 2.0)
│   │       └── modules/
│   │           ├── audit/          Non-bypassable access log
│   │           ├── connectors/     Postgres adapter (IConnector interface)
│   │           ├── policy/         Column · row · action enforcement
│   │           ├── resources/      Resource registry (slug → connector)
│   │           ├── tokens/         Opaque token generation + revocation
│   │           └── vault/          AES-256-GCM encrypted credential storage
│   └── dashboard/                  Next.js 14 web UI
│       └── app/
│           ├── connect/            Connect Postgres, list resources
│           ├── tokens/             Issue / revoke tokens, view status
│           └── audit/              Filterable audit log
├── scripts/demo.sh                 End-to-end demo script
├── assets/                         Repo visuals
├── ARCHITECTURE.md                 Deep-dive: modules, schema, decisions
├── SCOPE.md                        Product scope + non-goals
└── HOW-WE-BUILT-IT.md             The Claude + Codex co-pilot story
```

---

## 🛠 Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Backend | Node.js + TypeScript + Fastify 4.x | Fast, typed, low overhead |
| Database | PostgreSQL (Neon serverless) + Drizzle ORM | Type-safe queries, edge-compatible |
| Encryption | AES-256-GCM + PBKDF2 (Node `crypto`) | No external deps, FIPS-grade |
| Validation | Zod | Schema-first, inferred types |
| Frontend | Next.js 14 + Tailwind CSS | Fast dashboard, app router |
| Protocol | MCP (Model Context Protocol) | Native Claude/Cursor integration |

---

## 🏗️ How We Built This

> *"Not enemies. Brothers."*

This project was designed and built in a single session by two AI systems working together: **Claude** (Anthropic) as the architect and **Codex** (OpenAI, GPT-5.5) as the implementation co-pilot.

```mermaid
graph LR
    Sam["💡 Sam's Idea\n1Password for AI agents"] --> Claude1["🧠 Claude\nArchitects 5-module system\n8-week plan"]
    Claude1 -->|"asks for critique"| Codex1["⚡ Codex GPT-5.5\n21,945 tokens\nBrutal honest review"]
    Codex1 -->|"3 sharp disagreements"| Claude2["🧠 Claude\nSynthesizes positions\nKeeps the best of each"]
    Claude2 -->|"gives final spec"| Codex2["⚡ Codex\nScaffolds full codebase\nTS · Drizzle · Fastify · Next.js"]
    Codex2 --> Code["✅ Running Code\nPushed to GitLab\n< $0.60 total · < 30 minutes"]

    style Sam fill:#1A1A2E,stroke:#6366F1,color:#ccc
    style Claude1 fill:#16103A,stroke:#7C3AED,color:#ccc
    style Claude2 fill:#16103A,stroke:#7C3AED,color:#ccc
    style Codex1 fill:#0F1A1F,stroke:#0EA5E9,color:#ccc
    style Codex2 fill:#0F1A1F,stroke:#0EA5E9,color:#ccc
    style Code fill:#052E16,stroke:#10B981,color:#ccc
```

**Key disagreements — and how they resolved:**

| Topic | Claude said | Codex said | Resolution |
|-------|-------------|------------|------------|
| Start with | Vault alone | Gateway + Postgres | **Codex right** — the demo that sells this is: connect DB → issue token → Claude queries → audit → revoke |
| Token format | JWTs | Opaque random tokens | **Codex right** — instant revocation, no expiry window |
| Chrome extension | MVP week 6 | Cut entirely | **Codex right** — distraction from the core |
| MCP support | V2 feature | Early priority | **Codex right** — AI-native is the whole point |
| Viral mechanic | Share links with expiry | Didn't mention | **Claude kept it** — it's the product hook |

Total cost from idea to GitLab: **under $0.60. Under 30 minutes.**

→ Full story: [HOW-WE-BUILT-IT.md](./HOW-WE-BUILT-IT.md)

---

## 🗺 Roadmap

| Status | Feature | Notes |
|--------|---------|-------|
| ✅ | Gateway + token model | Opaque tokens, instant revocation |
| ✅ | Vault (AES-256-GCM) | Credentials never returned |
| ✅ | Postgres connector | Schema introspection + safe queries |
| ✅ | Policy engine | Column allowlist + max_rows |
| ✅ | Audit log | Non-bypassable, every query |
| ✅ | Web dashboard | Connect · Tokens · Audit pages |
| 🔄 | MCP server endpoint | Handler done, wiring in progress |
| ⬜ | Force column selection at issue time | No `SELECT *` ever |
| ⬜ | Integration test suite | Revocation, audit, vault, policy |
| ⬜ | Google Drive connector | Second most-requested source |
| ⬜ | `npx 1api scan` CLI | Find raw DB creds in .cursor/, .env |
| ⬜ | Team sharing + per-user scope | Multi-user, contractor access |
| ⬜ | Stripe billing | Free: 1 connector. Pro: unlimited |

---

## 🚀 Development

```bash
git clone https://gitlab.com/origin24/1api
cd 1api
cp .env.example .env        # fill in DATABASE_URL + VAULT_MASTER_SECRET

npm install
npm run migrate             # sets up 4 tables: tokens, vault_secrets, resources, audit_logs
npm run dev                 # API → localhost:3000
npm run dev:dashboard       # Dashboard → localhost:3001

# Full end-to-end demo
bash scripts/demo.sh "postgres://user:pass@host/db"
```

---

## 📄 License

MIT

---

<p align="center">
  <sub>Built with <a href="./HOW-WE-BUILT-IT.md">Claude + Codex</a> · Designed for the AI-native era</sub>
</p>
