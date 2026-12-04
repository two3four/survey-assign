import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { clearSubmissions, upsertAssignment, getAssignments } from '@/lib/sheets';

// Admin only. Removes every submission and review for one Process ID and sets it back to Assigned.
// Comments and the assigned staff member are kept. Screenshot files stay in storage.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { processId, confirm } = await req.json();
  const pid = String(processId || '').trim();
  if (!pid) return NextResponse.json({ error: 'Missing Process ID' }, { status: 400 });
  if (confirm !== 'RESET') return NextResponse.json({ error: 'Type RESET to confirm' }, { status: 400 });

  const clearedRounds = await clearSubmissions(pid);
  const exists = (await getAssignments()).some((a) => String(a.ProcessID) === pid);
  if (exists) {
    await upsertAssignment(pid, {
      Status: 'Assigned', Attachments: '', SubmittedAt: '', ReviewNote: '', ReviewedAt: '', Resubmits: '', SubmitNote: '',
    });
  }
  return NextResponse.json({ ok: true, processId: pid, clearedRounds, reset: exists });
}
