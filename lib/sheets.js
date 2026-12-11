import { google } from 'googleapis';
import { norm } from './normalize';
import { MASTER_TAB, NEW_TAB, ENTRIES2_TAB, clean, karachiDate, parsePerson, parseKhasra, combinedDetails, readEntries2Row } from './entries';

const ASSIGN_TAB = 'Assignments';
const STAFF_TAB = 'Staff';
const COMMENTS_TAB = 'Comments';
const SUB_TAB = 'Submissions';
// Decision / ReviewNote / ReviewedAt = the reviewer's final decision.
// AdminDecision / AdminNote / AdminAt = the admin's recommendation (does not change status).
export const SUB_HEADERS = [
  'ProcessID', 'Round', 'Username', 'SubmittedAt', 'Attachments', 'Note',
  'Decision', 'ReviewNote', 'ReviewedAt', 'AdminDecision', 'AdminNote', 'AdminAt', 'ReviewedBy', 'AdminBy',
];
export const ASSIGN_HEADERS = [
  'ProcessID', 'AssignedTo', 'AssignedAt', 'Status', 'Geometry',
  'Attachments', 'SubmittedAt', 'ReviewNote', 'ReviewedAt', 'Resubmits', 'SubmitNote',
];
export const STAFF_HEADERS = ['Username', 'PasswordHash', 'CreatedAt', 'CreatedBy', 'Role'];
export const COMMENT_HEADERS = ['ProcessID', 'Username', 'Text', 'At'];

let api;
// Short server-side cache for reads. Cleared after every write in this instance.
// Other instances may show data up to CACHE_MS old.
const CACHE_MS = 20000;
const cache = new Map();
function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.p.then((v) => (Array.isArray(v) ? [...v] : v));
  const p = fn();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  return p.then((v) => (Array.isArray(v) ? [...v] : v));
}
function bust() {
  cache.clear();
}

export const getMaster = () => cached('master', fetchMaster);
export const getAssignments = () => cached('assignments', fetchAssignments);
export const getStaffAccounts = () => cached('staff', fetchStaffAccounts);
export const getSubmissions = () => cached('submissions', fetchSubmissions);
export const getComments = () => cached('comments', fetchComments);

const ensured = new Set();

function sheets() {
  if (!api) {
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '{}');
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    api = google.sheets({ version: 'v4', auth });
  }
  return api;
}

const sid = () => process.env.SHEET_ID;
const masterTab = () => process.env.MASTER_TAB || 'Master Sheet';
const quote = (t) => `'${t.replace(/'/g, "''")}'`;
const colEnd = (n) => String.fromCharCode(64 + n); // 1 -> A, 10 -> J

// Creates a tab if missing and makes sure its header row matches.
async function ensureTab(tab, headers) {
  if (ensured.has(tab)) return;
  const meta = await sheets().spreadsheets.get({ spreadsheetId: sid() });
  if (!meta.data.sheets.some((s) => s.properties.title === tab)) {
    await sheets().spreadsheets.batchUpdate({
      spreadsheetId: sid(),
      requestBody: { requests: [{ addSheet: { properties: { title: tab } } }] },
    });
  }
  const range = `${quote(tab)}!A1:${colEnd(headers.length)}1`;
  const head = await sheets().spreadsheets.values.get({ spreadsheetId: sid(), range });
  const current = head.data.values?.[0] || [];
  if (headers.some((h, i) => current[i] !== h)) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range,
      valueInputOption: 'RAW',
      requestBody: { values: [headers] },
    });
  }
  ensured.add(tab);
}

// Reads the Master Sheet. Finds the header row by the "Process ID" column,
// so the sheet can have a title row above it.
async function fetchMaster() {
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(masterTab())}!A1:Z`,
  });
  const rows = r.data.values || [];
  const h = rows.findIndex((row) => norm(row[1]) === 'Process ID');
  if (h < 0) throw new Error('Could not find the header row (a column named "Process ID")');
  const headers = rows[h].map(norm);
  return rows
    .slice(h + 1)
    .map((row, i) => {
      const o = { _row: h + 2 + i };
      headers.forEach((k, j) => {
        if (k) o[k] = row[j] ?? '';
      });
      return o;
    })
    .filter((o) => o['Process ID']);
}

const STATUS_RANK = { Approved: 5, Rejected: 4, Submitted: 3, 'In progress': 2, Assigned: 1 };

// One row per Process ID. If a duplicate exists (e.g. a double assign click),
// keep the most advanced status; on a tie, keep the later row.
async function fetchAssignments() {
  await ensureTab(ASSIGN_TAB, ASSIGN_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(ASSIGN_TAB)}!A2:${colEnd(ASSIGN_HEADERS.length)}`,
  });
  const best = new Map();
  (r.data.values || []).forEach((row, i) => {
    const o = { _row: i + 2 };
    ASSIGN_HEADERS.forEach((h, j) => (o[h] = row[j] ?? ''));
    if (!o.ProcessID) return;
    const key = String(o.ProcessID);
    const cur = best.get(key);
    if (!cur || (STATUS_RANK[o.Status] || 0) >= (STATUS_RANK[cur.Status] || 0)) best.set(key, o);
  });
  return [...best.values()];
}

