import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { upsertPresence } from '@/lib/sheets';

// Called by signed-in pages about once a minute while open and visible.
export async function POST() {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  await upsertPresence(me.username, me.role, new Date().toISOString());
  return NextResponse.json({ ok: true });
}
