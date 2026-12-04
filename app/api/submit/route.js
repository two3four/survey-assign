import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment, getSubmissions, addSubmission, getMaster } from '@/lib/sheets';
import { isNotEligible } from '@/lib/eligibility';

const REQUIRED_SHOTS = 3;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

// Staff submits exactly 3 screenshots for one assigned record.
// A submitted survey can be resubmitted once; a rejected one can be resubmitted.
export async function POST(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const fd = await req.formData();
  const pid = String(fd.get('processId') || '');
  const files = fd.getAll('files').filter((f) => typeof f === 'object' && f.size > 0);

  const assigns = await getAssignments();
  const a = assigns.find((x) => String(x.ProcessID) === pid);
  if (!a || a.AssignedTo !== me.username) {
    return NextResponse.json({ error: 'This record is not assigned to you' }, { status: 403 });
  }
  const m = (await getMaster()).find((x) => String(x['Process ID']) === pid);
  if (m && isNotEligible(m)) {
    return NextResponse.json({ error: 'Not eligible yet. This survey opens when its status changes.' }, { status: 409 });
  }
  if (a.Status === 'Approved') {
    return NextResponse.json({ error: 'Already approved' }, { status: 409 });
  }
  if (a.Status === 'Submitted' && Number(a.Resubmits || 0) >= 1) {
    return NextResponse.json({ error: 'You already used your one resubmission. Waiting for admin review.' }, { status: 409 });
  }

  if (files.some((f) => !f.type.startsWith('image/'))) {
    return NextResponse.json({ error: 'Only image files are allowed' }, { status: 400 });
  }
  if (files.length !== REQUIRED_SHOTS) {
    return NextResponse.json({ error: `Attach exactly ${REQUIRED_SHOTS} screenshots` }, { status: 400 });
  }
  if (files.some((f) => f.size > MAX_FILE_BYTES)) {
    return NextResponse.json({ error: 'Each file must be under 4 MB' }, { status: 400 });
  }

  const urls = [];
  for (const f of files) {
    const safe = f.name.replace(/[^\w.-]+/g, '_');
    const blob = await put(`survey/${pid}/${safe}`, f, { access: 'public', addRandomSuffix: true });
    urls.push(blob.url);
  }

  const note = String(fd.get('note') || '').trim().slice(0, 500);
  const resubmits = a.Status === 'Submitted' ? Number(a.Resubmits || 0) + 1 : Number(a.Resubmits || 0);
  const submittedAt = new Date().toISOString();
  const round = (await getSubmissions()).filter((s) => String(s.ProcessID) === pid).length + 1;
  await addSubmission({
    ProcessID: pid, Round: String(round), Username: me.username, SubmittedAt: submittedAt,
    Attachments: urls.join('\n'), Note: note, Decision: '', ReviewNote: '', ReviewedAt: '',
  });
  await upsertAssignment(pid, {
    Status: 'Submitted',
    Geometry: '',
    Attachments: urls.join('\n'),
    SubmittedAt: submittedAt,
    ReviewNote: '',
    Resubmits: String(resubmits),
    SubmitNote: note,
  });

  return NextResponse.json({ ok: true, files: urls.length });
}
