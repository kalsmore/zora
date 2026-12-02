import { redirect } from 'next/navigation'
import { after } from 'next/server'
import Link from 'next/link'
import '@/components/gr-workspace.css'
import { db, admin } from '@/lib/db'
import { sendVerify, mailReady } from '@/lib/invite'
import { allow } from '@/lib/throttle'
import { logErr } from '@/lib/redact'
import { demoOn } from '@/lib/demo'
import { siteFrom } from '@/lib/site'
import { headers } from 'next/headers'
import { escLike } from '@/lib/session'
import { startSignup } from '@/lib/signup'
import { logAuth } from '@/lib/authlog'

export const metadata = { title: 'Sign in' }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const emailOf = (fd: FormData) => String(fd.get('email') ?? '').trim().toLowerCase().slice(0, 254)

// New agency. No password here: whoever opens the confirmation email chooses it, so nobody can claim an address they do
// not own. Every address gets the same reply (an existing account is told by email instead), and the work runs after the
// reply so its timing reveals nothing. The agency itself is created only once the email is confirmed (lib/signup.ts).
// The public address for emailed links. Not configured (APP_URL): say so on the page and log it, rather than a server error.
async function baseOr(back: string): Promise<string> {
  const u = siteFrom(process.env, await headers())
  if (!u) { logErr('sign-in links', new Error('APP_URL is not set')); redirect(`${back}${back.includes('?') ? '&' : '?'}error=setup`) }
  return u
}

async function signUp(fd: FormData) {
  'use server'
  const email = emailOf(fd), agency = String(fd.get('agency') ?? '').trim()
  if (fd.get('website')) redirect('/start?sent=1') // honeypot: look like success
  if (!EMAIL.test(email) || agency.length < 2 || agency.length > 120) redirect('/start?error=check')
  if (!mailReady()) redirect('/start?error=mail')
  if (!(await allow('signup', email, 3))) redirect('/start?error=slow')
  // Agencies exist only after email confirmation, so this cap counts real sign-ups and cannot be filled by bots.
  const { count } = await admin().from('orgs').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((count ?? 0) >= (Number(process.env.SIGNUP_HOURLY_MAX) || 50)) redirect('/start?error=busy')
  const base = await baseOr('/start')
  after(() => startSignup(email, agency, base).catch((e) => logErr('signup', e)))
  redirect('/start?sent=1')
}

async function signIn(fd: FormData) {
  'use server'
  const email = emailOf(fd)
  if (!(await allow('signin', email, 10))) redirect('/start?mode=signin&error=slow')
  const { data, error } = await (await db()).auth.signInWithPassword({ email, password: String(fd.get('password') ?? '') })
  if (error?.code === 'email_not_confirmed') { // an older unconfirmed account: send a fresh link so nobody is stuck
    const base = await baseOr('/start?mode=signin')
    after(() => sendLink(email, base).catch((e) => logErr('confirm link', e)))
    redirect('/start?mode=signin&sent=1')
  }
  if (error || !data.user) {
    after(() => logAuth('sign_in_failed', { email }))
    redirect('/start?mode=signin&error=bad')
  }
  const uid = data.user.id
  after(() => logAuth('sign_in', { uid, detail: 'password' }))
  redirect('/')
}
async function sendLink(email: string, base: string) {
  const { data } = await admin().auth.admin.generateLink({ type: 'magiclink', email })
  if (data?.properties?.hashed_token) await sendVerify(email, data.properties.hashed_token, 'magiclink', base)
}

// Email-link sign-in for invited people and existing staff. Everyone sees the same message, so the page does not reveal who is invited.
async function emailLink(fd: FormData) {
  'use server'
  const email = emailOf(fd)
  if (!(await allow('link', email, 4))) redirect('/start?mode=invited&error=slow')
  const a = admin()
  const [{ data: inv }, { data: st }] = await Promise.all([a.from('invites').select('email').ilike('email', escLike(email)).limit(1), a.from('staff').select('id').ilike('email', escLike(email)).limit(1)])
  if (inv?.length || st?.length) {
    const { error } = await (await db()).auth.signInWithOtp({ email, options: { emailRedirectTo: `${await baseOr('/start?mode=invited')}/auth/callback` } })
    if (error) logErr('invite link', error) // same reply either way: an error here must not reveal that the address is known
  }
  redirect('/start?mode=invited&sent=1&link=1')
}

