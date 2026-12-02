import './globals.css'
import Link from 'next/link'
import '@fontsource-variable/inter'
import { Bell, Menu, Search } from 'lucide-react'
import { headers } from 'next/headers'
import { db, admin, ICC_ORG } from '@/lib/db'
import { brand } from '@/lib/brand'
import { Nav, Crumbs } from '@/components/Nav'
import { ThemeToggle, THEME_SCRIPT } from '@/components/Theme'
import { InstallApp } from '@/components/InstallApp'
import CommandBar from '@/components/CommandBar'
import { FormPending } from '@/components/FormPending'
import { Suspense } from 'react'
import { demoOn } from '@/lib/demo'

export const metadata = { title: { default: 'ZovaVera', template: '%s · ZovaVera' }, description: 'Home care agency software: scheduling, visits, compliance binders and an AI assistant that waits for your approval.', ...(process.env.APP_URL ? { metadataBase: new URL(process.env.APP_URL) } : {}), openGraph: { siteName: 'ZovaVera', type: 'website' as const }, appleWebApp: { capable: true, title: 'ZovaVera', statusBarStyle: 'default' as const } }
export const viewport = { themeColor: '#172b49' }
export const dynamic = 'force-dynamic'

const ROLE: Record<string, string> = { owner: 'Owner', admin: 'Admin', office: 'Office', rn: 'Registered nurse', contractor: 'Contractor' }

export default async function Layout({ children }: { children: React.ReactNode }) {
  // The theme is applied before the first paint (light, dark, or the system setting), on every kind of page.
  const head = <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
  if ((await headers()).get('x-embed') === '1') return <html lang="en" suppressHydrationWarning>{head}<body>{children}<Suspense fallback={null}><FormPending /></Suspense></body></html>
  const sb = await db()
  // Shell only (every page re-checks the session itself), so the signed token is enough: no extra trip to the auth server.
  const { data: auth } = await sb.auth.getClaims()
  const uid = auth?.claims?.sub as string | undefined
  const { data: me } = uid ? await sb.from('staff').select('full_name,role,org_id').eq('id', uid).maybeSingle() : { data: null }
  // Everything else the shell shows, fetched at once rather than one after another.
  // What's waiting on this person: visits that need a note, and (managers) notes the RN hasn't reviewed and AI proposals.
  const mgr = !!me && me.role !== 'contractor', none = { data: null, count: 0 }
  const [{ data: pa }, { data: org }, names, mine, rn, ai] = await Promise.all([
    me ? admin().from('platform_admins').select('user_id').eq('user_id', uid!).maybeSingle() : none,
    me ? admin().from('orgs').select('slug').eq('id', me.org_id).maybeSingle() : none,
    brand(sb),
    me ? sb.from('time_entries').select('id,service_notes(id)').eq('staff_id', uid!).not('clock_out', 'is', null).order('clock_in', { ascending: false }).limit(30) : none,
    mgr ? sb.from('service_notes').select('id', { count: 'exact', head: true }).is('rn_reviewed_at', null) : none,
    mgr ? sb.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending') : none,
  ])
  const badges: Record<string, number> = {}
  if (me) {
    badges['/tlogs'] = ((mine.data ?? []) as { service_notes: unknown }[]).filter((t) => !(Array.isArray(t.service_notes) ? t.service_notes[0] : t.service_notes)).length
    badges['/oversight'] = rn.count ?? 0
    if (mgr) badges['/agent'] = ai.count ?? 0
  }
  const inIcc = me?.org_id === ICC_ORG // the AI phone line is ICC's own number; other agencies have none to show
  const voiceOn = inIcc && !!(process.env.RETELL_API_KEY && process.env.RETELL_FROM_NUMBER && process.env.OWNER_PHONE)
  const waiting = Object.entries(badges).reduce((a, [k, b]) => (k === '/agent' ? a : a + b), 0)
  const initials = me ? me.full_name.split(/\s+/).map((x: string) => x[0]).slice(0, 2).join('').toUpperCase() : ''
  return (
    <html lang="en" suppressHydrationWarning>
      {head}
      <body>
        {me ? (
          <div className="shell">
            <a className="skip-link" href="#main-content">Skip to main content</a>
            <input type="checkbox" id="navtoggle" className="sr" aria-label="Toggle navigation" />
            <aside className="side">
              <Link href="/" className="brand">
                <img className="brand-mark" src="/brand/zovavera-rounded-512.png" alt="" width={34} height={34} />
                <span className="brand-text">{names.brand}<small>{names.agency}</small></span>
              </Link>
              <Nav role={me.role} platform={!!pa} slug={org?.slug} badges={badges} demo={demoOn()} />
              <div className="side-foot">
                <div className="who2"><span className="avatar" aria-hidden>{initials}</span><span><strong>{me.full_name}</strong><span className="muted">{ROLE[me.role]}</span></span></div>
                <div className="acts"><Link href="/profile">My profile</Link><form action="/auth/logout" method="post" style={{ display: 'inline' }}><button className="link">Sign out</button></form></div>
                <InstallApp />
              </div>
            </aside>
            <label htmlFor="navtoggle" className="scrim" aria-hidden />
            <div className="content">
              {process.env.DEMO_MODE === '1' && me.org_id === ICC_ORG && <div className="demo-bar" role="note">Demo · sample agency data only. No real clients or staff are shown.</div>}
              <header className="topbar">
                <label htmlFor="navtoggle" className="burger" aria-label="Open menu"><Menu size={20} aria-hidden /></label>
                <Crumbs slug={org?.slug} agency={names.agency} />
                {mgr && inIcc && <span className={`chip${voiceOn ? ' on' : ''}`}>AI phone: {voiceOn ? 'connected' : 'not connected'}</span>}
                {me.role !== 'contractor' && <Link href="/people" className="top-search"><Search size={16} aria-hidden />Find a client or staff</Link>}
                <ThemeToggle />
                <Link href="/notifications" className="bell" aria-label={waiting ? `Notifications, ${waiting} waiting` : 'Notifications, nothing waiting'} title="Notifications"><Bell size={17} aria-hidden />{waiting > 0 && <b aria-hidden>{waiting > 99 ? '99+' : waiting}</b>}</Link>
              </header>
              <main id="main-content" tabIndex={-1}>{children}</main>
              {mgr && <CommandBar />}
              <Suspense fallback={null}><FormPending /></Suspense>
            </div>
          </div>
        ) : <>{children}<Suspense fallback={null}><FormPending /></Suspense></>}
      </body>
    </html>
  )
}
