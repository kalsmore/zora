import { revalidatePath } from 'next/cache'
import StaffDirectory from '@/components/StaffDirectory'
import { Status } from '@/components/ui'
import { redirect } from 'next/navigation'
import { me, admin } from '@/lib/db'
import { accessProblem, invitableRoles } from '@/lib/access'
import { fl, unfl } from '@/lib/flash'
import { brand } from '@/lib/brand'
import { sendInvite } from '@/lib/invite'
import { after } from 'next/server'
import { escLike } from '@/lib/session'
import { logAuth } from '@/lib/authlog'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Settings' }


async function adminOnly() {
  const x = await me()
  if (x.me.role !== 'owner' && x.me.role !== 'admin') redirect('/')
  return x
}

async function invite(fd: FormData) {
  'use server'
  const { sb, me: m } = await adminOnly()
  const email = String(fd.get('email')).toLowerCase().trim(), full_name = String(fd.get('full_name')).trim(), role = String(fd.get('role'))
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !invitableRoles(m.role).includes(role)) redirect('/settings?invite=bad#invite-staff')
  // A login belongs to one agency. If the address is already staff elsewhere, an invite here could never be claimed.
  const { data: elsewhere } = await admin().from('staff').select('id').ilike('email', escLike(email)).neq('org_id', m.org_id).limit(1)
  if (elsewhere?.length) redirect('/settings?invite=taken#invite-staff')
  // Invitations are one per address across ZovaVera: another agency's pending invite makes this save fail (agency wall).
  const { error } = await sb.from('invites').upsert({ email, full_name, role })
  if (error) redirect(`/settings?invite=${error.code === '42501' || error.code === '23505' ? 'taken' : 'failed'}#invite-staff`)
  redirect(`/settings?invite=${await sendInvite(email, full_name)}#invite-staff`)
}

// Lost phone: remove the person's authenticator so they set up a new one at their next sign-in. Same rules as other access changes.
async function resetMfa(fd: FormData) {
  'use server'
  const { sb, me: m } = await adminOnly()
  const id = String(fd.get('id'))
  const [{ data: t }, { count }] = await Promise.all([
    sb.from('staff').select('id,role,active').eq('id', id).maybeSingle(), // RLS: only this agency's staff
    sb.from('staff').select('id', { count: 'exact', head: true }).eq('role', 'owner').eq('active', true),
  ])
  const bad = t ? accessProblem(m, t, count ?? 0, { role: t.role, active: t.active }) : 'That person was not found.'
  if (bad || !t) redirect(`/settings?msg=${fl(bad ?? 'Not found.')}#staff-access`)
  const a = admin()
  const { data, error } = await a.auth.admin.mfa.listFactors({ userId: id })
  if (error) redirect(`/settings?msg=${fl('Could not reset. Try again.')}#staff-access`)
  for (const f of data?.factors ?? []) await a.auth.admin.mfa.deleteFactor({ userId: id, id: f.id })
  after(() => logAuth('mfa_reset', { uid: id, actor: m.id }))
  redirect(`/settings?msg=${fl('Two-step sign-in reset. They set up a new authenticator at their next sign-in.')}#staff-access`)
}

async function resend(fd: FormData) {
  'use server'
  const { sb } = await adminOnly()
  const { data: i } = await sb.from('invites').select('email,full_name').eq('email', String(fd.get('email'))).maybeSingle()
  redirect(`/settings?invite=${i ? await sendInvite(i.email, i.full_name) : 'bad'}#invite-staff`)
}

// One place for every access change: checks the rules, then updates the person, their invitation, their future visits and their login.
async function setAccess(id: string, role: string | null, active: boolean, done: string) {
  const { sb, me: m } = await adminOnly()
  const [{ data: t }, { count }] = await Promise.all([
    sb.from('staff').select('id,email,role,active').eq('id', id).maybeSingle(),
    sb.from('staff').select('id', { count: 'exact', head: true }).eq('role', 'owner').eq('active', true),
  ])
  const bad = t ? accessProblem(m, t, count ?? 0, { role: role ?? t.role, active }) : 'That person was not found.'
  if (bad || !t) redirect(`/settings?msg=${fl(bad ?? 'Not found.')}#staff-access`)
  const { error } = await sb.from('staff').update({ role: role ?? t.role, active }).eq('id', id)
  if (error) redirect(`/settings?msg=${fl('Could not save. Try again.')}#staff-access`)
  let note = ''
  if (!active) {
    await saved(sb.from('invites').delete().ilike('email', escLike(t.email)), 'invites delete') // so the old invitation cannot bring them back
    const { data: moved } = await sb.from('shifts').update({ staff_id: null }).eq('staff_id', id).gte('starts_at', new Date().toISOString()).select('id')
    if (moved?.length) note = ` ${moved.length} upcoming visit${moved.length === 1 ? ' is' : 's are'} now open to reassign.`
  }
  await admin().auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' }).catch(() => null) // ends their sign-in everywhere
  revalidatePath('/settings')
  redirect(`/settings?msg=${fl(done + note)}#staff-access`)
}

async function updateStaff(fd: FormData) {
  'use server'
  await setAccess(String(fd.get('id')), String(fd.get('role')), fd.get('active') === 'on', 'Access saved.')
}

async function removeAccess(fd: FormData) {
  'use server'
  await setAccess(String(fd.get('id')), null, false, 'Access removed. Their past records stay on file.')
}

async function revokeInvite(fd: FormData) {
  'use server'
  const { sb } = await adminOnly()
  await saved(sb.from('invites').delete().ilike('email', escLike(String(fd.get('email')))), 'invites delete')
  redirect(`/settings?msg=${fl('Invitation cancelled.')}#invite-staff`)
}

