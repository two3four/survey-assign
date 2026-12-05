import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getContacts, setContact } from '@/lib/sheets';

// Admin only. GET: { contacts: { username: "num1, num2" } }. POST: { username, phone }.
export async function GET() {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  return NextResponse.json({ contacts: await getContacts() });
}

export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  const { username, phone } = await req.json();
  const name = String(username || '').trim();
  if (!name) return NextResponse.json({ error: 'Missing username' }, { status: 400 });
  const parts = String(phone || '')
    .split(/[,;\s]+/)
    .map((p) => p.replace(/\D/g, ''))
    .filter(Boolean);
  if (parts.some((p) => p.length < 10 || p.length > 13)) {
    return NextResponse.json({ error: 'Enter Pakistan numbers such as 03291727182, separated by a comma' }, { status: 400 });
  }
  await setContact(name, parts.join(', '));
  return NextResponse.json({ ok: true });
}
