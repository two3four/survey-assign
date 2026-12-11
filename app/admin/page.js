'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import useHeartbeat from '@/components/useHeartbeat';

const LocationMap = dynamic(() => import('@/components/LocationMap'), {
  ssr: false,
  loading: () => <p className="muted">Loading map…</p>,
});
import Shell from '@/components/Shell';
import { norm } from '@/lib/normalize';

const HIDE_KEY = 'admin.hiddenCols.v1';

const panelStyle = {
  position: 'absolute', zIndex: 20, background: '#fff', color: '#1d2430',
  border: '1px solid #c5ccd6', borderRadius: 6, padding: 8, minWidth: 240, maxHeight: 340,
  overflow: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,.15)', fontWeight: 'normal',
  textAlign: 'left', whiteSpace: 'normal',
};

const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' }) : '');
const screenshots = (r) => (r.assignment?.Attachments || '').split('\n').filter(Boolean);

// Workflow columns, filterable and hideable like the master sheet columns.
const WORKFLOW_COLS = [
  { key: 'Assigned to', get: (r) => r.assignment?.AssignedTo || '' },
  { key: 'Workflow status', get: (r) => (r.assignment ? r.assignment.Status || 'Assigned' : 'Unassigned') },
  { key: 'Resubmits', get: (r) => (r.assignment ? String(Number(r.assignment.Resubmits || 0)) : '') },
  { key: 'Assigned at', get: (r) => fmt(r.assignment?.AssignedAt) },
  { key: 'Submitted at', get: (r) => fmt(r.assignment?.SubmittedAt) },
  { key: 'Reviewed at', get: (r) => fmt(r.assignment?.ReviewedAt) },
  { key: 'Submissions', get: (r) => String((r.history || []).length) },
  { key: 'Staff note', get: (r) => r.assignment?.SubmitNote || '' },
  { key: 'Review note', get: (r) => r.assignment?.ReviewNote || '' },
  { key: 'Staff comments', get: (r) => (r.comments || []).map((c) => `${c.Username}: ${c.Text}`).join(' | ') },
  { key: 'Screenshot links', get: (r) => screenshots(r).join(' | ') },
];

const WRAP = ['Combined Details', 'Khasra Number', 'Staff note', 'Review note', 'Staff comments', 'Screenshot links'];
const stickyClass = (key) => (key === 'Sr #' ? 's2' : key === 'Process ID' ? 's3' : '');

function FilterPanel({ pos, values, selected, onToggle, onSelectAll, onSelectNone, onClose }) {
  const [search, setSearch] = useState('');
  const shown = values.filter((v) => (v === '' ? '(blank)' : v).toLowerCase().includes(search.toLowerCase()));
  return (
    <div style={{ ...panelStyle, position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxH }} onClick={(e) => e.stopPropagation()}>
      <input style={{ width: '100%', marginTop: 0, marginBottom: 6, padding: 4 }} placeholder="Search values" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="ghost small" onClick={onSelectAll}>Select all</button>
        <button className="ghost small" onClick={onSelectNone}>None</button>
        <button className="small" onClick={onClose}>Done</button>
      </div>
      {shown.map((v) => (
        <label key={v || '__blank'} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '3px 0', fontWeight: 'normal' }}>
          <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={!selected || selected.has(v)} onChange={() => onToggle(v)} />
          <span>{v === '' ? '(blank)' : v}</span>
        </label>
      ))}
      {shown.length === 0 && <p style={{ fontSize: 13, color: '#667085' }}>No matching values</p>}
    </div>
  );
}

function ColumnsPanel({ pos, cols, hidden, onToggle, onShowAll, onClose }) {
  const [q, setQ] = useState('');
  const shown = cols.filter((c) => c.key.toLowerCase().includes(q.toLowerCase()));
  return (
    <div style={{ ...panelStyle, position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxH }} onClick={(e) => e.stopPropagation()}>
      <input style={{ width: '100%', marginTop: 0, marginBottom: 6, padding: 4 }} placeholder="Search columns" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="row" style={{ marginBottom: 6 }}>
        <button className="ghost small" onClick={onShowAll}>Show all</button>
        <button className="small" onClick={onClose}>Done</button>
      </div>
      {shown.map((c) => (
        <label key={c.key} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '3px 0', fontWeight: 'normal' }}>
          <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={!hidden.has(c.key)} onChange={() => onToggle(c.key)} />
          <span>{c.key}</span>
        </label>
      ))}
    </div>
  );
}

