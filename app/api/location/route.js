import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getLocations, upsertLocation } from '@/lib/sheets';

// Staff send their latest position. Admin reads everyone's latest position.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'staff') return NextResponse.json({ error: 'Staff only' }, { status: 403 });

  const { lat, lng, accuracy } = await req.json();
  const ok = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!ok) return NextResponse.json({ error: 'Invalid position' }, { status: 400 });

  await upsertLocation(me.username, { lat, lng, accuracy: Number(accuracy) || 0, at: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  return NextResponse.json({ locations: await getLocations() });
}
