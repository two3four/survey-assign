'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import * as XLSX from 'xlsx';

const panelStyle = {
  position: 'absolute', top: '100%', left: 0, zIndex: 20, background: '#fff', color: '#1d2430',
  border: '1px solid #c5ccd6', borderRadius: 6, padding: 8, minWidth: 240, maxHeight: 340,
  overflow: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,.15)', fontWeight: 'normal',
  textAlign: 'left', whiteSpace: 'normal',
};

function FilterPanel({ pos, values, selected, onToggle, onSelectAll, onSelectNone, onClose }) {
  const [search, setSearch] = useState('');
  const shown = values.filter((v) => (v === '' ? '(blank)' : v).toLowerCase().includes(search.toLowerCase()));
  return (
    <div style={{ ...panelStyle, position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxH }} onClick={(e) => e.stopPropagation()}>
      <input
        style={{ width: '100%', marginTop: 0, marginBottom: 6, padding: 4 }}
        placeholder="Search values"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="ghost small" onClick={onSelectAll}>Select all</button>
        <button className="ghost small" onClick={onSelectNone}>None</button>
        <button className="small" onClick={onClose}>Done</button>
      </div>
      {shown.map((v) => (
        <label key={v || '__blank'} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '3px 0', fontWeight: 'normal' }}>
          <input
            type="checkbox"
            style={{ width: 'auto', margin: 0 }}
            checked={!selected || selected.has(v)}
            onChange={() => onToggle(v)}
          />
          <span>{v === '' ? '(blank)' : v}</span>
        </label>
      ))}
      {shown.length === 0 && <p style={{ fontSize: 13, color: '#667085' }}>No matching values</p>}
    </div>
  );
}

