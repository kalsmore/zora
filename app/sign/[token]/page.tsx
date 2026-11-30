import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { randomUUID } from 'node:crypto'
import { signerByToken, event, client, finalize, agencyName, BUCKET } from '@/lib/esign'
import { CONSENT, hashToken, isPng, MAX_SIG_BYTES } from '@/lib/esign-core'
import { allow, signLimit } from '@/lib/throttle'
import { logErr } from '@/lib/redact'
import { fmt } from '@/lib/readiness'
import { SignerView, type Submission } from '@/components/esign/SignerView'
import '@/components/esign/esign.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sign document', robots: { index: false, follow: false } }

const REASON: Record<string, string> = { 'already signed': 'You have already signed this document.', 'link expired': 'This link has expired. Ask the sender for a new one.', 'link revoked': 'This link was cancelled by the sender. Ask them for a new one.', 'link not valid': 'This link is no longer valid. Check your email for the newest link.', missing: 'A required field is empty.' }

// The signer's one action. Everything is re-checked on the server; esign_submit() does the claim and the field writes in
// one transaction, so a link can be used once only.
async function submitSigning(token: string, sub: Submission): Promise<string | null> {
  'use server'
  const x = await signerByToken(token)
  if (!x || x.state !== 'ok') return 'This signing link is no longer valid. Reload the page.'
  const { s, e, a } = x
  if (!(await allow('sign', s.id, 10))) return 'Too many tries. Wait ten minutes and try again.'
  if (sub?.consent !== true) return 'Tick the box to agree to sign electronically.'
  const uploaded: string[] = []
  const put = async (kind: string, dataUrl: unknown) => {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
    if (!m) return null
    const bytes = Buffer.from(m[1], 'base64')
    if (!isPng(bytes) || bytes.length > MAX_SIG_BYTES) return null
    const path = `${e.org_id}/${e.id}/sig/${s.id}-${kind}-${randomUUID()}.png`
    const { error } = await a.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/png', upsert: false })
    if (error) return null
    uploaded.push(path)
    return path
  }
  const [sig, ini] = [await put('signature', sub.signature), await put('initials', sub.initials)]
  const { data: fields } = await a.from('esign_fields').select('id,kind').eq('signer_id', s.id)
  const values = Object.fromEntries((fields ?? []).map((f) => [f.id, f.kind === 'signature' ? { image: sig } : f.kind === 'initials' ? { image: ini } : { text: String(sub.text?.[f.id] ?? '').slice(0, 200) }]))
  const c = await client()
  const { data: left, error } = await a.rpc('esign_submit', { p_signer: s.id, p_hash: hashToken(token), p_values: values, p_ip: c.ip, p_ua: c.ua, p_consent: CONSENT })
  if (error) {
    if (uploaded.length) await a.storage.from(BUCKET).remove(uploaded)
    const k = Object.keys(REASON).find((r) => error.message.includes(r))
    if (!k) logErr('esign submit', error)
    return k ? REASON[k] : 'Signing did not go through. Try again.'
  }
  if (left === 0) after(() => finalize(a, e.id).catch((err) => logErr('esign finalize', err)))
  redirect(`/sign/${token}`)
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="es-public"><div className="es-card stack" style={{ gap: 10 }}><h1>{title}</h1>{children}</div></main>
}

export default async function Sign({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!(await signLimit())) return <Notice title="Too many requests"><p>Wait ten minutes, then open the link again.</p></Notice>
  const x = await signerByToken(token)
  if (!x) return <Notice title="This link is not valid"><p>Check that you opened the newest link from your email. If it still does not work, ask the sender for a new one.</p></Notice>
  const { s, e, a, state } = x
  const agency = await agencyName(a)
  if (state === 'signed') {
    const { data: me } = await a.from('esign_signers').select('signed_at').eq('id', s.id).single()
    return <Notice title="Thank you, you have signed"><p>You signed “{e.title}” for {agency}{me?.signed_at ? ` on ${fmt(me.signed_at)}` : ''}.</p><p>When everyone has signed, we email you a link to download the finished copy. This signing link no longer opens the document.</p></Notice>
  }
  if (state !== 'ok') {
    await event(a, e.id, 'link_refused', { signer_id: s.id, detail: { reason: state } }).catch(() => null)
    return <Notice title={state === 'expired' ? 'This link has expired' : state === 'revoked' ? 'This link was cancelled' : 'This document is no longer available'}>
      <p>{state === 'voided' ? `${agency} withdrew “${e.title}”, so it cannot be signed.` : `Ask ${agency} to send you a new link for “${e.title}”.`}</p></Notice>
  }
  const { data: fields } = await a.from('esign_fields').select('id,signer_id,kind,page,x,y,w,h,required').eq('envelope_id', e.id)
  return (
    <main className="es-public">
      <header className="es-card stack" style={{ gap: 6 }}>
        <small className="muted">{agency} asks you to sign</small>
        <h1>{e.title}</h1>
        {e.message && <p className="es-message">{e.message}</p>}
        <p className="muted">Signing as {s.name} ({s.email}). Review the document, fill the highlighted fields, then press Finish. {e.expires_at ? `This link works until ${fmt(e.expires_at)}.` : ''}</p>
      </header>
      <SignerView token={token} fileUrl={`/sign/${token}/file`} signerName={s.name} consentText={CONSENT} submit={submitSigning}
        fields={(fields ?? []).map((f) => ({ id: f.id, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required, mine: f.signer_id === s.id }))} />
    </main>
  )
}
