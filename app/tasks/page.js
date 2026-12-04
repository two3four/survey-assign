'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { parseKml, parsePasted } from '@/lib/geo';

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

export default function Tasks() {
  const [records, setRecords] = useState(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/records');
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setRecords(d.records);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Shell title="My assigned surveys">
      {records === null && <p>Loading…</p>}
      {records?.length === 0 && <p>No surveys assigned to you yet.</p>}
      {records?.map((r) => <RecordCard key={r['Process ID']} rec={r} onSaved={load} />)}
    </Shell>
  );
}

function RecordCard({ rec, onSaved }) {
  const a = rec.assignment || {};
  const pid = rec['Process ID'];
  const [files, setFiles] = useState([]);
  const [geo, setGeo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const kmlCount = files.filter((f) => /\.kml$/i.test(f.name)).length;
  const imgCount = files.filter((f) => f.type.startsWith('image/')).length;
  const pastedPts = parsePasted(geo).length;
  const filesOk = imgCount >= 2 || kmlCount === 1;
  const geoOk = kmlCount === 1 || pastedPts >= 3;
  const locked = a.Status === 'Approved';
  const canSubmit = !busy && !locked && filesOk && geoOk;
  const fields = Object.keys(rec).filter((k) => !k.startsWith('_') && k !== 'assignment');
  const prevFiles = (a.Attachments || '').split('\n').filter(Boolean);

  async function submit() {
    setBusy(true); setErr(''); setOk('');
    const fd = new FormData();
    fd.append('processId', pid);
    fd.append('geometry', geo);
    files.forEach((f) => fd.append('files', f));
    const r = await fetch('/api/submit', { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || 'Submit failed'); return; }
    setOk('Submitted for checking');
    setFiles([]); setGeo('');
    onSaved();
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <strong>Process ID: {pid}</strong>
          <CopyButton text={pid} label="Copy ID" />
          <span className={`pill ${a.Status || ''}`}>{a.Status || 'Not submitted'}</span>
        </div>
        <div className="row">
          <strong>{rec['Owner Name']}</strong>
          <CopyButton text={rec['Owner Mobile NO']} label="Copy phone" />
          <a href={`tel:${rec['Owner Mobile NO']}`}>Call</a>
        </div>
      </div>

      {a.ReviewNote && <p className="err">Rejected: {a.ReviewNote}</p>}

      <div className="grid" style={{ margin: '12px 0' }}>
        {fields.map((k) => <div key={k}><b>{k}</b>{rec[k] || '—'}</div>)}
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <CopyButton text={rec['Owner CNIC']} label="Copy CNIC" />
        <CopyButton text={rec['Khasra Number']} label="Copy Khasra" />
      </div>

      {prevFiles.length > 0 && (
        <p>Submitted files: {prevFiles.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>File {i + 1}</a>)}</p>
      )}

      {locked ? <p className="ok">Approved. No further action needed.</p> : (
        <div>
          <label>Screenshots (min 2) or one KML file
            <input type="file" multiple accept="image/*,.kml" onChange={(e) => setFiles(Array.from(e.target.files || []))} />
          </label>
          <p style={{ fontSize: 13 }}>Attached: {imgCount} screenshot(s), {kmlCount} KML</p>
          <label>Geometry: lat,lng per line (min 3 points). Not needed if a KML is attached.
            <textarea value={geo} onChange={(e) => setGeo(e.target.value)} placeholder={'31.9712,72.6101\n31.9720,72.6120\n31.9705,72.6130'} disabled={kmlCount === 1} />
          </label>
          <p style={{ fontSize: 13 }}>Points entered: {kmlCount === 1 ? 'from KML' : pastedPts}</p>
          <button disabled={!canSubmit} onClick={submit}>{busy ? 'Submitting…' : 'Submit for checking'}</button>
          {!canSubmit && !busy && <p style={{ fontSize: 13, color: '#667085' }}>Needs 2 screenshots or 1 KML, plus geometry.</p>}
          {err && <p className="err">{err}</p>}
          {ok && <p className="ok">{ok}</p>}
        </div>
      )}
    </div>
  );
}
