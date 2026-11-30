import { me, isManager, mine } from '@/lib/db'
import { PAGES } from '@/lib/kb'
import { siteIssues } from '@/lib/sitecheck'

// For managers (and any AI helper they connect): every page, what is wrong on it right now, and where to fix it.
export async function GET() {
  const { me: m } = await me()
  if (!isManager(m)) return new Response('Forbidden', { status: 403 })
  return Response.json({ pages: PAGES, issues: await siteIssues(await mine()) }) // the caller's own agency only
}
