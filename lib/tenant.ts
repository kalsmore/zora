import { redirect } from 'next/navigation'
import { db } from './db'
import { staffMfa, mfaRoles } from './platform-mfa'

// A self-serve agency member. Tenants never get ICC `staff` rows, so they can't see ICC data.
export async function tenant(opts: { paid?: boolean } = {}) {
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/start?mode=signin')
  const { data: m } = await sb.from('org_members').select('role,orgs(id,name,status)').eq('user_id', user.id).limit(1).maybeSingle()
  const org: any = Array.isArray(m?.orgs) ? m?.orgs[0] : m?.orgs
  if (!m || !org) redirect('/no-access')
  // Same second step as staff: workspace owners/admins count as owner/admin, members as contractors.
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if (staffMfa(m.role === 'member' ? 'contractor' : m.role, aal?.currentLevel ?? null, aal?.nextLevel ?? null, mfaRoles()) === 'mfa') redirect('/auth/mfa')
  if (opts.paid && org.status !== 'active') redirect('/workspace/subscribe')
  return { sb, user, org: org as { id: string; name: string; status: string }, role: m.role as string, canManage: m.role !== 'member' }
}

