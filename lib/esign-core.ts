import { createHash, randomBytes } from 'node:crypto'
import { sniffBytes } from './upload'

// E-signature rules with no framework or database imports, so they are easy to test (lib/esign.test.ts).

export const FIELD_KINDS = ['signature', 'initials', 'date', 'name', 'text'] as const
export type FieldKind = (typeof FIELD_KINDS)[number]
export type Field = { signer: string; kind: FieldKind; page: number; x: number; y: number; w: number; h: number; required: boolean }
export const MAX_FIELDS = 300
export const MAX_SIG_BYTES = 300 * 1024
export const MAX_PDF_BYTES = 4 * 1024 * 1024 // server action body limit (next.config.ts)
export const CONSENT = 'I agree to sign this document electronically, and that my electronic signature is the legal equivalent of my handwritten signature.'

// A signing link: 256 random bits. Only the SHA-256 is stored, so a database leak does not leak working links.
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')
export function newToken() { const token = randomBytes(32).toString('base64url'); return { token, hash: hashToken(token) } }
export const looksLikeToken = (t: string) => /^[\w-]{40,64}$/.test(t)

export type LinkState = 'ok' | 'expired' | 'revoked' | 'signed' | 'voided'
export function linkState(env: { status: string; expires_at: string | null }, signer: { status: string; token_revoked_at: string | null }, now = Date.now()): LinkState {
  if (signer.status === 'signed') return 'signed'
  if (env.status !== 'sent') return 'voided'
  if (signer.token_revoked_at) return 'revoked'
  if (env.expires_at && Date.parse(env.expires_at) <= now) return 'expired'
  return 'ok'
}

// Field placement from the browser: fractions of the page as shown (top-left origin). Returns the clean list or a reason.
export function cleanFields(input: unknown, pages: number, signers: Set<string>): Field[] | string {
  if (!Array.isArray(input)) return 'The field list is not valid.'
  if (input.length > MAX_FIELDS) return `At most ${MAX_FIELDS} fields per document.`
  const out: Field[] = []
  for (const r of input as Record<string, unknown>[]) {
    const n = (k: string) => (typeof r?.[k] === 'number' && Number.isFinite(r[k]) ? (r[k] as number) : NaN)
    const f = { signer: String(r?.signer ?? ''), kind: r?.kind as FieldKind, page: n('page'), x: n('x'), y: n('y'), w: n('w'), h: n('h'), required: r?.required !== false }
    if (!FIELD_KINDS.includes(f.kind)) return 'Unknown field type.'
    if (!signers.has(f.signer)) return 'Every field must belong to one of the signers.'
    if (!Number.isInteger(f.page) || f.page < 1 || f.page > pages) return 'A field is on a page that does not exist.'
    if (!(f.x >= 0 && f.y >= 0 && f.w > 0.005 && f.h > 0.005 && f.x + f.w <= 1.0001 && f.y + f.h <= 1.0001)) return 'A field is outside the page.'
    out.push(f)
  }
  return out
}

// Where a field goes in PDF user space. The page is described as stored at upload: crop box origin (cx, cy), unrotated
// size (w, h) and /Rotate. The browser shows the page rotated, so a field's display rectangle is mapped back, and the
// image or text is drawn rotated by the same angle so it reads upright on screen. Origin = the field's lower-left as shown.
export type PageBox = { cx: number; cy: number; w: number; h: number; rot: number }
export function placement(p: PageBox, f: { x: number; y: number; w: number; h: number }) {
  const rot = ((p.rot % 360) + 360) % 360, side = rot === 90 || rot === 270
  const W = side ? p.h : p.w, H = side ? p.w : p.h
  const dw = f.w * W, dh = f.h * H, dx = f.x * W, dy = f.y * H + dh // display lower-left corner
  const r = (v: number) => Math.round(v * 1000) / 1000
  const [x, y] = rot === 90 ? [dy, dx] : rot === 180 ? [p.w - dx, dy] : rot === 270 ? [p.w - dy, p.h - dx] : [dx, p.h - dy]
  return { x: r(p.cx + x), y: r(p.cy + y), w: r(dw), h: r(dh), rotate: rot }
}

// The built-in PDF font prints Latin-1 only. Anything else becomes "?" instead of breaking the document.
export const ansi = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/\s+/g, ' ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').trim()

export const isPng = (b: Uint8Array) => b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)

// Dashboard status for a document. "Viewed" = a signer has opened it (or some have signed); "Signed" = everyone signed.
export type Display = 'draft' | 'sent' | 'viewed' | 'signed' | 'expired' | 'voided'
export const DISPLAY: Record<Display, [string, string]> = { draft: ['Draft', 'mute'], sent: ['Sent', 'warn'], viewed: ['Viewed', 'warn'], signed: ['Signed', 'ok'], expired: ['Expired', 'bad'], voided: ['Voided', 'mute'] }
export function displayStatus(env: { status: string; expires_at: string | null }, signers: { status: string }[], now = Date.now()): Display {
  if (env.status === 'draft') return 'draft'
  if (env.status === 'voided') return 'voided'
  if (env.status === 'completed' || env.status === 'finalizing') return 'signed'
  if (env.expires_at && Date.parse(env.expires_at) <= now) return 'expired'
  return signers.some((s) => s.status !== 'pending') ? 'viewed' : 'sent'
}

// A document to send for signature: a real PDF (extension and first bytes agree), not empty, within the size limit.
export function checkPdfUpload(name: string, size: number, head: Uint8Array): string | null {
  if (!size) return 'That file is empty.'
  if (!/\.pdf$/i.test(name) || sniffBytes(name, head) !== 'application/pdf') return 'Only PDF files can be sent for signature.'
  if (size > MAX_PDF_BYTES) return 'The PDF must be under 4 MB.'
  return null
}

// Automatic reminders: once 3 days after sending, once when 2 days are left; at most two, at least a day apart, never after expiry.
const DAY = 864e5
export function reminderDue(sentAt: number, expiresAt: number, count: number, lastAt: number | null, now: number): boolean {
  if (count >= 2 || now >= expiresAt) return false
  if (lastAt !== null && now - lastAt < DAY) return false
  const first = count === 0 && now - sentAt >= 3 * DAY
  const closing = expiresAt - now <= 2 * DAY && (lastAt === null || expiresAt - lastAt > 2 * DAY)
  return first || closing
}