async function saveBrand(fd: FormData) {
  'use server'
  const { sb } = await adminOnly()
  for (const key of ['brand', 'agency']) {
    const value = String(fd.get(key) ?? '').trim().slice(0, 60)
    if (value) await saved(sb.from('settings').upsert({ key, value }), 'settings upsert')
  }
  revalidatePath('/', 'layout')
}

async function addApp(fd: FormData) {
  'use server'
  const { sb } = await adminOnly()
  const url = String(fd.get('url'))
  if (!/^(https:\/\/|\/)/.test(url)) return
  await saved(sb.from('app_links').insert({ name: String(fd.get('name')), url, icon: String(fd.get('icon') || '🔗'), sort: Number(fd.get('sort') || 99) }), 'app_links insert')
  revalidatePath('/settings')
}

async function removeApp(fd: FormData) {
  'use server'
  const { sb } = await adminOnly()
  await saved(sb.from('app_links').delete().eq('id', Number(fd.get('id'))), 'app_links delete')
  revalidatePath('/settings')
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ invite?: string; msg?: string }> }) {
  const q = await searchParams
  const { sb, me: viewer } = await adminOnly()
  const names = await brand(sb)
  const [{ data: staff }, { data: invites }, { data: apps }] = await Promise.all([
    sb.from('staff').select('id,full_name,email,role,active').order('full_name'),
    sb.from('invites').select('*').order('email'),
    sb.from('app_links').select('*').order('sort'),
  ])
  const joined = new Set((staff ?? []).map((s) => s.email.toLowerCase()))
  return (
    <div className="gr-workarea">
      <header className="work-head"><h1>Settings</h1><p>Manage agency identity, staff access and dashboard links.</p></header>
      <nav className="settings-jump" aria-label="Settings sections"><a href="#identity">Agency identity</a><a href="#invite-staff">Invitations</a><a href="#applications">Applications</a><a href="#staff-access">Staff access</a></nav>
      <div className="settings-layout">
        <section className="card">
          <h2 id="identity">Agency identity</h2>
          <p className="muted">Shown in the sidebar and spoken by the morning assistant ("It's your {names.brand} assistant…").</p>
          <form action={saveBrand} className="row">
            <label>Assistant / product name<input name="brand" defaultValue={names.brand} maxLength={60} required /></label>
            <label>Agency name<input name="agency" defaultValue={names.agency} maxLength={60} required /></label>
            <button>Save</button>
          </form>
        </section>
        <section className="card">
          <h2 id="invite-staff">Invite a person</h2>
          <p className="muted">They sign in with the same Gmail or Outlook address and get this role. We email them the link.</p>
          {q.invite === 'sent' && <p role="status" className="status green lg">Invitation emailed.</p>}
          {q.invite === 'saved' && <p role="status" className="status yellow lg">Saved. The email could not be sent, so tell them to sign in with this address.</p>}
          {q.invite === 'bad' && <p role="alert" className="err">Enter a valid email address and role.</p>}
          {q.invite === 'taken' && <p role="alert" className="err">That email already belongs to another agency on ZovaVera, so it cannot join yours. A person can be in one agency at a time; ask them for a different email address.</p>}
          {q.invite === 'failed' && <p role="alert" className="err">The invitation was not saved. Try again.</p>}
          <form action={invite} className="row">
            <label>Name<input name="full_name" required /></label>
            <label>Gmail or Outlook email<input name="email" type="email" required autoComplete="off" placeholder="name@gmail.com" /></label>
            <label>Role<select name="role" defaultValue="contractor">{invitableRoles(viewer.role).map((r) => <option key={r}>{r}</option>)}</select></label>
            <button>Invite</button>
          </form>
          <ul className="list">{(invites ?? []).filter((i) => !joined.has(i.email)).map((i) => <li key={i.email}><Status color="yellow" label="Invited" /> {i.full_name} · {i.email} · {i.role}<form action={resend} style={{ display: 'inline', marginLeft: 8 }}><input type="hidden" name="email" value={i.email} /><button className="ghost">Resend</button></form><form action={revokeInvite} style={{ display: 'inline', marginLeft: 8 }}><input type="hidden" name="email" value={i.email} /><button className="ghost">Cancel invite</button></form></li>)}</ul>
        </section>
        <section className="card">
          <h2 id="applications">Dashboard applications</h2>
          <ul className="list">
            {(apps ?? []).map((a) => (
              <li key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{a.icon} {a.name} <span className="muted" style={{ flex: 1 }}>{a.url}</span>
                <form action={removeApp}><input type="hidden" name="id" value={a.id} /><button className="ghost" aria-label={`Remove ${a.name}`}>✕</button></form></li>
            ))}
          </ul>
          <form action={addApp} className="row">
            <label>Name<input name="name" required /></label>
            <label>Link (https://…)<input name="url" required /></label>
            <label>Icon<input name="icon" defaultValue="🔗" size={2} /></label>
            <label>Order<input name="sort" type="number" defaultValue="10" style={{ width: 70 }} /></label>
            <button>Add</button>
          </form>
        </section>
      </div>
      {unfl(q.msg) && <p role="status" className="status green lg">{unfl(q.msg)}</p>}
      <div id="staff-access"><StaffDirectory people={staff ?? []} update={updateStaff} remove={removeAccess} resetMfa={resetMfa} viewer={{ id: viewer.id, role: viewer.role }} manage /></div>
    </div>
  )
}
