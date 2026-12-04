import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';

export default function Home() {
  const me = currentUser();
  if (!me) redirect('/login');
  redirect(me.role === 'staff' ? '/tasks' : '/admin');
}
