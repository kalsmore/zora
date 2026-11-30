import { createHmac, timingSafeEqual } from 'node:crypto'
import { admin } from '@/lib/db'

// Stripe signs `${t}.${rawBody}` with HMAC-SHA256. Reject anything unsigned, forged or older than 5 minutes.
function verify(raw: string, header: string | null, secret: string) {
  const p = Object.fromEntries((header ?? '').split(',').map((x) => x.split('=') as [string, string]))
  if (!p.t || !p.v1 || Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false
  const want = createHmac('sha256', secret).update(`${p.t}.${raw}`).digest('hex')
  return want.length === p.v1.length && timingSafeEqual(Buffer.from(want), Buffer.from(p.v1))
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const raw = await req.text()
  if (!secret || !verify(raw, req.headers.get('stripe-signature'), secret)) return new Response('Bad signature', { status: 400 })
  const ev = JSON.parse(raw), o = ev.data?.object ?? {}, a = admin()
  // Stripe can deliver events out of order: only apply one that is not older than what is already saved.
  const at = new Date((ev.created ?? Date.now() / 1000) * 1000).toISOString()
  const upd = (patch: Record<string, unknown>, col: string, val: unknown) => a.from('orgs').update({ ...patch, stripe_event_at: at }).eq(col, val).or(`stripe_event_at.is.null,stripe_event_at.lte.${at}`)
  let r
  if (ev.type === 'checkout.session.completed' && o.client_reference_id) r = await upd({ status: 'active', stripe_customer: o.customer, stripe_sub: o.subscription }, 'id', o.client_reference_id)
  else if (ev.type === 'customer.subscription.deleted') r = await upd({ status: 'canceled' }, 'stripe_sub', o.id)
  else if (ev.type === 'invoice.payment_failed') r = await upd({ status: 'past_due' }, 'stripe_customer', o.customer)
  else if (ev.type === 'invoice.paid') r = await upd({ status: 'active' }, 'stripe_customer', o.customer)
  if (r?.error) return new Response('Could not save', { status: 500 }) // Stripe retries a failed delivery, so a missed update is not lost
  return Response.json({ ok: true })
}