// Backup for links that mail scanners use up: type the code from the same email.
async function codeSignIn(fd: FormData) {
  'use server'
  const email = emailOf(fd)
  if (!(await allow('code', email, 8))) redirect('/start?mode=invited&error=slow&sent=1&link=1')
  const { data, error } = await (await db()).auth.verifyOtp({ email, token: String(fd.get('code') ?? '').replace(/\D/g, ''), type: 'email' })
  if (error || !data.user) {
    after(() => logAuth('sign_in_failed', { email }))
    redirect('/start?mode=invited&error=link&sent=1&link=1')
  }
  const uid = data.user.id
  after(() => logAuth('sign_in', { uid, detail: 'email code' }))
  redirect('/')
}

// Password reset. Same reply and same timing for every address: with our own mailer the work runs after the reply;
// without it, Supabase sends the email and itself answers the same for unknown addresses.
async function forgot(fd: FormData) {
  'use server'
  const email = emailOf(fd)
  if (!EMAIL.test(email)) redirect('/start?mode=forgot&error=email')
  if (!(await allow('reset', email, 3))) redirect('/start?mode=forgot&error=slow')
  const base = await baseOr('/start?mode=forgot')
  if (mailReady()) after(() => sendReset(email, base).catch((e) => logErr('password reset email', e)))
  else {
    const { error } = await (await db()).auth.resetPasswordForEmail(email, { redirectTo: `${base}/auth/callback?next=/auth/reset` })
    if (error) logErr('password reset email', error)
  }
  redirect('/start?mode=forgot&sent=1')
}
async function sendReset(email: string, base: string) {
  const { data } = await admin().auth.admin.generateLink({ type: 'recovery', email }) // no such account: an error, and nothing is sent
  const hashed = data?.properties?.hashed_token
  if (hashed && !(await sendVerify(email, hashed, 'recovery', base))) logErr('password reset email', new Error('not sent'))
}

async function oauth(fd: FormData) {
  'use server'
  const provider = fd.get('provider') === 'google' && process.env.GOOGLE_LOGIN === '1' ? 'google' : 'azure'
  const { data, error } = await (await db()).auth.signInWithOAuth({ provider, options: { scopes: 'email openid profile', redirectTo: `${await baseOr('/start?mode=signin')}/auth/callback` } })
  if (error || !data.url) redirect('/start?mode=signin&error=link')
  redirect(data.url)
}

const MSG: Record<string, string> = { setup: 'Email links are not set up on this site yet. Please tell your administrator.', slow: 'Too many tries. Wait ten minutes and try again.', check: 'Check your details: a valid email and your agency name.', busy: 'We are setting up a lot of new agencies right now. Please try again in an hour.', failed: 'Something went wrong. Try again.', bad: 'Email or password is wrong.', mail: 'Sign-up email is not available right now. Please try again later.', link: 'That link has expired or was already used. Sign in, or ask for a new one.', email: 'Enter a valid email address.', resetlink: 'That reset link has expired or was already used. Request a new one below.' }

