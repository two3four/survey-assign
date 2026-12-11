import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { setDone } from '@/lib/sheets';

// Admin only: { processId, done: true | false }. Moves a survey to or from the Done folder.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  const { processId, done } = await req.json();
  if (!processId) return NextResponse.json({ error: 'Missing Process ID' }, { status: 400 });
  await setDone(String(processId), !!done, me.username);
  return NextResponse.json({ ok: true });
}
