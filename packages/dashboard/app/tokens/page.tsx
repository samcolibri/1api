"use client";

import { useState } from "react";

const API = "http://localhost:3000";

type Token = {
  id: string;
  name: string;
  expires_at: string;
  revoked_at?: string | null;
  created_at: string;
};

export default function TokensPage() {
  const [adminKey, setAdminKey] = useState("");
  const [tokens, setTokens] = useState<Token[]>([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState("");
  const [resource, setResource] = useState("");
  const [ttlDays, setTtlDays] = useState("7");
  const [maxRows, setMaxRows] = useState("100");
  const [issuing, setIssuing] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadTokens() {
    if (!adminKey) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/v1/tokens`, { headers: { "x-admin-api-key": adminKey } });
      const data = await res.json();
      setTokens(data.tokens ?? []);
    } finally {
      setLoading(false);
    }
  }

  async function issueToken(e: React.FormEvent) {
    e.preventDefault();
    setIssuing(true);
    setNewToken(null);
    setError(null);
    try {
      const res = await fetch(`${API}/v1/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-api-key": adminKey },
        body: JSON.stringify({
          name,
          expires_in_seconds: Number(ttlDays) * 86400,
          policy: {
            resources: {
              [resource]: { actions: ["query", "schema"], max_rows: Number(maxRows) }
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(JSON.stringify(data, null, 2));
      } else {
        setNewToken(data.token);
        loadTokens();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIssuing(false);
    }
  }

  async function revoke(id: string) {
    await fetch(`${API}/v1/tokens/${id}`, { method: "DELETE", headers: { "x-admin-api-key": adminKey } });
    loadTokens();
  }

  return (
    <main className="shell">
      <nav className="nav">
        <div className="brand">1API</div>
        <div className="links">
          <a href="/">Home</a>
          <a href="/connect">Connect</a>
          <a href="/tokens">Tokens</a>
          <a href="/audit">Audit</a>
        </div>
      </nav>
      <div style={{ maxWidth: 720, margin: "48px auto", padding: "0 24px" }}>
        <h2 style={{ marginBottom: 8 }}>Tokens</h2>
        <p style={{ color: "#6b7280", marginBottom: 32 }}>Issue scoped access tokens. Each token is shown exactly once — store it immediately.</p>

        <div style={{ display: "flex", gap: 8, marginBottom: 32 }}>
          <input
            style={{ ...inputStyle, flex: 1 }}
            type="password"
            value={adminKey}
            onChange={e => setAdminKey(e.target.value)}
            placeholder="Admin API key"
          />
          <button style={btnStyle} onClick={loadTokens} disabled={loading}>
            {loading ? "Loading…" : "Load tokens"}
          </button>
        </div>

        <form onSubmit={issueToken} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 24, marginBottom: 32 }}>
          <h3 style={{ margin: "0 0 20px" }}>Issue new token</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <label style={labelStyle}>
              Label
              <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="Claude session" required />
            </label>
            <label style={labelStyle}>
              Resource name
              <input style={inputStyle} value={resource} onChange={e => setResource(e.target.value)} placeholder="demo-db" required />
            </label>
            <label style={labelStyle}>
              Expires (days)
              <input style={inputStyle} type="number" min="1" max="365" value={ttlDays} onChange={e => setTtlDays(e.target.value)} required />
            </label>
            <label style={labelStyle}>
              Max rows
              <input style={inputStyle} type="number" min="1" max="10000" value={maxRows} onChange={e => setMaxRows(e.target.value)} required />
            </label>
          </div>
          <button type="submit" style={btnStyle} disabled={issuing}>{issuing ? "Issuing…" : "Issue token"}</button>
        </form>

        {newToken && (
          <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 8, padding: 16, marginBottom: 24 }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#15803d" }}>Token issued — copy now, shown only once</p>
            <code style={{ wordBreak: "break-all", fontSize: 13 }}>{newToken}</code>
          </div>
        )}
        {error && <pre style={{ ...preStyle, borderColor: "#fca5a5", background: "#fef2f2", color: "#991b1b" }}>{error}</pre>}

        {tokens.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Expires</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}></th>
              </tr>
            </thead>
            <tbody>
              {tokens.map(t => (
                <tr key={t.id} style={{ borderBottom: "1px solid #f3f4f6", opacity: t.revoked_at ? 0.5 : 1 }}>
                  <td style={tdStyle}>{t.name}</td>
                  <td style={tdStyle}>{new Date(t.expires_at).toLocaleDateString()}</td>
                  <td style={tdStyle}>
                    {t.revoked_at ? <span style={{ color: "#dc2626" }}>Revoked</span> :
                      new Date(t.expires_at) < new Date() ? <span style={{ color: "#9ca3af" }}>Expired</span> :
                      <span style={{ color: "#16a34a" }}>Active</span>}
                  </td>
                  <td style={tdStyle}>
                    {!t.revoked_at && new Date(t.expires_at) > new Date() && (
                      <button onClick={() => revoke(t.id)} style={{ background: "none", border: "1px solid #fca5a5", borderRadius: 6, padding: "4px 10px", color: "#dc2626", cursor: "pointer", fontSize: 13 }}>
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}

const labelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500 };
const inputStyle: React.CSSProperties = { border: "1px solid #d1d5db", borderRadius: 8, padding: "10px 12px", fontSize: 14, fontFamily: "inherit", width: "100%" };
const btnStyle: React.CSSProperties = { background: "#111827", color: "#fff", border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 500, cursor: "pointer" };
const preStyle: React.CSSProperties = { padding: 16, background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, fontSize: 13, overflowX: "auto" };
const thStyle: React.CSSProperties = { textAlign: "left", padding: "10px 12px", fontWeight: 600, fontSize: 13, color: "#374151" };
const tdStyle: React.CSSProperties = { padding: "10px 12px", color: "#374151" };
