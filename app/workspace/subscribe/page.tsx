import { redirect } from 'next/navigation'
import { tenant } from '@/lib/tenant'
import { siteUrl } from '@/lib/site'

export const metadata = { title: 'Activate your plan' }

async function checkout() {
  'use server'
  const { org, user } = await tenant()
  const key = process.env.STRIPE_SECRET_KEY, price = process.env.STRIPE_PRICE_ID
  if (!key || !price) redirect('/workspace/subscribe?e=off')
  const origin = await siteUrl() // configured address, never the request's Host header
  const body = new URLSearchParams({ mode: 'subscription', 'line_items[0][price]': price!, 'line_items[0][quantity]': '1', client_reference_id: org.id, customer_email: user.email ?? '',
    success_url: `${origin}/setup?paid=1`, cancel_url: `${origin}/workspace/subscribe` })
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' }, body })
  const j: any = await r.json()
  redirect(j?.url ?? '/workspace/subscribe?e=fail')
}

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { org } = await tenant()
  if (org.status === 'active') redirect('/')
  const q = await searchParams
  return (
    <div className="auth"><div className="card stack" style={{ gap: 14, maxWidth: 460 }}>
      <h1 style={{ fontSize: '1.4rem' }}>Activate {org.name}</h1>
      <p className="muted">One plan: your own agency workspace, folders reviewed monthly by the AI, and an approval step before it acts. Cancel any time.</p>
      {q.e === 'off' && <p role="status" className="err">Payments are not switched on yet. Please contact ZovaVera.</p>}
      {q.e === 'fail' && <p role="alert" className="err">Checkout could not start. Try again.</p>}
      <form action={checkout}><button className="big">Continue to secure checkout</button></form>
      <form action="/auth/logout" method="post"><button className="muted link">Sign out</button></form>
    </div></div>
  )
}