// Inserts or updates the workflow row for one Process ID.
export async function upsertAssignment(processId, patch) {
  const rows = await fetchAssignments();
  const found = rows.find((r) => String(r.ProcessID) === String(processId));
  const merged = { ...(found || { ProcessID: String(processId) }), ...patch };
  const last = colEnd(ASSIGN_HEADERS.length);
  const values = [ASSIGN_HEADERS.map((h) => merged[h] ?? '')];
  if (found) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(ASSIGN_TAB)}!A${found._row}:${last}${found._row}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  } else {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(ASSIGN_TAB)}!A:${last}`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
  }
  return merged;
  bust();
}

// Staff accounts created from the admin page.
async function fetchStaffAccounts() {
  await ensureTab(STAFF_TAB, STAFF_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(STAFF_TAB)}!A2:E`,
  });
  return (r.data.values || [])
    .map((row) => ({ Username: row[0] || '', PasswordHash: row[1] || '', CreatedAt: row[2] || '', CreatedBy: row[3] || '', Role: row[4] || 'staff' }))
    .filter((a) => a.Username);
}

export async function addStaffAccount({ username, passwordHash, createdBy, role = 'staff' }) {
  await ensureTab(STAFF_TAB, STAFF_HEADERS);
  await sheets().spreadsheets.values.append({
    spreadsheetId: sid(),
    range: `${quote(STAFF_TAB)}!A:E`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [[username, passwordHash, new Date().toISOString(), createdBy, role]] },
  });
  bust();
}

// Submission history: one row per submission round, never overwritten.
async function fetchSubmissions() {
  await ensureTab(SUB_TAB, SUB_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(SUB_TAB)}!A2:${colEnd(SUB_HEADERS.length)}`,
  });
  return (r.data.values || [])
    .map((row, i) => {
      const o = { _row: i + 2 };
      SUB_HEADERS.forEach((h, j) => (o[h] = row[j] ?? ''));
      return o;
    })
    .filter((o) => o.ProcessID);
}

export async function addSubmission(entry) {
  await ensureTab(SUB_TAB, SUB_HEADERS);
  await sheets().spreadsheets.values.append({
    spreadsheetId: sid(),
    range: `${quote(SUB_TAB)}!A:${colEnd(SUB_HEADERS.length)}`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [SUB_HEADERS.map((h) => String(entry[h] ?? ''))] },
  });
  bust();
}

// Writes the given fields to the latest round of a survey. Returns false if there is no round.
export async function decideLatest(processId, patch) {
  const rounds = (await fetchSubmissions()).filter((s) => String(s.ProcessID) === String(processId));
  if (!rounds.length) return false;
  const latest = rounds.reduce((a, b) => (Number(b.Round) >= Number(a.Round) ? b : a));
  const merged = { ...latest, ...patch };
  await sheets().spreadsheets.values.update({
    spreadsheetId: sid(),
    range: `${quote(SUB_TAB)}!A${latest._row}:${colEnd(SUB_HEADERS.length)}${latest._row}`,
    valueInputOption: 'RAW',
    requestBody: { values: [SUB_HEADERS.map((h) => String(merged[h] ?? ''))] },
  });
  bust();
  return true;
}

// Comments on surveys, from staff or admin, in any language.
async function fetchComments() {
  await ensureTab(COMMENTS_TAB, COMMENT_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(COMMENTS_TAB)}!A2:D`,
  });
  return (r.data.values || [])
    .map((row, i) => ({ _row: i + 2, ProcessID: row[0] || '', Username: row[1] || '', Text: row[2] || '', At: row[3] || '' }))
    .filter((c) => c.ProcessID);
}

