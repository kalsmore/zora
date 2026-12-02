import { revalidatePath } from 'next/cache'
import { Status, BackLink } from '@/components/ui'
import { redirect } from 'next/navigation'
import { me } from '@/lib/db'
import { fmt } from '@/lib/readiness'
import { must, back } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'Zova-Log' }

async function review(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const id = String(fd.get('id')), path = `/tlogs/${encodeURIComponent(id)}`
  if (m.role !== 'rn' && m.role !== 'owner') back(path, 'Only an RN or the owner can sign off a Zova-Log.')
  // Signed off once: a second click, or a second RN at the same time, cannot replace the first reviewer, time or comment.
  must(await sb.from('tlogs').update({ reviewed_by: m.id, reviewed_at: new Date().toISOString(), review_comment: String(fd.get('comment') ?? '').trim().slice(0, 2000) || null }).eq('id', id).is('reviewed_at', null).select('time_entry_id'),
    path, 'The review was not saved. It may already have been signed off; refresh to see who reviewed it.', { rows: true })
  const { data: t } = await sb.from('tlogs').select('time_entry_id').eq('id', id).maybeSingle()
  if (t?.time_entry_id) must(await sb.from('service_notes').update({ rn_reviewed_by: m.id, rn_reviewed_at: new Date().toISOString() }).eq('time_entry_id', t.time_entry_id).is('rn_reviewed_at', null),
    path, 'The Zova-Log is signed off, but its visit note was not marked reviewed. Open the note and sign it off there.')
  revalidatePath(path); back(path, undefined, 'Signed off.')
}

export default async function Tlog({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { id } = await params, sp = await searchParams
  const { sb, me: m } = await me()
  const { data: t } = await sb.from('tlogs').select('*, clients(full_name), author:staff!entered_by(full_name,role), reviewer:staff!reviewed_by(full_name)').eq('id', id).maybeSingle()
  if (!t) redirect('/tlogs')
  await sb.rpc('log_read', { t: 'tlogs', rid: id })
  const files = await Promise.all((t.files as string[]).map(async (p) => ({
    name: p.split('/').pop()!.replace(/^[0-9a-f-]{36}-/, ''),
    url: (await sb.storage.from('tlog').createSignedUrl(p, 300)).data?.signedUrl,
  })))
  const row = (l: string, v: React.ReactNode) => <><span className="lbl">{l}</span><span>{v || '—'}</span></>
  return (
    <>
    <BackLink href="/tlogs" label="All Zova-Logs" />
    <Flash q={sp} />
    <section className="card tlog">
      <h1>Zova-Log</h1>
      <div className="form-grid">
        {row('Individual', (t.clients as any)?.full_name)}
        {row('Entered By', `${(t.author as any)?.full_name ?? ''} · ${fmt(t.entered_at)}`)}
        {row('Type', t.types.join(', '))}
        {row('Notification Level', t.level)}
        {row('Summary', <strong>{t.summary}</strong>)}
        {row('Description', <span style={{ whiteSpace: 'pre-wrap' }}>{t.description}</span>)}
        {row('Reporter', t.reporter)}
        {row('Reported On', t.reported_on && fmt(t.reported_on))}
      </div>
      {files.length > 0 && <h2>Attachment(s)</h2>}
      {files.map((f) => f.url && (
        <figure key={f.url} style={{ margin: '0 0 1rem' }}>
          <figcaption><a href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a></figcaption>
          {/\.(png|jpe?g|gif|webp|heic)$/i.test(f.name) ? <img src={f.url} alt={f.name} style={{ maxWidth: '100%', maxHeight: 480 }} />
            : /\.pdf$/i.test(f.name) ? <iframe src={f.url} title={f.name} style={{ width: '100%', height: 600, border: '1px solid var(--line)' }} /> : null}
        </figure>
      ))}
      <h2>RN / management review</h2>
      {t.reviewed_at ? <p><Status color="green" label="Reviewed" /> by {(t.reviewer as any)?.full_name} on {fmt(t.reviewed_at)}{t.review_comment && <>: {t.review_comment}</>}</p>
        : m.role === 'rn' || m.role === 'owner' ? (
          <form action={review} className="row"><input type="hidden" name="id" value={id} /><label>Comment<input name="comment" /></label><button>Mark reviewed</button></form>
        ) : <p><Status color="yellow" label="Waiting for RN review" /></p>}
    </section>
    </>
  )
}
