'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '@/components/Shell';

const REQUIRED_SHOTS = 3;

function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="ghost small"
      onClick={async () => {
        await navigator.clipboard.writeText(String(text || ''));
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

// Shrinks a phone photo so three of them stay under the upload limit.
async function shrink(file) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export default function Tasks() {
  const [records, setRecords] = useState(null);
  const [mauza, setMauza] = useState('');
  const [status, setStatus] = useState('all');

  const load = useCallback(async () => {
    const r = await fetch('/api/records');
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setRecords(d.records);
  }, []);

  useEffect(() => { load(); }, [load]);

  // A row with no saved status is still in progress.
  const statusOf = (r) => r.assignment?.Status || 'Assigned';
  const all = records || [];
  const mauzas = [...new Set(all.map((r) => r['Mauza Name']).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const count = (st) => all.filter((r) => statusOf(r) === st).length;
  const shown = all.filter((r) =>
    (!mauza || r['Mauza Name'] === mauza) && (status === 'all' || statusOf(r) === status)
  );

  return (
    <Shell title="My assigned surveys">
      {records === null && <p>Loading…</p>}
      {records?.length === 0 && <p>No surveys assigned to you yet.</p>}

      {records?.length > 0 && (
        <div className="card row">
          <label style={{ margin: 0 }}>Mauza
            <select style={{ width: 'auto', marginTop: 4 }} value={mauza} onChange={(e) => setMauza(e.target.value)}>
              <option value="">All mauzas</option>
              {mauzas.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label style={{ margin: 0 }}>Status
            <select style={{ width: 'auto', marginTop: 4 }} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All ({all.length})</option>
              <option value="Assigned">In progress ({count('Assigned')})</option>
              <option value="Submitted">Submitted ({count('Submitted')})</option>
              <option value="Rejected">Rejected ({count('Rejected')})</option>
              <option value="Approved">Approved ({count('Approved')})</option>
            </select>
          </label>
          <span style={{ marginLeft: 'auto' }}>Showing {shown.length} of {all.length}</span>
          <button className="ghost small" onClick={() => { setMauza(''); setStatus('all'); }}>Reset</button>
        </div>
      )}

      {records?.length > 0 && shown.length === 0 && <p>No surveys match these filters.</p>}
      {shown.map((r) => <RecordCard key={r['Process ID']} rec={r} onSaved={load} />)}
    </Shell>
  );
}

function RecordCard({ rec, onSaved }) {
  const a = rec.assignment || {};
  const pid = rec['Process ID'];
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const locked = a.Status === 'Approved';
  const waiting = a.Status === 'Submitted';
  const canSubmit = !busy && !locked && files.length === REQUIRED_SHOTS;
  const fields = Object.keys(rec).filter((k) => !k.startsWith('_') && k !== 'assignment');
  const prevFiles = (a.Attachments || '').split('\n').filter(Boolean);

  async function submit() {
    setBusy(true); setErr(''); setOk('');
    const fd = new FormData();
    fd.append('processId', pid);
    for (const f of files) fd.append('files', await shrink(f));
    const r = await fetch('/api/submit', { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || `Submit failed (server error ${r.status}). Tell the admin.`); return; }
    setOk('Submitted for checking');
    setFiles([]);
    onSaved();
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 12, color: '#667085' }}>Mauza</div>
          <div className="row">
            <strong style={{ fontSize: 22 }}>{rec['Mauza Name'] || '—'}</strong>
            <CopyButton text={rec['Mauza Name']} label="Copy mauza" />
          </div>
        </div>
        <span className={`pill ${a.Status || ''}`}>{a.Status || 'Not submitted'}</span>
      </div>

      <div className="row" style={{ margin: '12px 0' }}>
        <div className="row">
          <span>Process ID: <strong>{pid}</strong></span>
          <CopyButton text={pid} label="Copy ID" />
        </div>
        <div className="row">
          <span>{rec['Owner Name']}: <strong>{rec['Owner Mobile NO']}</strong></span>
          <CopyButton text={rec['Owner Mobile NO']} label="Copy phone" />
          <a href={`tel:${rec['Owner Mobile NO']}`}>Call</a>
        </div>
      </div>

      {a.ReviewNote && <p className="err">Rejected: {a.ReviewNote}</p>}

      <details style={{ margin: '8px 0' }}>
        <summary>All details</summary>
        <div className="grid" style={{ marginTop: 10 }}>
          {fields.map((k) => <div key={k}><b>{k}</b>{rec[k] || '—'}</div>)}
        </div>
      </details>

      {prevFiles.length > 0 && (
        <p>Submitted screenshots: {prevFiles.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>Shot {i + 1}</a>)}</p>
      )}

      {locked ? <p className="ok">Approved. No further action needed.</p> : waiting ? <p className="ok">Submitted. Waiting for admin review.</p> : (
        <div>
          <label>Screenshots ({REQUIRED_SHOTS} required)
            <input type="file" multiple accept="image/*" onChange={(e) => setFiles(Array.from(e.target.files || []))} />
          </label>
          <p style={{ fontSize: 13, color: files.length === REQUIRED_SHOTS ? '#067647' : '#667085' }}>
            {files.length} of {REQUIRED_SHOTS} selected
          </p>
          <button disabled={!canSubmit} onClick={submit}>{busy ? 'Submitting…' : 'Submit for checking'}</button>
          {err && <p className="err">{err}</p>}
          {ok && <p className="ok">{ok}</p>}
        </div>
      )}
    </div>
  );
}