export default async function Start({ searchParams }: { searchParams: Promise<{ mode?: string; error?: string; sent?: string; link?: string; timeout?: string; reset?: string }> }) {
  const q = await searchParams
  const mode = q.mode === 'signin' ? 'signin' : q.mode === 'invited' ? 'invited' : q.mode === 'forgot' ? 'forgot' : 'create'
  // Already signed in: go to the app instead of showing a sign-in form again.
  if (mode !== 'forgot' && !q.timeout && (await (await db()).auth.getUser()).data.user) redirect('/')
  const emailOn = process.env.EMAIL_LOGIN !== '0'
  const tabs = [['signin', 'Sign in', '/start?mode=signin'], ['invited', 'I was invited', '/start?mode=invited'], ['create', 'New agency', '/start']] as const
  const head = { signin: ['Welcome back', 'Sign in with your email and password.'], invited: ['You were invited', 'Enter the email your agency invited. We email you a link, no password needed.'], create: ['Create your agency', 'Set up your workspace, then choose your plan. Takes about two minutes.'], forgot: ['Reset your password', 'Enter the email you sign in with. We email you a link to choose a new password.'] }[mode]
  return (
    <div className="gr-access"><section className="gr-access-form"><div className="gr-wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={38} height={38} />ZovaVera</div><div className="gr-access-fields">
      <nav className="gr-tabs" aria-label="Choose what you need">{tabs.map(([k, label, href]) => <Link key={k} href={href} aria-current={mode === k ? 'page' : undefined}>{label}</Link>)}</nav>
      <h1>{head[0]}</h1>
      <p>{head[1]}</p>
      {q.timeout && <p role="status" className="muted">You were signed out after 30 minutes of inactivity.</p>}
      {q.reset && <p role="status" className="status green lg">Password changed. You were signed out on every device; sign in with your new password.</p>}
      {q.sent && <p role="status" className="status green lg">{mode === 'forgot' ? 'If an account uses that email, a reset link is on its way. It works once and expires soon.' : q.link ? 'If that address was invited, a sign-in link is on its way. Open it to continue.' : mode === 'create' ? 'Check your email: open the link to confirm your address and choose your password.' : 'Check your email and open the link to continue.'} If nothing arrives in a few minutes, check spam.</p>}
      {q.error && <p role="alert" className="err">{MSG[q.error] ?? 'Try again.'}</p>}
      {mode === 'forgot' && (<>
        <form action={forgot} className="stack" style={{ gap: 12 }}>
          <label>Work email<input type="email" name="email" required autoComplete="email" /></label>
          <button className="big">Email me a reset link</button>
        </form>
        <Link href="/start?mode=signin">Back to sign in</Link>
      </>)}
      {(mode === 'signin' || mode === 'create') && (
        <form action={mode === 'signin' ? signIn : signUp} className="stack" style={{ gap: 12 }}>
          {mode === 'create' && <label>Agency name<input name="agency" required maxLength={120} autoComplete="organization" /></label>}
          <label>Work email<input type="email" name="email" required autoComplete="email" /></label>
          {mode === 'signin' && <label>Password<input type="password" name="password" required autoComplete="current-password" /></label>}
          {mode === 'create' && <p className="muted">We email you a link. Opening it confirms your address and lets you choose your password.</p>}
          {mode === 'create' && <input name="website" tabIndex={-1} autoComplete="off" aria-hidden style={{ position: 'absolute', left: -9999 }} />}
          <button className="big">{mode === 'signin' ? 'Sign in' : 'Create account'}</button>
          {mode === 'signin' && <Link href="/start?mode=forgot">Forgot password?</Link>}
        </form>
      )}
      {mode === 'invited' && emailOn && (<>
        <form action={emailLink} className="stack" style={{ gap: 10 }}>
          <label>Your email<input type="email" name="email" required autoComplete="email" placeholder="you@gmail.com" /></label>
          <button className="big">Email me a sign-in link</button>
        </form>
        {q.link && (
          <form action={codeSignIn} className="stack" style={{ gap: 10 }}>
            <label>Link didn’t work? Enter the code from the email<input type="email" name="email" required autoComplete="email" placeholder="you@gmail.com" /></label>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={10} placeholder="6-digit code" aria-label="Sign-in code" />
            <button className="big ghost">Sign in with code</button>
          </form>
        )}
      </>)}
      {(mode === 'signin' || mode === 'invited') && (process.env.MICROSOFT_LOGIN === '1' || process.env.GOOGLE_LOGIN === '1') && (
        <form action={oauth} className="stack" style={{ gap: 10 }}>
          {process.env.MICROSOFT_LOGIN === '1' && <button className="big ghost" name="provider" value="azure">Sign in with Microsoft (Outlook)</button>}
          {process.env.GOOGLE_LOGIN === '1' && <button className="big ghost" name="provider" value="google">Sign in with Google (Gmail)</button>}
        </form>
      )}
    </div>{demoOn() && <Link href="/demo">Just looking? Try the 15-minute demo →</Link>}</section>
    <aside className="gr-access-art"><div><small>Built for home care agencies</small><h2>Your agency, one platform.</h2><ul className="gr-points"><li>Your own private workspace</li><li>Folders the AI reviews every month</li><li>Nothing changes without your approval</li></ul></div></aside></div>
  )
}
