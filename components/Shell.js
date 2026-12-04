'use client';

export default function Shell({ title, children }) {
  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }
  return (
    <>
      <header className="top">
        <strong>{title}</strong>
        <button className="ghost" onClick={logout}>Sign out</button>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
