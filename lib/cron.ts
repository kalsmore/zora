import { timingSafeEqual } from 'node:crypto'
import { admin } from './db'

// Scheduled routes: Authorization must be exactly "Bearer <secret>", compared in constant time.
// The secret is CRON_SECRET (Vercel) or the one Supabase's own schedule keeps in silver.sched_secret.
export async function cronOk(req: Request) {
  const got = Buffer.from(req.headers.get('authorization') ?? '')
  if (!got.length) return false
  const secrets = [process.env.CRON_SECRET]
  if (!secrets[0]) secrets.pop()
  const { data } = await admin().from('sched_secret').select('secret').limit(1)
  if (data?.[0]?.secret) secrets.push(data[0].secret)
  return secrets.some((s) => { const want = Buffer.from(`Bearer ${s}`); return want.length === got.length && timingSafeEqual(want, got) })
}
