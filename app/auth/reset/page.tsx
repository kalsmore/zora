import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import '@/components/gr-workspace.css'
import { db } from '@/lib/db'
import { logErr } from '@/lib/redact'
import { logAuth } from '@/lib/authlog'
import { finishSignup } from '@/lib/signup'
import { RESET_COOKIE, RESET_COOKIE_OPTS, resetAllowed, resetToken } from '@/lib/session'

export const metadata = { title: 'Set your password' }

export const dynamic = 'force-dynamic'
const expired = () => redirect('/start?mode=forgot&error=resetlink')

// Step 1: the emailed link lands here. Pressing Continue (a POST, which mail scanners never do) uses the one-time token.
async function verify(fd: FormData) {
  'use server'
  const token_hash = String(fd.get('token_hash') ?? '')
  if (!/^[\w-]{20,200}$/.test(token_hash)) expired()
  const { data, error } = await (await db()).auth.verifyOtp({ token_hash, type: 'recovery' })
  if (error || !data.user) expired()
  await finishSignup(data.user!) // a new agency owner who lost the confirmation email gets their agency here
  ;(await cookies()).set(RESET_COOKIE, resetToken(data.user!.id), RESET_COOKIE_OPTS)
  redirect('/auth/reset')
}

// Step 2: set the new password, then end every other session. A reset also ends this one (sign in again with the new
// password); a new owner choosing their first password stays signed in.
async function setPassword(fd: FormData) {
  'use server'
  const sb = await db(), jar = await cookies()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || !resetAllowed(jar.get(RESET_COOKIE)?.value, user.id)) expired()
  const welcome = fd.get('welcome') === '1', w = welcome ? '&welcome=1' : ''
  const pw = String(fd.get('password') ?? ''), again = String(fd.get('confirm') ?? '')
  if (pw.length < 10 || pw.length > 72) redirect(`/auth/reset?error=length${w}`)
  if (pw !== again) redirect(`/auth/reset?error=match${w}`)
  const { error } = await sb.auth.updateUser({ password: pw })
  if (error?.code === 'insufficient_aal') redirect('/auth/mfa?next=/auth/reset')
  if (error) {
    logErr('password reset', error)
    redirect(`/auth/reset?error=${error.code === 'weak_password' ? 'weak' : error.code === 'same_password' ? 'same' : 'failed'}${w}`)
  }
  jar.set(RESET_COOKIE, '', { path: '/auth', maxAge: 0 })
  const uid = user!.id
  after(() => logAuth('password_reset', { uid, detail: welcome ? 'first password' : 'reset link' }))
  if (welcome) { await sb.auth.signOut({ scope: 'others' }); redirect('/') }
  await sb.auth.signOut({ scope: 'global' })
  redirect('/start?mode=signin&reset=1')
}

const MSG: Record<string, string> = {
  length: 'Use 10 to 72 characters.',
  match: 'The two passwords do not match.',
  weak: 'That password is too easy to guess. Use 10+ characters with a lowercase letter, an uppercase letter, a number and a symbol.',
  same: 'Choose a password you have not used for this account.',
  failed: 'The password was not changed. Try again.',
}

export default async function Reset({ searchParams }: { searchParams: Promise<{ token_hash?: string; error?: string; welcome?: string }> }) {
  const q = await searchParams
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  const ready = !!user && resetAllowed((await cookies()).get(RESET_COOKIE)?.value, user.id)
  if (!ready && !q.token_hash) expired()
  if (ready) { // an email link alone never replaces the authenticator: someone with one set up enters its code first
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') redirect('/auth/mfa?next=/auth/reset')
  }
  const welcome = q.welcome === '1'
  return (
    <div className="gr-access"><section className="gr-access-form"><div className="gr-wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={38} height={38} />ZovaVera</div><div className="gr-access-fields">
      <h1>{welcome && ready ? 'Choose your password' : ready ? 'Choose a new password' : 'Reset your password'}</h1>
      <p>{welcome && ready ? `Your email is confirmed. Choose the password you will use to sign in as ${user!.email}.` : ready ? `For ${user!.email}. You will be signed out everywhere and asked to sign in with the new password.` : 'Press Continue to open your password reset. The link works once.'}</p>
      {q.error && <p role="alert" className="err">{MSG[q.error] ?? MSG.failed}</p>}
      {ready ? (
        <form action={setPassword} className="stack" style={{ gap: 12 }}>
          {welcome && <input type="hidden" name="welcome" value="1" />}
          <input type="email" name="username" autoComplete="username" defaultValue={user!.email ?? ''} hidden readOnly />
          <label>New password<small className="muted"> (10+ characters: upper, lower, number, symbol)</small><input type="password" name="password" required minLength={10} maxLength={72} autoComplete="new-password" /></label>
          <label>Type it again<input type="password" name="confirm" required minLength={10} maxLength={72} autoComplete="new-password" /></label>
          <button className="big">Save new password</button>
        </form>
      ) : (
        <form action={verify} className="stack" style={{ gap: 12 }}>
          <input type="hidden" name="token_hash" value={q.token_hash} />
          <button className="big">Continue</button>
        </form>
      )}
    </div></section>
    <aside className="gr-access-art"><div><small>Account security</small><h2>Only you can set your password.</h2><ul className="gr-points"><li>Reset links work once and expire</li><li>Every device is signed out after a change</li><li>Staff never see or share passwords</li></ul></div></aside></div>
  )
}