function HistoryModal({ rec, onClose }) {
  const hist = rec.history || [];
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 50 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: '4vh', left: '50%', transform: 'translateX(-50%)', width: 'min(760px, 94vw)', maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 10, padding: 16, zIndex: 51, boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>History · {rec['Mauza Name']} · {rec['Process ID']}</strong>
          <button className="ghost small" onClick={onClose}>Close</button>
        </div>
        <p style={{ fontSize: 13, color: '#667085' }}>{rec['Owner Name']} · {rec['Owner Mobile NO']} · Staff: {rec.assignment?.AssignedTo || '—'}</p>
        {hist.length === 0 && <p>No submissions yet.</p>}
        {hist.slice().reverse().map((s) => {
          const shots = (s.Attachments || '').split('\n').filter(Boolean);
          const cls = s.Decision === 'Approved' ? 'Approved' : s.Decision === 'Rejected' ? 'Rejected' : 'Submitted';
          const label = s.Decision || (s.AdminDecision ? `Admin ${s.AdminDecision.toLowerCase()} · waiting reviewer` : 'Waiting review');
          return (
            <div key={s._row} className="card" style={{ border: '1px solid #eaecf0', boxShadow: 'none' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>Round {s.Round}</strong>
                <span className={`pill ${cls}`}>{label}</span>
              </div>
              <div style={{ fontSize: 13 }}>By {s.Username} · submitted {fmt(s.SubmittedAt)}{s.ReviewedAt ? ` · reviewed ${fmt(s.ReviewedAt)}` : ''}</div>
              {s.Note && <div dir="auto" style={{ fontSize: 14, marginTop: 4 }}><b>Staff note:</b> {s.Note}</div>}
              {s.AdminDecision && <div dir="auto" style={{ fontSize: 14 }}><b>Admin:</b> {s.AdminDecision}{s.AdminNote ? ` · ${s.AdminNote}` : ''}</div>}
              {s.ReviewNote && <div dir="auto" style={{ fontSize: 14, color: '#b42318' }}><b>Reject reason:</b> {s.ReviewNote}</div>}
              <div className="row" style={{ marginTop: 6 }}>
                {shots.map((u, i) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer">
                    <img loading="lazy" src={u} alt={`Round ${s.Round} shot ${i + 1}`} style={{ height: 120, borderRadius: 6, border: '1px solid #d0d5dd' }} />
                  </a>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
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

function SurveyDetail({ rec, contacts, onClose, onReload, onGoReview, onHistory }) {
  const a = rec.assignment || {};
  const pid = String(rec['Process ID']);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shots = (a.Attachments || '').split('\n').filter(Boolean);
  const keys = Object.keys(rec).filter((k) => !k.startsWith('_') && !['assignment', 'comments', 'history'].includes(k));
  const st = a.Status || (a.AssignedTo ? 'Assigned' : 'Unassigned');
  const facts = [
    ['Assigned to', a.AssignedTo || '—'],
    ['Assigned at', fmt(a.AssignedAt) || '—'],
    ['Submitted at', fmt(a.SubmittedAt) || '—'],
    ['Reviewed at', fmt(a.ReviewedAt) || '—'],
    ['Resubmits', String(Number(a.Resubmits || 0))],
  ];

  async function toggleDone() {
    await fetch('/api/done', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, done: !rec.done }),
    });
    onReload();
  }

  async function sendComment() {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, text }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(d.error || 'Could not send comment'); return; }
    setText('');
    onReload();
  }

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 50 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: '3vh', left: '50%', transform: 'translateX(-50%)', width: 'min(600px, 94vw)', maxHeight: '94vh', overflow: 'auto', background: '#fff', borderRadius: 12, padding: 16, zIndex: 51, boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
        <div className="row between nowrap">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 700 }} dir="auto">{rec['Mauza Name']}</div>
            <div className="muted">Process ID {pid} · Sr # {rec['Sr #']}</div>
          </div>
          <button className="ghost small" onClick={onClose}>✕ Close</button>
        </div>

        <div className="row" style={{ margin: '10px 0' }}>
          <span className={`pill ${st.replace(/\s+/g, '')}`}>{st}</span>
          {rec['Status Name'] && <span className="tag" dir="auto">{rec['Status Name']}</span>}
          {rec['Mouza Mapping'] && <span className="tag" dir="auto">{rec['Mouza Mapping']}</span>}
        </div>

        <div className="card" style={{ background: '#f8fafc', boxShadow: 'none' }}>
          <div style={{ fontWeight: 600 }} dir="auto">{rec['Owner Name']}</div>
          {rec['Owner Mobile NO'] && (
            <a className="tel" href={`tel:0${rec['Owner Mobile NO']}`}>📞 0{rec['Owner Mobile NO']}</a>
          )}
        </div>

        {st === 'Submitted' && (
          <div className="card" style={{ background: '#fef0c7', boxShadow: 'none' }}>
            <div style={{ fontWeight: 600 }}>Waiting for your review</div>
            <button style={{ marginTop: 8 }} onClick={onGoReview}>Open Review tab</button>
          </div>
        )}
        <div style={{ margin: '10px 0' }}>
          <QuickActions r={rec} staffPhone={contacts?.[a.AssignedTo]} onChanged={onReload} />
        </div>
        {st === 'Rejected' && a.ReviewNote && (
          <div className="card" style={{ background: '#fee4e2', boxShadow: 'none' }}>
            <b>Rejected:</b> <span dir="auto">{a.ReviewNote}</span>
          </div>
        )}
        {st === 'Approved' && <div className="card" style={{ background: '#d1fadf', boxShadow: 'none' }}><b>Approved</b></div>}

        <div className="grid" style={{ marginTop: 6 }}>
          {facts.map(([k, v]) => <div key={k}><b>{k}</b><span>{v}</span></div>)}
        </div>

        {a.SubmitNote && (
          <div style={{ margin: '12px 0', padding: 10, background: '#fff7e6', borderRadius: 8 }}>
            <strong style={{ fontSize: 13 }}>Staff note</strong>
            <div dir="auto" style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{a.SubmitNote}</div>
          </div>
        )}

        {shots.length > 0 && (
          <div style={{ margin: '12px 0' }}>
            <strong style={{ fontSize: 13 }}>Latest screenshots</strong>
            <div className="row" style={{ marginTop: 6 }}>
              {shots.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer">
                  <img loading="lazy" src={u} alt={`Screenshot ${i + 1}`} style={{ height: 150, borderRadius: 6, border: '1px solid #d0d5dd' }} />
                </a>
              ))}
            </div>
          </div>
        )}

        <div style={{ margin: '12px 0' }}>
          <strong style={{ fontSize: 13 }}>Comments ({(rec.comments || []).length})</strong>
          {(rec.comments || []).length === 0 && <p className="muted">No comments yet.</p>}
          {(rec.comments || []).map((c) => (
            <div key={c._row} style={{ fontSize: 14, marginTop: 6, padding: 8, background: '#f8fafc', borderRadius: 6 }}>
              <b>{c.Username}</b> <span className="muted">{fmt(c.At)}</span>
              <div dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{c.Text}</div>
            </div>
          ))}
          <textarea dir="auto" style={{ minHeight: 60, fontFamily: 'inherit', marginTop: 8 }} placeholder="Write a comment for this survey" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
          {err && <p className="err">{err}</p>}
          <button style={{ marginTop: 6 }} disabled={busy || !text.trim()} onClick={sendComment}>{busy ? 'Sending…' : 'Add comment'}</button>
        </div>

        <div className="row" style={{ marginTop: 6 }}>
          <button className="ghost" onClick={() => onHistory(pid)}>All submissions ({(rec.history || []).length})</button>
          <button className={rec.done ? 'ghost' : ''} onClick={toggleDone}>{rec.done ? 'Undo done (back to Surveys)' : 'Mark as done (Done folder)'}</button>
        </div>

        <details style={{ marginTop: 14 }}>
          <summary>All survey details</summary>
          <div className="grid" style={{ marginTop: 10 }}>
            {keys.map((k) => <div key={k}><b>{k}</b><span dir="auto">{rec[k]}</span></div>)}
          </div>
        </details>
      </div>
    </>
  );
}

function Donut({ slices, total, centerLabel }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg viewBox="0 0 200 200" width="190" height="190" role="img" aria-label={centerLabel}>
      <circle cx="100" cy="100" r={r} fill="none" stroke="#eef2f6" strokeWidth="28" />
      {total > 0 && slices.filter((s) => s.value > 0).map((s) => {
        const len = (s.value / total) * c;
        const el = (
          <circle key={s.label} cx="100" cy="100" r={r} fill="none" stroke={s.color} strokeWidth="28"
            strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 100 100)" />
        );
        acc += len;
        return el;
      })}
      <text x="100" y="100" textAnchor="middle" fontSize="30" fontWeight="700" fill="#1d2430">{total}</text>
      <text x="100" y="122" textAnchor="middle" fontSize="12" fill="#667085">{centerLabel}</text>
    </svg>
  );
}

function Legend({ slices, total }) {
  return (
    <div style={{ display: 'grid', gap: 10, flex: 1, minWidth: 220 }}>
      {slices.map((s) => (
        <div key={s.label} className="row nowrap" style={{ justifyContent: 'space-between', borderBottom: '1px solid #f2f4f7', paddingBottom: 6 }}>
          <span className="row nowrap" style={{ gap: 8 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: s.color, display: 'inline-block' }} />
            {s.label}
          </span>
          <b>{s.value} <span className="muted">{total ? Math.round((s.value / total) * 100) : 0}%</span></b>
        </div>
      ))}
    </div>
  );
}

const PALETTE = ['#1d4e89', '#2e90fa', '#14b8a6', '#f79009', '#12b76a', '#7a5af8', '#f04438', '#667085'];

