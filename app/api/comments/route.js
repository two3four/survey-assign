import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { getAssignments, addComment } from '@/lib/sheets';

// Staff can comment on their assigned surveys; admin on any survey.
export async function POST(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const { processId, text } = await req.json();
  const pid = String(processId || '');
  const body = String(text || '').trim();
  if (!pid) return NextResponse.json({ error: 'Missing Process ID' }, { status: 400 });
  if (!body || body.length > 500) {
    return NextResponse.json({ error: 'Comment must be 1 to 500 characters' }, { status: 400 });
  }

  if (me.role !== 'admin' && me.role !== 'reviewer') {
    const a = (await getAssignments()).find((x) => String(x.ProcessID) === pid);
    if (!a || a.AssignedTo !== me.username) {
      return NextResponse.json({ error: 'This record is not assigned to you' }, { status: 403 });
    }
  }

  await addComment({ processId: pid, username: me.username, text: body });
  return NextResponse.json({ ok: true });
}
