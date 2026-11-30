import { randomBytes } from 'node:crypto'
import type { User } from '@supabase/supabase-js'
import { admin } from './db'
import { sendVerify, sendNotice } from './invite'
import { escLike } from './session'
import { logErr } from './redact'

// Step 1 of a self-serve sign-up. Runs after the reply is sent, so neither the answer nor its timing says whether the address exists.
// The login gets a random password nobody knows: the person who opens the confirmation email chooses the real one.
export async function startSignup(email: string, agency: string, base: string) {
  const a = admin()
  const [{ data: st }, { data: inv }] = await Promise.all([a.from('staff').select('id').ilike('email', escLike(email)).limit(1), a.from('invites').select('email').ilike('email', escLike(email)).limit(1)])
  if (st?.length || inv?.length) return void (await sendNotice(email, base)) // staff or invited: never a self-serve account
  const { data, error } = await a.auth.admin.generateLink({ type: 'signup', email, password: randomBytes(32).toString('base64url'), options: { data: { agency } } })
  const uid = data?.user?.id, hashed = data?.properties?.hashed_token
  if (error || !uid || !hashed) {
    if (error?.code === 'email_exists' || /already|registered/i.test(error?.message ?? '')) await sendNotice(email, base)
    else logErr('signup generateLink', error)
    return
  }
  await a.auth.admin.updateUserById(uid, { app_metadata: { self_signup: 'true' } }) // set by us, so the user cannot edit it
  if (!(await sendVerify(email, hashed, 'signup', base))) { await a.auth.admin.deleteUser(uid); logErr('signup email', new Error('not sent')) }
}

// Step 2, once the address is proven (confirmation link, or a reset link if the first email was lost): create the agency.
// Unconfirmed sign-ups therefore create nothing: no agency, no reserved name, nothing counted against the hourly cap.
export async function finishSignup(u: User): Promise<boolean> {
  if (u.app_metadata?.self_signup !== 'true') return true
  const a = admin()
  const { data: m } = await a.from('org_members').select('org_id').eq('user_id', u.id).limit(1)
  if (m?.length) return true
  const name = String(u.user_metadata?.agency ?? '').trim().slice(0, 120)
  const { data: slug, error } = await a.rpc('create_agency', { uid: u.id, nm: name.length >= 2 ? name : 'My agency', em: u.email })
  if (error || !slug) { logErr('create_agency', error); return false }
  return true
}