export async function addComment({ processId, username, text }) {
  await ensureTab(COMMENTS_TAB, COMMENT_HEADERS);
  await sheets().spreadsheets.values.append({
    spreadsheetId: sid(),
    range: `${quote(COMMENTS_TAB)}!A:D`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [[String(processId), username, text, new Date().toISOString()]] },
  });
  bust();
}

// Live staff locations: one row per staff member, overwritten on each update.
// Only the latest position is kept; there is no location history.
const LOC_TAB = 'Locations';
const LOC_HEADERS = ['Username', 'Lat', 'Lng', 'Accuracy', 'At'];

export async function getLocations() {
  await ensureTab(LOC_TAB, LOC_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(LOC_TAB)}!A2:E`,
  });
  return (r.data.values || [])
    .map((row, i) => ({
      _row: i + 2,
      Username: row[0] || '',
      Lat: row[1] || '',
      Lng: row[2] || '',
      Accuracy: row[3] || '',
      At: row[4] || '',
    }))
    .filter((o) => o.Username);
}

export async function upsertLocation(username, { lat, lng, accuracy, at }) {
  const rows = await getLocations();
  const found = rows.find((r) => r.Username === username);
  const values = [[username, String(lat), String(lng), String(Math.round(accuracy || 0)), at]];
  if (found) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(LOC_TAB)}!A${found._row}:E${found._row}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  } else {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(LOC_TAB)}!A:E`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
  }
}

// Admin reset: blanks every submission round for one Process ID. Returns how many were cleared.
export async function clearSubmissions(processId) {
  const rows = (await fetchSubmissions()).filter((s) => String(s.ProcessID) === String(processId));
  for (const s of rows) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(SUB_TAB)}!A${s._row}:${colEnd(SUB_HEADERS.length)}${s._row}`,
      valueInputOption: 'RAW',
      requestBody: { values: [SUB_HEADERS.map(() => '')] },
    });
  }
  bust();
  return rows.length;
}

// Presence: last heartbeat per user. Live read, not cached, so the status stays current.
export const PRESENCE_TAB = 'Presence';
export const PRESENCE_HEADERS = ['Username', 'Role', 'LastSeen'];

export async function getPresence() {
  await ensureTab(PRESENCE_TAB, PRESENCE_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(PRESENCE_TAB)}!A2:C`,
  });
  const byName = new Map();
  (r.data.values || []).forEach((row, i) => {
    const o = { _row: i + 2, Username: row[0] || '', Role: row[1] || '', LastSeen: row[2] || '' };
    if (!o.Username) return;
    const prev = byName.get(o.Username);
    if (!prev || String(o.LastSeen) > String(prev.LastSeen)) byName.set(o.Username, o);
  });
  return [...byName.values()];
}

export async function upsertPresence(username, role, at) {
  await ensureTab(PRESENCE_TAB, PRESENCE_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(PRESENCE_TAB)}!A2:C`,
  });
  const rows = r.data.values || [];
  const idx = rows.findIndex((row) => row[0] === username);
  const values = [[username, role, at]];
  if (idx >= 0) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(PRESENCE_TAB)}!A${idx + 2}:C${idx + 2}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  } else {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(PRESENCE_TAB)}!A:C`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
  }
}

