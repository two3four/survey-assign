import { google } from 'googleapis';
import { norm } from './normalize';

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
