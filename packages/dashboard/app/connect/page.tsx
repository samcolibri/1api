"use client";

import { useState } from "react";

const API = "http://localhost:3000";

export default function ConnectPage() {
  const [adminKey, setAdminKey] = useState("");
  const [name, setName] = useState("");
  const [dsn, setDsn] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [resources, setResources] = useState<Array<{ id: string; name: string; connector_type: string; created_at: string }>>([]);
  const [loadingResources, setLoadingResources] = useState(false);

  async function loadResources() {
    setLoadingResources(true);
    try {
      const res = await fetch(`${API}/v1/resources`, { headers: { "x-admin-api-key": adminKey } });
      const data = await res.json();
      setResources(data.resources ?? []);
    } catch {
      setResources([]);
    } finally {
      setLoadingResources(false);
    }
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const res = await fetch(`${API}/v1/connectors/postgres`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-api-key": adminKey },
        body: JSON.stringify({ name, dsn })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(JSON.stringify(data, null, 2));
      } else {
        setResult(JSON.stringify(data, null, 2));
        loadResources();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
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
      <div style={{ maxWidth: 640, margin: "48px auto", padding: "0 24px" }}>
        <h2 style={{ marginBottom: 8 }}>Connect a Database</h2>
        <p style={{ color: "#6b7280", marginBottom: 32 }}>Link a Postgres database. Its DSN is encrypted and stored — never returned to callers.</p>

        <form onSubmit={connect} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <label style={labelStyle}>
            Admin API Key
            <input style={inputStyle} type="password" value={adminKey} onChange={e => setAdminKey(e.target.value)} placeholder="8fd5b30dc…" required />
          </label>
          <label style={labelStyle}>
            Resource Name <span style={{ color: "#9ca3af", fontWeight: 400 }}>(slug, no spaces)</span>
            <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="prod-db" required />
          </label>
          <label style={labelStyle}>
            Postgres DSN
            <input style={inputStyle} value={dsn} onChange={e => setDsn(e.target.value)} placeholder="postgresql://user:pass@host/db" required />
          </label>
          <button type="submit" style={btnStyle} disabled={loading}>
            {loading ? "Connecting…" : "Connect"}
          </button>
        </form>

        {result && (
          <pre style={preStyle}>{result}</pre>
        )}
        {error && (
          <pre style={{ ...preStyle, borderColor: "#fca5a5", background: "#fef2f2", color: "#991b1b" }}>{error}</pre>
        )}

        <div style={{ marginTop: 40 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ margin: 0 }}>Connected Resources</h3>
            <button onClick={loadResources} style={{ ...btnStyle, padding: "6px 14px", fontSize: 13 }} disabled={loadingResources}>
              {loadingResources ? "Loading…" : "Refresh"}
            </button>
          </div>
          {resources.length === 0 ? (
            <p style={{ color: "#9ca3af" }}>No resources yet. Connect one above.</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <th style={thStyle}>Name</th>
                  <th style={thStyle}>Type</th>
                  <th style={thStyle}>Created</th>
                </tr>
              </thead>
              <tbody>
                {resources.map(r => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={tdStyle}><code>{r.name}</code></td>
                    <td style={tdStyle}>{r.connector_type}</td>
                    <td style={tdStyle}>{new Date(r.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </main>
  );
}

const labelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500 };
const inputStyle: React.CSSProperties = { border: "1px solid #d1d5db", borderRadius: 8, padding: "10px 12px", fontSize: 14, fontFamily: "inherit", width: "100%" };
const btnStyle: React.CSSProperties = { background: "#111827", color: "#fff", border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 500, cursor: "pointer" };
const preStyle: React.CSSProperties = { marginTop: 16, padding: 16, background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, fontSize: 13, overflowX: "auto" };
const thStyle: React.CSSProperties = { textAlign: "left", padding: "8px 12px", fontWeight: 500, color: "#6b7280", fontSize: 13 };
const tdStyle: React.CSSProperties = { padding: "8px 12px", color: "#374151" };