function LiveMap() {
  const [locs, setLocs] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const r = await fetch('/api/location');
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error || 'Could not load locations'); return; }
    setErr('');
    setLocs(d.locations);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const minutesAgo = (at) => Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));

  return (
    <div className="card">
      <div className="row between">
        <strong>Live map</strong>
        <span className="muted">Updates every 30 seconds</span>
      </div>
      {err && <p className="err">{err}</p>}
      <div style={{ marginTop: 10 }}>
        <LocationMap points={locs || []} />
      </div>
      <div style={{ marginTop: 10 }}>
        {(locs || []).map((p) => {
          const m = minutesAgo(p.At);
          return (
            <div key={p.Username} className="row between nowrap" style={{ borderBottom: '1px solid #eaecf0', padding: '8px 0' }}>
              <b>{p.Username}</b>
              <span className="muted">{m <= 10 ? '🟢 Live' : `Last seen ${m} min ago`} · ±{Math.round(Number(p.Accuracy) || 0)} m</span>
            </div>
          );
        })}
        {locs && !locs.length && <p className="muted">No staff location yet. Staff see a prompt when they open the app.</p>}
      </div>
    </div>
  );
}

function SyncCard() {
  const SOURCES = ['New Enteries', 'New Enteries 2'];
  const [source, setSource] = useState(SOURCES[0]);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  async function run(apply) {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/sync-entries', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apply, confirm: typed, source }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(d.error || 'Sync failed'); return; }
    setRes(d);
    if (apply) setTyped('');
  }
  const changes = res ? res.statusChanges.length + res.newRows.length : 0;
  return (
    <div className="card">
      <h3 className="h">Sync entries into Master Sheet</h3>
      <div className="row" style={{ marginBottom: 8 }}>
        <select value={source} onChange={(e) => { setSource(e.target.value); setRes(null); setTyped(''); }}>
          {SOURCES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <p className="muted">Matches on Process ID. Updates Status Name where it changed, and adds Process IDs that are not in Master Sheet. Other Master Sheet cells are not changed. Check first. Nothing is written until you type APPLY.</p>
      <div className="row">
        <button className="ghost" disabled={busy} onClick={() => run(false)}>{busy ? 'Checking…' : 'Check only'}</button>
      </div>
      {res && (
        <div style={{ marginTop: 12 }}>
          <div>Master Sheet rows: {res.masterRows} · {res.source} rows: {res.newTabRows}</div>
          <div><b>Status changes:</b> {res.statusChanges.length}</div>
          <div><b>New Process IDs to add:</b> {res.newRows.length}</div>
          <div><b>Already in Master Sheet, no change:</b> {res.unchanged}</div>
          <div><b>Already done (پروکلیمیشن):</b> {res.doneSkipped.length} · go to the Done folder: {res.doneToMark.length} · not in Master Sheet, not imported: {res.doneSkipped.length - res.doneToMark.length}</div>
          <div><b>Duplicates:</b> {res.dupNew.length} inside New Enteries, {res.dupMaster.length} inside Master Sheet</div>
          {res.statusChanges.slice(0, 30).map((c) => (
            <div key={c.pid} dir="auto" className="muted" style={{ fontSize: 13 }}>{c.pid}: {c.from || '(blank)'} → {c.to}</div>
          ))}
          {res.newRows.slice(0, 30).map((r) => (
            <div key={r['Process ID']} dir="auto" className="muted" style={{ fontSize: 13 }}>+ {r['Process ID']} · {r['Mauza Name']} · {r['Owner Name']} · {r['Status Name']}</div>
          ))}
          {res.warnings.length > 0 && res.warnings.map((w) => <div key={w} className="err" style={{ fontSize: 13 }}>{w}</div>)}
          {res.dupMaster.length > 0 && <div className="err" style={{ fontSize: 13 }}>Duplicate Process IDs in Master Sheet (first row used): {res.dupMaster.join(', ')}</div>}
          {res.dupNew.length > 0 && <div className="err" style={{ fontSize: 13 }}>Duplicate Process IDs in New Enteries (last row used): {res.dupNew.join(', ')}</div>}
          <div className="row" style={{ marginTop: 12 }}>
            <input placeholder="Type APPLY" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ maxWidth: 200 }} />
            <button className="danger" disabled={busy || typed !== 'APPLY' || changes === 0} onClick={() => run(true)}>Apply {changes} change{changes === 1 ? '' : 's'}</button>
          </div>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function ResetCard() {
  const [pid, setPid] = useState('');
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setMsg('');
    const r = await fetch('/api/reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid.trim(), confirm: typed }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) {
      setMsg(`Reset ${d.processId}: ${d.clearedRounds} submission round(s) removed${d.reset ? ', survey set back to Assigned' : ' (no assignment row found for this ID)'}.`);
      setTyped('');
    } else {
      setMsg(d.error || 'Reset failed');
    }
  }

  return (
    <div className="card">
      <h3 className="h">Reset a survey's submission</h3>
      <p className="muted">
        Removes every submission and review for one Process ID and sets it back to Assigned. Comments and the staff member stay. Screenshot files stay in storage. Use only for testing or mistakes.
      </p>
      <div className="row">
        <input style={{ width: 180 }} placeholder="Process ID" value={pid} onChange={(e) => setPid(e.target.value)} />
        <input style={{ width: 140 }} placeholder="Type RESET" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button className="danger" disabled={busy || !pid.trim() || typed !== 'RESET'} onClick={run}>
          {busy ? 'Resetting…' : 'Reset'}
        </button>
      </div>
      {msg && <p className={msg.startsWith('Reset ') ? 'ok' : 'err'}>{msg}</p>}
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
  const statusSlices = [
    { label: 'Unassigned', value: d.unassigned, color: '#94a3b8' },
    { label: 'Assigned, not started', value: d.totals.Assigned, color: '#2e90fa' },
    { label: 'In progress', value: d.totals['In progress'], color: '#14b8a6' },
    { label: 'Waiting review', value: d.totals.Submitted, color: '#f79009' },
    { label: 'Approved', value: d.totals.Approved, color: '#12b76a' },
    { label: 'Rejected', value: d.totals.Rejected, color: '#f04438' },
  ];
  const staffSlices = d.perStaff.map((x, i) => ({ label: x.username, value: x.total, color: PALETTE[i % PALETTE.length] }));
  const staffTotal = staffSlices.reduce((n, s) => n + s.value, 0);

  return (
    <div>
      <p style={{ fontSize: 13, color: '#667085' }}>Today: {d.today} (Karachi time). Reload the page for the latest numbers.</p>
      <div className="row" style={{ alignItems: 'stretch' }}>
        <StatCard label="Assigned today" value={d.assignedToday} />
        <StatCard label="Submitted today" value={d.submittedToday} />
        <StatCard label="Reviewed today" value={d.reviewedToday} />
        <StatCard label="Waiting for review" value={d.totals.Submitted} />
        <StatCard label="Assigned, not started" value={d.totals.Assigned} />
        <StatCard label="In progress" value={d.totals['In progress']} />
        <StatCard label="Approved" value={d.totals.Approved} />
        <StatCard label="Rejected" value={d.totals.Rejected} />
        <StatCard label="Pending in master sheet" value={d.pending} sub="Status Name = pending" />
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <strong>Survey status</strong>
        <div className="row" style={{ gap: 28, marginTop: 12, alignItems: 'center' }}>
          <Donut slices={statusSlices} total={d.masterTotal} centerLabel="surveys" />
          <Legend slices={statusSlices} total={d.masterTotal} />
        </div>
      </div>

      {staffSlices.length > 0 && (
        <div className="card">
          <strong>Workload by staff</strong>
          <div className="row" style={{ gap: 28, marginTop: 12, alignItems: 'center' }}>
            <Donut slices={staffSlices} total={staffTotal} centerLabel="assigned" />
            <Legend slices={staffSlices} total={staffTotal} />
          </div>
        </div>
      )}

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
              <th>Staff</th><th>Assigned today</th><th>Submitted today</th><th>Total assigned</th>
              <th>Not started</th><th>In progress</th><th>Waiting review</th><th>Approved</th><th>Rejected</th>
            </tr>
          </thead>
          <tbody>
            {d.perStaff.map((x) => (
              <tr key={x.username}>
                <td>{x.username}</td><td>{x.assignedToday}</td><td>{x.submittedToday}</td><td>{x.total}</td>
                <td>{x.Assigned}</td><td>{x['In progress']}</td><td>{x.Submitted}</td><td>{x.Approved}</td><td>{x.Rejected}</td>
              </tr>
            ))}
            {d.perStaff.length === 0 && <tr><td colSpan={8}>No staff accounts yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Adds a comment to a survey. The server stores the logged-in name with it.
function CommentBox({ pid, onPosted }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send() {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, text }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setErr(d.error || 'Could not send comment'); return; }
    setText('');
    onPosted();
  }
  return (
    <div style={{ margin: '8px 0' }}>
      <textarea dir="auto" style={{ minHeight: 50, fontFamily: 'inherit' }} placeholder="Add a comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      {err && <p className="err">{err}</p>}
      <button className="small" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Add comment'}</button>
    </div>
  );
}

// Share text for WhatsApp: the quick glance the staff member needs.
function shareText(r) {
  const phone = String(r['Owner Mobile NO'] || '').replace(/\D/g, '');
  const shown = phone.length === 10 ? `0${phone}` : phone;
  return [
    `Process ID: ${r['Process ID']}`,
    `Applicant: ${r['Owner Name'] || ''}`,
    `Phone: ${shown}`,
    `Mauza: ${r['Mauza Name'] || ''}`,
  ].join('\n');
}
// Pakistan numbers for WhatsApp: 03xxxxxxxxx -> 923xxxxxxxxx
function waNumber(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `92${d.slice(1)}`;
  return d;
}

// Buttons on each survey: mark an assigned survey In progress, and share its details to the assigned staff member.
function QuickActions({ r, staffPhone, onChanged }) {
  const [busy, setBusy] = useState(false);
  const a = r.assignment;
  if (!a?.AssignedTo) return null;
  const pid = String(r['Process ID']);
  const canProgress = a.Status === 'Assigned' && !r.notEligible;
  const numbers = String(staffPhone || '').split(',').map((x) => x.trim()).filter(Boolean);
  async function progress(e) {
    e.stopPropagation();
    setBusy(true);
    const res = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, inProgress: true }),
    });
    setBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      window.alert(d.error || 'Could not update');
      return;
    }
    onChanged();
  }
  // One button per number: browsers block a second pop-up from the same click.
  function share(number, e) {
    e.stopPropagation();
    const n = waNumber(number);
    const text = encodeURIComponent(shareText(r));
    window.open(n ? `https://wa.me/${n}?text=${text}` : `https://wa.me/?text=${text}`, '_blank');
  }
  return (
    <div className="row nowrap" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
      {canProgress && <button className="small" disabled={busy} onClick={progress}>In progress</button>}
      {numbers.length === 0 && <button className="small ghost" onClick={(e) => share('', e)}>Share to {a.AssignedTo} (no number)</button>}
      {numbers.map((num, i) => (
        <button key={num} className="small ghost" onClick={(e) => share(num, e)}>
          Share to {a.AssignedTo}{numbers.length > 1 ? ` (${i + 1})` : ''}
        </button>
      ))}
    </div>
  );
}

