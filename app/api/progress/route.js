import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment } from '@/lib/sheets';

// Staff only: { processId, inProgress }. Marks a survey you plan to work on today or tomorrow.
export async function POST(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const { processId, inProgress } = await req.json();
  const a = (await getAssignments()).find((x) => String(x.ProcessID) === String(processId));
  if (!a || a.AssignedTo !== me.username) return NextResponse.json({ error: 'This survey is not assigned to you' }, { status: 403 });

  const current = a.Status || 'Assigned';
  if (current !== 'Assigned' && current !== 'In progress') {
    return NextResponse.json({ error: `Survey is already ${current}` }, { status: 400 });
  }
  const next = inProgress ? 'In progress' : 'Assigned';
  await upsertAssignment(processId, { Status: next });
  return NextResponse.json({ ok: true, status: next });
}
