// Twilio texts to staff. Every body is PHI-free: no client names, no health details. Each kind has its own switch, off until 10DLC is registered.
import { admin, icc, one } from './db'
import { brand } from './brand'
import { text } from './sms'
import { createHash } from 'node:crypto'
import { day, chicagoToISO } from './readiness'
import { logErr } from './redact'

const on = (k: string) => process.env[k] === '1' && process.env.DEMO_MODE !== '1'
const e164 = (p?: string | null) => { const d = (p ?? '').replace(/\D/g, ''); return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === '1' ? `+${d}` : null }
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })
const agreed = (s?: { phone: string | null; sms_consent_at: string | null }) => (s?.sms_consent_at ? s.phone : null)
// A failed text must never break saving a note or the cron run.
const send = async (phone: string | null | undefined, body: string) => {
  const to = e164(phone)
  if (!to) return false
  try { await text(body, to); return true } catch (e) { logErr('sms failed', e); return false }
}

// `sb` is the filing agency (mine()): its own RNs, owner and admins are texted, never another agency's.
export async function alertHighTlog(sb: ReturnType<typeof admin>) {
  if (!on('SMS_ALERTS_ENABLED')) return
  const [{ data: staff }, b] = await Promise.all([sb.from('staff').select('phone').in('role', ['rn', 'owner', 'admin']).eq('active', true).not('sms_consent_at', 'is', null), brand(sb)])
  await Promise.all((staff ?? []).map((s) => send(s.phone, `${b.brand}: a High Zova-Log was filed. Open your dashboard to review it.`)))
}

// One agency (`sb` = its scoped client): texts only its own staff who opted in (sms_consent_at), at most once per visit.
export async function runReminders(sb: ReturnType<typeof admin>) {
  if (!on('SMS_REMINDERS_ENABLED')) return { sent: 0 }
  const now = Date.now(), iso = (t: number) => new Date(t).toISOString()
  let sent = 0
  const once = async (kind: string, ref: string, phone: string | null | undefined, body: string) => {
    const { data } = await sb.from('reminder_log').upsert({ kind, ref_id: ref }, { onConflict: 'kind,ref_id', ignoreDuplicates: true }).select()
    if (data?.length && (await send(phone, body))) sent++
  }
  const [{ data: shifts }, { data: open }] = await Promise.all([
    sb.from('shifts').select('id,starts_at,staff(phone,sms_consent_at)').gte('starts_at', iso(now)).lte('starts_at', iso(now + 20 * 60e3)),
    sb.from('time_entries').select('id,staff(phone,sms_consent_at),shifts!inner(ends_at)').is('clock_out', null).lt('shifts.ends_at', iso(now - 30 * 60e3)),
  ])
  for (const s of shifts ?? []) await once('shift_start', s.id, agreed(one(s.staff)), `Reminder: your visit starts at ${clock(s.starts_at)}. You can clock in now.`)
  for (const t of open ?? []) await once('missed_clock_out', t.id, agreed(one(t.staff)), 'You are still clocked in. If your visit is over, please clock out and write your note.')
  return { sent }
}

// Watchdog (ICC only: it texts the owner phone in OWNER_PHONE): if no briefing exists by 7 a.m. Chicago, text the owner once. A silent cron failure is the one thing you'd never notice.
export async function checkBriefing() {
  if (process.env.DEMO_MODE === '1') return
  const hour = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false }))
  if (hour < 7 || hour >= 12) return
  const sb = icc(), today = day(new Date())
  const { data } = await sb.from('briefings').select('id').gte('created_at', chicagoToISO(`${today}T00:00`)).limit(1)
  if (data?.length) return
  console.error('briefing missing for', today)
  if (!on('SMS_ALERTS_ENABLED')) return
  const h = createHash('md5').update('briefing_missing' + today).digest('hex')
  const ref = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
  const { data: fresh } = await sb.from('reminder_log').upsert({ kind: 'briefing_missing', ref_id: ref }, { onConflict: 'kind,ref_id', ignoreDuplicates: true }).select()
  if (fresh?.length) await send(process.env.OWNER_PHONE, `${(await brand(sb)).brand}: today's briefing did not run. Open your dashboard and press Refresh.`)
}
