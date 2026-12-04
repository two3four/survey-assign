'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { norm } from '@/lib/normalize';

export default function Admin() {
  const [data, setData] = useState(null);
  const [scope, setScope] = useState('pending');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [staffPick, setStaffPick] = useState('');
  const [msg, setMsg] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [accMsg, setAccMsg] = useState('');
  const [colFilters, setColFilters] = useState({});

  const load = useCallback(async () => {
    const r = await fetch(`/api/records?status=${scope}`);
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setData(d);
    setStaffPick((s) => s || d.staff[0] || '');
  }, [scope]);

  useEffect(() => { load(); }, [load]);

  const records = data?.records || [];
  const cols = records[0] ? Object.keys(records[0]).filter((k) => !k.startsWith('_') && k !== 'assignment') : [];
  const visible = records.filter((r) =>
    (!q || JSON.stringify(r).includes(q)) &&
    cols.every((c) => !colFilters[c] || norm(r[c]).includes(norm(colFilters[c])))
  );

  function toggle(pid) {
    setSel((prev) => {
      const next = new Set(prev);
      next.has(pid) ? next.delete(pid) : next.add(pid);
      return next;
    });
  }

  async function assign() {
    const r = await fetch('/api/assign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processIds: [...sel], assignedTo: staffPick }),
    });
    const d = await r.json();
    setMsg(r.ok ? `Assigned ${d.assigned} record(s) to ${staffPick}${d.skipped ? `, ${d.skipped} already approved` : ''}` : d.error);
    setSel(new Set());
    load();
  }

  async function createAccount(e) {
    e.preventDefault();
    setAccMsg('');
    const r = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: newUser, password: newPass }),
    });
    const d = await r.json();
    if (!r.ok) { setAccMsg(d.error || 'Could not create account'); return; }
    setAccMsg(`Created staff account "${d.username}"`);
    setNewUser(''); setNewPass('');
    load();
  }

  async function review(pid, action) {
    const note = action === 'reject' ? (window.prompt('Reason for rejection?') || '') : '';
    await fetch('/api/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, action, note }),
    });
    load();
  }

  return (
    <Shell title="Admin: survey assignments">
      <div className="card row">
        <select style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="pending">Pending (Status Name filter)</option>
          <option value="all">All rows</option>
        </select>
        <input style={{ width: 260 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span>{visible.length} row(s)</span>
        <span style={{ marginLeft: 'auto' }} />
        <select style={{ width: 'auto' }} value={staffPick} onChange={(e) => setStaffPick(e.target.value)}>
          {(data?.staff || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button disabled={!sel.size || !staffPick} onClick={assign}>Assign selected ({sel.size})</button>
      </div>
      {msg && <p className="ok">{msg}</p>}

      <div className="card">
        <strong>Staff accounts</strong>
        <p style={{ fontSize: 13 }}>Current staff: {(data?.staff || []).join(', ') || 'none yet'}</p>
        <form className="row" onSubmit={createAccount}>
          <input style={{ width: 200 }} placeholder="Username" value={newUser} onChange={(e) => setNewUser(e.target.value)} />
          <input style={{ width: 200 }} type="password" placeholder="Password (min 6)" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
          <button type="submit" disabled={!newUser || !newPass}>Create staff account</button>
        </form>
        {accMsg && <p className={accMsg.startsWith('Created') ? 'ok' : 'err'}>{accMsg}</p>}
      </div>

      <div className="card table-wrap">
        {data === null ? <p>Loading…</p> : (
          <table>
            <thead>
              <tr>
                <th></th>
                {cols.map((c) => <th key={c}>{c}</th>)}
                <th>Assigned to</th>
                <th>Workflow</th>
                <th>Files</th>
                <th>Geometry</th>
                <th>Review</th>
              </tr>
              <tr>
                <td><button className="ghost small" onClick={() => setColFilters({})}>Clear</button></td>
                {cols.map((c) => (
                  <td key={c}>
                    <input
                      style={{ width: 120, marginTop: 0, padding: 4 }}
                      placeholder="filter"
                      value={colFilters[c] || ''}
                      onChange={(e) => setColFilters({ ...colFilters, [c]: e.target.value })}
                    />
                  </td>
                ))}
                <td colSpan={5}></td>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const pid = String(r['Process ID']);
                const a = r.assignment;
                const files = (a?.Attachments || '').split('\n').filter(Boolean);
                return (
                  <tr key={pid}>
                    <td><input type="checkbox" style={{ width: 'auto' }} checked={sel.has(pid)} onChange={() => toggle(pid)} disabled={a?.Status === 'Approved'} /></td>
                    {cols.map((c) => <td key={c} className={c === 'Combined Details' || c === 'Khasra Number' ? 'wrap-cell' : ''}>{r[c]}</td>)}
                    <td>{a?.AssignedTo || '—'}</td>
                    <td>{a ? <span className={`pill ${a.Status}`}>{a.Status}</span> : <span className="pill">Unassigned</span>}{a?.ReviewNote && <div>Note: {a.ReviewNote}</div>}</td>
                    <td>{files.map((u, i) => <div key={u}><a href={u} target="_blank" rel="noreferrer">File {i + 1}</a></div>)}</td>
                    <td className="wrap-cell">{a?.Geometry ? `${a.Geometry.split(';').length} pts` : '—'}</td>
                    <td>
                      {a?.Status === 'Submitted' && (
                        <div className="row">
                          <button className="small" onClick={() => review(pid, 'approve')}>Approve</button>
                          <button className="small danger" onClick={() => review(pid, 'reject')}>Reject</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Shell>
  );
}
