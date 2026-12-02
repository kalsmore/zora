import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x'

test('public paths match whole segments only: /auth does not open /authorizations', async () => {
  const { isPublic } = await import('./session')
  for (const p of ['/start', '/login', '/auth/confirm', '/auth/reset', '/icon.png', '/apple-icon.png', '/manifest.webmanifest', '/api/agent', '/api/stripe/webhook', '/no-access'])
    assert.equal(isPublic(p), true, p)
  for (const p of ['/', '/authorizations', '/started', '/settings', '/api/agents', '/workspace', '/platform', '/icc/authorizations'])
    assert.equal(isPublic(p), false, p)
})

test('the proxy sends a visitor without a session to sign-in, including on /authorizations', async () => {
  const { proxy } = await import('../proxy')
  for (const p of ['/', '/authorizations', '/settings', '/platform', '/workspace', '/icc/clock']) {
    const r = await proxy(new NextRequest(`http://x${p}`))
    assert.equal(r.status, 307, p)
    assert.match(r.headers.get('location') ?? '', /\/start\?mode=signin$/, p)
  }
  assert.equal((await proxy(new NextRequest('http://x/auth/reset'))).status, 200) // the reset page checks its own session
})

test('idle timeout: 30 minutes in the same session; a new sign-in (new session) is never treated as idle', async () => {
  const { idleExpired, stamp, IDLE_MS } = await import('./session')
  const now = Date.now(), s1 = '11111111-1111-1111-1111-111111111111', s2 = '22222222-2222-2222-2222-222222222222'
  assert.equal(idleExpired(stamp(s1, now - IDLE_MS - 1000), s1, now), true)
  assert.equal(idleExpired(stamp(s1, now - IDLE_MS + 60_000), s1, now), false)
  assert.equal(idleExpired(stamp(s1, now - 5 * IDLE_MS), s2, now), false) // signed out yesterday, signed in again now
  assert.equal(idleExpired(undefined, s1, now), false)
  assert.equal(idleExpired(String(now - 5 * IDLE_MS), s1, now), false) // cookie from before this change
})

test('a password-reset pass is bound to one user and expires', async () => {
  const { resetToken, resetAllowed, RESET_MS } = await import('./session')
  const now = Date.now(), t = resetToken('user-a', now)
  assert.equal(resetAllowed(t, 'user-a', now + 60_000), true)
  assert.equal(resetAllowed(t, 'user-b', now + 60_000), false)
  assert.equal(resetAllowed(t, 'user-a', now + RESET_MS + 1), false)
  assert.equal(resetAllowed(t.slice(0, -2) + 'xx', 'user-a', now), false)
  assert.equal(resetAllowed(undefined, 'user-a', now), false)
})

test('sign-out refuses requests started by another website', async () => {
  const { crossSite } = await import('./session')
  const h = (o: Record<string, string>) => new Headers({ host: 'app.example', ...o })
  assert.equal(crossSite(h({ 'sec-fetch-site': 'cross-site' })), true)
  assert.equal(crossSite(h({ origin: 'https://evil.example' })), true)
  assert.equal(crossSite(h({ origin: 'https://app.example', 'sec-fetch-site': 'same-origin' })), false)
  assert.equal(crossSite(h({ origin: 'null' })), false) // privacy settings can null the origin on our own forms
  assert.equal(crossSite(h({})), false)
})

// Every page and route handler re-checks the session itself (the proxy is routing only).
const PUBLIC_FILES = new Set(['app/start/page.tsx', 'app/login/page.tsx', 'app/welcome/page.tsx', 'app/demo/page.tsx', 'app/manifest.ts'])
// esignManager = me() + manager role; signerByToken/copyByToken = the signer's link token (no login), checked per request.
const GUARD = /\b(me|tenant|platformAdmin|mgr|adminOnly|owner|guard|iccGuard|cronOk|valid|verify|esignManager|signerByToken|copyByToken)\(|auth\.(getUser|verifyOtp|exchangeCodeForSession|signOut)\(/
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /^(page\.tsx|route\.ts)$/.test(f) ? [p.replace(/\\/g, '/')] : [] })
}
test('every private page and route handler checks the session itself', () => {
  const bad = files('app').filter((f) => !PUBLIC_FILES.has(f) && !GUARD.test(readFileSync(f, 'utf8')))
  assert.deepEqual(bad, [])
})

test('there is a working password reset: link on sign-in, request form, and a page to set the new password', () => {
  const start = readFileSync('app/start/page.tsx', 'utf8')
  assert.match(start, /mode=forgot/)
  assert.match(start, /generateLink\(\{ type: 'recovery'/)
  assert.match(start, /allow\('reset'/)
  const reset = readFileSync('app/auth/reset/page.tsx', 'utf8')
  assert.match(reset, /verifyOtp\(\{ token_hash, type: 'recovery' \}\)/)
  assert.match(reset, /resetAllowed\(/)
  assert.match(reset, /updateUser\(\{ password/)
  assert.match(reset, /signOut\(\{ scope: 'global' \}\)/) // a new password ends every other session
})

test('signed status messages need a real server key in production', async () => {
  const { readFileSync } = await import('node:fs')
  assert.doesNotMatch(readFileSync('lib/flash.ts', 'utf8'), /\?\? 'x'/)
})

test('brand images (app icon, logo) load for signed-out visitors; nothing else under them', async () => {
  const { isPublic } = await import('./session')
  assert.equal(isPublic('/brand/zovavera-app-icon-512.png'), true)
  assert.equal(isPublic('/branding'), false)
})

// P1. The second step (authenticator code) is checked only in me()/tenant()/platformAdmin(): no RLS policy reads the aal claim.
// A bare auth.getUser() proves the password step only, so outside the sign-in pages themselves it is not enough.
const SIGN_IN_FLOW = new Set(['app/auth/callback/route.ts', 'app/auth/confirm/page.tsx', 'app/auth/logout/route.ts', 'app/no-access/page.tsx', 'app/start/page.tsx'])
const FULL_GUARD = /\b(me|tenant|platformAdmin|mgr|adminOnly|owner|guard|iccGuard|cronOk|valid|verify|esignManager|signerByToken|copyByToken)\(/
test('P1: every private page and route passes the two-step check, not just a password session', () => {
  const bad = files('app').filter((f) => !PUBLIC_FILES.has(f) && !SIGN_IN_FLOW.has(f) && !FULL_GUARD.test(readFileSync(f, 'utf8')))
  assert.deepEqual(bad, [])
})
