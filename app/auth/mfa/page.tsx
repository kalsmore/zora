import { AuthFrame } from '@/components/AuthFrame'
import { redirect } from 'next/navigation'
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
    <AuthFrame kicker="Account security" title="A password alone is not enough." points={['Codes change every 30 seconds', 'Required for everyone who sees client records', 'Works offline on your phone']}>
      <h1>{enrolled ? 'Enter your sign-in code' : 'Set up two-step sign-in'}</h1>
      <p>{enrolled ? `Open your authenticator app and enter the code for ${user.email}.` : 'Your role can see client records, so signing in needs a code from your phone as well as your password. This takes about a minute.'}</p>
      <MfaPanel next={next} />
      <p className="muted">Lost your phone? Ask your agency owner or admin to reset your two-step sign-in (Settings → Staff access).</p>
      <form action="/auth/logout" method="post"><button className="link">Sign out</button></form>
    </AuthFrame>
  )
}
