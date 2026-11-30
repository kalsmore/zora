import { headers } from 'next/headers'

// The public address used in emailed links and sign-in redirects. It comes from configuration, never from the request,
// so a forged Host / X-Forwarded-Host header cannot point a reset link at another website.
export function siteFrom(env: Record<string, string | undefined>, h: Headers | null): string | null {
  const fixed = env.APP_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  if (fixed) return fixed.replace(/\/+$/, '')
  if (env.NODE_ENV === 'production') return null // refuse rather than trust a header
  const host = h?.get('host')
  return host ? `http://${host}` : null // local development only
}

export async function siteUrl(): Promise<string> {
  const u = siteFrom(process.env, await headers())
  if (!u) throw new Error('Set APP_URL (the public https address of this app) in the environment')
  return u
}
