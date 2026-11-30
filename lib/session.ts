import { fl, unfl } from './flash'

// Session rules shared by the proxy, sign-in, sign-out and password reset. Pure functions, tested in session.test.ts.

export const IDLE_MS = 30 * 60 * 1000 // HIPAA automatic logoff
export const IDLE_COOKIE = 'sv_last', SLUG_COOKIE = 'sv_slug', RESET_COOKIE = 'sv_reset'

// Reachable without a session. Matched by whole path segment, so '/auth' never opens '/authorizations'.
const PUBLIC = ['/manifest.webmanifest', '/icon', '/apple-icon', '/login', '/auth', '/api/briefing', '/api/reminders', '/api/retell', '/no-access', '/welcome', '/start', '/api/stripe', '/api/org-review', '/api/agent', '/sign', '/brand', '/ui']
export const isPublic = (path: string) => PUBLIC.some((p) => path === p || path.startsWith(p + '/') || path.startsWith(p + '.'))

// The idle stamp belongs to one session. A stamp from an earlier session (signed out, then signed in again) is ignored,
// so a fresh sign-in is never mistaken for an idle one.
export const stamp = (sid: string, now: number) => `${sid}.${now}`
export function idleExpired(cookie: string | undefined, sid: string, now: number): boolean {
  const i = cookie?.lastIndexOf('.') ?? -1
  if (!cookie || i < 1 || cookie.slice(0, i) !== sid) return false
  return now - Number(cookie.slice(i + 1)) > IDLE_MS
}

// After a reset link is used, this signed pass allows setting a new password for that one user for 15 minutes.
export const RESET_MS = 15 * 60 * 1000
export const RESET_COOKIE_OPTS = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/auth', maxAge: RESET_MS / 1000 }
export const resetToken = (uid: string, now = Date.now()) => fl(`${uid}.${now + RESET_MS}`)
export function resetAllowed(v: string | undefined, uid: string, now = Date.now()): boolean {
  const s = unfl(v), i = s?.lastIndexOf('.') ?? -1
  return !!s && i > 0 && s.slice(0, i) === uid && Number(s.slice(i + 1)) > now
}

// Email lookups use ilike for case-insensitivity; escape its wildcards so "john_doe@" matches only itself.
export const escLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

// A form post started on another website. Origin "null" is allowed: privacy settings or older cached pages can produce it.
export function crossSite(h: Headers): boolean {
  if (h.get('sec-fetch-site') === 'cross-site') return true
  const o = h.get('origin'), host = h.get('x-forwarded-host') ?? h.get('host')
  if (!o || o === 'null' || !host) return false
  try { return new URL(o).host !== host } catch { return true }
}
