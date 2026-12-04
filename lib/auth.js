import crypto from 'crypto';
import { cookies } from 'next/headers';

// STAFF_USERS env: [{"username":"ali","password":"...","role":"staff"}, {"username":"boss","password":"...","role":"admin"}]
export function staffUsers() {
  return JSON.parse(process.env.STAFF_USERS || '[]');
}

export function checkPassword(given, expected) {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sign(payload) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set');
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function makeSession(user) {
  const p = Buffer.from(JSON.stringify({
    u: user.username,
    r: user.role,
    exp: Date.now() + 12 * 3600 * 1000,
  })).toString('base64url');
  return `${p}.${sign(p)}`;
}

// Reads the signed "sess" cookie. Returns { username, role } or null.
export function currentUser() {
  const c = cookies().get('sess')?.value;
  if (!c) return null;
  const [p, s] = c.split('.');
  if (!p || !s) return null;
  const a = Buffer.from(s);
  const b = Buffer.from(sign(p));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const d = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (d.exp < Date.now()) return null;
  return { username: d.u, role: d.r };
}

// Passwords for staff accounts created in the app are stored as scrypt hashes.
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('base64url');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(pw, stored) {
  const [alg, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const h = crypto.scryptSync(String(pw), salt, 64);
  const b = Buffer.from(hash, 'base64url');
  return b.length === h.length && crypto.timingSafeEqual(h, b);
}
