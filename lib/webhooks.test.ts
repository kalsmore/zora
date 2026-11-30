import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

// QA-07: forged and replayed webhooks are refused before anything touches the database.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
process.env.RETELL_API_KEY = 'retell_test'

const body = JSON.stringify({ type: 'invoice.paid', created: 1, data: { object: { customer: 'cus_x' } } })
const stripeSig = (t: number, raw = body, secret = 'whsec_test') => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`
const post = (url: string, raw: string, headers: Record<string, string>) => new Request(url, { method: 'POST', body: raw, headers })
const now = () => Math.floor(Date.now() / 1000)

test('stripe: forged, missing, wrong-secret and replayed signatures are refused', async () => {
  const { POST } = await import('../app/api/stripe/webhook/route')
  const url = 'http://x/api/stripe/webhook'
  const cases: Record<string, Record<string, string>> = {
    missing: {},
    forged: { 'stripe-signature': `t=${now()},v1=${'0'.repeat(64)}` },
    wrongSecret: { 'stripe-signature': stripeSig(now(), body, 'not_the_secret') },
    tamperedBody: { 'stripe-signature': stripeSig(now(), '{"type":"other"}') },
    replayed: { 'stripe-signature': stripeSig(now() - 3600) }, // genuine signature, one hour old
  }
  for (const [name, h] of Object.entries(cases)) assert.equal((await POST(post(url, body, h))).status, 400, name)
})

test('stripe: a fresh genuine event for an unrelated type is accepted without a database write', async () => {
  const { POST } = await import('../app/api/stripe/webhook/route')
  const raw = JSON.stringify({ type: 'charge.succeeded', created: now(), data: { object: {} } })
  assert.equal((await POST(post('http://x/api/stripe/webhook', raw, { 'stripe-signature': stripeSig(now(), raw) }))).status, 200)
})

const retellSig = (raw: string, ts: number, key = 'retell_test') => `v=${ts},d=${createHmac('sha256', key).update(raw + ts).digest('hex')}`

test('retell: forged, wrong-key and replayed signatures are refused', async () => {
  const { POST } = await import('../app/api/retell/route')
  const raw = JSON.stringify({ event: 'call_ended', call: { call_id: 'c1', metadata: { kind: 'briefing' }, disconnection_reason: 'dial_no_answer' } })
  const url = 'http://x/api/retell'
  const cases: Record<string, Record<string, string>> = {
    missing: {},
    forged: { 'x-retell-signature': `v=${Date.now()},d=${'0'.repeat(64)}` },
    wrongKey: { 'x-retell-signature': retellSig(raw, Date.now(), 'other') },
    replayed: { 'x-retell-signature': retellSig(raw, Date.now() - 3_600_000) },
  }
  for (const [name, h] of Object.entries(cases)) assert.equal((await POST(post(url, raw, h))).status, 401, name)
})
