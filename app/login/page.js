'use client';
import { useState } from 'react';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e) {
    e.preventDefault();
    setErr('');
    const r = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!r.ok) { setErr('Wrong username or password'); return; }
    const d = await r.json();
    window.location.href = d.role === 'staff' ? '/tasks' : '/admin';
  }

  return (
    <main className="wrap narrow">
      <h1>Sign in</h1>
      <form onSubmit={submit} className="card">
        <label>Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </label>
        <label>Password
          <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 'normal', marginTop: 8 }}>
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} style={{ width: 'auto', margin: 0 }} />
          Show password
        </label>
        <button type="submit">Sign in</button>
        {err && <p className="err">{err}</p>}
      </form>
    </main>
  );
}
