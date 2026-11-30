import { createHmac, timingSafeEqual } from 'node:crypto'

// Status messages ride in the URL. They are signed by the server, so a crafted link cannot show a staff member fake text.
// The server key signs them. Without it in production nothing is signed (an error), never a guessable default.
const key = () => { const k = process.env.SUPABASE_SERVICE_ROLE_KEY; if (k) return k; if (process.env.NODE_ENV === 'production') throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set'); return 'local-development-only' }
const sig = (b: string) => createHmac('sha256', key()).update(b).digest('base64url').slice(0, 22)
export const fl = (text: string) => { const b = Buffer.from(text).toString('base64url'); return `${b}.${sig(b)}` }
export function unfl(v?: string): string | undefined {
  const i = v?.lastIndexOf('.') ?? -1
  if (!v || i < 1) return undefined
  const b = v.slice(0, i), want = Buffer.from(sig(b)), got = Buffer.from(v.slice(i + 1))
  return want.length === got.length && timingSafeEqual(want, got) ? Buffer.from(b, 'base64url').toString() : undefined
}
