import { NextResponse } from 'next/server';
import { makeSession } from '@/lib/auth';
import { authenticate } from '@/lib/users';

export async function POST(req) {
  const { username, password } = await req.json();
  const user = await authenticate(String(username || ''), String(password || ''));
  if (!user) return NextResponse.json({ error: 'Invalid login' }, { status: 401 });
  const res = NextResponse.json({ ok: true, role: user.role });
  res.cookies.set('sess', makeSession(user), {
    httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 12 * 3600,
  });
  return res;
}