// Admin: WhatsApp number per account (used by the Share button).
function ContactsCard({ contacts, onSaved }) {
  const [names, setNames] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [msg, setMsg] = useState('');
  useEffect(() => {
    fetch('/api/accounts').then((r) => r.json()).then((d) => setNames((d.accounts || []).map((a) => a.username))).catch(() => {});
  }, []);
  async function save(u) {
    const phone = drafts[u] ?? contacts[u] ?? '';
    const r = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: u, phone }),
    });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? `Saved ${u}` : d.error || 'Could not save');
    if (r.ok) onSaved();
  }
  return (
    <div className="card">
      <h3 className="h">WhatsApp numbers</h3>
      <p className="muted">Used by the Share buttons on each survey. Enter numbers like 03291727182. For two numbers, separate them with a comma.</p>
      {names.map((u) => (
        <div key={u} className="row" style={{ marginBottom: 8 }}>
          <b style={{ minWidth: 100 }}>{u}</b>
          <input dir="ltr" value={drafts[u] ?? contacts[u] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [u]: e.target.value }))} placeholder="03xxxxxxxxx, 03yyyyyyyyy" style={{ maxWidth: 260 }} />
          <button className="small ghost" onClick={() => save(u)}>Save</button>
        </div>
      ))}
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}

function ReviewPanel({ records, onAction, onHistory, onReload, isReviewer }) {
  const reviewable = records.filter((r) => ['Submitted', 'Approved', 'Rejected'].includes(r.assignment?.Status) && (r.history || []).length > 0);
  const waiting = reviewable.filter((r) => r.assignment.Status === 'Submitted');
  const done = reviewable
    .filter((r) => r.assignment.Status !== 'Submitted')
    .sort((x, y) => String(y.assignment.ReviewedAt || '').localeCompare(String(x.assignment.ReviewedAt || '')));

  function renderItem(r) {
    const pid = String(r['Process ID']);
    const a = r.assignment;
    const latest = (r.history || []).slice(-1)[0] || {};
    const shots = screenshots(r);
    const waitingNow = a.Status === 'Submitted';
    return (
      <div className="card" key={pid}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 'bold' }}>{r['Mauza Name']}</div>
            <div>Process ID: <strong>{pid}</strong> · {r['Owner Name']} · {r['Owner Mobile NO']}</div>
            <div style={{ fontSize: 13, color: '#667085' }}>Staff: {a.AssignedTo} · Round {(r.history || []).length}</div>
          </div>
          <div className="row">
            {Number(a.Resubmits || 0) > 0 && <span className="pill">Resubmitted</span>}
            <span className={`pill ${a.Status}`}>{a.Status}</span>
          </div>
        </div>

        <div style={{ margin: '10px 0', padding: 10, background: '#f8fafc', borderRadius: 8, fontSize: 14, lineHeight: 1.8 }}>
          <div>1. Staff submitted · {fmt(latest.SubmittedAt || a.SubmittedAt)} · {latest.Username || a.AssignedTo}</div>
          <div>
            2. Admin {latest.AdminDecision ? (
              <>{latest.AdminDecision === 'Approved' ? 'approved' : 'rejected'} (recommendation) · {fmt(latest.AdminAt)} · {latest.AdminBy || 'admin'}{latest.AdminNote && <span dir="auto"> — {latest.AdminNote}</span>}</>
            ) : <span className="muted">not reviewed yet</span>}
          </div>
          <div>
            3. Reviewer {latest.Decision ? (
              <>{latest.Decision === 'Approved' ? 'approved' : 'rejected'} (final) · {fmt(latest.ReviewedAt)} · {latest.ReviewedBy || 'reviewer'}{latest.ReviewNote && <span dir="auto"> — {latest.ReviewNote}</span>}</>
            ) : <span className="muted">waiting</span>}
          </div>
        </div>

        <div className="row" style={{ margin: '12px 0' }}>
          {shots.map((u, i) => (
            <a key={u} href={u} target="_blank" rel="noreferrer">
              <img loading="lazy" src={u} alt={`Screenshot ${i + 1}`} style={{ height: 200, borderRadius: 6, border: '1px solid #d0d5dd' }} />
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
            <strong style={{ fontSize: 13 }}>Comments ({r.comments.length})</strong>
            {r.comments.map((c) => (
              <div key={c._row} style={{ fontSize: 14, marginTop: 4 }}>
                <b>{c.Username}</b> <span style={{ fontSize: 12, color: '#667085' }}>{fmt(c.At)}</span>
                <div dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{c.Text}</div>
              </div>
            ))}
          </div>
        )}
        <CommentBox pid={pid} onPosted={onReload} />
        <div className="row">
          <button className="ghost" onClick={() => onHistory(pid)}>History ({(r.history || []).length})</button>
          {waitingNow && (isReviewer ? (
            <>
              <button onClick={() => onAction(pid, 'approve')}>Approve</button>
              <button className="danger" onClick={() => onAction(pid, 'reject')}>Reject</button>
            </>
          ) : (
            <>
              <button className="ghost" onClick={() => onAction(pid, 'approve')}>Recommend approve</button>
              <button className="ghost danger" onClick={() => onAction(pid, 'reject')}>Recommend reject</button>
            </>
          ))}
        </div>
      </div>
    );
  }

  if (!reviewable.length) return <div className="card"><p>No submissions to review yet.</p></div>;
  return (
    <div>
      <h3 className="h">Waiting for review ({waiting.length})</h3>
      {waiting.length ? waiting.map(renderItem) : <div className="card"><p>Nothing waiting.</p></div>}
      <h3 className="h">Reviewed ({done.length})</h3>
      {done.length ? done.map(renderItem) : <div className="card"><p>No reviewed surveys yet.</p></div>}
    </div>
  );
}

