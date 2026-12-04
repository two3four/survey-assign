import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getMaster, getAssignments, getComments, getSubmissions } from '@/lib/sheets';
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
  const [master, assigns, staff, comments, subs] = await Promise.all([
    getMaster(), getAssignments(), listStaffUsernames(), getComments(), getSubmissions(),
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
    };
  });

  if (me.role === 'staff') {
    rows = rows.filter((r) => r.assignment && r.assignment.AssignedTo === me.username);
  } else if (me.role === 'reviewer') {
    // Reviewers see only surveys that have a staff member (assigned, in progress, submitted, reviewed).
    rows = rows.filter((r) => r.assignment && r.assignment.AssignedTo);
  } else if (scope === 'pending') {
    const target = norm(PENDING_STATUS);
    rows = rows.filter((r) => norm(r['Status Name']).includes(target));
  }

  return NextResponse.json({ me, staff, records: rows });
}
