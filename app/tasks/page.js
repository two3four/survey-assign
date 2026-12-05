'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell from '@/components/Shell';
import useHeartbeat from '@/components/useHeartbeat';

const REQUIRED_SHOTS = 3;
const SUBMITTED_STATES = ['Submitted', 'Rejected', 'Approved'];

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

const statusOf = (r) => r.assignment?.Status || 'Assigned';
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
const greeting = (h) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
const karachiHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));

// Compact survey card: the numbers staff need, one tap to open the full form.
function SurveyCard({ r, onOpen, onStart, onBack }) {
  const st = statusOf(r);
  const label = st === 'Assigned' ? 'Assigned' : st;
  const phone = r['Owner Mobile NO'];
  const pid = r['Process ID'];
  const stop = (e) => e.stopPropagation();
  const hold = !!r.notEligible && st === 'Assigned';
  return (
    <div className={`scard${hold ? ' hold' : ''}`} onClick={onOpen}>
      <div className="row between nowrap">
        <div style={{ minWidth: 0 }}>
          <div className="mauza" dir="auto">{r['Mauza Name'] || '—'}</div>
          <div className="muted">Process ID <b style={{ color: '#1d2430' }}>{pid}</b></div>
        </div>
        <span className={`pill ${hold ? 'Hold' : st.replace(/\s+/g, '')}`}>{hold ? 'Not eligible yet' : label}</span>
      </div>
      <div className="owner" dir="auto">{r['Owner Name']}</div>
      <div className="row" onClick={stop}>
        {phone && <a className="tel" href={`tel:0${phone}`}>📞 0{phone}</a>}
        <CopyButton text={pid} label="Copy ID" />
        {phone && <CopyButton text={phone} label="Copy phone" />}
      </div>
      <div className="row between" style={{ marginTop: 8 }} onClick={stop}>
        {st === 'Assigned' && !hold && <button className="small" onClick={onStart}>▶ Start today</button>}
        {st === 'In progress' && <button className="ghost small" onClick={onBack}>↩ Back to assigned</button>}
        {st !== 'Assigned' && st !== 'In progress' && <span />}
        <button className="ghost small" onClick={onOpen}>Open form →</button>
      </div>
    </div>
  );
}

const LOC_KEY = 'staff.location.on';
const SHARE_FROM = 9;   // Karachi time, 24h
const SHARE_TO = 21;

