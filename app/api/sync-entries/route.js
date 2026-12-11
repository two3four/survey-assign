import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { planEntriesSync, applyEntriesSync } from '@/lib/sheets';
import { SYNC_SOURCES } from '@/lib/entries';

// Admin only. Compares the New Enteries tab with Master Sheet by Process ID.
// { apply: false } (default) only reports. { apply: true, confirm: "APPLY" } writes.
export async function POST(req) {
  const me = currentUser();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  const { apply, confirm, source } = await req.json();
  const tab = source || SYNC_SOURCES[0];
  if (!SYNC_SOURCES.includes(tab)) return NextResponse.json({ error: 'Unknown source tab' }, { status: 400 });
  if (apply && confirm !== 'APPLY') return NextResponse.json({ error: 'Type APPLY to confirm' }, { status: 400 });
  try {
    const plan = await planEntriesSync(tab);
    if (apply) await applyEntriesSync(plan, me.username);
    return NextResponse.json({
      applied: !!apply,
      source: tab,
      masterRows: plan.masterRows,
      unchanged: plan.unchanged,
      doneSkipped: plan.doneSkipped,
      doneToMark: plan.doneToMark,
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
