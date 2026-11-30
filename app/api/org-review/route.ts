import { cronOk } from '@/lib/cron'
import { admin } from '@/lib/db'
import { reviewOrg } from '@/lib/orgreview'
import { eachOrg } from '@/lib/each'

export const maxDuration = 300

// Monthly Vercel Cron: Authorization: Bearer $CRON_SECRET.
export async function GET(req: Request) {
  if (!(await cronOk(req))) return new Response('Unauthorized', { status: 401 })
  const { data: orgs } = await admin().from('orgs').select('id').eq('status', 'active')
  const { made, failed } = await eachOrg((orgs ?? []).map((o) => o.id), reviewOrg)
  return Response.json({ ok: failed.length === 0, proposals: made, failed: failed.length })
}
