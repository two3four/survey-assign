import { google } from 'googleapis';
import { norm } from './normalize';

const ASSIGN_TAB = 'Assignments';
const STAFF_TAB = 'Staff';
export const ASSIGN_HEADERS = [
  'ProcessID', 'AssignedTo', 'AssignedAt', 'Status', 'Geometry',
  'Attachments', 'SubmittedAt', 'ReviewNote', 'ReviewedAt',
];
export const STAFF_HEADERS = ['Username', 'PasswordHash', 'CreatedAt', 'CreatedBy'];

let api;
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
const colEnd = (n) => String.fromCharCode(64 + n); // 1 -> A, 4 -> D, 9 -> I

// Creates a tab and its header row on first use.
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
  if (!head.data.values?.[0]) {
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
export async function getMaster() {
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

const STATUS_RANK = { Approved: 4, Rejected: 3, Submitted: 2, Assigned: 1 };

// One row per Process ID. If a duplicate exists (e.g. a double assign click),
// keep the most advanced status; on a tie, keep the later row.
export async function getAssignments() {
  await ensureTab(ASSIGN_TAB, ASSIGN_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(ASSIGN_TAB)}!A2:I`,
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
  const rows = await getAssignments();
  const found = rows.find((r) => String(r.ProcessID) === String(processId));
  const merged = { ...(found || { ProcessID: String(processId) }), ...patch };
  const values = [ASSIGN_HEADERS.map((h) => merged[h] ?? '')];
  if (found) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(ASSIGN_TAB)}!A${found._row}:I${found._row}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  } else {
    await sheets().spreadsheets.values.append({
      spreadsheetId: sid(),
      range: `${quote(ASSIGN_TAB)}!A:I`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });
  }
  return merged;
}

// Staff accounts created from the admin page.
export async function getStaffAccounts() {
  await ensureTab(STAFF_TAB, STAFF_HEADERS);
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(STAFF_TAB)}!A2:D`,
  });
  return (r.data.values || [])
    .map((row) => ({ Username: row[0] || '', PasswordHash: row[1] || '', CreatedAt: row[2] || '', CreatedBy: row[3] || '' }))
    .filter((a) => a.Username);
}

export async function addStaffAccount({ username, passwordHash, createdBy }) {
  await ensureTab(STAFF_TAB, STAFF_HEADERS);
  await sheets().spreadsheets.values.append({
    spreadsheetId: sid(),
    range: `${quote(STAFF_TAB)}!A:D`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [[username, passwordHash, new Date().toISOString(), createdBy]] },
  });
}
