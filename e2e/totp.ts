import { createHmac } from 'node:crypto'

// RFC 6238 authenticator codes (SHA-1, 6 digits, 30 s), so tests pass the real two-step sign-in instead of skipping it.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
function base32(s: string): Buffer {
  let bits = '', out: number[] = []
  for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0') }
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
export function totp(secret: string, now = Date.now()): string {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(now / 30000)))
  const h = createHmac('sha1', base32(secret)).update(ctr).digest(), o = h[h.length - 1] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0')
}