// Sends this phone's position while the app is open, during working hours, at most once a minute.
function LocationShare() {
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState('');
  const [last, setLast] = useState(null);
  const watchId = useRef(null);
  const pollId = useRef(null);
  const lastSent = useRef(0);

  function inHours() {
    const h = karachiHour();
    return h >= SHARE_FROM && h < SHARE_TO;
  }

  function stop() {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    if (pollId.current != null) clearInterval(pollId.current);
    watchId.current = null;
    pollId.current = null;
    setOn(false);
  }

  function start() {
    if (!navigator.geolocation) { setStatus('This phone does not support location.'); return; }
    if (!inHours()) { setStatus(`Location is shared only from ${SHARE_FROM}:00 to ${SHARE_TO}:00.`); return; }
    setOn(true);
    setStatus('Waiting for your phone…');
    const opts = { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 };
    const send = async (pos) => {
      if (!inHours()) { stop(); setStatus(`Sharing paused after ${SHARE_TO}:00.`); return; }
      const now = Date.now();
      if (now - lastSent.current < 50000) return;
      lastSent.current = now;
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      const r = await fetch('/api/location', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lat, lng, accuracy }),
      });
      if (r.ok) {
        setLast(new Date());
        setStatus(`Sharing on · last sent ${new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })}`);
      } else setStatus('Could not send location');
    };
    const onErr = (err) => {
      if (err.code === 1) { stop(); setStatus('Permission denied. Allow location in your phone settings to share.'); }
      else setStatus('Could not get your location right now.');
    };
    // watchPosition only fires when the phone moves, so also ask for a fix once a minute.
    watchId.current = navigator.geolocation.watchPosition(send, onErr, opts);
    pollId.current = setInterval(() => navigator.geolocation.getCurrentPosition(send, onErr, opts), 60000);
  }

  function turnOff() {
    localStorage.setItem(LOC_KEY, '0');
    stop();
    setStatus('Sharing off');
  }

  function turnOn() {
    localStorage.setItem(LOC_KEY, '1');
    start();
  }

  // Keeps the screen on while sharing and this page is in front (where the browser supports it).
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock = null;
    let alive = true;
    const grab = async () => {
      try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed right now */ }
    };
    grab();
    const again = () => { if (alive && document.visibilityState === 'visible') grab(); };
    document.addEventListener('visibilitychange', again);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', again);
      try { if (lock) lock.release(); } catch (e) { /* already released */ }
    };
  }, [on]);

  // Asks on first open (the phone shows its permission prompt), then resumes if it was left on.
  useEffect(() => {
    // Required during working hours, so it starts even if it was turned off earlier.
    if (inHours() || localStorage.getItem(LOC_KEY) !== '0') start();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row between nowrap">
        <strong>📍 Location sharing</strong>
        <span className={`pill ${on ? 'Approved' : ''}`}>{on ? 'On' : 'Off'}</span>
      </div>
      <p className="muted" style={{ margin: '6px 0 10px' }}>
        Location sharing is required for surveys. From {SHARE_FROM}:00 to {SHARE_TO}:00 it stays on while this app is open, so the admin can see your location on the map. Your phone asks permission first. Keep the screen on and this app open: if the phone locks or you switch apps, sharing pauses.
      </p>
      <div className="row between nowrap">
        <span className="muted">{status}</span>
        {!inHours() && <button className="small ghost" onClick={on ? turnOff : turnOn}>{on ? 'Turn off' : 'Turn on'}</button>}
      </div>
    </div>
  );
}

function Drawer({ title, onClose, children }) {
  return (
    <>
      <div className="drawer-back" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label={title}>
        <div className="row between nowrap" style={{ marginBottom: 10 }}>
          <strong dir="auto" style={{ fontSize: 17 }}>{title}</strong>
          <button className="ghost small" onClick={onClose}>✕ Close</button>
        </div>
        {children}
      </div>
    </>
  );
}

