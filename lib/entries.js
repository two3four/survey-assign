// Pure helpers for syncing the New Enteries tab into Master Sheet. No Google calls here.
export const MASTER_TAB = 'Master Sheet';
export const NEW_TAB = 'New Enteries';
// Tabs that can be synced into Master Sheet. Anything else is refused.
export const SYNC_SOURCES = ['New Enteries', 'New Enteries 2'];

export const clean = (v) => String(v ?? '').trim();

// Google date serial (UNFORMATTED_VALUE) to "dd/mm/yyyy hh:mm" in Asia/Karachi (UTC+5).
export function karachiDate(v) {
  if (typeof v !== 'number') return clean(v);
  const d = new Date(Math.round((v - 25569) * 86400000) + 5 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

// "Name Urdu: X, Father Name Urdu: Y (CNIC: n, MobileNo: m)" -> owner "X Y", CNIC, mobile.
export function parsePerson(text) {
  const t = clean(text);
  const m = t.match(/Name Urdu:\s*(.*?),\s*Father Name Urdu:\s*(.*?)\s*\(CNIC:\s*([\d-]*),\s*MobileNo:\s*([\d-]*)\)/);
  if (!m) return null;
  return {
    owner: `${m[1].trim()} ${m[2].trim()}`.trim(),
    cnic: m[3].trim(),
    mobile: m[4].trim(),
    people: (t.match(/Father Name Urdu:/g) || []).length,
  };
}

// "KhasraNo: 2202/1, MarabaNo: N/A | KhasraNo: 2201/1, ..." -> "2202/1, 2201/1, ..."
export function parseKhasra(text) {
  return clean(text)
    .split('|')
    .map((p) => p.match(/KhasraNo:\s*([^,]+)/)?.[1]?.trim())
    .filter(Boolean)
    .join(', ');
}

// Same shape as the Master Sheet's Combined Details column.
export function combinedDetails(pid, mauza, owner, mobile) {
  return [pid, mauza, owner, mobile].map(clean).filter(Boolean).join(' ');
}

// ---- New Enteries 2: no header row, fixed column positions (A..K) ----
export const ENTRIES2_TAB = 'New Enteries 2';
// English placeholders in New Enteries 2 -> Urdu status names used in Master Sheet.
export const ENTRIES2_STATUS = { SurveyPending: 'سروے زیرِ التواء' };

// Maps a status from New Enteries 2. Unknown English words are returned as-is and flagged.
export function mapEntries2Status(text) {
  const s = clean(text);
  if (ENTRIES2_STATUS[s]) return { status: ENTRIES2_STATUS[s], unknown: false };
  return { status: s, unknown: /^[A-Za-z][A-Za-z ]*$/.test(s) };
}

// Month-first text date ("9/16/2026 15:15") or a Sheets date serial -> "dd/mm/yyyy hh:mm".
export function entries2Date(v) {
  if (typeof v === 'number') return karachiDate(v);
  const m = clean(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return clean(v);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(m[2])}/${p(m[1])}/${m[3]} ${p(m[4] ?? 0)}:${m[5] ?? '00'}`;
}

// One New Enteries 2 row (array of cells, column A first) -> the same fields the sync uses.
export function readEntries2Row(cells) {
  const c = (i) => cells[i] ?? '';
  const mapped = mapEntries2Status(c(10));
  return {
    pid: clean(c(1)),
    mauza: clean(c(4)),
    khasra: clean(c(5)), // already a plain list, no "KhasraNo:" prefix
    created: entries2Date(c(9)),
    status: mapped.status,
    statusUnknown: mapped.unknown,
    person: clean(c(6))
      ? { owner: clean(c(6)), cnic: clean(c(7)), mobile: clean(c(8)), people: 1 }
      : null,
  };
}
