import { redirect } from 'next/navigation'
import { db } from '@/lib/db'

export const metadata = { title: 'Not invited yet' }

export default async function NoAccess() {
  const sb = await db()
  const { data } = await sb.auth.getUser()
  // A brand-new invited person can arrive here a moment before their access is created. Claim it again; if it worked, go straight in.
  if (data.user) { await sb.rpc('claim_invite'); const { data: s } = await sb.from('staff').select('id').eq('id', data.user.id).eq('active', true).maybeSingle(); if (s) redirect('/') }
  return (
    <div className="auth">
      <div className="card stack" style={{ gap: 12 }}>
        <h1 style={{ fontSize: '1.35rem' }}>You’re signed in, but not invited yet</h1>
        <div style={{ color: 'var(--ink-2)' }}>{data.user?.email ? <>You signed in as <b>{data.user.email}</b>, which is not on the invite list.</> : 'This email is not on the invite list.'} Ask the owner or an admin to invite exactly this address in Settings → Invite a person. Then <form action="/auth/logout" method="post" style={{ display: 'inline' }}><button className="link">sign out</button></form> and sign in again.</div>
      </div>
    </div>
  )
}
