import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { upsertAssignment, decideLatest } from '@/lib/sheets';

// Admin only: { processId, action: "approve" | "reject", note }
export async function POST(req) {
  const me = currentUser();
  if (!me || (me.role !== 'admin' && me.role !== 'reviewer')) return NextResponse.json({ error: 'Reviewers and admins only' }, { status: 403 });

  const { processId, action, note } = await req.json();
  if (!processId || !['approve', 'reject'].includes(action)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const reviewedAt = new Date().toISOString();
  const reviewNote = action === 'reject' ? String(note || '') : '';
  const decision = action === 'approve' ? 'Approved' : 'Rejected';
  await decideLatest(processId, { Decision: decision, ReviewNote: reviewNote, ReviewedAt: reviewedAt });
  await upsertAssignment(processId, {
    Status: decision,
    ReviewNote: reviewNote,
    ReviewedAt: reviewedAt,
  });
  return NextResponse.json({ ok: true });
}
