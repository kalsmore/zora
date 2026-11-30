import { createHmac, timingSafeEqual } from 'node:crypto'

// Retell signs what it sends us: HMAC-SHA256(raw body + timestamp) with the Retell API key (docs.retellai.com/features/secure-webhook).
export function valid(raw: string, header: string | null) {
  const m = header?.match(/^v=(\d+),d=(.*)$/), key = process.env.RETELL_API_KEY
  if (!m || !key || Math.abs(Date.now() - Number(m[1])) > 5 * 60 * 1000) return false
  const want = Buffer.from(createHmac('sha256', key).update(raw + m[1]).digest('hex')), got = Buffer.from(m[2])
  return want.length === got.length && timingSafeEqual(want, got)
}