// ---- Sync: New Enteries tab -> Master Sheet (matched by Process ID) ----
async function readRaw(tab) {
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(tab)}!A1:Z`,
    valueRenderOption: 'UNFORMATTED_VALUE',
  });
  return r.data.values || [];
}

function tableOf(raw, keyNames, label) {
  const hi = raw.findIndex((row) => row.some((c) => keyNames.includes(clean(c))));
  if (hi < 0) throw new Error(`${label}: no header row with ${keyNames.join(' or ')}`);
  const headers = raw[hi].map(clean);
  return {
    headers,
    col: (name) => headers.indexOf(name),
    rows: raw.slice(hi + 1).map((cells, i) => ({ rowNumber: hi + 2 + i, cells })),
  };
}

// Reads both tabs and works out what would change. Writes nothing.
export async function planEntriesSync(sourceTab = NEW_TAB) {
  const [mRaw, nRaw] = await Promise.all([readRaw(MASTER_TAB), readRaw(sourceTab)]);
  const m = tableOf(mRaw, ['Process ID'], MASTER_TAB);
  const isE2 = sourceTab === ENTRIES2_TAB;
  // New Enteries 2 has no header row: read by position. Other tabs use their headers.
  // A header row (ProcessID in column B) is skipped, so the tab works with or without headers.
  const n = isE2
    ? { rows: nRaw.map((cells, i) => ({ rowNumber: i + 1, cells })).filter((r) => clean(r.cells[1]) !== 'ProcessID'), col: () => -1 }
    : tableOf(nRaw, ['ProcessID', 'Process ID'], sourceTab);
  const mPid = m.col('Process ID');
  const mStatus = m.col('Status Name');
  const mSr = m.col('Sr #');
  const nPid = isE2 ? 1 : n.col('ProcessID') >= 0 ? n.col('ProcessID') : n.col('Process ID');
  if (!isE2) {
    const need = ['MauzaName', 'KhasraNo', 'PersonDetails', 'CreatedDate', 'StatusName'];
    const missing = need.filter((h) => n.col(h) < 0);
    if (missing.length) throw new Error(`${sourceTab}: missing columns ${missing.join(', ')}`);
  }
  if (mPid < 0 || mStatus < 0 || mSr < 0) throw new Error(`${MASTER_TAB}: missing Process ID, Status Name or Sr # column`);

  const masterByPid = new Map();
  const dupMaster = [];
  let maxSr = 0;
  for (const row of m.rows) {
    const sr = Number(row.cells[mSr]);
    if (Number.isFinite(sr) && sr > maxSr) maxSr = sr;
    const pid = clean(row.cells[mPid]);
    if (!pid) continue;
    if (masterByPid.has(pid)) dupMaster.push(pid);
    else masterByPid.set(pid, row);
  }

  // Turns one source row into the fields the sync needs, whichever tab it came from.
  const fieldsOf = (row) => {
    if (isE2) {
      const f = readEntries2Row(row.cells);
      return { ...f, unknownStatus: f.statusUnknown ? f.status : null };
    }
    const c = row.cells;
    return {
      pid: clean(c[nPid]),
      mauza: clean(c[n.col('MauzaName')]),
      khasra: parseKhasra(c[n.col('KhasraNo')]),
      created: karachiDate(c[n.col('CreatedDate')]),
      status: clean(c[n.col('StatusName')]),
      person: parsePerson(c[n.col('PersonDetails')]),
      unknownStatus: null,
    };
  };

  const newByPid = new Map();
  const dupNew = [];
  for (const row of n.rows) {
    const pid = clean(row.cells[nPid]);
    if (!pid) continue;
    if (newByPid.has(pid)) dupNew.push(pid);
    newByPid.set(pid, row); // last row for a Process ID wins
  }

  const statusChanges = [];
  const newRows = [];
  const warnings = [];
  const unknownStatuses = new Set();
  // Rows whose status means the survey is already done are excluded from the sync entirely.
  const doneSkipped = [];
  const doneToMark = [];
  const isDoneStatus = (s) => norm(clean(s)).includes(norm('پروکلیمیشن'));
  let unchanged = 0;
  for (const [pid, row] of newByPid) {
    const f = fieldsOf(row);
    if (isDoneStatus(f.status)) {
      doneSkipped.push(pid);
      if (masterByPid.has(pid)) doneToMark.push(pid); // these go to the Done folder on apply
      continue;
    }
    if (f.unknownStatus) unknownStatuses.add(f.unknownStatus);
    const hit = masterByPid.get(pid);
    if (hit) {
      const old = clean(hit.cells[mStatus]);
      if (f.status && f.status !== old) statusChanges.push({ pid, row: hit.rowNumber, from: old, to: f.status });
      else unchanged += 1;
      continue;
    }
    const person = f.person;
    if (!person) warnings.push(`${pid}: could not read the owner details, owner left blank`);
    else if (person.people > 1) warnings.push(`${pid}: ${person.people} people listed, first one used`);
    const owner = person?.owner || '';
    const mobile = person?.mobile || '';
    maxSr += 1;
    newRows.push({
      pid,
      values: {
        'Sr #': String(maxSr),
        'Process ID': pid,
        'Mauza Name': f.mauza,
        'Khasra Number': f.khasra,
        'Owner Name': owner,
        'Owner CNIC': person?.cnic || '',
        'Owner Mobile NO': mobile,
        'Date of Status': f.created,
        'Status Name': f.status,
        'Combined Details': combinedDetails(pid, f.mauza, owner, mobile),
      },
    });
  }
  for (const s of unknownStatuses) warnings.push(`status "${s}" is not a known Urdu status, it is written as is`);

  return {
    source: sourceTab,
    master: { headers: m.headers, statusCol: mStatus },
    masterRows: masterByPid.size,
    newTabRows: newByPid.size,
    unchanged,
    doneSkipped,
    doneToMark,
    statusChanges,
    newRows,
    warnings,
    dupMaster,
    dupNew,
  };
}