export default function Tasks() {
  useHeartbeat();
  const [view, setView] = useState('all');
  const [data, setData] = useState(null);
  const [mauza, setMauza] = useState('');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [openPid, setOpenPid] = useState(null);
  const [msg, setMsg] = useState('');
  const [reminderOff, setReminderOff] = useState(true);

  const load = useCallback(async () => {
    const r = await fetch('/api/records');
    if (r.status === 401) { window.location.href = '/login'; return; }
    const d = await r.json();
    setData(d);
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setReminderOff(localStorage.getItem(`staff.reminder.${todayKey()}`) === '1'); }, []);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 3500);
    return () => clearTimeout(t);
  }, [msg]);

  const records = data?.records || null;
  const all = records || [];
  const me = data?.me?.username || '';
  const toDo = all.filter((r) => ['Assigned', 'In progress'].includes(statusOf(r)) && !r.notEligible);
  // Order: In progress, then Assigned, then Not eligible yet at the bottom.
  const rank = (r) => {
    const st = statusOf(r);
    if (st === 'In progress') return 0;
    if (st === 'Assigned') return r.notEligible ? 2 : 1;
    return 3;
  };
  const count = (st) => all.filter((r) => statusOf(r) === st).length;
  const mauzas = [...new Set(all.map((r) => r['Mauza Name']).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const submissions = all.filter((r) => SUBMITTED_STATES.includes(statusOf(r)));
  const base = view === 'all' ? all : submissions;
  const listFiltered = base.filter((r) =>
    (!mauza || r['Mauza Name'] === mauza) &&
    (view !== 'all' || status === 'all' || statusOf(r) === status) &&
    (!q || JSON.stringify(r).includes(q))
  );
  // Within each status group, surveys are sorted by mauza name, then Process ID.
  const byMauza = (a, b) =>
    String(a['Mauza Name'] || '').localeCompare(String(b['Mauza Name'] || ''), 'ur') ||
    String(a['Process ID']).localeCompare(String(b['Process ID']));
  const list = view === 'all' ? [...listFiltered].sort((a, b) => rank(a) - rank(b) || byMauza(a, b)) : listFiltered;
  const openRec = openPid ? all.find((r) => String(r['Process ID']) === openPid) : null;
  const filtersOn = !!(mauza || q || status !== 'all');

  function dismissReminder() {
    localStorage.setItem(`staff.reminder.${todayKey()}`, '1');
    setReminderOff(true);
  }

  async function setProgress(pid, on) {
    const r = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: String(pid), inProgress: on }),
    });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? (on ? 'Marked In progress' : 'Moved back to Assigned') : d.error || 'Could not update');
    load();
  }

  const chips = [
    ['all', 'All', all.length],
    ['Assigned', 'Not started', count('Assigned')],
    ['In progress', 'In progress', count('In progress')],
    ['Submitted', 'Waiting review', count('Submitted')],
    ['Rejected', 'Rejected', count('Rejected')],
    ['Approved', 'Approved', count('Approved')],
  ];

  return (
    <Shell title="My surveys" who={data?.me?.username || ''}>
      <nav className="tabs">
        <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>All my surveys</button>
        <button className={view === 'submissions' ? 'on' : ''} onClick={() => setView('submissions')}>
          My submissions{submissions.length ? <span className="badge">{submissions.length}</span> : null}
        </button>
      </nav>

      {records === null && <div className="card muted">Loading your surveys…</div>}
      {records?.length === 0 && <div className="card muted">No surveys assigned to you yet.</div>}

      <LocationShare />

      {records?.length > 0 && !reminderOff && karachiHour() >= 9 && toDo.length > 0 && (
        <div className="reminder">
          <div style={{ fontSize: 18, fontWeight: 700 }}>{greeting(karachiHour())}{me ? `, ${me}` : ''} ☀️</div>
          <div style={{ marginTop: 4 }}>Time to go for a survey. You have <b>{toDo.length}</b> to do.</div>
          <div className="muted" style={{ marginTop: 4 }}>Tap <b>▶ Start today</b> on the surveys you will visit today or tomorrow.</div>
          <button className="ghost small" style={{ marginTop: 10 }} onClick={dismissReminder}>Got it</button>
        </div>
      )}

      {records?.length > 0 && view === 'all' && (
        <div className="stats">
          {[['To do', toDo.length, ''], ['Not started', count('Assigned'), 'Assigned'], ['In progress', count('In progress'), 'InProgress'],
            ['Waiting review', count('Submitted'), 'Submitted'], ['Approved', count('Approved'), 'Approved'], ['Rejected', count('Rejected'), 'Rejected']]
            .map(([l, v, c]) => (
              <div key={l} className={`stat ${c}`}><span>{l}</span><b>{v}</b></div>
            ))}
        </div>
      )}

      {records?.length > 0 && (
        <div className="card toolbar">
          <input className="search" placeholder="Search mauza, owner, Process ID…" value={q} onChange={(e) => setQ(e.target.value)} />
          {view === 'all' && (
            <div className="chips">
              {chips.map(([v, l, n]) => (
                <button key={v} className={`chip ${status === v ? 'on' : ''}`} onClick={() => setStatus(v)}>
                  {l} · {n}
                </button>
              ))}
            </div>
          )}
          <div className="row between" style={{ marginTop: 6 }}>
            <select style={{ width: 'auto', minWidth: 160 }} value={mauza} onChange={(e) => setMauza(e.target.value)}>
              <option value="">All mauzas</option>
              {mauzas.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <div className="row">
              <span className="muted">{list.length} of {base.length}</span>
              {filtersOn && <button className="ghost small" onClick={() => { setMauza(''); setStatus('all'); setQ(''); }}>Reset</button>}
            </div>
          </div>
        </div>
      )}

      {view === 'submissions' && records?.length > 0 && (
        <p className="muted" style={{ margin: '0 2px 10px' }}>
          What you submitted and the admin's decision. A submitted survey can be resubmitted once while it waits for review. A rejected survey can be resubmitted.
        </p>
      )}

      {records?.length > 0 && list.length === 0 && <div className="card muted">No surveys match these filters.</div>}

      {list.map((r) => (
        <SurveyCard
          key={r['Process ID']}
          r={r}
          onOpen={() => setOpenPid(String(r['Process ID']))}
          onStart={() => setProgress(r['Process ID'], true)}
          onBack={() => setProgress(r['Process ID'], false)}
        />
      ))}

      {openRec && (
        <Drawer title={`${openRec['Mauza Name'] || 'Survey'} · ${openRec['Process ID']}`} onClose={() => setOpenPid(null)}>
          <RecordCard rec={openRec} onSaved={load} />
        </Drawer>
      )}

      {msg && <div className="toast">{msg}</div>}
    </Shell>
  );
}

