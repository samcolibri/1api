"use client";

import { useState } from "react";

const API = "http://localhost:3000";

type AuditEntry = {
  id: string;
  token_id: string | null;
  resource: string;
  action: string;
  row_count: number;
  ip: string;
  metadata: Record<string, unknown>;
  timestamp: string;
};

export default function AuditPage() {
  const [adminKey, setAdminKey] = useState("");
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [resource, setResource] = useState("");
  const [limit, setLimit] = useState("50");

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit });
      if (resource) params.set("resource", resource);
      const res = await fetch(`${API}/v1/audit?${params}`, { headers: { "x-admin-api-key": adminKey } });
      const data = await res.json();
      setLogs(data.audit ?? []);
    } finally {
      setLoading(false);
    }
  }

  function statusColor(log: AuditEntry) {
    const status = log.metadata?.status;
    if (status === "error") return "#dc2626";
    return "#16a34a";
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
      <div style={{ maxWidth: 900, margin: "48px auto", padding: "0 24px" }}>
        <h2 style={{ marginBottom: 8 }}>Audit Log</h2>
        <p style={{ color: "#6b7280", marginBottom: 32 }}>Every data access through the gateway is logged here. Non-bypassable.</p>

        <div style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
          <input
            style={{ ...inputStyle, width: 200 }}
            type="password"
            value={adminKey}
            onChange={e => setAdminKey(e.target.value)}
            placeholder="Admin API key"
          />
          <input
            style={{ ...inputStyle, width: 160 }}
            value={resource}
            onChange={e => setResource(e.target.value)}
            placeholder="Filter by resource"
          />
          <input
            style={{ ...inputStyle, width: 80 }}
            type="number"
            value={limit}
            onChange={e => setLimit(e.target.value)}
            placeholder="Limit"
          />
          <button style={btnStyle} onClick={load} disabled={loading}>
            {loading ? "Loading…" : "Load"}
          </button>
        </div>

        {logs.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>No audit entries yet.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
                <th style={thStyle}>Time</th>
                <th style={thStyle}>Resource</th>
                <th style={thStyle}>Action</th>
                <th style={thStyle}>Rows</th>
                <th style={thStyle}>IP</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Token</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td style={tdStyle}>{new Date(log.timestamp).toLocaleString()}</td>
                  <td style={tdStyle}><code>{log.resource}</code></td>
                  <td style={tdStyle}>{log.action}</td>
                  <td style={tdStyle}>{log.row_count}</td>
                  <td style={tdStyle}>{log.ip}</td>
                  <td style={tdStyle}>
                    <span style={{ color: statusColor(log), fontWeight: 500 }}>
                      {String(log.metadata?.status ?? "ok")}
                    </span>
                  </td>
                  <td style={tdStyle} title={log.token_id ?? ""}>
                    {log.token_id ? <code>{log.token_id.slice(0, 8)}…</code> : <span style={{ color: "#9ca3af" }}>—</span>}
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

const inputStyle: React.CSSProperties = { border: "1px solid #d1d5db", borderRadius: 8, padding: "10px 12px", fontSize: 14, fontFamily: "inherit" };
const btnStyle: React.CSSProperties = { background: "#111827", color: "#fff", border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 500, cursor: "pointer" };
const thStyle: React.CSSProperties = { textAlign: "left", padding: "10px 12px", fontWeight: 600, color: "#374151" };
const tdStyle: React.CSSProperties = { padding: "10px 12px", color: "#374151" };
