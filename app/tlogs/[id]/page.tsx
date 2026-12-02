import { revalidatePath } from 'next/cache'
import { Status, BackLink } from '@/components/ui'
import { redirect } from 'next/navigation'
import { me } from '@/lib/db'
import { fmt } from '@/lib/readiness'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Zova-Log' }

async function review(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (m.role !== 'rn' && m.role !== 'owner') return
  const id = String(fd.get('id'))
  await saved(sb.from('tlogs').update({ reviewed_by: m.id, reviewed_at: new Date().toISOString(), review_comment: String(fd.get('comment') ?? '').trim() || null }).eq('id', id), 'tlogs update')
  const { data: t } = await sb.from('tlogs').select('time_entry_id').eq('id', id).maybeSingle()
  if (t?.time_entry_id) await saved(sb.from('service_notes').update({ rn_reviewed_by: m.id, rn_reviewed_at: new Date().toISOString() }).eq('time_entry_id', t.time_entry_id), 'service_notes update')
  revalidatePath(`/tlogs/${id}`)
}

export default async function Tlog({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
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
