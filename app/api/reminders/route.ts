import { cronOk } from '@/lib/cron'
import { adminFor } from '@/lib/db'
import { activeAgencies } from '@/lib/agent'
import { runReminders, checkBriefing } from '@/lib/alerts'
import { eachOrg } from '@/lib/each'

export const maxDuration = 60

// Visit-reminder texts for every active agency (also run by the 15-minute /api/agent job), plus ICC's briefing watchdog.
export async function GET(req: Request) {
  if (!(await cronOk(req))) return new Response('Unauthorized', { status: 401 })
  let sent = 0
  const run = await eachOrg(await activeAgencies(), async (org) => { const r = await runReminders(adminFor(org)); sent += r.sent; return 1 }, 15_000, { stopAt: Date.now() + 40_000 })
  await checkBriefing()
  return Response.json({ ok: true, sent, failed: run.failed.length, waiting: run.skipped?.length ?? 0 })
}
