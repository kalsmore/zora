import type { SupabaseClient } from '@supabase/supabase-js'

// The four numbers at the top of the owner dashboard. Counts only, no names.
export async function tiles(sb: SupabaseClient<any, any, any>) {
  const now = Date.now(), iso = (ms: number) => new Date(ms).toISOString()
  const [unc, win, ended, notes, plans, inv] = await Promise.all([
    sb.from('shifts').select('id,staff_id,staff(active)').gte('starts_at', iso(now)).lt('starts_at', iso(now + 24 * 36e5)),
    sb.from('shifts').select('id').gte('starts_at', iso(now - 24 * 36e5)).lt('starts_at', iso(now - 20 * 6e4)),
    sb.from('time_entries').select('id,service_notes(id)').not('clock_out', 'is', null).gte('clock_out', iso(now - 7 * 864e5)),
    sb.from('service_notes').select('id', { count: 'exact', head: true }).is('rn_reviewed_at', null),
    sb.from('clients').select('id', { count: 'exact', head: true }).eq('active', true).not('care_plan', 'is', null).is('care_plan_approved_at', null),
    sb.from('invoices').select('amount_cents').eq('status', 'sent'),
  ])
  const ids = (win.data ?? []).map((s: { id: string }) => s.id)
  const done = ids.length ? await sb.from('time_entries').select('shift_id').in('shift_id', ids) : { data: [] as { shift_id: string }[] }
  // A failed read must never look like "zero": flag it so the dashboard says "Unable to verify".
  const done_err = !!(done as { error?: unknown }).error
  const had = new Set((done.data ?? []).map((t: { shift_id: string }) => t.shift_id))
  return {
    unverified: { uncovered: !!unc.error, missed: !!win.error || done_err, notes: !!ended.error, approval: !!notes.error || !!plans.error } as Record<string, boolean>,
    uncovered: (unc.data ?? []).filter((s: any) => !s.staff_id || (Array.isArray(s.staff) ? s.staff[0] : s.staff)?.active === false).length,
    missed: ids.filter((id: string) => !had.has(id)).length,
    notes: (ended.data ?? []).filter((t: { service_notes: unknown }) => !(Array.isArray(t.service_notes) ? t.service_notes[0] : t.service_notes)).length,
    approval: (notes.count ?? 0) + (plans.count ?? 0),
    outstandingCents: (inv.data ?? []).reduce((a: number, r: { amount_cents: number }) => a + r.amount_cents, 0),
  }
}
export const usd = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
