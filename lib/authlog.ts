import { admin } from './db'
import { escLike } from './session'
import { logErr } from './redact'

export type AuthEvent = 'sign_in' | 'sign_in_failed' | 'sign_out' | 'password_reset' | 'mfa_verified' | 'mfa_reset'

// Sign-in events go to the person's own agency audit log (owners read it on the Audit page). Addresses that belong to
// no agency are not recorded (Supabase's auth log still has them). Never throws: logging must not block signing in.
export async function logAuth(event: AuthEvent, who: { uid?: string; email?: string; actor?: string; detail?: string }) {
  try {
    if (!who.uid && !who.email) return
    const a = admin()
    const base = a.from('staff').select('id,org_id')
    const { data } = await (who.uid ? base.eq('id', who.uid) : base.ilike('email', escLike(who.email!))).limit(1).maybeSingle()
    if (!data) return
    await a.from('audit_log').insert({ actor: who.actor ?? (event === 'sign_in_failed' ? null : data.id), action: event, table_name: 'auth', row_id: data.id, org_id: data.org_id, after: who.detail ? { method: who.detail } : null })
  } catch (e) { logErr('auth log', e) }
}
