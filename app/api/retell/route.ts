import { valid } from '@/lib/retell'
import { missedCallText } from '@/lib/briefing'
import { icc } from '@/lib/db'
import { logErr } from '@/lib/redact'

// Retell posts call events here.
const UNANSWERED = new Set(['dial_no_answer', 'dial_busy', 'dial_failed', 'voicemail_reached'])

export async function POST(req: Request) {
  const raw = await req.text()
  if (!valid(raw, req.headers.get('x-retell-signature'))) return new Response('Unauthorized', { status: 401 })
  const { event, call } = JSON.parse(raw)
  if (event === 'call_ended' && call?.metadata?.kind === 'briefing' && UNANSWERED.has(call.disconnection_reason)) {
    if (call.call_id) { const { error } = await icc().from('settings').insert({ key: `retell_seen:${call.call_id}`, value: new Date().toISOString() }); if (error?.code === '23505') return new Response(null, { status: 204 }) } // Retell can deliver an event twice: text once
    await missedCallText().catch((e) => logErr('missed-call text:', e)) // no PHI in this message
  }
  return new Response(null, { status: 204 })
}