function ReviewPanel({ records, onAction }) {
  const items = records.filter((r) => r.assignment?.Status === 'Submitted');
  if (!items.length) {
    return <div className="card"><p>No submissions waiting for review.</p></div>;
  }
  return (
    <div>
      {items.map((r) => {
        const a = r.assignment;
        const pid = String(r['Process ID']);
        const shots = (a.Attachments || '').split('\n').filter(Boolean);
        return (
          <div className="card" key={pid}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: 'bold' }}>{r['Mauza Name']}</div>
                <div>Process ID: <strong>{pid}</strong> · {r['Owner Name']} · {r['Owner Mobile NO']}</div>
                <div style={{ fontSize: 13, color: '#667085' }}>
                  Staff: {a.AssignedTo} · Submitted: {a.SubmittedAt ? new Date(a.SubmittedAt).toLocaleString() : '—'}
                </div>
              </div>
              <div className="row">
                {Number(a.Resubmits || 0) > 0 && <span className="pill">Resubmitted</span>}
                <span className="pill Submitted">Submitted</span>
              </div>
            </div>
            <div className="row" style={{ margin: '12px 0' }}>
              {shots.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer">
                  <img src={u} alt={`Screenshot ${i + 1}`} style={{ height: 200, borderRadius: 6, border: '1px solid #d0d5dd' }} />
                </a>
              ))}
            </div>
            {a.SubmitNote && (
              <div style={{ margin: '8px 0', padding: 8, background: '#fff7e6', borderRadius: 6 }}>
                <strong style={{ fontSize: 13 }}>Staff note with this submission</strong>
                <div dir="auto" style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{a.SubmitNote}</div>
              </div>
            )}
            {(r.comments || []).length > 0 && (
              <div style={{ margin: '8px 0', padding: 8, background: '#f8fafc', borderRadius: 6 }}>
                <strong style={{ fontSize: 13 }}>Staff comments</strong>
                {r.comments.map((c) => (
                  <div key={c._row} style={{ fontSize: 14, marginTop: 4 }}>
                    <b>{c.Username}</b> <span style={{ fontSize: 12, color: '#667085' }}>{new Date(c.At).toLocaleString()}</span>
                    <div dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{c.Text}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="row">
              <button onClick={() => onAction(pid, 'approve')}>Approve</button>
              <button className="danger" onClick={() => onAction(pid, 'reject')}>Reject</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div className="card" style={{ flex: '1 1 170px', marginBottom: 0 }}>
      <div style={{ fontSize: 12, color: '#667085' }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 'bold' }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: '#667085' }}>{sub}</div>}
    </div>
  );
}

function Dashboard() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/dashboard').then(async (r) => {
      const j = await r.json();
      if (!r.ok) setErr(j.error || 'Could not load dashboard'); else setD(j);
    });
  }, []);

  if (err) return <div className="card err">{err}</div>;
  if (!d) return <div className="card">Loading…</div>;

  const maxDay = Math.max(1, ...d.last7.map((x) => Math.max(x.assigned, x.submitted)));

  return (
    <div>
      <p style={{ fontSize: 13, color: '#667085' }}>
        Today: {d.today} (Karachi time). Reload the page for the latest numbers.
      </p>
      <div className="row" style={{ alignItems: 'stretch' }}>
        <StatCard label="Assigned today" value={d.assignedToday} />
        <StatCard label="Submitted today" value={d.submittedToday} />
        <StatCard label="Reviewed today" value={d.reviewedToday} />
        <StatCard label="Waiting for review" value={d.totals.Submitted} />
        <StatCard label="In progress" value={d.totals.Assigned} />
        <StatCard label="Approved" value={d.totals.Approved} />
        <StatCard label="Rejected" value={d.totals.Rejected} />
        <StatCard label="Pending in master sheet" value={d.pending} sub="Status Name = pending" />
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <strong>Last 7 days</strong>
        <div className="row" style={{ fontSize: 12, color: '#667085', margin: '4px 0' }}>
          <span style={{ display: 'inline-block', width: 12, height: 8, background: '#1d4e89' }} /> assigned
          <span style={{ display: 'inline-block', width: 12, height: 8, background: '#12b76a' }} /> submitted
        </div>
        {d.last7.map((day) => (
          <div key={day.date} className="row" style={{ margin: '6px 0', flexWrap: 'nowrap' }}>
            <span style={{ width: 100, fontSize: 13 }}>{day.date}</span>
            <div style={{ flex: 1 }}>
              <div style={{ height: 10, width: `${(day.assigned / maxDay) * 100}%`, background: '#1d4e89', borderRadius: 4, marginBottom: 3 }} />
              <div style={{ height: 10, width: `${(day.submitted / maxDay) * 100}%`, background: '#12b76a', borderRadius: 4 }} />
            </div>
            <span style={{ fontSize: 13, width: 170 }}>{day.assigned} assigned · {day.submitted} submitted</span>
          </div>
        ))}
      </div>

      <div className="card table-wrap" style={{ marginTop: 14 }}>
        <strong>By staff</strong>
        <table style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>Staff</th>
              <th>Assigned today</th>
              <th>Submitted today</th>
              <th>Total assigned</th>
              <th>In progress</th>
              <th>Waiting review</th>
              <th>Approved</th>
              <th>Rejected</th>
            </tr>
          </thead>
          <tbody>
            {d.perStaff.map((x) => (
              <tr key={x.username}>
                <td>{x.username}</td>
                <td>{x.assignedToday}</td>
                <td>{x.submittedToday}</td>
                <td>{x.total}</td>
                <td>{x.Assigned}</td>
                <td>{x.Submitted}</td>
                <td>{x.Approved}</td>
                <td>{x.Rejected}</td>
              </tr>
            ))}
            {d.perStaff.length === 0 && <tr><td colSpan={8}>No staff accounts yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Admin() {
  const [data, setData] = useState(null);
  const [scope, setScope] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [staffPick, setStaffPick] = useState('');
  const [msg, setMsg] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [accMsg, setAccMsg] = useState('');
  const [colSel, setColSel] = useState({}); // column -> Set of selected values (absent = no filter)
  const [openCol, setOpenCol] = useState(null);
  const [tab, setTab] = useState('assign');
  const [pos, setPos] = useState({ top: 0, left: 0, maxH: 300 });

  const load = useCallback(async () => {
    const r = await fetch(`/api/records?status=${scope}`);
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setData(d);
    setStaffPick((s) => s || d.staff[0] || '');
  }, [scope]);

  useEffect(() => { load(); }, [load]);

  const records = data?.records || [];
  const cols = records[0] ? Object.keys(records[0]).filter((k) => !k.startsWith('_') && k !== 'assignment' && k !== 'comments') : [];

  function valuesFor(c) {
    return [...new Set(records.map((r) => String(r[c] ?? '')))].sort((a, b) => a.localeCompare(b));
  }

  const visible = records.filter((r) =>
    (!q || JSON.stringify(r).includes(q)) &&
    Object.entries(colSel).every(([c, set]) => set.has(String(r[c] ?? '')))
  );

  function toggleValue(c, v) {
    const all = valuesFor(c);
    const cur = colSel[c] ? new Set(colSel[c]) : new Set(all);
    if (cur.has(v)) cur.delete(v); else cur.add(v);
    setColSel((prev) => {
      const next = { ...prev };
      if (all.every((x) => cur.has(x))) delete next[c]; else next[c] = cur;
      return next;
    });
  }

  function selectAll(c) {
    setColSel((prev) => { const n = { ...prev }; delete n[c]; return n; });
  }

  function selectNone(c) {
    setColSel((prev) => ({ ...prev, [c]: new Set() }));
  }

  function openFilter(c, el) {
    if (openCol === c) { setOpenCol(null); return; }
    const r = el.getBoundingClientRect();
    setPos({
      top: r.bottom + 4,
      left: Math.max(8, Math.min(r.left, window.innerWidth - 260)),
      maxH: Math.max(160, window.innerHeight - r.bottom - 16),
    });
    setOpenCol(c);
  }

  function toggleRow(pid) {
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid); else next.add(pid);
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

  const activeFilters = Object.keys(colSel).length;
  const stickyClass = (c) => (c === 'Sr #' ? 's2' : c === 'Process ID' ? 's3' : '');
  const submittedCount = records.filter((r) => r.assignment?.Status === 'Submitted').length;

  function exportExcel() {
    const rows = visible.map((r) => {
      const o = {};
      cols.forEach((c) => (o[c] = r[c]));
      const a = r.assignment || {};
      o['Assigned To'] = a.AssignedTo || '';
      o['Workflow Status'] = a.Status || 'Unassigned';
      o['Submitted At'] = a.SubmittedAt || '';
      o['Review Note'] = a.ReviewNote || '';
      o['Attachments'] = (a.Attachments || '').split('\n').filter(Boolean).join(' | ');
      o['Geometry'] = a.Geometry || '';
      return o;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Survey assignments');
    XLSX.writeFile(wb, `survey-assignments-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <Shell title="Admin: survey assignments">
      <div className="row" style={{ marginBottom: 12 }}>
        <button className={tab === 'assign' ? '' : 'ghost'} onClick={() => setTab('assign')}>Assign & records</button>
        <button className={tab === 'review' ? '' : 'ghost'} onClick={() => { setTab('review'); load(); }}>
          Review submissions ({submittedCount})
        </button>
        <button className={tab === 'dashboard' ? '' : 'ghost'} onClick={() => { setTab('dashboard'); load(); }}>
          Dashboard
        </button>
      </div>

      {tab === 'review' ? (
        <ReviewPanel records={records} onAction={review} />
      ) : tab === 'dashboard' ? (
        <Dashboard />
      ) : (
      <>
      <div className="card row">
        <select style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="pending">Pending (Status Name filter)</option>
          <option value="all">All rows</option>
        </select>
        <input style={{ width: 260 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="ghost small" onClick={() => setColSel({})} disabled={!activeFilters}>Clear column filters</button>
        <button className="ghost small" onClick={load}>Refresh</button>
        <button className="small" onClick={exportExcel} disabled={!visible.length}>Download Excel ({visible.length})</button>
        <span>{visible.length} row(s){activeFilters ? ` · ${activeFilters} column filter(s) on` : ''}</span>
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

      {openCol && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 19 }} onClick={() => setOpenCol(null)} />
          <FilterPanel
            pos={pos}
            values={valuesFor(openCol)}
            selected={colSel[openCol] || null}
            onToggle={(v) => toggleValue(openCol, v)}
            onSelectAll={() => selectAll(openCol)}
            onSelectNone={() => selectNone(openCol)}
            onClose={() => setOpenCol(null)}
          />
        </>
      )}

      <div className="card" style={{ padding: 8 }}>
        {data === null ? <p>Loading…</p> : (
          <div className="sheet"><table>
            <thead>
              <tr>
                <th className="s1"></th>
                {cols.map((c) => (
                  <th key={c} className={stickyClass(c)}>
                    <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
                      <span>{c}</span>
                      <button
                        className="small ghost"
                        style={colSel[c] ? { background: '#1d4e89', color: '#fff' } : {}}
                        onClick={(e) => openFilter(c, e.currentTarget)}
                        title="Filter"
                      >▾</button>
                    </div>
                  </th>
                ))}
                <th>Assigned to</th>
                <th>Workflow</th>
                <th>Files</th>
                <th>Geometry</th>
                <th>Review</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const pid = String(r['Process ID']);
                const a = r.assignment;
                const files = (a?.Attachments || '').split('\n').filter(Boolean);
                return (
                  <tr key={pid}>
                    <td className="s1"><input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={sel.has(pid)} onChange={() => toggleRow(pid)} disabled={a?.Status === 'Approved'} /></td>
                    {cols.map((c) => (
                      <td key={c} className={[stickyClass(c), c === 'Combined Details' || c === 'Khasra Number' ? 'wrap-cell' : ''].join(' ')}>{r[c]}</td>
                    ))}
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
          </table></div>
        )}
        <div className="sheet-footer">
          Showing {visible.length} of {records.length} rows · {cols.length} master columns · scroll up, down or sideways. Shaded first columns stay in place.
        </div>
      </div>
      </>
      )}
    </Shell>
  );
}
