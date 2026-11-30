'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { esignManager, event, mailLink } from '@/lib/esign'
import { cleanFields } from '@/lib/esign-core'
import { mailReady } from '@/lib/invite'
import type { DraftField, DraftSigner } from '@/components/esign/EnvelopeEditor'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

// Draft only: replaces the signer list and every field. Returns an error to show, or null.
export async function saveDraft(id: string, signers: DraftSigner[], fields: DraftField[]): Promise<string | null> {
  const { a, me } = await esignManager()
  const { data: e } = await a.from('esign_envelopes').select('id,status,pages').eq('id', id).maybeSingle()
  if (!e) return 'Document not found.'
  if (e.status !== 'draft') return 'This document was already sent; it can no longer be edited.'
  if (!Array.isArray(signers) || !signers.length || signers.length > 10) return 'Add between 1 and 10 signers.'
  const clean = signers.map((s) => ({ key: String(s?.key ?? ''), name: String(s?.name ?? '').trim().slice(0, 120), email: String(s?.email ?? '').trim().toLowerCase().slice(0, 254) }))
  if (clean.some((s) => !s.key || !s.name || !EMAIL.test(s.email))) return 'Every signer needs a name and a valid email.'
  if (new Set(clean.map((s) => s.email)).size !== clean.length) return 'Each signer needs a different email.'
  const ok = cleanFields(fields, (e.pages as unknown[]).length, new Set(clean.map((s) => s.key)))
  if (typeof ok === 'string') return ok
  const { error: d1 } = await a.from('esign_fields').delete().eq('envelope_id', id)
  const { error: d2 } = d1 ? { error: d1 } : await a.from('esign_signers').delete().eq('envelope_id', id)
  if (d2) return 'The draft could not be updated. Try again.'
  const { data: rows, error } = await a.from('esign_signers').insert(clean.map((s, i) => ({ envelope_id: id, name: s.name, email: s.email, position: i + 1 }))).select('id,position')
  if (error || !rows) return 'The signers could not be saved. Try again.'
  const idOf = new Map(clean.map((s, i) => [s.key, rows.find((r) => r.position === i + 1)!.id]))
  if (ok.length) {
    const { error: fe } = await a.from('esign_fields').insert(ok.map((f) => ({ envelope_id: id, signer_id: idOf.get(f.signer), kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, required: f.required })))
    if (fe) return 'The fields could not be saved. Try again.'
  }
  await event(a, id, 'fields_saved', { actor: me.id, detail: { signers: clean.map((s) => s.email), fields: ok.length } })
  revalidatePath(`/esign/${id}`)
  return null
}

// Sends a saved draft: freezes it, gives every signer a personal link and emails it.
export async function sendEnvelope(id: string, days: number, message: string): Promise<string | null> {
  const { a, me } = await esignManager()
  if (!mailReady()) return 'Email is not set up for this site (Resend or Microsoft 365), so signers cannot be reached.'
  const { data: e } = await a.from('esign_envelopes').select('id,title,status').eq('id', id).maybeSingle()
  if (!e || e.status !== 'draft') return 'Only a draft can be sent.'
  const [{ data: signers }, { data: fields }] = await Promise.all([
    a.from('esign_signers').select('id,name,email').eq('envelope_id', id).order('position'),
    a.from('esign_fields').select('signer_id,kind').eq('envelope_id', id),
  ])
  if (!signers?.length) return 'Add at least one signer.'
  for (const s of signers) if (!(fields ?? []).some((f) => f.signer_id === s.id && f.kind === 'signature')) return `${s.name} has no signature field.`
  const d = [7, 14, 30, 60, 90].includes(Number(days)) ? Number(days) : 30, msg = String(message ?? '').trim().slice(0, 2000) || null
  const { data: sent } = await a.from('esign_envelopes').update({ status: 'sent', sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + d * 864e5).toISOString(), message: msg })
    .eq('id', id).eq('status', 'draft').select('id')
  if (!sent?.length) return 'This document was already sent.'
  await event(a, id, 'sent', { actor: me.id, detail: { expires_in_days: d, signers: signers.length } })
  const failed: string[] = []
  for (const s of signers) {
    const ok = await mailLink(a, { id, title: e.title, message: msg }, s).catch(() => false)
    await event(a, id, 'sent', { signer_id: s.id, actor: me.id, detail: { email: s.email, emailed: ok } })
    if (!ok) failed.push(s.name)
  }
  revalidatePath('/esign')
  redirect(`/esign/${id}${failed.length ? `?mailfail=${encodeURIComponent(failed.join(', ').slice(0, 200))}` : ''}`)
}
