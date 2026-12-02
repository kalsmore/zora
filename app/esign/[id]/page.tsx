import Link from 'next/link'
import { BackLink } from '@/components/ui'
import { notFound, redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { esignManager, event, mailLink, finalize } from '@/lib/esign'
import { fl, unfl } from '@/lib/flash'
import { fmt } from '@/lib/readiness'
import { logErr } from '@/lib/redact'
import { saveDraft, sendEnvelope } from '../actions'
import { EnvelopeEditor } from '@/components/esign/EnvelopeEditor'
import { DISPLAY, displayStatus } from '@/lib/esign-core'
import '@/components/esign/esign.css'
import { saved } from '@/lib/saved'

export const metadata = { title: 'E-signature document' }

const back = (id: string, t: string, ok = false): never => redirect(`/esign/${id}?${ok ? 'ok' : 'err'}=${fl(t)}`)

async function load(id: string) {
  const x = await esignManager()
  const { data: e } = await x.a.from('esign_envelopes').select('*').eq('id', id).maybeSingle()
  return { ...x, e }
}

// A personal link stops working at once. The signer can be sent a new one with "Send new link".
async function revoke(fd: FormData) {
  'use server'
  const id = String(fd.get('id')), sid = String(fd.get('signer'))
  const { a, me, e } = await load(id)
  if (!e || e.status !== 'sent') back(id, 'Links can be revoked only while the document is out for signature.')
  const { data } = await a.from('esign_signers').update({ token_revoked_at: new Date().toISOString() }).eq('id', sid).eq('envelope_id', id).neq('status', 'signed').is('token_revoked_at', null).select('id')
  if (!data?.length) back(id, 'That link was already revoked or used.')
  await event(a, id, 'revoked', { signer_id: sid, actor: me.id })
  revalidatePath(`/esign/${id}`); back(id, 'Link revoked. It no longer opens the document.', true)
}

// New link by email; the previous one stops working. An expired document gets 14 more days.
async function resend(fd: FormData) {
  'use server'
  const id = String(fd.get('id')), sid = String(fd.get('signer'))
  const { a, me, e } = await load(id)
  if (!e || e.status !== 'sent') back(id, 'New links can be sent only while the document is out for signature.')
  const { data: s } = await a.from('esign_signers').select('id,name,email,status').eq('id', sid).eq('envelope_id', id).maybeSingle()
  if (!s || s.status === 'signed') back(id, 'That person has already signed.')
  const extend = !e!.expires_at || Date.parse(e!.expires_at) < Date.now() + 864e5
  if (extend) await saved(a.from('esign_envelopes').update({ expires_at: new Date(Date.now() + 14 * 864e5).toISOString() }).eq('id', id).eq('status', 'sent'), 'esign_envelopes update')
  const ok = await mailLink(a, e!, s!, true).catch(() => false)
  await event(a, id, 'resent', { signer_id: sid, actor: me.id, detail: { emailed: ok, extended_14_days: extend } })
  revalidatePath(`/esign/${id}`); back(id, ok ? `New link emailed to ${s!.email}. The old link no longer works.` : 'A new link was made but the email could not be sent. Try again.', ok)
}

async function voidIt(fd: FormData) {
  'use server'
  const id = String(fd.get('id')), reason = String(fd.get('reason') ?? '').trim().slice(0, 500)
  const { a, me, e } = await load(id)
  if (!e || !['draft', 'sent', 'finalizing'].includes(e.status)) back(id, 'This document cannot be voided.')
  if (reason.length < 3) back(id, 'Give a short reason for voiding.')
  const { data } = await a.from('esign_envelopes').update({ status: 'voided', voided_at: new Date().toISOString(), void_reason: reason }).eq('id', id).in('status', ['draft', 'sent', 'finalizing']).select('id')
  if (!data?.length) back(id, 'The document changed meanwhile. Reload and try again.')
  await event(a, id, 'voided', { actor: me.id, detail: { reason } })
  revalidatePath(`/esign/${id}`); back(id, 'Voided. All signing links stopped working.', true)
}

async function retry(fd: FormData) {
  'use server'
  const id = String(fd.get('id'))
  const { a } = await load(id)
  try { await finalize(a, id) } catch (err) {
    // Our own reasons are plain sentences written for staff; anything else (a library error) stays in the server log only.
    const m = (err as Error)?.message ?? ''
    if (!/^The (original|finished|stored)|^A signature image/.test(m)) logErr('esign finalize', err)
    back(id, /^The (original|finished|stored)|^A signature image/.test(m) ? m : 'The signed PDF could not be built. Try again; if it keeps failing, contact support.')
  }
  revalidatePath(`/esign/${id}`); back(id, 'Finished. The signed document is ready.', true)
}

const EVENT: Record<string, string> = { created: 'Document uploaded', fields_saved: 'Signers and fields saved', sent: 'Sent', viewed: 'Opened the document', signed: 'Signed', revoked: 'Link revoked', resent: 'New link sent', reminded: 'Automatic reminder sent',voided: 'Voided', completed: 'Completed', downloaded: 'Downloaded', copy_sent: 'Signed copy emailed', link_refused: 'Used a dead link' }

export default async function Envelope({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string; mailfail?: string }> }) {
  const { id } = await params, q = await searchParams
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const { a, e } = await load(id)
  if (!e) notFound()
  const [{ data: signers }, { data: fields }, { data: events }, { data: staff }] = await Promise.all([
    a.from('esign_signers').select('id,name,email,position,status,token_revoked_at,viewed_at,signed_at,sign_ip').eq('envelope_id', id).order('position'),
    a.from('esign_fields').select('id,signer_id,kind,page,x,y,w,h,required').eq('envelope_id', id),
    a.from('esign_events').select('id,at,event,ip,user_agent,signer_id,actor,detail').eq('envelope_id', id).order('at', { ascending: false }),
    a.from('staff').select('id,full_name'),
  ])
  const err = unfl(q.err), ok = unfl(q.ok), st = DISPLAY[displayStatus(e, signers ?? [])]
  const who = (ev: { signer_id: string | null; actor: string | null }) => (signers ?? []).find((s) => s.id === ev.signer_id)?.name ?? (staff ?? []).find((s) => s.id === ev.actor)?.full_name ?? 'System'
  const head = (<>
    <BackLink href="/esign" label="All documents" />
    <header className="page-head"><div><h1>{e.title}</h1><p><span className={`pill ${st[1]}`}>{st[0]}</span> · created {fmt(e.created_at)}{e.expires_at && e.status === 'sent' ? ` · links expire ${fmt(e.expires_at)}` : ''} · <Link href="/esign">All documents</Link></p></div>
      <div className="row"><a className="es-btn ghost" href={`/esign/${id}/file?kind=original&dl=1`}>Download original</a>{e.status === 'completed' && <a className="es-btn" href={`/esign/${id}/file?kind=final&dl=1`}>Download signed PDF</a>}</div></header></>
  )
  const flash = <>{err && <p role="alert" className="err">{err}</p>}{ok && <p role="status" className="status green lg">{ok}</p>}{q.mailfail && <p role="alert" className="err">Sent, but the email to {q.mailfail} failed. Use “Send new link” for them.</p>}</>

  if (e.status === 'draft') return (
    <div className="stack">{head}{flash}
      <EnvelopeEditor envelopeId={id} fileUrl={`/esign/${id}/file?kind=original`} pages={(e.pages as unknown[]).length} save={saveDraft} send={sendEnvelope}
        initialSigners={(signers ?? []).map((s) => ({ key: s.id, name: s.name, email: s.email }))}
        initialFields={(fields ?? []).map((f) => ({ id: f.id, signer: f.signer_id, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required }))} />
      <VoidForm id={id} />
    </div>
  )

  return (
    <div className="stack">{head}{flash}
      {e.status === 'voided' && <p className="status lg" role="note">Voided {e.voided_at ? fmt(e.voided_at) : ''}: {e.void_reason}</p>}
      {e.status === 'finalizing' && <form action={retry} className="status yellow lg row"><input type="hidden" name="id" value={id} /><span className="grow">Everyone has signed. The signed PDF is being prepared.</span><button className="sm">Finish now</button></form>}
      <section className="panel"><div className="panel-head"><h2>Signers</h2><span className="meta">{(signers ?? []).filter((s) => s.status === 'signed').length} of {signers?.length ?? 0} signed</span></div><div className="panel-body table-wrap">
        <table><thead><tr><th>Signer</th><th>Status</th><th>Opened</th><th>Signed</th><th>IP address</th>{e.status === 'sent' && <th>Link</th>}</tr></thead><tbody>
          {(signers ?? []).map((s) => (
            <tr key={s.id}><td><strong>{s.name}</strong><br /><small className="muted">{s.email}</small></td>
              <td>{s.status === 'signed' ? 'Signed' : s.token_revoked_at ? 'Link revoked' : s.status === 'viewed' ? 'Opened' : 'Not opened'}</td>
              <td>{s.viewed_at ? fmt(s.viewed_at) : '—'}</td><td>{s.signed_at ? fmt(s.signed_at) : '—'}</td><td>{s.sign_ip ?? '—'}</td>
              {e.status === 'sent' && <td>{s.status !== 'signed' && <div className="row">
                <form action={resend}><input type="hidden" name="id" value={id} /><input type="hidden" name="signer" value={s.id} /><button className="sm ghost">Send new link</button></form>
                {!s.token_revoked_at && <form action={revoke}><input type="hidden" name="id" value={id} /><input type="hidden" name="signer" value={s.id} /><button className="sm ghost danger">Revoke link</button></form>}</div>}</td>}
            </tr>))}
        </tbody></table>
      </div></section>
      <section className="panel"><div className="panel-head"><h2>Audit trail</h2><span className="meta">Every view, signature and change, newest first</span></div><div className="panel-body table-wrap">
        <table><thead><tr><th>Date and time (Central)</th><th>Event</th><th>By</th><th>IP address</th><th>Device</th></tr></thead><tbody>
          {(events ?? []).map((ev) => (
            <tr key={ev.id}><td><time dateTime={ev.at}>{fmt(ev.at)}</time><br /><small className="muted">{new Date(ev.at).toISOString().replace('T', ' ').slice(0, 19)} UTC</small></td>
              <td>{EVENT[ev.event] ?? ev.event}{ev.event === 'link_refused' && ev.detail?.reason ? ` (${ev.detail.reason})` : ''}{ev.event === 'downloaded' && ev.detail?.file ? ` (${ev.detail.file})` : ''}</td>
              <td>{who(ev)}</td><td>{ev.ip ?? '—'}</td><td className="es-ua">{ev.user_agent ?? '—'}</td></tr>))}
        </tbody></table>
      </div></section>
      <section className="panel"><div className="panel-body"><p className="muted">Original document fingerprint (SHA-256): <code>{e.original_sha256}</code>{e.final_sha256 && <><br />Signed document fingerprint: <code>{e.final_sha256}</code></>}</p></div></section>
      {['sent', 'finalizing'].includes(e.status) && <VoidForm id={id} />}
    </div>
  )
}

function VoidForm({ id }: { id: string }) {
  return (
    <details className="panel"><summary className="panel-head"><h2>Void this document</h2></summary><div className="panel-body">
      <form action={voidIt} className="row" style={{ alignItems: 'end' }}><input type="hidden" name="id" value={id} />
        <label className="grow">Reason (kept in the audit trail)<input name="reason" required minLength={3} maxLength={500} /></label><button className="ghost danger">Void</button></form>
    </div></details>
  )
}
