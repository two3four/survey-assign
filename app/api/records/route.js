import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getMaster, getAssignments, getComments, getSubmissions, getDoneSet } from '@/lib/sheets';
import { norm } from '@/lib/normalize';
import { PENDING_STATUS } from '@/lib/config';
import { isNotEligible } from '@/lib/eligibility';
import { listStaffUsernames } from '@/lib/users';

// Admin: every Master Sheet row (pending only by default, ?status=all for all).
// Staff: only rows assigned to them. Each row carries its comments.
export async function GET(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const scope = new URL(req.url).searchParams.get('status') || 'pending';
  const [master, assigns, staff, comments, subs, doneSet] = await Promise.all([
    getMaster(), getAssignments(), listStaffUsernames(), getComments(), getSubmissions(), getDoneSet(),
  ]);
  const historyById = new Map();
  subs
    .sort((a, b) => Number(a.Round) - Number(b.Round))
    .forEach((s) => {
      const list = historyById.get(s.ProcessID) || [];
      list.push(s);
      historyById.set(s.ProcessID, list);
    });
  // Unassigned rows keep an empty AssignedTo, so they are treated as no assignment.
  const byId = new Map(assigns.filter((a) => a.AssignedTo).map((a) => [String(a.ProcessID), a]));
  const commentsById = new Map();
  comments
    .sort((a, b) => String(a.At).localeCompare(String(b.At)))
    .forEach((c) => {
      const list = commentsById.get(c.ProcessID) || [];
      list.push(c);
      commentsById.set(c.ProcessID, list);
    });

  let rows = master.map((r) => {
    const pid = String(r['Process ID']);
    return {
      ...r,
      assignment: byId.get(pid) || null,
      comments: commentsById.get(pid) || [],
      history: historyById.get(pid) || [],
      notEligible: isNotEligible(r),
      done: doneSet.get(pid) || null,
    };
  });

  if (me.role === 'staff') {
    // Surveys in the Done folder are hidden from staff.
    rows = rows.filter((r) => r.assignment && r.assignment.AssignedTo === me.username && !r.done);
  } else if (scope === 'pending') {
    // Admin and reviewer see the same rows as the admin Excel view.
    const target = norm(PENDING_STATUS);
    rows = rows.filter((r) => norm(r['Status Name']).includes(target));
  }

  return NextResponse.json({ me, staff, records: rows });
}
