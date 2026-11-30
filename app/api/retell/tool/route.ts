import { valid } from '@/lib/retell'
import { textBriefing, emailBriefing } from '@/lib/briefing'

// Retell calls this when the phone assistant uses its "send_briefing_text" or "send_briefing_email" function. Signed by Retell; no arguments are trusted.
export async function POST(req: Request) {
  const raw = await req.text()
  if (!valid(raw, req.headers.get('x-retell-signature'))) return new Response('Unauthorized', { status: 401 })
  const { name } = JSON.parse(raw)
  const run = name === 'send_briefing_text' ? textBriefing : name === 'send_briefing_email' ? emailBriefing : null
  if (!run) return new Response('Unknown function', { status: 400 })
  return new Response(await run(), { headers: { 'content-type': 'text/plain' } })
}
