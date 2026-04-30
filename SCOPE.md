# 1API — Product Scope

## Problem

AI agents (Claude, GPT, Gemini) need access to private data to be useful. Today the options are:
1. Paste your API key into the AI tool — insecure, no audit, no revocation
2. Build a custom integration — expensive, one-off, not reusable
3. Don't give AI access — the AI is useless for your private data

There is no "give Claude safe, audited, revocable access to my database" button.

## Solution

1API is that button.

Connect your data source. Define what's safe to expose. Issue a scoped token with an expiry. Give it to Claude. See everything it does in the audit log. Revoke it when done.

## Who It's For

**Primary:** Developers and technical founders who use AI agents heavily and need those agents to safely access private data (databases, drive files, credentials).

**Secondary:** Teams who want to share data access with contractors or external tools for a defined period — without creating permanent credentials.

**Not for (v1):** Non-technical users, enterprise SSO/SAML, write access to production databases.

## What It Is Not

- Not a secrets manager (HashiCorp Vault, Infisical own that)
- Not a REST API generator (PostgREST does that)
- Not an integration platform (Zapier, n8n own that)
- Not an API key rotation tool

## Differentiators

1. **Agent-native:** Tokens generate MCP tool schemas automatically — Claude sees `query_customers_readonly` as a callable tool, not a raw HTTP endpoint
2. **Policy at the column level:** Not just "access this table" but "access these 4 columns, max 100 rows, read-only"
3. **Instant revocation:** Opaque tokens, not JWTs — revoke fires in milliseconds
4. **Built for sharing:** 7-day share links with expiry and scope — the 1Password UX for data access
5. **Full audit trail:** Every agent query logged with token identity, timestamp, row count

## MVP Scope (4 Weeks)

### In Scope
- User registration + master key generation
- Vault: encrypted storage for API keys and credentials
- Postgres connector: connect DB, introspect schema, publish resources
- Policy engine: column allowlist, max rows, read-only enforcement
- Token issuance: scoped, expiring, revocable
- Gateway: token validation, policy enforcement, routing
- Audit log: every data access recorded
- Basic web dashboard: connect, publish, issue token, revoke, view audit
- `/v1/data/:slug` query endpoint (GET + POST with filter body)

### Out of Scope (v1)
- Google Drive, Notion, MySQL, S3 connectors
- Write access (`POST /data/`)
- Chrome extension
- MCP server endpoint (v2)
- Team accounts / multi-user
- Billing / Stripe
- Self-hosted deployment
- Row-level security / per-user scoping within a team
- WebSocket / streaming results

## v2 Roadmap

| Feature | Rationale |
|---------|-----------|
| MCP protocol endpoint | AI-native tool descriptions, Claude can call 1API tools directly |
| Google Drive connector | Second-most-requested data source after Postgres |
| Write endpoints | Useful for agents that need to update data |
| Chrome extension | Autofill API keys in browser tools |
| Team sharing | Multi-user scoping, contractor access |
| Billing | Free: 1 connector, 3 active tokens. Pro: unlimited |
| Self-hosted | Enterprise compliance requirement |

## Success Metrics (MVP)

- Demo works end-to-end in under 2 minutes
- Token revocation confirmed in under 500ms
- Audit log captures 100% of data access events
- Postgres connector handles tables with up to 1M rows (via LIMIT enforcement)
- Zero plaintext credentials in any API response or log

## Non-Goals (permanent)

- 1API will never return connector credentials (DSNs, API keys) to any caller
- 1API will never auto-expose all tables when a connector is added
- 1API will never allow raw SQL in data query requests