function RecordCard({ rec, onSaved }) {
  const a = rec.assignment || {};
  const pid = rec['Process ID'];
  const st = a.Status || 'Assigned';
  const resubmits = Number(a.Resubmits || 0);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentErr, setCommentErr] = useState('');

  async function setProgress(on) {
    setErr(''); setOk('');
    const r = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, inProgress: on }),
    });
    const d = await r.json();
    if (!r.ok) { setErr(d.error || 'Could not update'); return; }
    onSaved();
  }

  const approved = st === 'Approved';
  const waitingReview = st === 'Submitted' && resubmits >= 1;
  const hold = !!rec.notEligible && st === 'Assigned';
  const canUpload = !approved && !waitingReview && !hold;
  const canSubmit = !busy && canUpload && files.length === REQUIRED_SHOTS;
  const fields = Object.keys(rec).filter((k) => !k.startsWith('_') && !['assignment', 'comments', 'history'].includes(k));
  const history = rec.history || [];
  const prevFiles = (a.Attachments || '').split('\n').filter(Boolean);
  const comments = rec.comments || [];

  async function submit() {
    setBusy(true); setErr(''); setOk('');
    const fd = new FormData();
    fd.append('processId', pid);
    fd.append('note', note.trim());
    for (const f of files) fd.append('files', await shrink(f));
    const r = await fetch('/api/submit', { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || `Submit failed (server error ${r.status}). Tell the admin.`); return; }
    setOk(st === 'Submitted' ? 'Resubmitted for checking' : 'Submitted for checking');
    setFiles([]);
    setNote('');
    onSaved();
  }

  async function addComment() {
    const text = comment.trim();
    if (!text) return;
    setCommentBusy(true); setCommentErr('');
    const r = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ processId: pid, text }),
    });
    const d = await r.json().catch(() => ({}));
    setCommentBusy(false);
    if (!r.ok) { setCommentErr(d.error || `Could not save comment (${r.status})`); return; }
    setComment('');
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
        <div className="row">
          {resubmits > 0 && <span className="pill">Resubmitted</span>}
          <span className={`pill ${st.replace(/\s+/g, '')}`}>{st}</span>
        </div>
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

      {hold && <p className="err">Not eligible yet. This survey opens for you when its status changes in the master sheet.</p>}

      {(st === 'Assigned' || st === 'In progress') && !hold && (
        <div className="row" style={{ margin: '8px 0' }}>
          {st === 'Assigned'
            ? <button className="ghost" onClick={() => setProgress(true)}>▶ Mark as In progress</button>
            : <button className="ghost" onClick={() => setProgress(false)}>Back to Assigned</button>}
          <span style={{ fontSize: 13, color: '#667085' }}>Mark only the surveys you plan to work on today or tomorrow.</span>
        </div>
      )}

      {st === 'Rejected' && a.ReviewNote && <p className="err">Rejected: {a.ReviewNote}</p>}

      <details style={{ margin: '8px 0' }}>
        <summary>All details</summary>
        <div className="grid" style={{ marginTop: 10 }}>
          {fields.map((k) => <div key={k}><b>{k}</b>{rec[k] || '—'}</div>)}
        </div>
      </details>

      {a.SubmitNote && (
        <p style={{ fontSize: 14, background: '#f8fafc', padding: 8, borderRadius: 6 }}>
          <b>Your note with this submission:</b> <span dir="auto">{a.SubmitNote}</span>
        </p>
      )}

      {history.length > 0 && (
        <details style={{ margin: '8px 0' }}>
          <summary>History ({history.length} submission{history.length > 1 ? 's' : ''})</summary>
          {history.slice().reverse().map((s) => (
            <div key={s._row} style={{ fontSize: 14, padding: '8px 0', borderBottom: '1px solid #eaecf0' }}>
              <b>Round {s.Round}</b> · {new Date(s.SubmittedAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}{' '}
              <span className={`pill ${s.Decision || ''}`}>{s.Decision || 'Waiting review'}</span>
              {s.Note && <div dir="auto">Your note: {s.Note}</div>}
              {s.ReviewNote && <div dir="auto" className="err">Reject reason: {s.ReviewNote}</div>}
              <div>
                {(s.Attachments || '').split('\n').filter(Boolean).map((u, i) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>Shot {i + 1}</a>
                ))}
              </div>
            </div>
          ))}
        </details>
      )}

      {prevFiles.length > 0 && (
        <p>Your screenshots: {prevFiles.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>Shot {i + 1}</a>)}</p>
      )}

      {approved && <p className="ok">Approved. No further action needed.</p>}
      {waitingReview && <p className="ok">Submitted. Waiting for admin review. Your one resubmission is used.</p>}

      {canUpload && (
        <div>
          {st === 'Submitted' && <p style={{ fontSize: 13 }}>Submitted. You can resubmit once if you need to correct the screenshots.</p>}
          <label>Screenshots ({REQUIRED_SHOTS} required)
            <input type="file" multiple accept="image/*" onChange={(e) => setFiles(Array.from(e.target.files || []))} />
          </label>
          <p style={{ fontSize: 13, color: files.length === REQUIRED_SHOTS ? '#067647' : '#667085' }}>
            {files.length} of {REQUIRED_SHOTS} selected
          </p>
          <label>Comment for admin with this submission (optional)
            <textarea
              dir="auto"
              placeholder="English, Urdu or Roman Urdu"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              style={{ minHeight: 60 }}
            />
          </label>
          <button disabled={!canSubmit} onClick={submit}>
            {busy ? 'Submitting…' : st === 'Submitted' ? 'Resubmit once' : 'Submit for checking'}
          </button>
          {err && <p className="err">{err}</p>}
          {ok && <p className="ok">{ok}</p>}
        </div>
      )}

      <div style={{ marginTop: 14, borderTop: '1px solid #eaecf0', paddingTop: 10 }}>
        <strong style={{ fontSize: 14 }}>Comments</strong>
        {comments.length === 0 && <p style={{ fontSize: 13, color: '#667085' }}>No comments yet.</p>}
        {comments.map((c) => (
          <div key={c._row} style={{ fontSize: 14, margin: '6px 0' }}>
            <b>{c.Username}</b>{' '}
            <span style={{ fontSize: 12, color: '#667085' }}>{new Date(c.At).toLocaleString()}</span>
            <div dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{c.Text}</div>
          </div>
        ))}
        <textarea
          dir="auto"
          placeholder="Write a comment (English, Urdu or Roman Urdu)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          style={{ minHeight: 60 }}
        />
        <button className="small" disabled={!comment.trim() || commentBusy} onClick={addComment}>
          {commentBusy ? 'Saving…' : 'Add comment'}
        </button>
        {commentErr && <p className="err">{commentErr}</p>}
      </div>
    </div>
  );
}
