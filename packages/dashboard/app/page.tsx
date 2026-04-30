const navItems = [
  { href: "/connect", label: "Connect" },
  { href: "/tokens", label: "Tokens" },
  { href: "/audit", label: "Audit" }
];

export default function Page() {
  return (
    <main className="shell">
      <nav className="nav" aria-label="Primary">
        <div className="brand">1API</div>
        <div className="links">
          {navItems.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </div>
      </nav>
      <section className="hero">
        <div>
          <p className="eyebrow">Private data access gateway</p>
          <h1>Issue scoped API tokens for databases without exposing credentials.</h1>
          <p className="lede">
            Connect resources, create least-privilege tokens, and audit every query from one control plane.
          </p>
        </div>
        <div className="panel" aria-label="Gateway status">
          <div>
            <span>Gateway</span>
            <strong>Ready</strong>
          </div>
          <div>
            <span>Resources</span>
            <strong>Postgres</strong>
          </div>
          <div>
            <span>Controls</span>
            <strong>Policy + Audit</strong>
          </div>
        </div>
      </section>
    </main>
  );
}
