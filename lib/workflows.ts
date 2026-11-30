import type { admin } from './db'
import { snapshot } from './db'
import { tiles, usd } from './stats'

// `a` is the caller's own agency (mine() / adminFor()). Every workflow reads and writes that agency only; there is
// deliberately no default, so a call can never fall back to ICC's data.
type Scoped = ReturnType<typeof admin>
const log = (a: Scoped, kind: string, summary: string, needs_you = false) => a.from('ai_actions').insert({ kind, summary, needs_you })

// Each workflow does real work from the live data and records exactly what it found. Counts only: no names.
export async function complianceScan(sb: Parameters<typeof snapshot>[0], a: Scoped) {
  const s = await snapshot(sb)
  const red = s.items.filter((i) => i.color === 'red').length
  const open = s.binders.filter((b) => b.color !== 'green').length
  await log(a, 'Compliance scan', `${s.items.length} open items (${red} urgent) across ${open} of ${s.binders.length} binders. Readiness ${s.pct}%.`, red > 0)
}

export async function clinicalReview(sb: Parameters<typeof snapshot>[0], a: Scoped) {
  const s = await snapshot(sb), t = await tiles(sb)
  const rn = s.items.filter((i) => i.href === '/oversight').length
  await log(a, 'Clinical review', `${rn} clinical items for the RN (${t.approval} waiting for sign-off or approval, ${t.notes} visits without a note).`, rn + t.notes > 0)
}

// Drafts one invoice per client for the last 14 days of completed visits. It never sends or marks anything paid.
export async function draftInvoices(a: Scoped) {
  const rate = Number(process.env.BILL_RATE_CENTS) || 3200
  const end = new Date(), start = new Date(Date.now() - 14 * 864e5)
  const { data } = await a.from('time_entries').select('client_id,clock_in,clock_out').not('clock_out', 'is', null).gte('clock_in', start.toISOString()).lte('clock_out', end.toISOString())
  const by = new Map<string, number>()
  for (const r of data ?? []) by.set(r.client_id, (by.get(r.client_id) ?? 0) + (Date.parse(r.clock_out) - Date.parse(r.clock_in)) / 36e5)
  const d = (x: Date) => x.toISOString().slice(0, 10)
  const rows = [...by].filter(([, h]) => h > 0).map(([client_id, h]) => ({ client_id, period_start: d(start), period_end: d(end), hours: Math.round(h * 100) / 100, amount_cents: Math.round(h * rate), status: 'draft' }))
  const { data: made } = rows.length ? await a.from('invoices').upsert(rows, { onConflict: 'client_id,period_start,period_end', ignoreDuplicates: true }).select('amount_cents') : { data: [] }
  const total = (made ?? []).reduce((x: number, r: { amount_cents: number }) => x + r.amount_cents, 0)
  await log(a, 'Draft invoices', made?.length ? `${made.length} draft invoices (${usd(total)}) from the last 14 days. Review before sending.` : 'No new visits to bill in the last 14 days.', !!made?.length)
}
