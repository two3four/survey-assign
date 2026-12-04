import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getMaster, getAssignments } from '@/lib/sheets';
import { listStaffUsernames } from '@/lib/users';
import { norm } from '@/lib/normalize';
import { PENDING_STATUS } from '@/lib/config';
import { dayKey } from '@/lib/dates';

// Admin only: progress numbers for the dashboard (company time).
export async function GET() {
  const me = currentUser();
  if (!me || (me.role !== 'admin' && me.role !== 'reviewer')) return NextResponse.json({ error: 'Admins and reviewers only' }, { status: 403 });

  const [master, assigns, staff] = await Promise.all([getMaster(), getAssignments(), listStaffUsernames()]);
  const now = new Date();
  const today = dayKey(now.toISOString());
  const statusOf = (a) => a.Status || 'Assigned';
  const isDay = (iso, key) => !!iso && dayKey(iso) === key;

  const totals = { Assigned: 0, 'In progress': 0, Submitted: 0, Approved: 0, Rejected: 0 };
  assigns.forEach((a) => { if (totals[statusOf(a)] !== undefined) totals[statusOf(a)]++; });

  const pending = master.filter((r) => norm(r['Status Name']).includes(norm(PENDING_STATUS))).length;
  const assignedIds = new Set(assigns.filter((a) => a.AssignedTo).map((a) => String(a.ProcessID)));
  const unassigned = master.filter((r) => !assignedIds.has(String(r['Process ID']))).length;

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const key = dayKey(new Date(now.getTime() - i * 86400000).toISOString());
    last7.push({
      date: key,
      assigned: assigns.filter((a) => isDay(a.AssignedAt, key)).length,
      submitted: assigns.filter((a) => isDay(a.SubmittedAt, key)).length,
    });
  }

  const perStaff = staff.map((u) => {
    const mine = assigns.filter((a) => a.AssignedTo === u);
    const count = (s) => mine.filter((a) => statusOf(a) === s).length;
    return {
      username: u,
      total: mine.length,
      Assigned: count('Assigned'),
      'In progress': count('In progress'),
      Submitted: count('Submitted'),
      Approved: count('Approved'),
      Rejected: count('Rejected'),
      assignedToday: mine.filter((a) => isDay(a.AssignedAt, today)).length,
      submittedToday: mine.filter((a) => isDay(a.SubmittedAt, today)).length,
    };
  });

  return NextResponse.json({
    today,
    pending,
    unassigned,
    masterTotal: master.length,
    totals,
    assignedToday: assigns.filter((a) => isDay(a.AssignedAt, today)).length,
    submittedToday: assigns.filter((a) => isDay(a.SubmittedAt, today)).length,
    reviewedToday: assigns.filter((a) => isDay(a.ReviewedAt, today)).length,
    perStaff,
    last7,
  });
}
