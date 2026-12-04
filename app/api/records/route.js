import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getMaster, getAssignments } from '@/lib/sheets';
import { norm } from '@/lib/normalize';
import { PENDING_STATUS } from '@/lib/config';
import { listStaffUsernames } from '@/lib/users';

// Admin: every Master Sheet row (pending only by default, ?status=all for all).
// Staff: only rows assigned to them.
export async function GET(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const scope = new URL(req.url).searchParams.get('status') || 'pending';
  const [master, assigns, staff] = await Promise.all([getMaster(), getAssignments(), listStaffUsernames()]);
  const byId = new Map(assigns.map((a) => [String(a.ProcessID), a]));

  let rows = master.map((r) => ({ ...r, assignment: byId.get(String(r['Process ID'])) || null }));

  if (me.role !== 'admin') {
    rows = rows.filter((r) => r.assignment && r.assignment.AssignedTo === me.username);
  } else if (scope === 'pending') {
    const target = norm(PENDING_STATUS);
    rows = rows.filter((r) => norm(r['Status Name']).includes(target));
  }

  return NextResponse.json({ me, staff, records: rows });
}
