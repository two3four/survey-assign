// Day key (YYYY-MM-DD) in company time (Asia/Karachi), or '' if the value is not a date.
export function dayKey(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(d);
}
