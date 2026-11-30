import Link from 'next/link'
import { LiveClock } from './GeoForm'

const TZ = 'America/Chicago'
const dk = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })

// Date and live local time, under the greeting.
export function ClockHero({ cta }: { cta?: { href: string; label: string }[] }) {
  const d = new Date().toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <section className="home-hero" aria-label="Local time">
      <div><small>Local time</small><strong>{d}</strong></div>
      <LiveClock />
      {cta && <div className="row">{cta.map((c) => <Link key={c.href} href={c.href}>{c.label}</Link>)}</div>}
    </section>
  )
}

// The next 7 days as a strip. Shows visit counts (managers) or times (own schedule).
export function WeekStrip({ shifts, href, own }: { shifts: { starts_at: string; ends_at?: string }[]; href: string; own?: boolean }) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 864e5))
  const t = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  return (
    <section className="panel" aria-labelledby="wk-h">
      <div className="panel-head"><h2 id="wk-h">This week</h2><Link href={href} className="meta">View full schedule</Link></div>
      <div className="panel-body"><div className="week-strip">
        {days.map((d, i) => {
          const key = d.toLocaleDateString('en-CA', { timeZone: TZ }), list = shifts.filter((s) => dk(s.starts_at) === key)
          return <div key={i} className={`wk-day${i === 0 ? ' today' : ''}`}>
            <small>{d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' })}</small>
            <b className="num">{d.toLocaleDateString('en-US', { timeZone: TZ, day: 'numeric' })}</b>
            {own ? (list.length ? list.slice(0, 2).map((s, k) => <span key={k}>{t(s.starts_at)}{s.ends_at ? `–${t(s.ends_at)}` : ''}</span>) : <span className="muted">Off</span>) : <span className={list.length ? '' : 'muted'}>{list.length ? `${list.length} visit${list.length === 1 ? '' : 's'}` : 'None'}</span>}
          </div>
        })}
      </div></div>
    </section>
  )
}

export function Updates({ items }: { items: { id: string; title: string; body: string; created_at: string }[] }) {
  return (
    <section className="panel" aria-labelledby="up-h">
      <div className="panel-head"><h2 id="up-h">Company updates</h2><Link href="/announcements" className="meta">View all</Link></div>
      <div className="panel-body">
        <ul className="rows">{items.map((a) => <li key={a.id}><div className="row"><span className="grow"><strong>{a.title}</strong><span className="sub">{a.body.slice(0, 140)}{a.body.length > 140 ? '…' : ''}</span></span><span className="muted">{new Date(a.created_at).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}</span></div></li>)}</ul>
        {!items.length && <p className="empty">No updates yet. Announcements from the office show up here.</p>}
      </div>
    </section>
  )
}
