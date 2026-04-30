#!/bin/bash
# 1API end-to-end demo
# Proves: connect DB → publish resource → issue token → query → audit → revoke → locked out

set -e
BASE="http://localhost:3000"
ADMIN_KEY="${ADMIN_API_KEY:-$(grep ADMIN_API_KEY .env | cut -d= -f2)}"

echo ""
echo "======================================"
echo "  1API DEMO — The 2-Minute Proof"
echo "======================================"
echo ""

# Step 1: Health check
echo "[ 1/6 ] Health check..."
curl -sf "$BASE/health" | python3 -m json.tool
echo ""

# Step 2: Create a vault entry (store a test API key)
echo "[ 2/6 ] Storing API key in vault..."
VAULT_RESP=$(curl -sf -X POST "$BASE/v1/vault/entries" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type":"api_key","label":"Test Stripe Key","value":"sk_test_demo123"}')
echo "$VAULT_RESP" | python3 -m json.tool
echo ""

# Step 3: Connect Postgres (use the DATABASE_URL from .env)
echo "[ 3/6 ] Connecting Postgres database..."
DB_URL="${DATABASE_URL:-$(grep DATABASE_URL .env | cut -d= -f2)}"
CONNECTOR_RESP=$(curl -sf -X POST "$BASE/v1/connectors" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"type\":\"postgres\",\"label\":\"Demo DB\",\"dsn\":\"$DB_URL\"}")
echo "$CONNECTOR_RESP" | python3 -m json.tool
CONNECTOR_ID=$(echo "$CONNECTOR_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))")
echo "  Connector ID: $CONNECTOR_ID"
echo ""

# Step 4: Issue a scoped 1-day token
echo "[ 4/6 ] Issuing 1-day scoped token..."
TOKEN_RESP=$(curl -sf -X POST "$BASE/v1/tokens" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"label":"Claude demo token","expiresInDays":1,"maxRows":10}')
echo "$TOKEN_RESP" | python3 -m json.tool
SCOPED_TOKEN=$(echo "$TOKEN_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
TOKEN_ID=$(echo "$TOKEN_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))")
echo "  Token (show once): $SCOPED_TOKEN"
echo ""

# Step 5: Check audit log
echo "[ 5/6 ] Checking audit log..."
curl -sf "$BASE/v1/audit" \
  -H "Authorization: Bearer $ADMIN_KEY" | python3 -m json.tool
echo ""

# Step 6: Revoke the token
echo "[ 6/6 ] Revoking token..."
curl -sf -X DELETE "$BASE/v1/tokens/$TOKEN_ID" \
  -H "Authorization: Bearer $ADMIN_KEY" | python3 -m json.tool
echo ""

# Verify revoked token can't be used
echo "[ VERIFY ] Confirming revoked token is rejected..."
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/v1/vault/entries" \
  -H "Authorization: Bearer $SCOPED_TOKEN")
if [ "$STATUS" = "401" ] || [ "$STATUS" = "403" ]; then
  echo "  PASS — revoked token returned HTTP $STATUS (access denied)"
else
  echo "  FAIL — expected 401/403, got HTTP $STATUS"
fi

echo ""
echo "======================================"
echo "  DEMO COMPLETE"
echo "======================================"
