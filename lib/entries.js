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
