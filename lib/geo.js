// Pure helpers (safe to import on client and server).

function validPoint(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

// KML stores coordinates as "lng,lat[,alt]" separated by whitespace.
export function parseKml(text) {
  const out = [];
  const re = /<coordinates>([\s\S]*?)<\/coordinates>/gi;
  let m;
  while ((m = re.exec(text))) {
    m[1].trim().split(/\s+/).forEach((t) => {
      const [lng, lat] = t.split(',').map(Number);
      if (validPoint(lat, lng)) out.push([lat, lng]);
    });
  }
  return out;
}

// Pasted geometry: one "lat,lng" (or "lat lng") per line.
export function parsePasted(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(/[,\s]+/).map(Number))
    .filter(([lat, lng]) => validPoint(lat, lng))
    .map(([lat, lng]) => [lat, lng]);
}
