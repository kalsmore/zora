import { alertHighTlog } from '@/lib/alerts'
import { redirect } from 'next/navigation'
import { me, mine } from '@/lib/db'
import { chicagoToISO, fmt } from '@/lib/readiness'
import { TYPES, saveFiles } from '@/lib/tlog'
import { back } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'New Zova-Log' }

async function submit(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const entry = String(fd.get('entry') ?? '')
  const retry = entry ? `/tlogs/new?entry=${encodeURIComponent(entry)}&error=` : '/tlogs/new?error='
  const types = fd.getAll('types').map(String).filter((t) => TYPES.includes(t))
  const summary = String(fd.get('summary') ?? '').trim()
  if (!types.length || !summary) redirect(`${retry}1`)
  const up = await saveFiles(sb, m.id, fd)
  if ('error' in up) redirect(`${retry}${up.error}`)
  const files = up.files
  const reported = String(fd.get('reported_on') ?? '')
  let client_id = String(fd.get('client_id'))
  if (entry) { // written right after a visit: the visit decides the client
    const { data: v } = await sb.from('time_entries').select('client_id').eq('id', entry).maybeSingle()
    if (!v) redirect(`${retry}1`)
    client_id = v.client_id
  }
  const { data, error } = await sb.from('tlogs').insert({
    client_id, time_entry_id: entry || null, entered_by: m.id, types, summary, files,
    level: String(fd.get('level') ?? 'Low'),
    description: String(fd.get('description') ?? '').trim() || null,
    reporter: String(fd.get('reporter') ?? '').trim() || null,
    reported_on: reported ? chicagoToISO(reported) : null,
  }).select('id').single()
  if (error || !data) redirect(`${retry}save`)
  // The visit counts as documented: the dashboard, reminders and the AI all look for this row.
  let noted = true
  if (entry) { const r = await sb.from('service_notes').insert({ time_entry_id: entry, staff_id: m.id, tasks_done: summary, note: String(fd.get('description') ?? '').trim() || summary }); noted = !r.error || r.error.code === '23505' } // 23505: the visit already had its note
  if (String(fd.get('level')) === 'High') await alertHighTlog(await mine())
  if (!noted) back(`/tlogs/${data.id}`, 'The Zova-Log was saved, but the visit is still marked as missing its note. Tell the office so they can fix it.')
  redirect(`/tlogs/${data.id}`)
}

const ERR: Record<string, string> = { '1': 'Pick at least one Type and write a Summary.', size: 'Each file must be under 25 MB.', upload: 'A file could not be uploaded. Try again.', save: 'The Zova-Log was NOT saved. Check the details and try again.' }

export default async function NewTlog({ searchParams }: { searchParams: Promise<{ error?: string; client?: string; entry?: string; err?: string; ok?: string }> }) {
  const q = await searchParams
  const { sb, me: m } = await me()
  const { data: clients } = await sb.from('clients').select('id,full_name').eq('active', true).order('full_name')
  const { data: v } = q.entry ? await sb.from('time_entries').select('client_id,clock_in,clock_out,clients(full_name)').eq('id', q.entry).maybeSingle() : { data: null }
  const vc = v && (Array.isArray(v.clients) ? v.clients[0] : v.clients)
  return (
    <>
    <section className="card tlog">
      <h1>Zova-Log <span className="muted">New</span></h1>
      {v && <p role="status" className="status green lg" style={{ marginBottom: 16 }}>Visit with {vc?.full_name} · {fmt(v.clock_in)}{v.clock_out ? `–${fmt(v.clock_out)}` : ''}. Write the Zova-Log while it’s fresh.</p>}
      <Flash q={q} />
      {q.error && <p role="alert" className="err">{ERR[q.error] ?? ERR['1']}</p>}
      <form action={submit} className="form-grid">
        <span className="lbl">Individual <b aria-hidden>*</b></span>
        {v ? <span><b>{vc?.full_name}</b><input type="hidden" name="entry" value={q.entry} /></span> : <select name="client_id" required defaultValue={q.client ?? ''} aria-label="Individual">
          <option value="" disabled>Select client</option>
          {(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
        </select>}

        <span className="lbl">Entered By</span><span>{m.full_name}, {m.role === 'rn' ? 'RN' : m.role}</span>

        <span className="lbl" id="type-l">Type <b aria-hidden>*</b></span>
        <fieldset aria-labelledby="type-l" className="checks">
          {TYPES.map((t) => <label key={t}><input type="checkbox" name="types" value={t} /> {t}</label>)}
        </fieldset>

        <span className="lbl">Notification Level</span>
        <select name="level" defaultValue="Low" aria-label="Notification Level"><option>Low</option><option>Medium</option><option>High</option></select>

        <span className="lbl">Summary <b aria-hidden>*</b></span>
        <input name="summary" required maxLength={250} aria-label="Summary" />

        <span className="lbl">Description</span>
        <span><textarea name="description" maxLength={10000} rows={8} aria-label="Description" /><span className="muted">Up to 10,000 characters</span></span>

        <span className="lbl">Reporter</span><input name="reporter" aria-label="Reporter" placeholder="Who reported it (if not you)" />
        <span className="lbl">Reported On</span><input type="datetime-local" name="reported_on" aria-label="Reported On" />

        <h2 className="span">Attachment(s)</h2>
        <span className="lbl">Document Attachment</span><input type="file" name="files" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.heic" aria-label="Document attachment" />
        <span className="lbl">Photo</span><input type="file" name="photos" multiple accept="image/*" capture="environment" aria-label="Photo" />

        <p className="muted span">Submitting signs this Zova-Log with your name and the time. It can't be edited afterwards; add a new Zova-Log for follow-ups. High level alerts the RN and management.</p>
        <span /><button>Submit</button>
      </form>
    </section>
    </>
  )
}
