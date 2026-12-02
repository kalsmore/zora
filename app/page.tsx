import { WeekStrip, Updates } from '@/components/HomeCards'
import { LiveClock } from '@/components/GeoForm'
import RequestBriefing from '@/components/RequestBriefing'
import ChatPanel from '@/components/ChatPanel'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { mine, me, isManager, snapshot, iccOnly, icc, ICC_ORG, myOrg } from '@/lib/db'
import { day, docStatus, fmt, fmtShort, greeting } from '@/lib/readiness'
import { Status, AppTile } from '@/components/ui'
import { ChevronRight, RefreshCw, Clock, PenLine, CheckCircle2, Sparkles, CalendarRange, NotebookPen, Stethoscope, Users, FolderCheck, Receipt, FileText, BarChart3, UserCog, Settings, Activity, LifeBuoy, ClipboardList, UserRound, BadgeCheck, MessageSquare, Megaphone, HeartHandshake, Scale, UserPlus } from 'lucide-react'
import { tiles, usd } from '@/lib/stats'
import { brand } from '@/lib/brand'
import { requestDemoBriefingCall, runBriefing } from '@/lib/briefing'
import { runFullAudit } from '@/lib/agent'
import { SubmitButton } from '@/components/SubmitButton'
import { logErr } from '@/lib/redact'
import { fl, unfl } from '@/lib/flash'
import { demoOn } from '@/lib/demo'

export const metadata = { title: 'Dashboard' }

export const maxDuration = 120

async function briefNow() {
  'use server'
  const { me: m } = await me()
  if (m.role !== 'owner' && m.role !== 'admin') return
  const org = await myOrg()
  await runBriefing({ a: await mine(), org, send: false }) // this agency's dashboard briefing
  revalidatePath('/')
}

async function auditNow() {
  'use server'
  const { me: m } = await me()
  if (m.role !== 'owner' && m.role !== 'admin') return
  const org = await myOrg(), a = await mine()
  let q: string
  try { const msg = await runFullAudit(a, { org, pdf: true }); await runBriefing({ a, org, send: false }).catch(() => null); q = `audit=${fl(msg)}` } catch (e) { logErr('full audit', e); q = `audit=${fl('The audit could not finish. Nothing was lost; try again in a few minutes.')}` }
  redirect(`/?${q}`)
}

async function callNow() {
  'use server'
  const { me: m } = await me()
  if (m.role !== 'owner') return 'Only the owner can request this briefing.'
  if (!(await iccOnly())) return 'Phone briefings are not set up for your agency yet.'
  if (process.env.DEMO_MODE === '1') return requestDemoBriefingCall()
  try {
    await runBriefing({ a: icc(), org: ICC_ORG, send: true }) // ICC's own phone and mailbox
    revalidatePath('/')
    return 'Check today’s delivery below for the voice request status.'
  } catch {
    revalidatePath('/')
    return 'Briefing delivery needs attention. Check today’s delivery status.'
  }
}

async function sign(fd: FormData) {
  'use server'
  const { sb } = await me()
  await sb.rpc('sign_requirement', { rid: String(fd.get('id')) })
  revalidatePath('/')
}

const HEADLINE = { green: 'Tracked items complete', yellow: 'Some items need attention', red: 'Items need attention' }

