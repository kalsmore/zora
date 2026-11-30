import { NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { RESET_COOKIE, RESET_COOKIE_OPTS, resetToken } from '@/lib/session'
import { finishSignup } from '@/lib/signup'
import { logAuth } from '@/lib/authlog'

// Returns from Microsoft/Google sign-in, an emailed sign-in link, or (backup mailer) a password-reset link.
// `next` is never used as an address: the only accepted value is the reset page.
export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get('code'), reset = url.searchParams.get('next') === '/auth/reset'
  const fail = () => NextResponse.redirect(new URL(reset ? '/start?mode=forgot&error=resetlink' : '/start?mode=signin&error=link', url))
  if (!code) return fail()
  const { data, error } = await (await db()).auth.exchangeCodeForSession(code)
  if (error || !data.user) return fail()
  const user = data.user
  if (reset) await finishSignup(user) // a new agency owner who lost the confirmation email gets their agency here
  after(() => logAuth('sign_in', { uid: user.id, detail: reset ? 'reset link' : 'email link or Microsoft/Google' }))
  const res = NextResponse.redirect(new URL(reset ? '/auth/reset' : '/', url))
  if (reset) res.cookies.set(RESET_COOKIE, resetToken(user.id), RESET_COOKIE_OPTS)
  return res
}
