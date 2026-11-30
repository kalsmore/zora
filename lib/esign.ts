import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { admin, adminFor, me, isManager } from './db'
import { hashToken, linkState, looksLikeToken, newToken, ansi, reminderDue } from './esign-core'
import { sha256, stampPdf } from './esign-pdf'
import { sendMail } from './invite'
import { siteUrl } from './site'
import { brand } from './brand'
import { logErr } from './redact'

// Server side of e-signatures. Staff use esignManager() (session + manager role, every query scoped to their agency);
// signers have no login, so signerByToken() finds them by the hash of their link and then scopes to that agency.

type Scoped = ReturnType<typeof adminFor>
export const BUCKET = 'esign'

export async function esignManager() {
  const x = await me()
  if (!isManager(x.me)) redirect('/')
  return { ...x, a: adminFor(x.me.org_id) }
}

// Same header order as the sign-in limiter (lib/throttle.ts): Vercel sets x-vercel-forwarded-for itself.
export async function client() {
  const h = await headers()
  const ip = h.get('x-vercel-forwarded-for') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  return { ip: ip?.slice(0, 64) ?? null, ua: h.get('user-agent')?.slice(0, 300) ?? null }
}

export async function event(a: Scoped, envelope_id: string, ev: string, o: { signer_id?: string | null; actor?: string | null; detail?: Record<string, unknown> } = {}) {
  const c = await client()
  const { error } = await a.from('esign_events').insert({ envelope_id, event: ev, signer_id: o.signer_id ?? null, actor: o.actor ?? null, detail: o.detail ?? null, ip: c.ip, user_agent: c.ua })
  if (error) throw new Error('The audit trail could not be written, so nothing was done.')
}

export async function signerByToken(token: string) {
  if (!looksLikeToken(token)) return null
  const { data: s } = await admin().from('esign_signers').select('id,org_id,envelope_id,name,email,status,token_revoked_at,viewed_at').eq('token_hash', hashToken(token)).maybeSingle()
  if (!s) return null
  const a = adminFor(s.org_id)
  const { data: e } = await a.from('esign_envelopes').select('id,org_id,title,message,status,expires_at,pages,original_path,created_by').eq('id', s.envelope_id).single()
  if (!e) return null
  return { s, e, a, state: linkState(e, s) }
}

// The separate link in the "completed" email: downloads the finished copy, nothing else.
export async function copyByToken(token: string) {
  if (!looksLikeToken(token)) return null
  const { data: s } = await admin().from('esign_signers').select('id,org_id,envelope_id,copy_expires_at').eq('copy_hash', hashToken(token)).maybeSingle()
  if (!s || !s.copy_expires_at || Date.parse(s.copy_expires_at) <= Date.now()) return null
  const a = adminFor(s.org_id)
  const { data: e } = await a.from('esign_envelopes').select('id,title,status,final_path').eq('id', s.envelope_id).single()
  return e?.status === 'completed' && e.final_path ? { s, e, a } : null
}

export async function agencyName(a: Scoped) { return (await brand(a)).agency }

// Issues a fresh link (the old one stops working) and emails it.
export async function mailLink(a: Scoped, env: { id: string; title: string; message: string | null }, signer: { id: string; name: string; email: string }, resend = false) {
  const { token, hash } = newToken()
  const { error } = await a.from('esign_signers').update({ token_hash: hash, token_revoked_at: null }).eq('id', signer.id)
  if (error) throw new Error('The signing link could not be created.')
  const url = `${await siteUrl()}/sign/${token}`, agency = await agencyName(a)
  const sent = await sendMail(signer.email, `${resend ? 'Reminder: p' : 'P'}lease sign: ${env.title}`,
    `Hello ${signer.name},\n\n${agency} asks you to review and sign "${env.title}".${env.message ? `\n\nMessage from ${agency}:\n${env.message}` : ''}\n\nOpen the document and sign (phone or computer):\n${url}\n\nThis link is only for you. Do not forward it. It stops working once you sign, when it expires, or if ${agency} cancels it.\n\nIf you were not expecting this, ignore this email.`)
  return sent
}

const iso = (t: string | null) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : null)

