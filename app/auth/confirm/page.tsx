import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import '@/components/gr-workspace.css'
import { db } from '@/lib/db'
import { finishSignup } from '@/lib/signup'
import { logAuth } from '@/lib/authlog'
import { RESET_COOKIE, RESET_COOKIE_OPTS, resetToken } from '@/lib/session'

export const metadata = { title: 'Confirm your email' }

export const dynamic = 'force-dynamic'
const bad = (): never => redirect('/start?mode=signin&error=link')

// Emailed confirmation / sign-in links land here. Opening the page changes nothing; pressing Continue (a POST, which mail
// scanners never send) uses the one-time token. A new agency's owner then chooses their password on /auth/reset.
async function confirm(fd: FormData) {
  'use server'
  const token_hash = String(fd.get('token_hash') ?? ''), type = fd.get('type') === 'magiclink' ? 'magiclink' : 'signup'
  if (!/^[\w-]{20,200}$/.test(token_hash)) bad()
  const { data, error } = await (await db()).auth.verifyOtp({ token_hash, type })
  const user = data?.user
  if (error || !user) return bad()
  if (type === 'signup' && user.app_metadata?.self_signup === 'true') {
    if (!(await finishSignup(user))) redirect('/start?error=failed')
    ;(await cookies()).set(RESET_COOKIE, resetToken(user.id), RESET_COOKIE_OPTS)
    after(() => logAuth('sign_in', { uid: user.id, detail: 'email confirmed' }))
    redirect('/auth/reset?welcome=1')
  }
  after(() => logAuth('sign_in', { uid: user.id, detail: 'email link' }))
  redirect('/')
}

export default async function Confirm({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const q = await searchParams
  if (!q.token_hash) bad()
  const signup = q.type !== 'magiclink'
  return (
    <div className="gr-access"><section className="gr-access-form"><div className="gr-wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={38} height={38} />ZovaVera</div><div className="gr-access-fields">
      <h1>{signup ? 'Confirm your email' : 'Finish signing in'}</h1>
      <p>{signup ? 'Press Continue to confirm your address. Next you choose your password.' : 'Press Continue to sign in. The link works once.'}</p>
      <form action={confirm} className="stack" style={{ gap: 12 }}>
        <input type="hidden" name="token_hash" value={q.token_hash} />
        <input type="hidden" name="type" value={signup ? 'signup' : 'magiclink'} />
        <button className="big">Continue</button>
      </form>
    </div></section>
    <aside className="gr-access-art"><div><small>Account security</small><h2>Your address, your password.</h2><ul className="gr-points"><li>Links work once and expire</li><li>Only the owner of the inbox can finish</li></ul></div></aside></div>
  )
}
