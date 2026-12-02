import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { me, isManager, mine } from '@/lib/db'
import { must } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'Family updates' }

async function draft(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) return
  const body = String(fd.get('body') ?? '').trim().slice(0, 1500)
  if (!body) return
  must(await (await mine()).from('family_updates').insert({ client_id: String(fd.get('client_id')), body, created_by: m.id }), '/family-updates', 'The update was not saved.')
  revalidatePath('/family-updates')
}
async function mark(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) return
  must(await (await mine()).from('family_updates').update({ status: 'shared' }).eq('id', String(fd.get('id'))).select('id'), '/family-updates', 'It was not marked as shared.', { rows: true })
  revalidatePath('/family-updates')
}

export default async function FamilyUpdates({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const flashQ = await searchParams
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data }, { data: clients }] = await Promise.all([
    sb.from('family_updates').select('id,body,status,created_at,clients(full_name)').order('created_at', { ascending: false }).limit(50),
    sb.from('clients').select('id,full_name').eq('active', true).order('full_name'),
  ])
  return (
    <div className="stack">
      <Flash q={flashQ} />
      <header className="page-head"><div><h1>Family updates</h1><p>Write a short update for a client’s family. This page keeps drafts only: nothing is sent from here. Share it yourself by phone or your usual secure channel, then mark it shared.</p></div></header>
      <section className="panel"><div className="panel-head"><h2>New draft</h2></div><div className="panel-body"><form action={draft} className="row"><label>Client<select name="client_id" required>{(clients ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label><label className="grow">Update<input name="body" required maxLength={1500} /></label><button>Save draft</button></form></div></section>
      <div className="table-wrap"><table><thead><tr><th>Client</th><th>Update</th><th>Status</th><th /></tr></thead>
        <tbody>{(data ?? []).length ? (data ?? []).map((u: any) => <tr key={u.id}><td>{(u.clients as any)?.full_name}</td><td>{u.body}</td><td><span className={`pill ${u.status === 'shared' ? 'ok' : 'warn'}`}>{u.status === 'shared' ? 'Shared' : 'Draft'}</span></td>
          <td>{u.status === 'draft' && <form action={mark}><input type="hidden" name="id" value={u.id} /><button className="ghost sm">Mark shared</button></form>}</td></tr>) : <tr><td colSpan={4} className="muted">No updates yet.</td></tr>}</tbody></table></div>
    </div>
  )
}
