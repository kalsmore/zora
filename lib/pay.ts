// Two-week pay periods that start on Monday 2026-11-16 (Chicago). Overtime is anything over 40 hours in a Monday-to-Sunday week.
const ANCHOR = Date.UTC(2026, 10, 16), DAY = 864e5
const chicagoDay = (ms: number) => { const [y, m, d] = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }).split('-').map(Number); return Date.UTC(y, m - 1, d) }

export function periodStart(now = Date.now()): string {
  const days = Math.floor((chicagoDay(now) - ANCHOR) / DAY)
  return new Date(ANCHOR + Math.floor(days / 14) * 14 * DAY).toISOString().slice(0, 10)
}
export const periodEnd = (start: string) => new Date(Date.parse(start) + 13 * DAY).toISOString().slice(0, 10)

// Hours worked per entry (open entries count up to `now`), split into regular and overtime by week.
export function splitHours(entries: { clock_in: string; clock_out: string | null }[], now = Date.now(), cap = 40) {
  const weeks = new Map<number, number>()
  let total = 0
  for (const e of entries) {
    const h = Math.max(0, (Date.parse(e.clock_out ?? new Date(now).toISOString()) - Date.parse(e.clock_in)) / 36e5)
    const wk = Math.floor((chicagoDay(Date.parse(e.clock_in)) - ANCHOR) / DAY / 7)
    weeks.set(wk, (weeks.get(wk) ?? 0) + h); total += h
  }
  const overtime = [...weeks.values()].reduce((a, h) => a + Math.max(0, h - cap), 0)
  return { total, overtime, regular: total - overtime }
}
export const hm = (h: number) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m` }
