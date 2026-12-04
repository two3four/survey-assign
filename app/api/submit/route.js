import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { currentUser } from '@/lib/auth';
import { getAssignments, upsertAssignment } from '@/lib/sheets';
import { parseKml, parsePasted } from '@/lib/geo';

const MAX_FILE_BYTES = 4 * 1024 * 1024;

// Staff submits for one assigned record.
// Rule: (at least 2 screenshots OR 1 KML) AND geometry (KML coordinates or >= 3 pasted lat,lng points).
export async function POST(req) {
  const me = currentUser();
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const fd = await req.formData();
  const pid = String(fd.get('processId') || '');
  const geometryText = String(fd.get('geometry') || '');
  const files = fd.getAll('files').filter((f) => typeof f === 'object' && f.size > 0);

  const assigns = await getAssignments();
  const a = assigns.find((x) => String(x.ProcessID) === pid);
  if (!a || a.AssignedTo !== me.username) {
    return NextResponse.json({ error: 'This record is not assigned to you' }, { status: 403 });
  }
  if (a.Status === 'Approved') {
    return NextResponse.json({ error: 'Already approved' }, { status: 409 });
  }

  const kmls = files.filter((f) => /\.kml$/i.test(f.name));
  const images = files.filter((f) => f.type.startsWith('image/'));

  if (kmls.length > 1) return NextResponse.json({ error: 'Attach only one KML file' }, { status: 400 });
  if (files.some((f) => !kmls.includes(f) && !images.includes(f))) {
    return NextResponse.json({ error: 'Only images and one KML file are allowed' }, { status: 400 });
  }
  if (files.some((f) => f.size > MAX_FILE_BYTES)) {
    return NextResponse.json({ error: 'Each file must be under 4 MB' }, { status: 400 });
  }
  if (images.length < 2 && kmls.length === 0) {
    return NextResponse.json({ error: 'Attach at least 2 screenshots or 1 KML file' }, { status: 400 });
  }

  const points = kmls.length ? parseKml(await kmls[0].text()) : parsePasted(geometryText);
  if (points.length < 3) {
    return NextResponse.json(
      { error: 'Geometry needs at least 3 valid lat,lng points, or a KML with coordinates' },
      { status: 400 },
    );
  }

  const urls = [];
  for (const f of [...kmls, ...images]) {
    const safe = f.name.replace(/[^\w.-]+/g, '_');
    const blob = await put(`survey/${pid}/${safe}`, f, { access: 'public', addRandomSuffix: true });
    urls.push(blob.url);
  }

  await upsertAssignment(pid, {
    Status: 'Submitted',
    Geometry: points.map((p) => p.join(',')).join(';'),
    Attachments: urls.join('\n'),
    SubmittedAt: new Date().toISOString(),
    ReviewNote: '',
  });

  return NextResponse.json({ ok: true, points: points.length, files: urls.length });
}
