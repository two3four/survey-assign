import { NextResponse } from 'next/server';
import { currentUser, staffUsers } from '@/lib/auth';
import { getAssignments, upsertAssignment } from '@/lib/sheets';

// Admin only: { processIds: [...], assignedTo: "staffUsername" }
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  const { processIds, assignedTo } = await req.json();
  const staff = staffUsers().find((u) => u.username === assignedTo && u.role === 'staff');
  if (!staff) return NextResponse.json({ error: 'Unknown staff user' }, { status: 400 });
  if (!Array.isArray(processIds) || processIds.length === 0) {
    return NextResponse.json({ error: 'No records selected' }, { status: 400 });
  }

  const existing = await getAssignments();
  let assigned = 0;
  let skipped = 0;
  for (const pid of processIds) {
    const prev = existing.find((a) => String(a.ProcessID) === String(pid));
    if (prev?.Status === 'Approved') { skipped++; continue; }
    await upsertAssignment(pid, {
      ProcessID: String(pid),
      AssignedTo: staff.username,
      AssignedAt: new Date().toISOString(),
      Status: 'Assigned',
    });
    assigned++;
  }
  return NextResponse.json({ ok: true, assigned, skipped });
}
