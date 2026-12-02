import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { fl, unfl } from '@/lib/flash'
import { me, isManager, mine } from '@/lib/db'

export const metadata = { title: 'Office messages' }

async function send(fd: FormData) {
  'use server'
  const { me: m } = await me()
  const body = String(fd.get('body') ?? '').trim().slice(0, 2000)
  const fail = (t: string) => redirect(`/messages?err=${fl(t)}`)
  if (!body) fail('Write a message first.')
  const thread = String(fd.get('thread') ?? '')
  const a = (await mine())
  let error: unknown = null
  if (thread) {
    const { data: t } = await a.from('messages').select('staff_id,subject').eq('thread_id', thread).limit(1).maybeSingle()
    if (!t || (!isManager(m) && t.staff_id !== m.id)) fail('That conversation was not found.')
    ;({ error } = await a.from('messages').insert({ thread_id: thread, staff_id: t!.staff_id, subject: t!.subject, body, from_office: isManager(m) }))
  } else if (isManager(m)) {
    // The office starts a thread with one active caregiver in this agency.
    const to = String(fd.get('to') ?? '')
    const { data: c } = to ? await a.from('staff').select('id').eq('id', to).eq('active', true).maybeSingle() : { data: null }
    if (!c) fail('Pick who the message is for.')
    const subject = String(fd.get('subject') ?? '').trim().slice(0, 80) || 'Message from the office'
    ;({ error } = await a.from('messages').insert({ staff_id: to, subject, body, from_office: true }))
  } else {
    const subject = String(fd.get('subject') ?? '').trim().slice(0, 80) || 'Message to the office'
    ;({ error } = await a.from('messages').insert({ staff_id: m.id, subject, body, from_office: false }))
  }
  if (error) fail('The message was not sent. Try again.')
  revalidatePath('/messages')
}

export default async function Messages({ searchParams }: { searchParams: Promise<{ t?: string; err?: string }> }) {
  const sp = await searchParams, want = sp.t, err = unfl(sp.err)
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const { data: people } = mgr ? await sb.from('staff').select('id,full_name').eq('active', true).eq('role', 'contractor').order('full_name') : { data: [] as { id: string; full_name: string }[] }
  const { data } = await sb.from('messages').select('id,thread_id,subject,body,from_office,created_at,read_at,staff(full_name)').order('created_at')
  const threads = new Map<string, any[]>(); (data ?? []).forEach((x: any) => threads.set(x.thread_id, [...(threads.get(x.thread_id) ?? []), x]))
  const list = [...threads.values()].sort((a, b) => b.at(-1).created_at.localeCompare(a.at(-1).created_at))
  const sel = list.find((l) => l[0].thread_id === want) ?? list[0]
  const theirs = (x: any) => (mgr ? !x.from_office : x.from_office)
  if (sel?.some((x: any) => theirs(x) && !x.read_at)) await (await mine()).from('messages').update({ read_at: new Date().toISOString() }).eq('thread_id', sel[0].thread_id).is('read_at', null).eq('from_office', !mgr)
  const unread = (l: any[]) => l.filter((x) => theirs(x) && !x.read_at && l !== sel).length
  const t = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Office messages</h1><p>Caregiver-to-office threads. These are not a monitored emergency line: for an emergency, call 911.</p></div></header>
      {err && <p role="alert" className="err">{err}</p>}
      {!mgr && <section className="panel"><div className="panel-head"><h2>New message to the office</h2></div><div className="panel-body"><form action={send} className="row"><label>Subject<input name="subject" maxLength={80} /></label><label className="grow">Message<input name="body" required maxLength={2000} /></label><button>Send</button></form></div></section>}
      {mgr && <section className="panel"><div className="panel-head"><h2>New message to a caregiver</h2></div><div className="panel-body"><form action={send} className="row"><label>To<select name="to" required defaultValue=""><option value="" disabled>Choose a caregiver</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label><label>Subject<input name="subject" maxLength={80} /></label><label className="grow">Message<input name="body" required maxLength={2000} /></label><button>Send</button></form></div></section>}
      <section className="panel"><div className="threads">
        <div className="list">{list.length ? list.map((l) => <Link key={l[0].thread_id} href={`/messages?t=${l[0].thread_id}`} aria-current={l === sel ? 'page' : undefined}><b>{mgr ? (l[0].staff as any)?.full_name : l[0].subject}</b>{unread(l) > 0 && <span className="unread">{unread(l)}</span>}<small>{mgr ? l[0].subject + ' · ' : ''}{l.at(-1).body}</small></Link>) : <p className="empty" style={{ margin: 16 }}>No messages yet.</p>}</div>
        <div className="pane">{sel ? <>
          <div><b>{sel[0].subject}</b><div className="muted">{(sel[0].staff as any)?.full_name}</div></div>
          {sel.map((x: any) => <div key={x.id} className={`bubble${x.from_office === mgr ? ' me' : ''}`}>{x.body}<small>{x.from_office ? 'Office' : (x.staff as any)?.full_name} · {t(x.created_at)}</small></div>)}
          <form action={send} className="row"><input type="hidden" name="thread" value={sel[0].thread_id} /><input name="body" className="grow" placeholder="Reply…" aria-label="Reply" required maxLength={2000} /><button>Send</button></form>
        </> : <p className="muted">Pick a thread.</p>}</div>
      </div></section>
    </div>
  )
}
