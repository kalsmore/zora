import { NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { crossSite, IDLE_COOKIE, SLUG_COOKIE, RESET_COOKIE } from '@/lib/session'
import { logAuth } from '@/lib/authlog'

// POST only, and only from our own pages, so another website cannot sign someone out.
export async function POST(req: Request) {
  if (crossSite(req.headers)) return new NextResponse('Forbidden', { status: 403 })
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  const { error } = await sb.auth.signOut() // ends this login everywhere
  if (error) await sb.auth.signOut({ scope: 'local' }) // Auth unreachable: still clear this browser
  if (user) after(() => logAuth('sign_out', { uid: user.id }))
  const res = NextResponse.redirect(new URL('/start?mode=signin', req.url), 303)
  res.cookies.delete(IDLE_COOKIE)
  res.cookies.delete(SLUG_COOKIE)
  res.cookies.set(RESET_COOKIE, '', { path: '/auth', maxAge: 0 })
  return res
}