const ONLINE_MS = 3 * 60 * 1000;

// Red dot: a staff member has commented on this survey since you last opened it.
const seenKey = (pid) => `seen.comments.${pid}`;
function hasNewComment(r, staffNames) {
  const staff = new Set(staffNames || []);
  const latest = (r.comments || [])
    .filter((c) => staff.has(c.Username))
    .reduce((m, c) => (String(c.At) > m ? String(c.At) : m), '');
  if (!latest) return false;
  let seen = '';
  try { seen = localStorage.getItem(seenKey(String(r['Process ID']))) || ''; } catch (e) { /* storage blocked */ }
  return latest > seen;
}
function markCommentsSeen(pid) {
  try { localStorage.setItem(seenKey(pid), new Date().toISOString()); } catch (e) { /* storage blocked */ }
}
const dotStyle = { display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: '#d92d20', marginLeft: 6, verticalAlign: 'middle' };

function ago(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
}

// Live status for every account: online if the last heartbeat is within 3 minutes.
function PresenceTable({ staffNames }) {
  const [rows, setRows] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let alive = true;
    async function pull() {
      const [p, a] = await Promise.all([fetch('/api/presence'), fetch('/api/accounts')]);
      if (p.ok && alive) setRows((await p.json()).presence || []);
      if (a.ok && alive) setAccounts((await a.json()).accounts || []);
      if (alive) setNow(Date.now());
    }
    pull();
    const t = setInterval(pull, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const byName = new Map((rows || []).map((r) => [r.Username, r]));
  const roleOf = new Map(accounts.map((a) => [a.username, a.role]));
  const names = [...new Set([...(staffNames || []), ...accounts.map((a) => a.username), ...(rows || []).map((r) => r.Username)])].sort();
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>Live status. Online means seen in the last 3 minutes.</div>
      {rows === null && <p className="muted">Loading…</p>}
      {rows !== null && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #eaecf0' }}>
                <th style={{ padding: '8px 6px' }}>User</th>
                <th style={{ padding: '8px 6px' }}>Role</th>
                <th style={{ padding: '8px 6px' }}>Status</th>
                <th style={{ padding: '8px 6px' }}>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {names.map((n) => {
                const p = byName.get(n);
                const seen = p?.LastSeen ? Date.parse(p.LastSeen) : 0;
                const online = seen && now - seen < ONLINE_MS;
                return (
                  <tr key={n} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: '8px 6px' }}><b>{n}</b></td>
                    <td style={{ padding: '8px 6px' }}>{p?.Role || roleOf.get(n) || 'staff'}</td>
                    <td style={{ padding: '8px 6px' }}>
                      <span className={`pill ${online ? 'Approved' : ''}`}>{online ? 'Online' : 'Offline'}</span>
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      {seen ? <>{fmt(p.LastSeen)} <span className="muted">· {ago(now - seen)}</span></> : <span className="muted">Never signed in</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function Admin() {
  useHeartbeat();
  const [contacts, setContacts] = useState({});
  const loadContacts = useCallback(async () => {
    const r = await fetch('/api/contacts');
    if (r.ok) setContacts((await r.json()).contacts || {});
  }, []);
  useEffect(() => { loadContacts(); }, [loadContacts]);
  const [data, setData] = useState(null);
  const [scope, setScope] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(new Set());
  const [staffPick, setStaffPick] = useState('');
  const [msg, setMsg] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState('staff');
  const [accMsg, setAccMsg] = useState('');
  const [colSel, setColSel] = useState({});
  const [openCol, setOpenCol] = useState(null);
  const [pos, setPos] = useState({ top: 0, left: 0, maxH: 300 });
  const [showCols, setShowCols] = useState(false);
  const [colsPos, setColsPos] = useState({ top: 0, left: 0, maxH: 300 });
  const [hidden, setHidden] = useState(new Set());
  const [tab, setTab] = useState('assign');
  const [historyPid, setHistoryPid] = useState(null);
  const [detailPid, setDetailPid] = useState(null);
  useEffect(() => { if (detailPid) markCommentsSeen(detailPid); }, [detailPid]);
  // Quick filters: Unmapped = Mouza Mapping value such as "Unmapped Mouza", Assigned = staff already assigned.
  const [quick, setQuick] = useState({ unmapped: true, assigned: true, inProgressOnly: false, notEligibleOnly: false, doneOnly: false });
  const [toast, setToast] = useState('');

  // Hidden columns are remembered in this browser until you show them again.
  useEffect(() => {
    try {
      setHidden(new Set(JSON.parse(localStorage.getItem(HIDE_KEY) || '[]')));
    } catch {}
  }, []);

  function saveHidden(next) {
    setHidden(next);
    try { localStorage.setItem(HIDE_KEY, JSON.stringify([...next])); } catch {}
  }

  const load = useCallback(async () => {
    const r = await fetch(`/api/records?status=${scope}`);
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setData(d);
    setStaffPick((s) => s || d.staff[0] || '');
  }, [scope]);

  useEffect(() => { load(); }, [load]);

  const records = data?.records || [];
  const masterKeys = records[0]
    ? Object.keys(records[0]).filter((k) => !k.startsWith('_') && !['assignment', 'comments', 'history'].includes(k))
    : [];
  const allCols = [...masterKeys.map((k) => ({ key: k, get: (r) => r[k] })), ...WORKFLOW_COLS];
  const colByKey = Object.fromEntries(allCols.map((c) => [c.key, c]));
  const shownCols = allCols.filter((c) => !hidden.has(c.key));
  const cellText = (c, r) => {
    const v = c.get(r);
    return v == null ? '' : String(v);
  };

  function valuesFor(key) {
    return [...new Set(records.map((r) => cellText(colByKey[key], r)))].sort((a, b) => a.localeCompare(b));
  }

  // Blank or other mapping values are never hidden by the Unmapped checkbox.
  const mappingKey = masterKeys.find((k) => /(mouza|mauza)\s*mapp/i.test(k)) || masterKeys.find((k) => /mapp/i.test(k));
  const isMappingUnmapped = (r) => !!mappingKey && /unmapped/i.test(String(r[mappingKey] ?? ''));
  const visible = records.filter((r) =>
    (quick.assigned || !r.assignment?.AssignedTo) &&
    (quick.unmapped || !isMappingUnmapped(r)) &&
    (!quick.inProgressOnly || r.assignment?.Status === 'In progress') &&
    (!quick.notEligibleOnly || r.notEligible) &&
    // Done surveys live in the Done folder, not in the main list.
    (quick.doneOnly ? !!r.done : !r.done) &&
    (!q || JSON.stringify(r).includes(q)) &&
    Object.entries(colSel).every(([k, set]) => set.has(cellText(colByKey[k], r)))
  );
  const activeFilters = Object.keys(colSel).length;
  const submittedCount = records.filter((r) => r.assignment?.Status === 'Submitted').length;
  const historyRec = historyPid ? records.find((r) => String(r['Process ID']) === historyPid) : null;
  const detailRec = detailPid ? records.find((r) => String(r['Process ID']) === detailPid) : null;

  useEffect(() => {
    if (!msg) return;
    setToast(msg);
    const t = setTimeout(() => { setToast(''); setMsg(''); }, 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const stage = (r) => {
    const a = r.assignment;
    if (!a?.AssignedTo) return { label: 'Unassigned', cls: '' };
    if (a.Status === 'In progress') return { label: 'In progress', cls: 'Inprogress' };
    if (r.notEligible && (!a.Status || a.Status === 'Assigned')) return { label: 'Not eligible yet', cls: 'Hold' };
    if (!a.Status || a.Status === 'Assigned') return { label: 'Assigned', cls: 'Assigned' };
    return { label: a.Status, cls: a.Status };
  };
  const counts = records.reduce((acc, r) => { const l = stage(r).label; acc[l] = (acc[l] || 0) + 1; return acc; }, {});

  function openFilter(key, el) {
    if (openCol === key) { setOpenCol(null); return; }
    const r = el.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 260)), maxH: Math.max(160, window.innerHeight - r.bottom - 16) });
    setOpenCol(key);
  }

  function openColumns(el) {
    const r = el.getBoundingClientRect();
    setColsPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 260)), maxH: Math.max(160, window.innerHeight - r.bottom - 16) });
    setShowCols(true);
  }

  function toggleValue(key, v) {
    const all = valuesFor(key);
    const cur = colSel[key] ? new Set(colSel[key]) : new Set(all);
    if (cur.has(v)) cur.delete(v); else cur.add(v);
    setColSel((prev) => {
      const next = { ...prev };
      if (all.every((x) => cur.has(x))) delete next[key]; else next[key] = cur;
      return next;
    });
  }

  function selectAll(key) { setColSel((prev) => { const n = { ...prev }; delete n[key]; return n; }); }
  function selectNone(key) { setColSel((prev) => ({ ...prev, [key]: new Set() })); }

  function toggleHidden(key) {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key); else next.add(key);
    saveHidden(next);
  }

  function toggleRow(pid) {
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid); else next.add(pid);
      return next;
    });
  }

  // A row can be selected if it is unassigned (to assign) or still in progress (to unassign).
  const isUnassigned = (r) => !r.assignment?.AssignedTo;
  const isInProgress = (r) => r.assignment?.AssignedTo && ['Assigned', 'In progress'].includes(r.assignment.Status || 'Assigned');
  // Reviewers can't assign or unassign, so no row can be selected for them.
  const isReviewer = data?.me?.role === 'reviewer';
  const selectable = (r) => !isReviewer && (isUnassigned(r) || isInProgress(r));
  const visibleSelectable = visible.filter(selectable).map((r) => String(r['Process ID']));
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every((p) => sel.has(p));
  const selectedRecs = records.filter((r) => sel.has(String(r['Process ID'])));
  const selectedUnassigned = selectedRecs.filter(isUnassigned).length;
  const selectedInProgress = selectedRecs.filter(isInProgress).length;
  // Selected rows that are assigned to a staff member and still Assigned (not on hold).
  const markable = selectedRecs.filter((r) => r.assignment?.AssignedTo && r.assignment.Status === 'Assigned' && !r.notEligible);
  const [markBusy, setMarkBusy] = useState(false);

  // Marks each selected Assigned survey In progress. Failures are counted, not hidden.
  async function markInProgress() {
    setMarkBusy(true);
    let failed = 0;
    for (const r of markable) {
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ processId: String(r['Process ID']), inProgress: true }),
      });
      if (!res.ok) failed += 1;
    }
    setMarkBusy(false);
    setSel(new Set());
    if (failed) window.alert(`${failed} survey(s) could not be marked In progress.`);
    load();
  }

  function toggleAllVisible() {
    setSel((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleSelectable.forEach((p) => next.delete(p));
      else visibleSelectable.forEach((p) => next.add(p));
      return next;
    });
  }

  async function assign() {
    const r = await fetch('/api/assign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processIds: selectedRecs.filter(isUnassigned).map((x) => String(x['Process ID'])), assignedTo: staffPick }),
    });
    const d = await r.json();
    setMsg(r.ok ? `Assigned ${d.assigned} record(s) to ${staffPick}${d.skipped ? `, ${d.skipped} skipped (already assigned)` : ''}` : d.error);
    setSel(new Set());
    load();
  }

  async function unassign() {
    const r = await fetch('/api/unassign', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processIds: selectedRecs.filter(isInProgress).map((x) => String(x['Process ID'])) }),
    });
    const d = await r.json();
    setMsg(r.ok ? `Unassigned ${d.unassigned} record(s)${d.skipped ? `, ${d.skipped} skipped (already submitted or rejected)` : ''}` : d.error);
    setSel(new Set());
    load();
  }

  async function createAccount(e) {
    e.preventDefault();
    setAccMsg('');
    const r = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: newUser, password: newPass, role: newRole }),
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

  async function exportExcel() {
    const XLSX = await import('xlsx');
    const rows = visible.map((r) => Object.fromEntries(shownCols.map((c) => [c.key, cellText(c, r)])));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Survey assignments');
    XLSX.writeFile(wb, `survey-assignments-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <Shell title="Survey Admin" who={data?.me ? `${data.me.username} · ${data.me.role === 'reviewer' ? 'Reviewer' : 'Admin'}` : ''}>
      <nav className="tabs">
        <button className={tab === 'assign' ? 'on' : ''} onClick={() => setTab('assign')}>Surveys</button>
        <button className={tab === 'review' ? 'on' : ''} onClick={() => { setTab('review'); load(); }}>
          Review{submittedCount ? <span className="badge">{submittedCount}</span> : null}
        </button>
        <button className={tab === 'dashboard' ? 'on' : ''} onClick={() => setTab('dashboard')}>Dashboard</button>
        {!isReviewer && (
          <>
            <button className={tab === 'map' ? 'on' : ''} onClick={() => setTab('map')}>Live map</button>
            <button className={tab === 'staff' ? 'on' : ''} onClick={() => setTab('staff')}>Staff</button>
          </>
        )}
      </nav>

      {tab === 'review' && <ReviewPanel records={records} isReviewer={isReviewer} onAction={review} onReload={load} onHistory={(pid) => setHistoryPid(pid)} />}
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'map' && <LiveMap />}

      {tab === 'staff' && <ContactsCard contacts={contacts} onSaved={loadContacts} />}
      {tab === 'staff' && <SyncCard />}
      {tab === 'staff' && <ResetCard />}
      {tab === 'staff' && (
        <div className="card">
          <h3 className="h">Staff accounts</h3>
          <PresenceTable staffNames={data?.staff} />
          <div className="row" style={{ marginBottom: 12 }}>
            {(data?.staff || []).map((s) => <span key={s} className="pill">{s}</span>)}
            {!(data?.staff || []).length && <span className="muted">No staff yet</span>}
          </div>
          <form onSubmit={createAccount} style={{ maxWidth: 420 }}>
            <label>Username<input value={newUser} onChange={(e) => setNewUser(e.target.value)} placeholder="e.g. ahmed" /></label>
            <label>Password<input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="At least 6 characters" /></label>
            <label>Role
              <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                <option value="staff">Staff: gets surveys, submits screenshots</option>
                <option value="reviewer">Reviewer: approves or rejects only</option>
              </select>
            </label>
            <button type="submit" disabled={!newUser || !newPass}>Create staff account</button>
          </form>
          {accMsg && <p className={accMsg.startsWith('Created') ? 'ok' : 'err'}>{accMsg}</p>}
        </div>
      )}

      {tab === 'assign' && (
        <>
          <div className="stats">
            {[['Total', records.length, ''], ['Unassigned', counts.Unassigned || 0, ''], ['Assigned', counts.Assigned || 0, 'Assigned'], ['In progress', counts['In progress'] || 0, 'InProgress'],
              ['Submitted', counts.Submitted || 0, 'Submitted'], ['Approved', counts.Approved || 0, 'Approved'], ['Rejected', counts.Rejected || 0, 'Rejected']]
              .map(([l, v, c]) => (
                <div key={l} className={`stat ${c}`}><span>{l}</span><b>{v}</b></div>
              ))}
          </div>

          <div className="card toolbar">
            <input className="search" placeholder="Search name, Process ID, phone, mauza…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="chips">
              <button className={`chip ${quick.unmapped ? 'on' : ''}`} onClick={() => setQuick((p) => ({ ...p, unmapped: !p.unmapped }))}>
                {quick.unmapped ? '✓' : '○'} Unmapped Mouza
              </button>
              <button className={`chip ${quick.assigned ? 'on' : ''}`} onClick={() => setQuick((p) => ({ ...p, assigned: !p.assigned }))}>
                {quick.assigned ? '✓' : '○'} Assigned
              </button>
              <button className={`chip ${quick.inProgressOnly ? 'on' : ''}`} onClick={() => setQuick((p) => ({ ...p, inProgressOnly: !p.inProgressOnly }))}>
                {quick.inProgressOnly ? '✓' : '○'} In progress
              </button>
              <button className={`chip ${quick.notEligibleOnly ? 'on' : ''}`} onClick={() => setQuick((p) => ({ ...p, notEligibleOnly: !p.notEligibleOnly }))}>
                {quick.notEligibleOnly ? '✓' : '○'} Not eligible
              </button>
              <button className={`chip ${quick.doneOnly ? 'on' : ''}`} onClick={() => setQuick((p) => ({ ...p, doneOnly: !p.doneOnly }))}>
                {quick.doneOnly ? '✓' : '○'} Done folder
              </button>
              <button className={`chip ${scope === 'pending' ? 'on' : ''}`} onClick={() => setScope((s) => (s === 'pending' ? 'all' : 'pending'))}>
                {scope === 'pending' ? '✓' : '○'} Pending only
              </button>
              {colByKey['Mauza Name'] && (
                <button className={`chip ${colSel['Mauza Name'] ? 'on' : ''}`} onClick={(e) => openFilter('Mauza Name', e.currentTarget)}>
                  Mauza{colSel['Mauza Name'] ? ` · ${colSel['Mauza Name'].size}` : ''} ▾
                </button>
              )}
              {colByKey['Status Name'] && (
                <button className={`chip ${colSel['Status Name'] ? 'on' : ''}`} onClick={(e) => openFilter('Status Name', e.currentTarget)}>
                  Status Name{colSel['Status Name'] ? ` · ${colSel['Status Name'].size}` : ''} ▾
                </button>
              )}
              <button className="chip only-desktop" onClick={(e) => openColumns(e.currentTarget)}>
                Columns {shownCols.length}/{allCols.length} ▾
              </button>
              {(activeFilters > 0 || q || !quick.unmapped || !quick.assigned || quick.inProgressOnly || quick.notEligibleOnly || quick.doneOnly) && (
                <button className="chip clear" onClick={() => { setColSel({}); setQ(''); setQuick({ unmapped: true, assigned: true, inProgressOnly: false, notEligibleOnly: false, doneOnly: false }); }}>
                  ✕ Clear filters
                </button>
              )}
            </div>
            {!mappingKey && records.length > 0 && <p className="err">Unmapped filter: no Mouza Mapping column found</p>}
            <div className="row between">
              {isReviewer ? <span /> : (
                <label className="selall">
                  <input type="checkbox" checked={allVisibleSelected} disabled={!visibleSelectable.length} onChange={toggleAllVisible} />
                  Select all shown ({visibleSelectable.length})
                </label>
              )}
              <div className="row">
                <span className="muted">{visible.length} of {records.length}</span>
                <button className="ghost small" onClick={load} title="Reload from sheet">↻ Refresh</button>
                <button className="ghost small" onClick={exportExcel} disabled={!visible.length}>⬇ Excel</button>
              </div>
            </div>
          </div>

          {data === null && <div className="card muted">Loading surveys…</div>}

          {/* Phone: card list */}
          <div className="only-mobile">
            {visible.map((r) => {
              const pid = String(r['Process ID']);
              const st = stage(r);
              const can = selectable(r);
              return (
                <div key={pid} className={`scard ${sel.has(pid) ? 'picked' : ''}`} onClick={() => setDetailPid(pid)}>
                  <div className="row between nowrap">
                    <div className="row nowrap" style={{ minWidth: 0 }}>
                      {!isReviewer && <input type="checkbox" checked={sel.has(pid)} disabled={!can} onChange={() => toggleRow(pid)} onClick={(e) => e.stopPropagation()} />}
                      <div style={{ minWidth: 0 }}>
                        <div className="mauza" dir="auto">{r['Mauza Name']}{hasNewComment(r, data?.staff) && <span title="New staff comment" style={dotStyle} />}</div>
                        <div className="muted">#{r['Sr #']} · {pid}</div>
                      </div>
                    </div>
                    <span className={`pill ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="owner" dir="auto">{r['Owner Name']}</div>
                  <div style={{ margin: '6px 0' }}><QuickActions r={r} staffPhone={contacts[r.assignment?.AssignedTo]} onChanged={load} /></div>
                  <div className="row">
                    {r['Owner Mobile NO'] && <a className="tel" href={`tel:0${r['Owner Mobile NO']}`} onClick={(e) => e.stopPropagation()}>📞 0{r['Owner Mobile NO']}</a>}
                    {r['Status Name'] && <span className="tag" dir="auto">{r['Status Name']}</span>}
                    {isMappingUnmapped(r) && <span className="tag warn">Unmapped Mouza</span>}
                  </div>
                  <div className="row between" style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                    <span className="muted">{r.assignment?.AssignedTo ? `👤 ${r.assignment.AssignedTo}` : 'Not assigned'}</span>
                    <div className="row">
                      {(r.history || []).length > 0 && <button className="ghost small" onClick={() => setHistoryPid(pid)}>History ({r.history.length})</button>}
                      {r.assignment?.Status === 'Submitted' && (
                        <>
                          <button className="small" onClick={() => review(pid, 'approve')}>Approve</button>
                          <button className="small danger" onClick={() => review(pid, 'reject')}>Reject</button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {data && !visible.length && <div className="card muted">No surveys match these filters.</div>}
          </div>

          {/* Desktop: spreadsheet */}
          <div className="card only-desktop" style={{ padding: 8 }}>
            {data && (
              <div className="sheet">
                <table>
                  <thead>
                    <tr>
                      <th className="s1">
                        {!isReviewer && <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={allVisibleSelected} disabled={!visibleSelectable.length} onChange={toggleAllVisible} />}
                      </th>
                      {shownCols.map((c) => (
                        <th key={c.key} className={c.key === 'Process ID' ? 's3' : ''}>
                          <div className="row nowrap" style={{ gap: 4 }}>
                            <span>{c.key}</span>
                            <button
                              className={`fbtn ${colSel[c.key] ? 'on' : ''}`}
                              onClick={(e) => { e.stopPropagation(); openFilter(c.key, e.currentTarget); }}
                              title="Filter"
                            >▾</button>
                          </div>
                        </th>
                      ))}
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => {
                      const pid = String(r['Process ID']);
                      const a = r.assignment;
                      return (
                        <tr key={pid} className={sel.has(pid) ? 'picked' : ''}>
                          <td className="s1">
                            {!isReviewer && <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={sel.has(pid)} onChange={() => toggleRow(pid)} disabled={!selectable(r)} />}
                          </td>
                          {shownCols.map((c) => (
                            <td key={c.key} className={[c.key === 'Process ID' ? 's3' : '', WRAP.includes(c.key) ? 'wrap-cell' : ''].join(' ')}>
                              {c.key === 'Workflow status' ? <span className={`pill ${stage(r).cls}`}>{stage(r).label}</span> : cellText(c, r)}
                            </td>
                          ))}
                          <td>
                            <div className="row nowrap">
                              {hasNewComment(r, data?.staff) && <span title="New staff comment" style={dotStyle} />}
                              <button className="small" onClick={() => setDetailPid(pid)}>View</button>
                              <button className="small ghost" onClick={() => setHistoryPid(pid)}>History ({(r.history || []).length})</button>
                              <QuickActions r={r} staffPhone={contacts[r.assignment?.AssignedTo]} onChanged={load} />
                              {a?.Status === 'Submitted' && (
                                <>
                                  <button className="small" onClick={() => review(pid, 'approve')}>{isReviewer ? 'Approve' : 'Recommend approve'}</button>
                                  <button className="small danger" onClick={() => review(pid, 'reject')}>{isReviewer ? 'Reject' : 'Recommend reject'}</button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!visible.length && <tr><td colSpan={shownCols.length + 2} className="muted">No surveys match these filters.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            <div className="sheet-footer">
              {visible.length} of {records.length} rows · {shownCols.length} of {allCols.length} columns. Hidden columns stay hidden until you show them again.
            </div>
          </div>

          {sel.size > 0 && (
            <div className="actionbar">
              <div className="row between nowrap">
                <b>{sel.size} selected</b>
                <button className="ghost small" onClick={() => setSel(new Set())}>✕ Clear</button>
              </div>
              <div className="row nowrap">
                <select value={staffPick} onChange={(e) => setStaffPick(e.target.value)} disabled={!selectedUnassigned}>
                  {(data?.staff || []).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button disabled={!selectedUnassigned || !staffPick} onClick={assign}>Assign {selectedUnassigned || ''}</button>
                <button className="ghost" disabled={!selectedInProgress} onClick={unassign}>Unassign {selectedInProgress || ''}</button>
                <button disabled={markBusy || markable.length === 0} onClick={markInProgress}>{markBusy ? 'Marking…' : `Mark In progress ${markable.length || ''}`}</button>
              </div>
            </div>
          )}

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

          {showCols && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 19 }} onClick={() => setShowCols(false)} />
              <ColumnsPanel
                pos={colsPos}
                cols={allCols}
                hidden={hidden}
                onToggle={toggleHidden}
                onShowAll={() => saveHidden(new Set())}
                onClose={() => setShowCols(false)}
              />
            </>
          )}
        </>
      )}

      {toast && <div className="toast">{toast}</div>}
      {detailRec && (
        <SurveyDetail
          rec={detailRec}
          contacts={contacts}
          onClose={() => setDetailPid(null)}
          onReload={load}
          onGoReview={() => { setDetailPid(null); setTab('review'); load(); }}
          onHistory={(pid) => setHistoryPid(pid)}
        />
      )}
      {historyRec && <HistoryModal rec={historyRec} onClose={() => setHistoryPid(null)} />}
    </Shell>
  );
}
