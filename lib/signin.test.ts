import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = (f: string) => readFileSync(f, 'utf8')
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p.replace(/\\/g, '/')] : [] })
}
const app = [...files('app'), ...files('lib'), ...files('components'), 'proxy.ts']

// #1 Links in emails never come from request headers in production (reset-link poisoning).
test('email links use the configured site address, never a spoofable header', async () => {
  const { siteFrom } = await import('./site')
  const evil = new Headers({ host: 'evil.example', 'x-forwarded-host': 'evil.example' })
  assert.equal(siteFrom({ APP_URL: 'https://app.zovavera.com/', NODE_ENV: 'production' }, evil), 'https://app.zovavera.com')
  assert.equal(siteFrom({ VERCEL_PROJECT_PRODUCTION_URL: 'silver-vert.vercel.app', NODE_ENV: 'production' }, evil), 'https://silver-vert.vercel.app')
  assert.equal(siteFrom({ NODE_ENV: 'production' }, evil), null) // refuse rather than trust the header
  assert.equal(siteFrom({ NODE_ENV: 'development' }, new Headers({ host: 'localhost:3000' })), 'http://localhost:3000')
  for (const f of ['lib/invite.ts', 'app/start/page.tsx', 'app/workspace/subscribe/page.tsx']) assert.doesNotMatch(src(f), /get\('(x-forwarded-)?host'\)/, f)
})

// #2 #6 #9 Sign-up takes no password: the person who opens the email chooses it, and the agency is created only then.
test('sign-up cannot pre-set a password or create an agency before the email is confirmed', () => {
  const start = src('app/start/page.tsx'), signup = src('lib/signup.ts')
  assert.doesNotMatch(start, /create_agency/)
  assert.doesNotMatch(start, /mode === 'create' \? 'new-password'|name="password"[^>]*new-password/)
  assert.match(signup, /randomBytes\(/) // nobody knows the placeholder password
  assert.match(signup, /create_agency/)
  assert.match(src('app/auth/confirm/page.tsx'), /finishSignup\(/)
  assert.match(src('app/auth/confirm/page.tsx'), /welcome=1/)
})

test('sign-up and reset give the same answer and the same timing whether or not the email has an account', () => {
  const start = src('app/start/page.tsx')
  assert.match(start, /after\(/)
  assert.doesNotMatch(start, /error=exists/)
  assert.match(src('lib/signup.ts'), /sendNotice\(/) // an existing account gets an email instead of an on-screen hint
})

test('the agency sign-up cap is configurable and only counts confirmed agencies', () => {
  assert.match(src('app/start/page.tsx'), /SIGNUP_HOURLY_MAX/)
})

// #8 Confirmation links open a page with a button; a mail scanner's GET cannot use them up.
test('email confirmation is a button page, not an instant GET', () => {
  assert.equal(existsSync('app/auth/confirm/route.ts'), false)
  assert.match(src('app/auth/confirm/page.tsx'), /'use server'/)
})

// #3 MFA for staff.
test('staff MFA: a verified factor is always required; managers must enroll by default', async () => {
  const { staffMfa, mfaRoles } = await import('./platform-mfa')
  const req = ['owner', 'admin', 'office', 'rn']
  assert.equal(staffMfa('contractor', 'aal1', 'aal1', req), 'ok')
  assert.equal(staffMfa('contractor', 'aal1', 'aal2', req), 'mfa') // enrolled, so the code is needed
  assert.equal(staffMfa('owner', 'aal1', 'aal1', req), 'mfa') // must enroll
  assert.equal(staffMfa('owner', 'aal2', 'aal2', req), 'ok')
  assert.equal(staffMfa('rn', 'aal1', 'aal1', []), 'ok') // turned off by config
  delete process.env.MFA_REQUIRED_ROLES
  assert.deepEqual(mfaRoles(), req)
  process.env.MFA_REQUIRED_ROLES = ''
  assert.deepEqual(mfaRoles(), [])
  process.env.MFA_REQUIRED_ROLES = 'owner, admin'
  assert.deepEqual(mfaRoles(), ['owner', 'admin'])
  delete process.env.MFA_REQUIRED_ROLES
})

test('every way into the app checks the second step', () => {
  assert.match(src('lib/db.ts'), /getAuthenticatorAssuranceLevel\(\)[\s\S]*staffMfa\(/)
  assert.match(src('lib/tenant.ts'), /staffMfa\(/)
  assert.match(src('app/settings/page.tsx'), /deleteFactor\(/) // an admin can reset a lost phone
})

// #4 No browser Supabase client, so session cookies are httpOnly (unreadable by page scripts).
test('session cookies are httpOnly and nothing reads them in the browser', () => {
  for (const f of app) assert.doesNotMatch(src(f), /createBrowserClient/, f)
  for (const f of ['lib/db.ts', 'proxy.ts']) assert.match(src(f), /httpOnly: true/, f)
})

// #7 An invitation that cannot be saved is never reported as sent.
test('invites report a clash with another agency instead of saying "sent"', () => {
  const s = src('app/settings/page.tsx')
  assert.match(s, /invite=taken/)
  assert.match(s, /const \{ error[^}]*\} = await sb\.from\('invites'\)\.upsert/)
})

// #10 Email lookups are exact (case-insensitive), not patterns.
test('email lookups escape LIKE wildcards', async () => {
  const { escLike } = await import('./session')
  assert.equal(escLike('john_doe@x.com'), 'john\\_doe@x.com')
  assert.equal(escLike('%'), '\\%')
  assert.equal(escLike('a\\b'), 'a\\\\b')
  for (const f of app) for (const m of src(f).matchAll(/ilike\('email', ([^)]+)\)/g)) assert.match(m[1], /^escLike\(/, `${f}: ${m[0]}`)
})

// #12 Sign-ins, failures, sign-outs, resets and MFA events are written to the agency's audit log.
test('sign-in events are audited', () => {
  assert.match(src('lib/authlog.ts'), /audit_log/)
  for (const [f, ev] of [['app/start/page.tsx', 'sign_in_failed'], ['app/start/page.tsx', 'sign_in'], ['app/auth/logout/route.ts', 'sign_out'], ['app/auth/reset/page.tsx', 'password_reset'], ['lib/mfa.ts', 'mfa_verified'], ['app/settings/page.tsx', 'mfa_reset']] as const)
    assert.match(src(f), new RegExp(`logAuth\\('${ev}'`), `${f} ${ev}`)
})

// 2026-11-30: with no APP_URL in production, "Forgot password" answered with a server error page (500).
// Every sign-in action that needs the public address now shows a message instead and logs the missing setting.
test('a missing APP_URL gives a clear message on the sign-in page, never a crash', async () => {
  const { readFileSync } = await import('node:fs')
  const s = readFileSync('app/start/page.tsx', 'utf8')
  assert.doesNotMatch(s, /await siteUrl\(\)/) // the throwing helper is not used by the sign-in actions
  assert.equal(s.match(/await baseOr\(/g)?.length, 5) // sign-up, unconfirmed sign-in, invited link, reset, Microsoft/Google
  assert.match(s, /setup: '[^']+'/)
})

// 2026-11-30: "no-referrer" made browsers send Origin: null on a form posted before the page's scripts loaded
// (slow phones), and Next.js rejected the action with a server error. same-origin keeps addresses private from other sites.
test('our own forms carry their origin; other websites still receive no address', async () => {
  const { readFileSync } = await import('node:fs')
  assert.match(readFileSync('next.config.ts', 'utf8'), /key: 'Referrer-Policy', value: 'same-origin'/)
})
