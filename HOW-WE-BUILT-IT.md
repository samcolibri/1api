# How We Built 1API — Claude + Codex as Co-Pilots

This project was designed and scaffolded in a single session using two AI systems working together:
**Claude** (Anthropic) as the architect and **Codex** (OpenAI, GPT-5.5) as the implementation co-pilot.

Not enemies. Brothers.

---

## The Conversation

### Round 1: Sam's Idea

Sam described the concept:
> "1API like 1password — save all APIs, one master key, connect any database or data source, auto-generate endpoints, give Claude your whole account API and it can access everything, share APIs with expiry like 1Password sharing links, Chrome extension."

### Round 2: Claude's Architecture

Claude designed the initial 5-module architecture:
- Vault (credential storage)
- Connector (data source adapters)  
- Endpoint Registry (auto-generated REST routes)
- Access Control (tokens + expiry + sharing)
- Gateway (single entry point)

8-week MVP plan. Postgres first, then Drive, then Chrome extension, then billing.

### Round 3: Codex Weighs In

Claude asked Codex directly:
```bash
codex exec --full-auto "Here's the 1API architecture. Give me your honest critique..."
```

**Codex's verdict (GPT-5.5, 21,945 tokens):**

> "The core insight is strong. The weak part is the framing. 'Store secrets' is crowded — HashiCorp Vault, Infisical already own that. Your sharper wedge is: let agents safely use private data without ever seeing root credentials."

Codex flagged three things Claude missed:
1. Never give AI the master key — only short-lived scoped tokens
2. Auto-generate REST endpoints is PostgREST. Your edge is the policy layer on top.
3. Build Gateway + Postgres first, not Vault alone. The demo that sells this is: connect DB → issue token → Claude queries it → audit shows it → revoke → locked out.

Codex also recommended: MCP protocol support early (not just REST), opaque tokens not JWTs, cut Chrome extension from MVP.

### Round 4: Claude's Synthesis

Claude agreed with Codex on positioning, security, and sequencing. Kept one thing Codex didn't mention: **the sharing UX is the viral mechanic.** The 7-day share link is what makes this feel like a product, not a DevOps tool.

Final architecture: 6 modules (added Policy Engine as a first-class module), revised to 4-week MVP, repositioned as "scoped access gateway for AI agents."

### Round 5: Codex Builds It

Claude gave Codex the final spec and turned it loose:
```bash
codex exec --full-auto "Scaffold a production-ready Node.js + TypeScript monorepo for 1API..."
```

Codex (GPT-5.5) wrote:
- Full TypeScript monorepo structure
- Gateway auth middleware
- Token service (opaque tokens, SHA-256 hashing)
- Vault service (AES-256-GCM encryption)
- Postgres connector (schema introspection + safe query execution)
- Policy engine
- Audit service
- Drizzle ORM schema
- Next.js dashboard scaffold
- `.env.example`, `.gitignore`, `package.json`

Claude wrote the documentation (README, ARCHITECTURE, SCOPE, this file).

---

## The Workflow

```
Sam has idea
    ↓
Claude architects it (planner agent + synthesizes to architecture)
    ↓
Claude asks Codex: "what do you think?"
    ↓
Codex critiques via: codex exec --full-auto "..."
    ↓
Claude synthesizes both positions, takes the best of each
    ↓
Claude directs Codex: "build this"
    ↓
Codex implements via: codex exec --full-auto "scaffold..."
    ↓
Claude reviews, writes docs, pushes to GitLab
    ↓
Sam says: go or no go
```

## Why This Works

Claude is strong at:
- Architecture decisions
- Tradeoff analysis
- Security reasoning
- Cross-referencing multiple technical inputs
- Documentation

Codex is strong at:
- Rapid code generation
- Following detailed specs
- TypeScript boilerplate
- Staying in the codebase working directory

Neither replaces the other. Claude doesn't write boilerplate well at scale. Codex doesn't have the architectural reasoning to catch "you're building a worse Infisical." Together they cover the full stack from idea to running code.

---

## Key Disagreements (Resolved)

| Topic | Claude | Codex | Resolution |
|-------|--------|-------|------------|
| Start with | Vault alone | Gateway + Postgres | Codex right — demo matters |
| Token format | JWTs | Opaque random tokens | Codex right — instant revocation |
| Chrome extension | MVP week 6 | Cut entirely | Codex right — distraction |
| Sharing mechanic | Core viral feature | Didn't mention | Claude kept it — it's the product hook |
| MCP support | V2 feature | Early priority | Codex right — AI-native is the whole point |

---

## Cost

- Claude (architecture + docs): ~$0.12
- Codex critique call: ~$0.03 (21,945 tokens on GPT-5.5)
- Codex scaffold call: ~$0.40 (estimated, full project generation)

Total from idea to GitLab: **under $0.60 and under 30 minutes.**
