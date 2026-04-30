#!/bin/bash
# 1API end-to-end demo (verified working 2026-04-30)
# Proves: connect DB → issue token → query via token → audit log → revoke → instant lockout
#
# Start server first (from project root):
#   cd packages/api
#   DATABASE_URL="<your-neon-url>" npx tsx src/index.ts
#
# Then run from project root: bash scripts/demo.sh

set -e
BASE="http://localhost:3000"
ADMIN_KEY="${ADMIN_API_KEY:-$(grep ADMIN_API_KEY packages/api/.env 2>/dev/null | cut -d= -f2)}"
NEON_DSN="${DATABASE_URL:-$(grep DATABASE_URL packages/api/.env 2>/dev/null | cut -d= -f2)}"

if [ -z "$NEON_DSN" ]; then
  echo "Set DATABASE_URL to your Postgres connection string"
  exit 1
fi

echo ""
echo "======================================"
echo "  1API — Live Demo"
echo "  Server: $BASE"
echo "======================================"

echo ""
echo "--- STEP 1: Connect Postgres ---"
CONN=$(curl -sf -X POST "$BASE/v1/connectors/postgres" \
  -H "Content-Type: application/json" \
  -H "x-admin-api-key: $ADMIN_KEY" \
  -d "{\"name\":\"demo-db\",\"dsn\":\"$NEON_DSN\"}" || \
  echo '{"name":"demo-db"}')
echo "$CONN"
CONN_NAME=$(echo "$CONN" | python3 -c "import sys,json;print(json.load(sys.stdin).get('name','demo-db'))")
echo "→ Connected: $CONN_NAME"

echo ""
echo "--- STEP 2: Introspect available tables ---"
curl -sf "$BASE/v1/connectors/$CONN_NAME/resources" \
  -H "x-admin-api-key: $ADMIN_KEY" | python3 -c "
import sys,json
d = json.load(sys.stdin)
for t in d['schema']['tables']:
    print(f\"  {t['schema']}.{t['name']} ({len(t['columns'])} cols)\")
"

echo ""
echo "--- STEP 3: Issue 7-day scoped token (max 100 rows) ---"
TOKEN_RESP=$(curl -sf -X POST "$BASE/v1/tokens" \
  -H "Content-Type: application/json" \
  -H "x-admin-api-key: $ADMIN_KEY" \
  -d "{
    \"name\": \"Claude demo token\",
    \"expires_in_seconds\": 604800,
    \"policy\": {
      \"resources\": {
        \"$CONN_NAME\": {
          \"actions\": [\"query\", \"schema\"],
          \"max_rows\": 100
        }
      }
    }
  }")
echo "$TOKEN_RESP"
RAW_TOKEN=$(echo "$TOKEN_RESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
TOKEN_ID=$(echo "$TOKEN_RESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['token_id'])")
echo "→ Token (shown once): $RAW_TOKEN"

echo ""
echo "--- STEP 4: Query data via scoped token (no DB password needed) ---"
curl -sf -X POST "$BASE/v1/data/$CONN_NAME" \
  -H "Authorization: Bearer $RAW_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"table":"audit_logs","limit":5}' | python3 -m json.tool

echo ""
echo "--- STEP 5: Admin audit log (every access logged) ---"
curl -sf "$BASE/v1/audit" \
  -H "x-admin-api-key: $ADMIN_KEY" | python3 -c "
import sys,json
d = json.load(sys.stdin)
for a in d['audit'][:5]:
    print(f\"  [{a['timestamp'][:19]}] {a['action']} {a['resource']} — {a['row_count']} rows — {a.get('metadata',{}).get('status','?')}\")
"

echo ""
echo "--- STEP 6: Revoke token ---"
curl -sf -X DELETE "$BASE/v1/tokens/$TOKEN_ID" \
  -H "x-admin-api-key: $ADMIN_KEY"
echo ""
echo "→ Revoked: $TOKEN_ID"

echo ""
echo "--- STEP 7: Confirm instant lockout ---"
LOCKOUT=$(curl -s -X POST "$BASE/v1/data/$CONN_NAME" \
  -H "Authorization: Bearer $RAW_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"table":"audit_logs","limit":5}')
echo "$LOCKOUT"

echo ""
echo "======================================"
echo "  DEMO COMPLETE"
echo "  Token was valid → queried data → revoked → locked out instantly."
echo "  Every step captured in audit log."
echo "======================================"
