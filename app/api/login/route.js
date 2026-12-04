import { NextResponse } from 'next/server';
import { staffUsers, checkPassword, makeSession } from '@/lib/auth';

export async function POST(req) {
  const { username, password } = await req.json();
  const user = staffUsers().find((u) => u.username === username);
  if (!user || !checkPassword(password || '', user.password)) {
    return NextResponse.json({ error: 'Invalid login' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true, role: user.role });
  res.cookies.set('sess', makeSession(user), {
    httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 12 * 3600,
  });
  return res;
}
