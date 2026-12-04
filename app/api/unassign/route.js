import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment } from '@/lib/sheets';

// Admin only: { processIds: [...] }. Only surveys still in progress (Assigned) can be
// unassigned. Submitted, rejected and approved surveys keep their staff member.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { processIds } = await req.json();
  if (!Array.isArray(processIds) || processIds.length === 0) {
    return NextResponse.json({ error: 'No records selected' }, { status: 400 });
  }

  const existing = await getAssignments();
  let unassigned = 0;
  let skipped = 0;
  for (const pid of processIds) {
    const prev = existing.find((a) => String(a.ProcessID) === String(pid));
    const st = prev?.Status || 'Assigned';
    if (!prev?.AssignedTo || !['Assigned', 'In progress'].includes(st)) { skipped++; continue; }
    await upsertAssignment(pid, { AssignedTo: '', AssignedAt: '', Status: '' });
    unassigned++;
  }
  return NextResponse.json({ ok: true, unassigned, skipped });
}
