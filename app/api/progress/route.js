import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment, getMaster } from '@/lib/sheets';
import { isNotEligible } from '@/lib/eligibility';

// Staff: { processId, inProgress } for their own surveys. Admin: same for any assigned survey.
export async function POST(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const { processId, inProgress } = await req.json();
  const a = (await getAssignments()).find((x) => String(x.ProcessID) === String(processId));
  if (!a || (me.role !== 'admin' && a.AssignedTo !== me.username)) {
    return NextResponse.json({ error: 'This survey is not assigned to you' }, { status: 403 });
  }

  if (inProgress) {
    const m = (await getMaster()).find((x) => String(x['Process ID']) === String(processId));
    if (m && isNotEligible(m)) return NextResponse.json({ error: 'Not eligible yet. The status is still GIS.' }, { status: 400 });
  }
  const current = a.Status || 'Assigned';
  if (current !== 'Assigned' && current !== 'In progress') {
    return NextResponse.json({ error: `Survey is already ${current}` }, { status: 400 });
  }
  const next = inProgress ? 'In progress' : 'Assigned';
  await upsertAssignment(processId, { Status: next });
  return NextResponse.json({ ok: true, status: next });
}
