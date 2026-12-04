import { google } from 'googleapis';
import { norm } from './normalize';

const ASSIGN_TAB = 'Assignments';
export const ASSIGN_HEADERS = [
  'ProcessID', 'AssignedTo', 'AssignedAt', 'Status', 'Geometry',
  'Attachments', 'SubmittedAt', 'ReviewNote', 'ReviewedAt',
];

let api;
let ensured = false;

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

// Creates the Assignments tab and header row on first use.
async function ensureAssignments() {
  if (ensured) return;
  const meta = await sheets().spreadsheets.get({ spreadsheetId: sid() });
  const exists = meta.data.sheets.some((s) => s.properties.title === ASSIGN_TAB);
  if (!exists) {
    await sheets().spreadsheets.batchUpdate({
      spreadsheetId: sid(),
      requestBody: { requests: [{ addSheet: { properties: { title: ASSIGN_TAB } } }] },
    });
  }
  const head = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(ASSIGN_TAB)}!A1:I1`,
  });
  if (!head.data.values?.[0]) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: sid(),
      range: `${quote(ASSIGN_TAB)}!A1:I1`,
      valueInputOption: 'RAW',
      requestBody: { values: [ASSIGN_HEADERS] },
    });
  }
  ensured = true;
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

export async function getAssignments() {
  await ensureAssignments();
  const r = await sheets().spreadsheets.values.get({
    spreadsheetId: sid(),
    range: `${quote(ASSIGN_TAB)}!A2:I`,
  });
  return (r.data.values || [])
    .map((row, i) => {
      const o = { _row: i + 2 };
      ASSIGN_HEADERS.forEach((h, j) => (o[h] = row[j] ?? ''));
      return o;
    })
    .filter((o) => o.ProcessID);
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
