// Paid Claude calls stay OFF until AI_ENABLED=1 is set in Vercel. OpenRouter (for testing) is on whenever its key is set.
export const anthropicOn = () => process.env.AI_ENABLED === '1' && !!process.env.ANTHROPIC_API_KEY
// Providers without a HIPAA BAA (OpenRouter, Gemini) never see real data until the owner accepts that in AI_NO_BAA_OK=1. Every AI path checks this one rule.
export const noBaaBlocked = () => process.env.DEMO_MODE !== '1' && process.env.AI_NO_BAA_OK !== '1'
export const openrouterOn = () => !!process.env.OPENROUTER_API_KEY

// One default model for every Claude call; AI_MODEL overrides it.
export const aiModel = () => process.env.AI_MODEL || 'claude-sonnet-5-5'

// A Claude reply can hold several blocks (thinking, text, tool use). Only the text blocks are the answer.
export function textOf(j: any): string | null {
  const t = ((j?.content ?? []) as any[]).filter((c) => c?.type === 'text').map((c) => String(c.text ?? '')).join('\n').trim()
  return t || null
}

// Overloaded (529), rate-limited (429) or a server error: worth one more try. Anything else will fail the same way again.
export const retryable = (status: number) => status === 429 || status >= 500

// POST to an AI provider with one retry after a passing failure. A timeout is never retried, so a slow provider
// cannot double the wait inside a 60-second job. AI calls change nothing, so a retry is always safe.
export async function post(url: string, init: RequestInit, waitMs = 1500): Promise<Response> {
  let r: Response
  try { r = await fetch(url, init) } catch (e) {
    if ((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError') throw e
    await new Promise((ok) => setTimeout(ok, waitMs)); return fetch(url, init)
  }
  if (!retryable(r.status)) return r
  const after = Number(r.headers.get('retry-after')) * 1000
  await new Promise((ok) => setTimeout(ok, Math.min(Number.isFinite(after) && after > 0 ? after : waitMs, 3000)))
  return fetch(url, init)
}
