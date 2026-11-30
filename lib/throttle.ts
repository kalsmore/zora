import { headers } from 'next/headers'
import { createHash } from 'node:crypto'
import { admin } from '@/lib/db'

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24)
const ipOf = (h: Headers) => h.get('x-vercel-forwarded-for') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
const hit = async (k: string, lim: number) => {
  const { data, error } = await admin().rpc('rate_hit', { k, lim, win: '10 minutes' })
  if (error) { console.error('rate_hit', error.code); return true } // a broken counter must not lock everyone out
  return data !== false
}

// true = go ahead. Counts per client address (any /start action) and per email+action, so neither one bot nor
// one inbox can be hammered. If the counter itself fails we let people in rather than lock everyone out.
export async function allow(action: string, email: string, perEmail = 5): Promise<boolean> {
  const ip = ipOf(await headers())
  for (const [k, lim] of [[`ip:${hash(ip)}`, 30], [`${action}:${hash(email)}`, perEmail]] as const) if (!(await hit(k, lim))) return false
  return true
}

// Public e-signature routes (signing page, document, signed copy): per client address, on a separate budget from sign-in,
// so heavy signing never blocks staff from signing in and link guessing from one address is slowed down.
export async function signLimit(perTenMinutes = 120): Promise<boolean> {
  return hit(`sign:ip:${hash(ipOf(await headers()))}`, perTenMinutes)
}