// Writes a plan from planEntriesSync: status cells updated, new Process IDs appended.
const SYNC_LOG_TAB = 'Sync Log';
export const SYNC_LOG_HEADERS = ['At', 'By', 'MasterRowsBefore', 'NewTabRows', 'Added', 'StatusUpdated', 'AlreadyInMaster', 'DupInNewTab', 'DupInMaster', 'Source'];

export async function applyEntriesSync(plan, by) {
  const data = plan.statusChanges.map((c) => ({
    range: `${quote(MASTER_TAB)}!${colEnd(plan.master.statusCol + 1)}${c.row}`,
    values: [[c.to]],
  }));
  if (data.length) {
    await sheets().spreadsheets.values.batchUpdate({
      spreadsheetId: sid(),
      requestBody: { valueInputOption: 'RAW', data },
    });
  }
  if (plan.newRows.length) {
    const width = plan.master.headers.length;
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(MASTER_TAB)}!A:${colEnd(width)}`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: plan.newRows.map((r) => plan.master.headers.map((h) => String(r.values[h] ?? ''))),
      },
    });
  }
  // Done-status rows that are already in Master Sheet go to the Done folder.
  for (const pid of plan.doneToMark || []) await setDone(pid, true, by);

  // One log row per run, in its own tab.
  await ensureTab(SYNC_LOG_TAB, SYNC_LOG_HEADERS);
  await sheets().spreadsheets.values.append({
    spreadsheetId: sid(),
    range: `${quote(SYNC_LOG_TAB)}!A:${colEnd(SYNC_LOG_HEADERS.length)}`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [[
        new Date().toISOString(), by || '', plan.masterRows, plan.newTabRows,
        plan.newRows.length, plan.statusChanges.length, plan.unchanged,
        plan.dupNew.length, plan.dupMaster.length, plan.source,
      ]],
    },
  });
  bust();
}

// WhatsApp numbers per account (used by the Share button). Works for every account, including env accounts.
const CONTACTS_TAB = 'Contacts';
const CONTACTS_HEADERS = ['Username', 'Phone'];

export async function getContacts() {
  await ensureTab(CONTACTS_TAB, CONTACTS_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(CONTACTS_TAB)}!A2:B`,
  });
  const out = {};
  (r.data.values || []).forEach((row) => { if (row[0]) out[row[0]] = row[1] || ''; });
  return out;
}

export async function setContact(username, phone) {
  await ensureTab(CONTACTS_TAB, CONTACTS_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(CONTACTS_TAB)}!A2:B`,
  });
  const rows = r.data.values || [];
  const idx = rows.findIndex((row) => row[0] === username);
  if (idx >= 0) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(CONTACTS_TAB)}!B${idx + 2}`,
      valueInputOption: 'RAW',
      requestBody: { values: [[phone]] },
    });
  } else {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(CONTACTS_TAB)}!A:B`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [[username, phone]] },
    });
  }
}

// Done folder: surveys the admin has finished. Kept in the app, not in Master Sheet.
const DONE_TAB = 'Done';
export const DONE_HEADERS = ['ProcessID', 'MarkedBy', 'MarkedAt'];

// Map of Process ID -> { MarkedBy, MarkedAt }. Live read, not cached.
export async function getDoneSet() {
  await ensureTab(DONE_TAB, DONE_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(DONE_TAB)}!A2:C`,
  });
  const map = new Map();
  (r.data.values || []).forEach((row, i) => {
    const pid = String(row[0] || '').trim();
    if (pid) map.set(pid, { _row: i + 2, MarkedBy: row[1] || '', MarkedAt: row[2] || '' });
  });
  return map;
}

export async function setDone(pid, on, by) {
  const map = await getDoneSet();
  const hit = map.get(String(pid));
  if (on && !hit) {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(DONE_TAB)}!A:C`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [[String(pid), by || '', new Date().toISOString()]] },
    });
  } else if (!on && hit) {
    // Clear the row so the survey is back in Surveys.
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(DONE_TAB)}!A${hit._row}:C${hit._row}`,
      valueInputOption: 'RAW',
      requestBody: { values: [['', '', '']] },
    });
  }
}
