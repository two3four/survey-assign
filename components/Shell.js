'use client';

export default function Shell({ title, who, children }) {
  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }
  return (
    <>
      <header className="top">
        <div className="row" style={{ gap: 10, minWidth: 0 }}>
          <strong>{title}</strong>
          {who && <span style={{ fontSize: 13, opacity: 0.9 }}>{who}</span>}
        </div>
        <button className="ghost" onClick={logout}>Sign out</button>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
