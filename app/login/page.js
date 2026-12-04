'use client';
import { useState } from 'react';

const field = {
  width: '100%', padding: '12px 14px', fontSize: 16, border: '1px solid #d0d5dd',
  borderRadius: 10, background: '#fff', boxSizing: 'border-box', marginTop: 6, outline: 'none',
};

function Logo() {
  // Replace public/logo.svg with your own logo file of the same name to change it.
  return <img src="/logo.svg" alt="Survey logo" width={72} height={72} style={{ display: 'block', margin: '0 auto' }} />;
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    const r = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    setBusy(false);
    if (!r.ok) { setErr('Wrong username or password'); return; }
    const d = await r.json();
    window.location.href = d.role === 'staff' ? '/tasks' : '/admin';
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box', background: 'linear-gradient(160deg, #1d4f91 0%, #0f2d57 100%)' }}>
      <div style={{ width: '100%', maxWidth: 400, background: '#fff', borderRadius: 18, padding: '32px 24px', boxShadow: '0 20px 50px rgba(0,0,0,.25)', textAlign: 'center' }}>
        <Logo />
        <h1 style={{ margin: '14px 0 4px', fontSize: 22, color: '#1d2430' }}>GPC Survey Application</h1>
        <div style={{ fontSize: 15, color: '#667085', marginBottom: 24 }}>Tehsil Naushera</div>

        <form onSubmit={submit} style={{ textAlign: 'left' }}>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#344054' }}>
            Username
            <input style={field} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" />
          </label>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#344054', marginTop: 16 }}>
            Password
            <input style={field} type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#344054', marginTop: 10 }}>
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} style={{ width: 'auto', margin: 0 }} />
            Show password
          </label>

          {err && <p style={{ color: '#b42318', fontSize: 14, margin: '14px 0 0' }}>{err}</p>}

          <button type="submit" disabled={busy || !username || !password} style={{ width: '100%', marginTop: 22, padding: '14px', fontSize: 16, fontWeight: 600, border: 0, borderRadius: 10, background: busy || !username || !password ? '#98a2b3' : '#1d4f91', color: '#fff', cursor: 'pointer' }}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
