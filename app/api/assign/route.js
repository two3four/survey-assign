import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment, getDoneSet } from '@/lib/sheets';
import { listStaffUsernames } from '@/lib/users';

// Admin only: { processIds: [...], assignedTo: "staffUsername" }
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { processIds, assignedTo } = await req.json();
  const staff = await listStaffUsernames();
  if (!staff.includes(assignedTo)) return NextResponse.json({ error: 'Unknown staff user' }, { status: 400 });
  if (!Array.isArray(processIds) || processIds.length === 0) {
    return NextResponse.json({ error: 'No records selected' }, { status: 400 });
  }

  const existing = await getAssignments();
  const done = await getDoneSet();
  let assigned = 0;
  let skipped = 0;
  for (const pid of processIds) {
    const prev = existing.find((a) => String(a.ProcessID) === String(pid));
    // Already assigned (any status) or approved: it must be unassigned first.
    if (prev?.AssignedTo) { skipped++; continue; }
    // Surveys in the Done folder cannot be assigned until they are moved back.
    if (done.has(String(pid))) { skipped++; continue; }
    await upsertAssignment(pid, {
      ProcessID: String(pid),
      AssignedTo: assignedTo,
      AssignedAt: new Date().toISOString(),
      Status: 'Assigned',
    });
    assigned++;
  }
  return NextResponse.json({ ok: true, assigned, skipped });
}
