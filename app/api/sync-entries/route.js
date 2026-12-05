import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { planEntriesSync, applyEntriesSync } from '@/lib/sheets';

// Admin only. Compares the New Enteries tab with Master Sheet by Process ID.
// { apply: false } (default) only reports. { apply: true, confirm: "APPLY" } writes.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  const { apply, confirm } = await req.json();
  if (apply && confirm !== 'APPLY') return NextResponse.json({ error: 'Type APPLY to confirm' }, { status: 400 });
  try {
    const plan = await planEntriesSync();
    if (apply) await applyEntriesSync(plan, me.username);
    return NextResponse.json({
      applied: !!apply,
      masterRows: plan.masterRows,
      unchanged: plan.unchanged,
      newTabRows: plan.newTabRows,
      statusChanges: plan.statusChanges,
      newRows: plan.newRows.map((r) => r.values),
      warnings: plan.warnings,
      dupMaster: plan.dupMaster,
      dupNew: plan.dupNew,
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
