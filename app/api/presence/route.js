import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getPresence } from '@/lib/sheets';

// Admin only: last heartbeat for every user who has signed in.
export async function GET() {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  return NextResponse.json({ presence: await getPresence() });
}
