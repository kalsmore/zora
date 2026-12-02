import { redirect } from 'next/navigation'
import '@/components/gr-workspace.css'
import { db } from '@/lib/db'
import { MfaPanel } from '@/components/MfaPanel'

export const metadata = { title: 'Two-step sign-in' }

export const dynamic = 'force-dynamic'
const NEXT = ['/', '/platform', '/auth/reset'] // never an outside address

// The second sign-in step for everyone (staff, agency admins, platform admins). me(), tenant() and platformAdmin() send people here.
export default async function Mfa({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const q = await searchParams
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/start?mode=signin')
  const next = NEXT.includes(q.next ?? '') ? q.next! : '/'
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if (aal?.currentLevel === 'aal2') redirect(next)
  const enrolled = aal?.nextLevel === 'aal2'
  return (
    <div className="gr-access"><section className="gr-access-form"><div className="gr-wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={38} height={38} />ZovaVera</div><div className="gr-access-fields">
      <h1>{enrolled ? 'Enter your sign-in code' : 'Set up two-step sign-in'}</h1>
      <p>{enrolled ? `Open your authenticator app and enter the code for ${user.email}.` : 'Your role can see client records, so signing in needs a code from your phone as well as your password. This takes about a minute.'}</p>
      <MfaPanel next={next} />
      <p className="muted">Lost your phone? Ask your agency owner or admin to reset your two-step sign-in (Settings → Staff access).</p>
      <form action="/auth/logout" method="post"><button className="link">Sign out</button></form>
    </div></section>
    <aside className="gr-access-art"><div><small>Account security</small><h2>A password alone is not enough.</h2><ul className="gr-points"><li>Codes change every 30 seconds</li><li>Required for everyone who sees client records</li><li>Works offline on your phone</li></ul></div></aside></div>
  )
}