const AREAS: [string, number[]][] = [["Policies & evidence", [1, 2, 3, 10, 16, 17, 20, 23]], ["Client documentation", [4, 5, 6, 7, 8]], ["Contractor files", [11, 22]], ["Infection prevention", [21]], ["Emergency preparedness", [15]], ["Training completion", [13]]]

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string; audit?: string }> }) {
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/field')
  const inIcc = await iccOnly()
  const canAdmin = m.role === 'owner' || m.role === 'admin' // Settings is owner/admin only
  const { count: nClients } = await sb.from('clients').select('id', { count: 'exact', head: true })
  const sp = await searchParams, auditMsg = unfl(sp.audit)
  const preview = isManager(m) && sp.view === 'contractor'
  const toggle = isManager(m) && (
    <div className="seg" role="group" aria-label="Dashboard view">
      <Link href="/" aria-current={preview ? undefined : 'page'}>Command center</Link>
      {demoOn() && <Link href="/contractor-preview">Contractor view</Link>}
    </div>
  )
  const { data: apps } = await sb.from('app_links').select('*').order('sort')
  const first = m.full_name.split(' ')[0]
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric' })
  const appsPanel = (
    <section className="panel" aria-labelledby="apps-h">
      <div className="panel-head"><h2 id="apps-h">Applications</h2><span className="meta">Opens in a new tab</span></div>
      <div className="panel-body"><div className="apps">{(apps ?? []).map((a) => <AppTile key={a.id} name={a.name} url={a.url} />)}</div></div>
    </section>
  )

  if (!isManager(m) || preview) {
    const { data: mine } = await sb.from('requirements').select('id,title,kind,label,due_on,evidence_path').eq('assignee_id', m.id)
    const { data: shifts } = await sb.from('shifts').select('id,starts_at,ends_at,clients(full_name)').eq('staff_id', m.id).gte('ends_at', new Date().toISOString()).order('starts_at').limit(10)
    return (
      <div className="stack">
      <section className="dash-hero" aria-labelledby="dash-h"><div><p className="eyebrow">My day</p><h1 id="dash-h">{greeting()}, {first}</h1><p>{today}{preview && ' · This is what a contractor sees'}</p><p className="clock-line">Local time <LiveClock /></p></div><div className="head-actions">{toggle}</div></section>
        <div className="grid">
          <section className="panel">
            <div className="panel-head"><h2>My next visits</h2></div>
            <div className="panel-body">
              <ul className="rows">
                {(shifts ?? []).map((s) => <li key={s.id}><div className="row"><span className="when">{fmtShort(s.starts_at)}</span><span className="grow">{(s.clients as any)?.full_name}</span></div></li>)}
              </ul>
              {!shifts?.length && <p className="empty">No upcoming visits. Your schedule appears here as soon as the office adds you.</p>}
              <div className="stack" style={{ gap: 10, marginTop: 16 }}>
                <Link href="/clock"><button className="big"><Clock size={20} aria-hidden /> Clock in / out</button></Link>
                <Link href="/tlogs/new"><button className="big ghost"><PenLine size={20} aria-hidden /> Write a Zova-Log</button></Link>
              </div>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>My training &amp; signatures</h2></div>
            <div className="panel-body">
              <ul className="rows">
                {(mine ?? []).map((r) => {
                  const s = docStatus(r)
                  return (
                    <li key={r.id}><div className="row">
                      <span className="grow">{r.title}<span className="sub">{r.due_on ? `Due ${r.due_on}` : 'No due date'}</span></span>
                      {s.color !== 'green' && (r.kind === 'signature' || r.kind === 'policy')
                        ? <form action={sign}><input type="hidden" name="id" value={r.id} /><button className="sm">Read &amp; sign</button></form>
                        : <Status color={s.color} label={s.label} />}
                    </div></li>
                  )
                })}
              </ul>
              {!mine?.length && <p className="empty"><CheckCircle2 size={18} aria-hidden /> Nothing assigned to you right now.</p>}
            </div>
          </section>
        </div>
        {appsPanel}
      </div>
    )
  }

  const s = await snapshot(sb)
  // Items the AI already acted on in the last 24h (reminder sent) stop shouting red. They stay open until the real problem is fixed.
  const { data: did } = await (await mine()).from('agent_proposals').select('title,kind').eq('status', 'approved').like('result', 'Auto:%').gte('at', new Date(Date.now() - 864e5).toISOString())
  s.items.sort((a, b) => (a.color === b.color ? 0 : a.color === 'red' ? -1 : b.color === 'red' ? 1 : 0))
  const t = await tiles(sb)
  const [{ data: weekShifts }, { data: updates }] = await Promise.all([
    sb.from('shifts').select('starts_at').gte('starts_at', new Date().toISOString()).lt('starts_at', new Date(Date.now() + 7 * 864e5).toISOString()),
    sb.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(3),
  ])
  const { data: brief } = await sb.from('briefings').select('created_at,body').order('created_at', { ascending: false }).limit(1).maybeSingle()
  const delivery = m.role === 'owner' ? await (await mine()).from('briefing_delivery').select('channel,status').eq('briefing_day',day(new Date())) : null
  const statusLabel: Record<string,string> = { requesting: 'Request in progress', requested: 'Requested', failed: 'Request failed', unknown: 'Outcome unknown' }
  const count = (c: string) => s.binders.filter((b) => b.color === c).length
  const [g, y, r] = [count('green'), count('yellow'), count('red')]
  const redItems = s.items.filter((i) => i.color === 'red').length

  const agency = (await brand(sb)).agency
  return (
    <div className="stack agency-dashboard">
      {s.unverified && <p role="alert" className="flash bad">Some checks could not load, so the items below may be incomplete. Reload the page. If this keeps happening, do not assume everything is fine.</p>}
      {nClients === 0 && <p role="status" className="status yellow lg">Your agency is new. <Link href="/setup">Finish setting up: add a client, invite your team, schedule a visit.</Link></p>}

      <section className="dash-hero" aria-labelledby="dash-h">
        <div>
          <p className="eyebrow">Agency overview · {agency}</p>
          <h1 id="dash-h">{greeting()}{m.full_name.endsWith(' owner') ? '' : `, ${first}`}</h1>
          <p>{today}{m.full_name.endsWith(' owner') && <> · <Link href="/profile">Add your name</Link></>}</p>
          <p className="clock-line">Local time <LiveClock /></p>
          <nav className="quick" aria-label="Quick actions">
            <Link href="/clock"><Clock size={15} aria-hidden /> Clock in</Link>
            <Link href="/coverage"><LifeBuoy size={15} aria-hidden /> Open shifts</Link>
            <Link href="/schedule"><CalendarRange size={15} aria-hidden /> Schedule</Link>
            <Link href="/tlogs"><NotebookPen size={15} aria-hidden /> Zova-Logs</Link>
          </nav>
        </div>
        <div className="head-actions">{toggle}{(m.role === 'owner' || m.role === 'admin') && <form action={auditNow}><SubmitButton busy="Auditing everything… up to 60 s"><Sparkles size={15} aria-hidden /> Run full audit</SubmitButton></form>}{m.role === 'owner' && inIcc && <RequestBriefing request={callNow} />}</div>
      </section>
      {auditMsg && <p role="status" className="flash ok">{auditMsg}</p>}

      <div className="tiles" aria-label="Today at a glance">
        {([['Uncovered shifts', t.uncovered, '/coverage', 'uncovered', LifeBuoy], ['Unconfirmed clock-ins', t.missed, '/clock', 'missed', Clock], ['Zova-Logs missing', t.notes, '/notifications', 'notes', NotebookPen], ['Awaiting approval', t.approval, '/oversight', 'approval', CheckCircle2]] as const).map(([label, n, href, k, Icon]) => (
          t.unverified[k]
            ? <Link key={label} href={href} className="tile hot"><span className="tile-icon"><Icon size={19} aria-hidden /></span><b className="num">?</b><span>{label} · Unable to verify</span></Link>
            : <Link key={label} href={href} className={`tile${n ? ' hot' : ''}`}><span className="tile-icon"><Icon size={19} aria-hidden /></span><b className="num">{n}</b><span>{label}</span></Link>
        ))}
      </div>

      <div className="cols">
        <div className="stack">
          <section className="panel ready" aria-label="Tracked binder status">
            <div>
              <Status color={s.overall} lg label={s.overall === 'green' ? 'Tracked items complete' : s.overall === 'yellow' ? 'Needs attention' : 'Action needed'} />
              <h2>{HEADLINE[s.overall]}</h2>
              <p>{redItems ? `${redItems} item${redItems > 1 ? 's are' : ' is'} missing or overdue and ${s.items.length - redItems} need attention.` : s.items.length ? `${s.items.length} items need attention.` : 'No items are currently flagged in this view.'}</p>
            </div>
            <div>
              <div className="readiness-score"><Ring pct={s.pct} /><span>of tracked requirements complete</span></div>
              <p className="binder-caption">{s.binders.length} compliance binders</p>
              <div className="bar" role="img" aria-label={`${g} binders complete, ${y} need attention, ${r} missing or overdue`}>
                {g > 0 && <span className="green" style={{ flex: g }} />}{y > 0 && <span className="yellow" style={{ flex: y }} />}{r > 0 && <span className="red" style={{ flex: r }} />}
              </div>
              <div className="legend">
                <span><i className="dotc green" /><b className="num">{g}</b> complete</span>
                <span><i className="dotc yellow" /><b className="num">{y}</b> need attention</span>
                <span><i className="dotc red" /><b className="num">{r}</b> missing or overdue</span>
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby="att-h">
            <div className="panel-head"><h2 id="att-h">Needs attention</h2><span className="meta num">{s.items.length} open</span></div>
            <div className="panel-body">
              <ul className="rows">
                {s.items.slice(0, 12).map((i, n) => (
                  <li key={n}><Link className="row" href={i.href}><i className={`dotc ${i.color}`} aria-hidden /><span className="grow">{i.text}{i.sub && <span className="sub">{i.sub}</span>}</span>{i.label && <Status color={i.color} label={i.label} />}<ChevronRight className="chev" size={16} aria-hidden /></Link></li>
                ))}
              </ul>
              {!s.items.length && <p className="empty"><CheckCircle2 size={18} aria-hidden /> All clear. Nothing needs attention today.</p>}
              {s.items.length > 12 && <p className="muted" style={{ marginTop: 8 }}><Link href="/binders">{s.items.length - 12} more in the binders</Link></p>}
            </div>
          </section>

          <section className="panel" aria-labelledby="area-h">
            <div className="panel-head"><h2 id="area-h">Readiness by area</h2><span className="meta">Verified items only</span></div>
            <div className="panel-body"><div className="areas">
              {AREAS.map(([name, nums]) => {
                const rs = s.binders.filter((b) => nums.includes(Number(b.number))).flatMap((b) => b.reqs)
                const pct = rs.length ? Math.round((rs.filter((x) => x.color === 'green').length / rs.length) * 100) : null
                return <div key={name} className="area"><span>{name}</span><b className="num">{pct === null ? 'No items yet' : `${pct}%`}</b><div className="bar"><span className={pct && pct >= 80 ? 'green' : pct ? 'yellow' : ''} style={{ width: `${pct ?? 0}%` }} /></div></div>
              })}
            </div></div>
          </section>

          <section className="panel" aria-labelledby="bind-h">
            <div className="panel-head"><h2 id="bind-h">Compliance binders</h2><Link href="/binders" className="meta">View all</Link></div>
            <div className="panel-body">
              <div className="binders">
                {s.binders.map((b) => (
                  <Link key={b.id} href={`/binders/${b.id}`} className="binder">
                    <span className="n">{b.number}</span>
                    <span className="t">{b.title}<small className="num">{b.reqs.filter((x) => x.color === 'green').length} of {b.reqs.length} complete</small></span>
                    <i className={`dotc ${b.color}`} aria-label={b.color === 'green' ? 'complete' : b.color === 'yellow' ? 'needs attention' : 'missing or overdue'} />
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="panel brief-panel" aria-labelledby="brief-h">
            <div className="panel-head">
              <h2 id="brief-h" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={17} aria-hidden /> Executive briefing</h2>
              {(m.role === 'owner' || m.role === 'admin') && <form action={briefNow}><button className="ghost sm" aria-label="Refresh briefing"><RefreshCw size={14} aria-hidden /> Refresh</button></form>}
            </div>
            <div className="panel-body">
              {brief ? <><p className="muted" style={{ marginBottom: 10 }}>Prepared {day(new Date(brief.created_at)) === day(new Date()) ? `today at ${new Date(brief.created_at).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })}` : fmt(brief.created_at)}</p><Briefing body={brief.body} />{!!did?.length && <p className="brief-ai"><Sparkles size={14} aria-hidden /> The AI handled {did.length} thing{did.length === 1 ? '' : 's'} in the last 24 hours. <Link href="/notifications">See what</Link></p>}</>
                : <p className="empty">Your briefing will appear here once prepared.</p>}
            </div>
          </section>

          <section className="panel" aria-labelledby="vis-h">
            <div className="panel-head"><h2 id="vis-h">Visits · next 24 hours</h2><Link href="/schedule" className="meta">Schedule</Link></div>
            <div className="panel-body">
              <ul className="rows">
                {s.shifts.map((x) => {
                  const past = new Date(x.ends_at).getTime() < Date.now()
                  return (
                    <li key={x.id}><div className="row">
                      <span className="when">{fmtShort(x.starts_at)}</span>
                      <span className="grow">{(x.clients as any)?.full_name}<span className="sub">{s.name(x.staff as any)}</span></span>
                      {past && <span className="pill mute">Done</span>}
                    </div></li>
                  )
                })}
              </ul>
              {!s.shifts.length && <p className="empty">No visits in the next 24 hours.</p>}
            </div>
          </section>

          <WeekStrip shifts={weekShifts ?? []} href="/schedule" />
          <ChatPanel />
          <Updates items={updates ?? []} />
        </div>
      </div>

      <section className="panel" aria-labelledby="mod-h">
        <div className="panel-head"><h2 id="mod-h">All modules</h2><span className="meta">Everything in one place</span></div>
        <div className="panel-body"><div className="modules">
          {([
            ['/schedule', 'Scheduling', CalendarRange, 'Visits and coverage'], ['/clock', 'Clock-in & EVV time', Clock, 'Hours and visit times'],
            ['/tlogs', 'Zova-Logs', NotebookPen, 'Notes and incident logs'], ['/oversight', 'RN & clinical oversight', Stethoscope, 'Reviews and care plans'],
            ['/people', 'Clients & contractors', Users, 'Directory'], ['/binders', 'Digital Binder Center', FolderCheck, `${s.binders.length} compliance binders`],
            ['/billing', 'Billing & finance', Receipt, `${usd(t.outstandingCents)} outstanding`], ['/documents', 'Company documents', FileText, 'Secure workspace files'],
            ['/reports', 'Reports', BarChart3, 'CSV exports'], ['/team', 'Account management', UserCog, 'Team directory, invitations, access'],
            ['/settings', 'Company profile & settings', Settings, 'Logo, briefing time, audit trail'], ['/ai', 'Behind the Scenes', Activity, 'What the assistant did'],
            ['/coverage', 'Open shifts & coverage', LifeBuoy, 'Visits nobody is working'], ['/visits', 'Visits', ClipboardList, 'Clock-in status for every visit'],
            ['/clients', 'Clients & care plans', UserRound, 'Plans and review dates'], ['/employees', 'Employees', Users, 'Directory and workload'],
            ['/credentials', 'Credentials & training', BadgeCheck, 'Expiring and missing'], ['/authorizations', 'Authorizations', Scale, 'Approved hours and end dates'], ['/recruiting', 'Recruiting & requests', UserPlus, 'Hiring steps and documents'], ['/messages', 'Office messages', MessageSquare, 'Caregiver threads'],
            ['/announcements', 'Announcements', Megaphone, 'Team notices'], ['/family-updates', 'Family updates', HeartHandshake, 'Drafts for families'],
          ] as const).filter(([href]) => href !== '/settings' || canAdmin).map(([href, name, Icon, sub]) => (
            <Link key={href} href={href} className="module"><span className="ic"><Icon size={18} aria-hidden /></span><span className="t">{name}<small>{sub}</small></span><ChevronRight className="chev" size={16} aria-hidden /></Link>
          ))}
        </div></div>
      </section>
      {delivery && <section className="panel"><div className="panel-head"><h2>Today’s delivery</h2></div><div className="panel-body"><ul className="rows">{['voice','sms','email'].map(channel => {
        const row = delivery.data?.find(item => item.channel === channel)
        const configured = channel === 'sms' ? process.env.BRIEFING_SMS_ENABLED === '1' && process.env.TWILIO_SID && process.env.TWILIO_TOKEN && process.env.TWILIO_FROM && process.env.OWNER_PHONE : channel === 'voice' ? process.env.RETELL_API_KEY && process.env.RETELL_FROM_NUMBER && process.env.OWNER_PHONE : process.env.MS_CLIENT_ID && process.env.OWNER_MAILBOX
        return <li className="row" key={channel}><strong className="grow">{channel === 'sms' ? 'SMS' : channel === 'voice' ? 'Voice call' : 'Email'}</strong>{delivery.error ? 'Status unavailable' : row ? statusLabel[row.status] : configured ? 'Not requested' : 'Not configured'}</li>
      })}</ul></div></section>}
      {appsPanel}
      {demoOn() && <Link href="/demo">Explore the fictional agency demo</Link>}
    </div>
  )
}

// Renders the plain-text briefing as sections: "1) TITLE" -> heading, "- " / "1. " -> rows, emoji dots -> status dots.
function Briefing({ body }: { body: string }) {
  const lines = body.split('\n').filter((l) => l.trim() && !l.includes('[demo]'))
  const dotFor = (l: string) => (l.includes('🔴') ? 'red' : l.includes('🟡') ? 'yellow' : l.includes('🟢') ? 'green' : null)
  const clean = (l: string) => l.replace(/[🔴🟡🟢]\uFE0F?\s?/gu, '').replace(/^[-•]\s*/, '').trim()
  const title = (t: string) => t.charAt(0) + t.slice(1).toLowerCase().replace(/\bmdh\b/g, 'MDH').replace(/\boutlook\b/g, 'Outlook')
  return (
    <div className="brief">
      {lines.map((l, i) => {
        if (/^If you do one thing/i.test(l)) { const [k, ...v] = l.split(':'); return <p key={i} className="brief-one"><strong>{k}:</strong>{v.join(':')}</p> }
        const h = l.match(/^\d\)\s*(.+)/)
        if (h) return <h3 key={i} className="brief-h">{title(h[1])}</h3>
        const c = dotFor(l)
        if (/^\s*([-•]|\d+\.)\s/.test(l)) return <p key={i} className="brief-li">{c ? <i className={`dotc ${c}`} aria-hidden /> : <span className="brief-bullet" aria-hidden />}<span>{clean(l.replace(/^\s*\d+\.\s/, ''))}</span></p>
        if (/:\s*$/.test(l) || /\(\d+\):?$/.test(l)) return <p key={i} className="brief-sub">{clean(l)}</p>
        return <p key={i} className="brief-p">{clean(l)}</p>
      })}
    </div>
  )
}

function Ring({ pct }: { pct: number }) {
  const r = 34, c = 2 * Math.PI * r
  return (
    <svg className="ring" width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={`${pct}% complete`}>
      <circle cx="44" cy="44" r={r} fill="none" stroke="var(--line)" strokeWidth="9" />
      <circle cx="44" cy="44" r={r} fill="none" stroke="var(--ok)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 44 44)" />
      <text x="44" y="50" textAnchor="middle" className="ring-n">{pct}%</text>
    </svg>
  )
}