// All signers are done: build the finished PDF from the untouched original, store it next to it, mark the envelope
// completed, and email everyone a download link. Safe to run again: it only acts on an envelope still "finalizing".
export async function finalize(a: Scoped, envelopeId: string) {
  const { data: e } = await a.from('esign_envelopes').select('id,org_id,title,status,original_path,original_sha256,created_by').eq('id', envelopeId).single()
  if (!e || e.status !== 'finalizing') return
  const [{ data: signers }, { data: fields }, { data: events }] = await Promise.all([
    a.from('esign_signers').select('id,name,email,signed_at,sign_ip').eq('envelope_id', e.id).order('position'),
    a.from('esign_fields').select('page,x,y,w,h,kind,value,image_path').eq('envelope_id', e.id),
    a.from('esign_events').select('at,event,ip,signer_id,actor').eq('envelope_id', e.id).order('at'),
  ])
  const { data: blob } = await a.storage.from(BUCKET).download(e.original_path)
  if (!blob) throw new Error('The original document could not be opened.')
  const original = new Uint8Array(await blob.arrayBuffer())
  if (sha256(original) !== e.original_sha256) throw new Error('The stored original no longer matches its fingerprint. Nothing was signed into it.')
  const images = new Map<string, Uint8Array>()
  for (const f of fields ?? []) if (f.image_path && !images.has(f.image_path)) {
    const { data: img } = await a.storage.from(BUCKET).download(f.image_path)
    if (!img) throw new Error('A signature image is missing.')
    images.set(f.image_path, new Uint8Array(await img.arrayBuffer()))
  }
  const { data: staff } = await a.from('staff').select('id,full_name,email')
  const who = (ev: { signer_id: string | null; actor: string | null }) => (signers ?? []).find((s) => s.id === ev.signer_id)?.name ?? (staff ?? []).find((s) => s.id === ev.actor)?.full_name ?? 'system'
  const agency = await agencyName(a)
  const out = await stampPdf(original, (fields ?? []).map((f) => ({ ...f, image: f.image_path ? images.get(f.image_path) : null })), {
    envelopeId: e.id, title: e.title, agency, originalSha256: e.original_sha256,
    finalNote: 'Each signer opened a personal one-time link sent to the email address shown and agreed to sign electronically.',
    signers: (signers ?? []).map((s) => ({ name: s.name, email: s.email, signedAt: iso(s.signed_at), ip: s.sign_ip })),
    events: (events ?? []).map((ev) => ({ at: iso(ev.at)!, event: ev.event, who: who(ev), ip: ev.ip })),
  })
  const path = `${e.org_id}/${e.id}/final-${Date.now()}.pdf`
  const up = await a.storage.from(BUCKET).upload(path, out, { contentType: 'application/pdf', upsert: false })
  if (up.error) throw new Error('The finished document could not be stored.')
  const { data: done } = await a.from('esign_envelopes').update({ status: 'completed', final_path: path, final_sha256: sha256(out), completed_at: new Date().toISOString() }).eq('id', e.id).eq('status', 'finalizing').select('id')
  if (!done?.length) { await a.storage.from(BUCKET).remove([path]); return } // another run finished first
  await a.from('esign_events').insert({ envelope_id: e.id, event: 'completed', detail: { final_sha256: sha256(out) } })
  const base = await siteUrl()
  for (const s of signers ?? []) {
    const { token, hash } = newToken()
    await a.from('esign_signers').update({ copy_hash: hash, copy_expires_at: new Date(Date.now() + 30 * 864e5).toISOString() }).eq('id', s.id)
    const ok = await sendMail(s.email, `Completed: ${e.title}`, `Hello ${s.name},\n\nEveryone has signed "${e.title}" for ${agency}.\n\nDownload your signed copy (link works for 30 days):\n${base}/sign/copy/${token}\n\nKeep the file for your records.`)
    await a.from('esign_events').insert({ envelope_id: e.id, signer_id: s.id, event: 'copy_sent', detail: { emailed: ok } })
  }
  const owner = (staff ?? []).find((s) => s.id === e.created_by)
  if (owner?.email) await sendMail(owner.email, `Completed: ${e.title}`, `All signers have signed "${ansi(e.title)}". Download the finished document in ZovaVera: ${base}/esign/${e.id}`).catch((x) => logErr('esign owner mail', x))
}

// Automatic reminders, run by the 15-minute job (/api/agent). Every agency's documents: the first query is across agencies
// on purpose (a scheduled job, no session), and every write after it is scoped to that document's own agency.
// A reminder carries a fresh link (only hashes are stored, so the old one cannot be re-sent); the old link stops working.
export async function remindDue(now = Date.now(), max = 40): Promise<number> {
  const { data: envs } = await admin().from('esign_envelopes').select('id,org_id,title,message,sent_at,expires_at').eq('status', 'sent').gt('expires_at', new Date(now).toISOString()).limit(500)
  let sent = 0
  for (const e of envs ?? []) {
    if (sent >= max) break
    const a = adminFor(e.org_id)
    const [{ data: signers }, { data: past }] = await Promise.all([
      a.from('esign_signers').select('id,name,email').eq('envelope_id', e.id).neq('status', 'signed').is('token_revoked_at', null),
      a.from('esign_events').select('signer_id,at').eq('envelope_id', e.id).eq('event', 'reminded'),
    ])
    for (const s of signers ?? []) {
      const mine = (past ?? []).filter((p) => p.signer_id === s.id).map((p) => Date.parse(p.at))
      if (!reminderDue(Date.parse(e.sent_at), Date.parse(e.expires_at), mine.length, mine.length ? Math.max(...mine) : null, now)) continue
      const ok = await mailLink(a, e, s, true).catch(() => false)
      await a.from('esign_events').insert({ envelope_id: e.id, signer_id: s.id, event: 'reminded', detail: { automatic: true, emailed: ok } })
      if (ok) sent++
      if (sent >= max) break
    }
  }
  return sent
}
