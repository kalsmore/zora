import { cronOk } from '@/lib/cron'
import { adminFor } from '@/lib/db'
import { runFullAudit, alertIfNeeded, activeAgencies } from '@/lib/agent'
import { runBriefing } from '@/lib/briefing'
import { runReminders, checkBriefing } from '@/lib/alerts'
import { remindDue } from '@/lib/esign'
import { eachOrg } from '@/lib/each'
import { logErr } from '@/lib/redact'
import { supervise } from '@/lib/supervisor'

export const maxDuration = 60

// The one 15-minute job (database schedule or an external pinger with Authorization: Bearer $CRON_SECRET).
// It serves every agency with an active plan, each on its own data, least recently served first. No new agency starts
// after 30 seconds and each has 20, so the run stays inside the 60-second limit; the rest go first next time.
export async function GET(req: Request) {
  if (!(await cronOk(req))) return new Response('Unauthorized', { status: 401 })
  const stopAt = Date.now() + 30_000
  const step = async <T,>(name: string, fn: () => Promise<T>): Promise<T | 'failed'> => { try { return await fn() } catch (e) { logErr(`agent job: ${name}`, e); return 'failed' } }
  const esign = await step('esign reminders', () => remindDue()) // every agency's signers
  await step('briefing watchdog', () => checkBriefing()) // ICC's owner phone
  const ids = await step('agencies', () => activeAgencies())
  const run = ids === 'failed' ? null : await eachOrg(ids, async (org) => {
    const a = adminFor(org)
    await runFullAudit(a, { org }) // checks, suggestions, the agency's own automatic actions
    await step(`supervisor ${org}`, () => supervise(a, org)) // activity notes, incidents, tiered actions (only if the agency switched it on)
    await step(`briefing ${org}`, () => runBriefing({ a, org, send: false })) // keep the dashboard briefing current
    await step(`alert ${org}`, () => alertIfNeeded(a, org)) // to this agency's owner, at most twice a day
    await step(`visit texts ${org}`, () => runReminders(a)) // its own opted-in staff
    await a.from('settings').upsert({ key: 'agent_last_run', value: new Date().toISOString() }) // best effort
    return 1
  }, 20_000, { stopAt })
  return Response.json({ ok: true, esign, agencies: run && { done: run.made, failed: run.failed.length, waiting: run.skipped?.length ?? 0 } })
}
