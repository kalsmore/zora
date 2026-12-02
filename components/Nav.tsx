'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import type { LucideIcon } from 'lucide-react'
import { LayoutDashboard, Clock, NotebookPen, CalendarRange, Users, Stethoscope, FolderCheck, Settings, ShieldCheck, ClipboardList, UserRound, BadgeCheck, Bot, Building2, Smartphone, Scale, UserPlus, MessageSquare, Megaphone, HeartHandshake, Receipt, FileText, BarChart3, UserCog, Sparkles, PenLine, CalendarPlus, ShieldPlus, Timer, ChevronRight } from 'lucide-react'

// Who sees an entry: all, mgr (everyone but contractors), admin (owner/admin), owner, platform (platform admins), demo (demo deployments).
// Hiding an entry is a convenience only: every page checks the session and role again on the server.
type Item = readonly [string, string, LucideIcon, string]
const GROUPS: { heading?: string; items: readonly Item[] }[] = [
  { items: [['/', 'Dashboard', LayoutDashboard, 'all']] },
  { heading: 'Scheduling & visits', items: [['/schedule', 'Schedule', CalendarRange, 'all'], ['/open-shifts', 'Open shifts', CalendarPlus, 'all'], ['/coverage', 'Coverage', ShieldPlus, 'mgr'], ['/visits', 'Visits', ClipboardList, 'all'], ['/clock', 'Clock in/out', Timer, 'all'], ['/my-time', 'My time', Clock, 'all'], ['/authorizations', 'Authorizations', Scale, 'mgr'], ['/contractor-preview', 'Contractor phone view', Smartphone, 'demo']] },
  { heading: 'Care & compliance', items: [['/tlogs', 'Zova-Logs', NotebookPen, 'all'], ['/oversight', 'RN oversight', Stethoscope, 'mgr'], ['/binders', 'Binders', FolderCheck, 'mgr']] },
  { heading: 'People', items: [['/clients', 'Clients & care plans', UserRound, 'mgr'], ['/employees', 'Employees', Users, 'mgr'], ['/credentials', 'Credentials & training', BadgeCheck, 'mgr'], ['/recruiting', 'Recruiting & requests', UserPlus, 'mgr'], ['/people', 'Directory', Users, 'mgr']] },
  { heading: 'Communication', items: [['/messages', 'Office messages', MessageSquare, 'all'], ['/announcements', 'Announcements', Megaphone, 'all'], ['/family-updates', 'Family updates', HeartHandshake, 'mgr']] },
  { heading: 'Business', items: [['/billing', 'Billing & finance', Receipt, 'mgr'], ['/documents', 'Company documents', FileText, 'mgr'], ['/esign', 'E-signatures', PenLine, 'mgr'], ['/reports', 'Reports', BarChart3, 'mgr'], ['/agent', 'AI agent', Bot, 'mgr'], ['/ai', 'AI assistant activity', Sparkles, 'mgr']] },
  { heading: 'Administration', items: [['/team', 'Account management', UserCog, 'admin'], ['/settings', 'Settings', Settings, 'admin'], ['/platform', 'Platform (agencies)', Building2, 'platform'], ['/audit', 'Audit log', ShieldCheck, 'owner']] },
]

// Pages that are not in the menu still get a name in the breadcrumb.
const EXTRA: Record<string, string> = { '/notifications': 'Notifications', '/profile': 'My profile', '/setup': 'Getting started', '/field': 'Field app', '/notes': 'Zova-Log', '/tlogs/new': 'New Zova-Log' }

// The address shows /agency-name/...; the menu and breadcrumbs work on the path without it.
function localPath(raw: string, slug?: string) {
  const base = slug ? `/${slug}` : ''
  return { base, path: base && (raw === base || raw.startsWith(base + '/')) ? raw.slice(base.length) || '/' : raw }
}

// badges: how many things wait on this person, keyed by path. Zero shows nothing.
export function Nav({ role, platform = false, slug, badges = {}, demo = false }: { role: string; platform?: boolean; slug?: string; badges?: Record<string, number>; demo?: boolean }) {
  const { base, path } = localPath(usePathname(), slug)
  const allowed = (who: string) => who === 'all' || (who === 'mgr' && role !== 'contractor') || (who === 'admin' && (role === 'owner' || role === 'admin')) || (who === 'owner' && role === 'owner') || (who === 'platform' && platform) || (who === 'demo' && demo && role !== 'contractor') // demo-only pages exist only on a demo deployment
  const close = () => { const t = document.getElementById('navtoggle') as HTMLInputElement | null; if (t) t.checked = false }
  // Phone menu: Escape closes it, like any other panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { const t = document.getElementById('navtoggle') as HTMLInputElement | null; if (e.key === 'Escape' && t?.checked) { t.checked = false; t.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <nav className="nav" aria-label="Main">
      {GROUPS.map((g, gi) => {
        const items = g.items.filter(([, , , who]) => allowed(who))
        if (!items.length) return null
        return (
          <div className="nav-group" key={gi}>
            {g.heading && <p className="nav-h">{g.heading}</p>}
            {items.map(([href, label, Icon]) => {
              const on = href === '/' ? path === '/' : path === href || path.startsWith(href + '/')
              const n = badges[href] ?? 0
              const name = n ? `${label}, ${n} waiting` : label
              return <Link key={href} href={href === '/' ? base || '/' : base + href} aria-label={name} aria-current={on ? 'page' : undefined} onClick={close}><Icon size={17} strokeWidth={1.9} aria-hidden /><span>{label}</span>{n > 0 && <b className="badge" aria-hidden>{n > 99 ? '99+' : n}</b>}</Link>
            })}
          </div>
        )
      })}
    </nav>
  )
}

// Where am I: section › page, from the same list as the menu.
export function Crumbs({ slug, agency }: { slug?: string; agency: string }) {
  const { path } = localPath(usePathname(), slug)
  const all = GROUPS.flatMap((g) => g.items.map(([href, label]) => [href, label, g.heading] as const))
  const hit = all.filter(([href]) => href !== '/' && (path === href || path.startsWith(href + '/'))).sort((a, b) => b[0].length - a[0].length)[0]
  const page = EXTRA[path] ?? (path === '/' ? 'Dashboard' : hit?.[1])
  const section = path === '/' || EXTRA[path] ? undefined : hit?.[2]
  const detail = hit && path !== hit[0] && !EXTRA[path]
  return (
    <div className="crumbs" aria-label="You are here">
      <span>{agency}</span>
      {section && <><i aria-hidden><ChevronRight size={14} /></i><span>{section}</span></>}
      {page && <><i aria-hidden><ChevronRight size={14} /></i>{detail ? <span>{page}</span> : <b>{page}</b>}</>}
      {detail && <><i aria-hidden><ChevronRight size={14} /></i><b>Details</b></>}
    </div>
  )
}
