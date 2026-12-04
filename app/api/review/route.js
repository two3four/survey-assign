import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { upsertAssignment } from '@/lib/sheets';

// Admin only: { processId, action: "approve" | "reject", note }
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { processId, action, note } = await req.json();
  if (!processId || !['approve', 'reject'].includes(action)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  await upsertAssignment(processId, {
    Status: action === 'approve' ? 'Approved' : 'Rejected',
    ReviewNote: action === 'reject' ? String(note || '') : '',
    ReviewedAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true });
}
