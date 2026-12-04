import { NextResponse } from 'next/server';
import { currentUser, hashPassword } from '@/lib/auth';
import { addStaffAccount } from '@/lib/sheets';
import { listStaffUsernames, listAllAccounts, usernameTaken } from '@/lib/users';

// Admin only. GET: list staff usernames. POST: { username, password } creates a staff account.
export async function GET() {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  return NextResponse.json({ staff: await listStaffUsernames(), accounts: await listAllAccounts() });
}

export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { username, password, role } = await req.json();
  const accountRole = role === 'reviewer' ? 'reviewer' : 'staff';
  const name = String(username || '').trim();
  const pw = String(password || '');
  if (!/^[A-Za-z0-9_.-]{3,32}$/.test(name)) {
    return NextResponse.json({ error: 'Username: 3-32 letters, numbers, _ . or -' }, { status: 400 });
  }
  if (pw.length < 6) return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });
  if (await usernameTaken(name)) return NextResponse.json({ error: 'That username already exists' }, { status: 409 });

  await addStaffAccount({ username: name, passwordHash: hashPassword(pw), createdBy: me.username, role: accountRole });
  return NextResponse.json({ ok: true, username: name });
}
