import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { demoOn } from './lib/demo'
import { IDLE_COOKIE, SLUG_COOKIE, isPublic, idleExpired, stamp } from './lib/session'

export async function proxy(req: NextRequest) {
  const demoPath = req.nextUrl.pathname === '/demo' || req.nextUrl.pathname === '/contractor-preview'
  if (demoPath && !demoOn()) return new NextResponse('Not found', { status: 404 })
  if (req.nextUrl.pathname === '/demo') return NextResponse.next()
  if (/\/field(\/|$)/.test(req.nextUrl.pathname) || /^\/(auth|sign)\//.test(req.nextUrl.pathname)) req.headers.set('x-embed', '1') // phone app, auth and signing pages render without the desktop chrome
  let res = NextResponse.next({ request: req })
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, { ...options, httpOnly: true })) // unreadable by page scripts
      },
    },
  })
  // Refreshes the session cookie when needed and verifies the token. With asymmetric signing keys this is checked locally
  // (no Auth round-trip per request). Routing only: every page and action still re-checks with me()/tenant()/platformAdmin().
  const { data } = await sb.auth.getClaims()
  const uid = data?.claims?.sub, sid = String(data?.claims?.session_id ?? uid ?? '')
  const path = req.nextUrl.pathname
  if (isPublic(path)) return res

  const now = Date.now()
  if (!uid || idleExpired(req.cookies.get(IDLE_COOKIE)?.value, sid, now)) {
    if (uid) await sb.auth.signOut({ scope: 'local' }) // only this browser: an idle desktop must not end the same person's phone session
    const to = NextResponse.redirect(new URL(uid ? '/start?mode=signin&timeout=1' : '/start?mode=signin', req.url))
    res.cookies.getAll().forEach((c) => to.cookies.set(c))
    to.cookies.delete(IDLE_COOKIE)
    return to
  }
  res.cookies.set(IDLE_COOKIE, stamp(sid, now), { httpOnly: true, secure: true, sameSite: 'lax' })

  // The address carries the agency name: /icc/schedule is served by /schedule. Login still decides which data shows.
  if (path.startsWith('/api') || /\.[a-z0-9]+$/i.test(path)) return res
  const ck = req.cookies.get(SLUG_COOKIE)?.value ?? '', [cu, cs] = [ck.slice(0, 36), ck.slice(37)]
  let slug = cu === uid ? cs : ''
  if (!slug) {
    const { data: st } = await sb.schema('silver').from('staff').select('org_id').eq('id', uid).maybeSingle()
    const { data: o } = st ? await createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { db: { schema: 'silver' }, auth: { persistSession: false } }).from('orgs').select('slug').eq('id', st.org_id).maybeSingle() : { data: null }
    slug = o?.slug ?? ''
    if (slug) res.cookies.set(SLUG_COOKIE, `${uid}.${slug}`, { httpOnly: true, secure: true, sameSite: 'lax' })
  }
  if (!slug) return res // platform admins and workspace-only users have no agency name
  const keep = (to: NextResponse) => { res.cookies.getAll().forEach((c) => to.cookies.set(c)); return to }
  if (path === `/${slug}` || path.startsWith(`/${slug}/`)) return keep(NextResponse.rewrite(new URL((path.slice(slug.length + 1) || '/') + req.nextUrl.search, req.url), { request: req }))
  if (req.method === 'GET' && !path.startsWith('/platform') && !path.startsWith('/workspace')) return keep(NextResponse.redirect(new URL(`/${slug}${path === '/' ? '' : path}${req.nextUrl.search}`, req.url)))
  return res
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
