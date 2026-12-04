import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { upsertAssignment, decideLatest } from '@/lib/sheets';

// Two-step review.
// - Admin: recommendation only. Recorded, but the survey stays Submitted.
// - Reviewer: final. Sets the survey to Approved or Rejected.
// Body: { processId, action: "approve" | "reject", note }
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

  if (me.role === 'admin') {
    const ok = await decideLatest(processId, { AdminDecision: decision, AdminNote: reviewNote, AdminAt: reviewedAt, AdminBy: me.username });
    if (!ok) return NextResponse.json({ error: 'No submission to review' }, { status: 409 });
    return NextResponse.json({ ok: true, final: false });
  }

  const ok = await decideLatest(processId, { Decision: decision, ReviewNote: reviewNote, ReviewedAt: reviewedAt, ReviewedBy: me.username });
  if (!ok) return NextResponse.json({ error: 'No submission to review' }, { status: 409 });
  await upsertAssignment(processId, {
    Status: decision,
    ReviewNote: reviewNote,
    ReviewedAt: reviewedAt,
  });
  return NextResponse.json({ ok: true, final: true });
}
