import { chicagoToISO } from './readiness'
const TZ = 'America/Chicago'
export const tm = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
export const dkey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })
export const dlabel = (key: string) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
export const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()

export type VState = 'done' | 'active' | 'missed' | 'upcoming'
export const VLABEL: Record<VState, string> = { done: 'Completed', active: 'In progress', missed: 'No clock-in', upcoming: 'Scheduled' }
export const VTONE: Record<VState, string> = { done: 'ok', active: 'ok', missed: 'bad', upcoming: 'mute' }
// A visit is "missed" when it started over 20 minutes ago and nobody clocked in.
export const visitState = (s: { starts_at: string }, e?: { clock_out: string | null } | null, now = Date.now()): VState =>
  e ? (e.clock_out ? 'done' : 'active') : Date.parse(s.starts_at) + 20 * 60e3 < now ? 'missed' : 'upcoming'

// Chicago calendar days for a Monday-first week, offset in weeks from this one.
export function weekDays(offset = 0): string[] {
  const t = new Date(new Date().toLocaleDateString('en-CA', { timeZone: TZ }) + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(t); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10) })
}
export const dayStartISO = (key: string) => chicagoToISO(key + 'T00:00')
export const shiftDay = (key: string, n: number) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
// From local midnight of the first day to local midnight after the last day, daylight saving included.
export const chicagoDays = (first: string, last: string) => [dayStartISO(first), dayStartISO(shiftDay(last, 1))]

export async function entriesFor(sb: any, ids: string[]) {
  if (!ids.length) return new Map<string, { clock_out: string | null }>()
  const { data } = await sb.from('time_entries').select('shift_id,clock_out').in('shift_id', ids)
  return new Map<string, { clock_out: string | null }>((data ?? []).map((e: any) => [e.shift_id, e]))
}
