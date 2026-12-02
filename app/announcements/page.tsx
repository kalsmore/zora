import { revalidatePath } from 'next/cache'
import { me, isManager, mine } from '@/lib/db'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Announcements' }

async function post(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) return
  const title = String(fd.get('title') ?? '').trim().slice(0, 120), body = String(fd.get('body') ?? '').trim().slice(0, 2000)
  if (!title || !body) return
  await saved((await mine()).from('announcements').insert({ title, body, posted_by: m.id }), 'announcements insert')
  revalidatePath('/announcements')
}
async function remove(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) return
  await saved((await mine()).from('announcements').delete().eq('id', String(fd.get('id'))), 'announcements delete')
  revalidatePath('/announcements')
}

export default async function Announcements() {
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const { data } = await sb.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(50)
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Announcements</h1><p>Notices for the whole team. Everyone signed in can read them.</p></div></header>
      {mgr && <section className="panel"><div className="panel-head"><h2>Post an announcement</h2></div><div className="panel-body"><form action={post} className="row"><label>Title<input name="title" required maxLength={120} /></label><label className="grow">Message<input name="body" required maxLength={2000} /></label><button>Post</button></form></div></section>}
      {(data ?? []).length ? (data ?? []).map((a: any) => <section className="panel" key={a.id}><div className="panel-head"><h2>{a.title}</h2><span className="meta">{new Date(a.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' })}</span></div><div className="panel-body"><p>{a.body}</p>{mgr && <form action={remove} style={{ marginTop: 10 }}><input type="hidden" name="id" value={a.id} /><button className="ghost sm danger">Remove</button></form>}</div></section>) : <p className="empty">No announcements yet.</p>}
    </div>
  )
}
