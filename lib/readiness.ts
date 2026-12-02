export type Color = 'green' | 'yellow' | 'red'
export type Req = { completed_on: string | null; due_on: string | null }

const TZ = 'America/Chicago'
const rank: Record<Color, number> = { green: 0, yellow: 1, red: 2 }
export const dot: Record<Color, string> = { green: '🟢', yellow: '🟡', red: '🔴' }

export const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ })

export function status(r: Req, now = new Date()): { color: Color; label: string } {
  const today = day(now)
  const soon = day(new Date(now.getTime() + 30 * 864e5))
  if (!r.completed_on) return { color: 'red', label: 'Missing' }
  if (r.due_on && r.due_on < today) return { color: 'red', label: 'Overdue' }
  if (r.due_on && r.due_on <= soon) return { color: 'yellow', label: 'Due soon' }
  return { color: 'green', label: 'Complete' }
}

// Binder documents: your label decides, but a passed due date always turns it red.
export type Doc = { label: Color | null; due_on: string | null; evidence_path?: string | null }
export function docStatus(d: Doc, now = new Date()): { color: Color; label: string } {
  if (d.due_on && d.due_on < day(now)) return { color: 'red', label: 'Overdue' }
  if (d.label === 'green' && d.evidence_path === null) return { color: 'yellow', label: 'Needs file' } // Ready must have a document behind it
  if (d.label === 'green') return status({ completed_on: 'x', due_on: d.due_on }, now).color === 'yellow' ? { color: 'yellow', label: 'Due soon' } : { color: 'green', label: 'Ready' }
  if (d.label === 'yellow') return { color: 'yellow', label: 'Needs attention' }
  return { color: 'red', label: 'Missing' }
}

// Nothing set up yet counts as missing, not as ready.
export const worst = (cs: Color[]): Color =>
  cs.length ? cs.reduce((a, c) => (rank[c] > rank[a] ? c : a), 'green') : 'red'

export function nextDue(months: number | null, now = new Date()): string | null {
  if (!months) return null
  const d = new Date(now)
  d.setMonth(d.getMonth() + months)
  return day(d)
}

// Minnesota's offset from UTC (ms) at an instant, independent of the server's own time zone.
const FMT = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
const offsetAt = (ms: number) => {
  const p = Object.fromEntries(FMT.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

// 'YYYY-MM-DDTHH:mm' typed in Minnesota -> UTC ISO, DST-correct (two passes, so the hours right after a clock change are right too).
export function chicagoToISO(local: string): string {
  const wall = new Date(local + ':00Z').getTime()
  const guess = wall - offsetAt(wall)
  return new Date(wall - offsetAt(guess)).toISOString()
}

export const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' })

export const fmtShort = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' })

export const greeting = (now = new Date()) => {
  const h = Number(now.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }))
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// Signed for the current cycle: signed at all, and either not yet due again or signed on/after the due date
// (a one-off item signed late stays signed; a yearly item whose next due date has passed needs signing again).
export const signedOff = (r: { completed_on: string | null; due_on: string | null }, today: string) =>
  !!r.completed_on && (!r.due_on || r.due_on >= today || r.completed_on >= r.due_on)
