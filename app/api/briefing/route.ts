import { cronOk } from '@/lib/cron'
import { runBriefing } from '@/lib/briefing'
import { runFullAudit } from '@/lib/agent'
import { icc, ICC_ORG } from '@/lib/db'
import { logErr } from '@/lib/redact'

export const maxDuration = 60

// Vercel Cron calls this with Authorization: Bearer $CRON_SECRET.
export async function GET(req: Request) {
  if (!(await cronOk(req))) return new Response('Unauthorized', { status: 401 })
  const msg = await runFullAudit(icc(), { org: ICC_ORG, pdf: true }).catch((e) => { logErr('cron full audit', e); return 'audit failed' }) // everything, then one briefing email
  await runBriefing({ a: icc(), org: ICC_ORG }) // ICC's phone and mailbox delivery; other agencies get theirs from the 15-minute job
  return Response.json({ ok: true, msg })
}
