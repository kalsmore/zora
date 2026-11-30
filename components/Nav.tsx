'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import type { LucideIcon } from 'lucide-react'
import { LayoutDashboard, Clock, NotebookPen, CalendarRange, Users, Stethoscope, FolderCheck, Settings, ShieldCheck, ClipboardList, UserRound, BadgeCheck, Bot, Building2, Smartphone, Scale, UserPlus, MessageSquare, Megaphone, HeartHandshake, Receipt, FileText, BarChart3, UserCog, Sparkles, PenLine, CalendarPlus, ShieldPlus, Timer } from 'lucide-react'

type Item = readonly [string, string, LucideIcon, string]
const GROUPS: { heading?: string; items: readonly Item[] }[] = [
  { items: [['/', 'Dashboard', LayoutDashboard, 'all']] },
  { heading: 'Operations', items: [['/schedule', 'Schedule', CalendarRange, 'all'], ['/open-shifts', 'Open shifts', CalendarPlus, 'all'], ['/coverage', 'Coverage', ShieldPlus, 'mgr'], ['/my-time', 'My time', Clock, 'all'], ['/visits', 'Visits', ClipboardList, 'all'], ['/authorizations', 'Authorizations', Scale, 'mgr'], ['/clock', 'Clock in/out', Timer, 'all'], ['/contractor-preview', 'Contractor phone view', Smartphone, 'demo']] },
  { heading: 'Care & compliance', items: [['/tlogs', 'Zova-Logs', NotebookPen, 'all'], ['/oversight', 'RN oversight', Stethoscope, 'mgr'], ['/binders', 'Binders', FolderCheck, 'mgr']] },
  { heading: 'People', items: [['/clients', 'Clients & care plans', UserRound, 'mgr'], ['/employees', 'Employees', Users, 'mgr'], ['/credentials', 'Credentials & training', BadgeCheck, 'mgr'], ['/recruiting', 'Recruiting & requests', UserPlus, 'mgr'], ['/people', 'Directory', Users, 'mgr']] },
  { heading: 'Communication', items: [['/messages', 'Office messages', MessageSquare, 'all'], ['/announcements', 'Announcements', Megaphone, 'all'], ['/family-updates', 'Family updates', HeartHandshake, 'mgr']] },
  { heading: 'Business', items: [['/billing', 'Billing & finance', Receipt, 'mgr'], ['/documents', 'Company documents', FileText, 'mgr'], ['/esign', 'E-signatures', PenLine, 'mgr'], ['/reports', 'Reports', BarChart3, 'mgr'], ['/agent', 'AI agent', Bot, 'mgr'], ['/ai', 'AI assistant activity', Sparkles, 'mgr']] },
  { heading: 'Admin', items: [['/team', 'Account management', UserCog, 'admin'], ['/settings', 'Settings', Settings, 'admin'], ['/platform', 'Platform (agencies)', Building2, 'platform'], ['/audit', 'Audit log', ShieldCheck, 'owner']] },
]

// badges: how many things wait on this person, keyed by path. Zero shows nothing.
export function Nav({ role, platform = false, slug, badges = {}, demo = false }: { role: string; platform?: boolean; slug?: string; badges?: Record<string, number>; demo?: boolean }) {
  const raw = usePathname(), base = slug ? `/${slug}` : '', path = base && (raw === base || raw.startsWith(base + '/')) ? raw.slice(base.length) || '/' : raw // the address shows /agency-name; the page list does not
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
              const on = href === '/' ? path === '/' : path.startsWith(href)
              const n = badges[href] ?? 0
              const name = n ? `${label}, ${n} waiting` : label
              return <Link key={href} href={href === '/' ? base || '/' : base + href} aria-label={name} aria-current={on ? 'page' : undefined} onClick={close}><Icon size={18} strokeWidth={1.9} aria-hidden /><span>{label}</span>{n > 0 && <b className="badge" aria-hidden>{n > 99 ? '99+' : n}</b>}</Link>
            })}
          </div>
        )
      })}
    </nav>
  )
}
