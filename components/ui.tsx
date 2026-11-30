import { Mail, CalendarDays, MapPin, Receipt, FolderOpen, Users, Link2, ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import type { Color } from '@/lib/readiness'

const WORD: Record<Color, string> = { green: 'Complete', yellow: 'Needs attention', red: 'Missing or overdue' }

export function Status({ color, label, lg }: { color: Color; label?: string; lg?: boolean }) {
  return <span className={`status ${color}${lg ? ' lg' : ''}`}>{label ?? WORD[color]}</span>
}

const ICONS: [RegExp, typeof Mail][] = [[/outlook|mail/i, Mail], [/calendar/i, CalendarDays], [/evv/i, MapPin], [/bill/i, Receipt], [/doc/i, FolderOpen], [/record|people/i, Users]]

export function AppTile({ name, url }: { name: string; url: string }) {
  const Icon = ICONS.find(([re]) => re.test(name))?.[1] ?? Link2
  const ext = !url.startsWith('/')
  return (
    <a className="app" href={url} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      <span className="ic"><Icon size={18} strokeWidth={2} aria-hidden /></span>
      {name}
      {ext && <ArrowUpRight className="ext" size={16} aria-label="opens in a new tab" />}
    </a>
  )
}


// The way back from a detail page: one look and one label pattern everywhere ("← All …"), hidden when printing.
export function BackLink({ href, label }: { href: string; label: string }) {
  return <nav aria-label="Breadcrumb" className="back noprint"><Link href={href}><span aria-hidden>←</span> {label}</Link></nav>
}
