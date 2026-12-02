import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { ShieldCheck, Sparkles, FolderCheck, CalendarRange, Timer, NotebookPen, Stethoscope, BadgeCheck, Receipt, PenLine, MessageSquare, BarChart3, Building2, UserCog, Smartphone, LockKeyhole, History, CheckCircle2, ArrowRight, HeartHandshake } from 'lucide-react'
import { demoOn } from '@/lib/demo'
import { ThemeToggle } from '@/components/Theme'

export const metadata = { title: { absolute: 'ZovaVera — Your entire agency. One intelligent platform.' } }

// Stock photos under the Unsplash licence (public/ui/photos/CREDITS.md). They show models, not real staff or clients.
function Photo({ name, alt, eager, sizes = '(max-width: 900px) 100vw, 600px' }: { name: string; alt: string; eager?: boolean; sizes?: string }) {
  return (
    <picture>
      <source type="image/webp" srcSet={`/ui/photos/${name}-800.webp 800w, /ui/photos/${name}-1600.webp 1600w`} sizes={sizes} />
      <img src={`/ui/photos/${name}-1600.jpg`} alt={alt} width={1600} height={1200} {...(eager ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const, decoding: 'async' as const })} />
    </picture>
  )
}

const ROLES: [LucideIcon, string, string, string[]][] = [
  [Building2, 'Owners and administrators', 'One view of the whole agency each morning: what is covered, what is overdue and what needs a decision.', ['Daily executive briefing', 'Compliance binders with evidence', 'Billing, reports and audit trail']],
  [Stethoscope, 'Office staff and nurses', 'The schedule, coverage gaps, visit notes waiting for review and care plans coming due, in one place.', ['Schedule and open-shift coverage', 'RN review of visit notes', 'Credentials and training tracking']],
  [Smartphone, 'Caregivers in the field', 'A simple phone app: the next visit, clock in and out, the visit note, messages from the office.', ['Clock in and out at the visit', 'Zova-Logs after every visit', 'Read and sign assigned items']],
]

const MODULES: [LucideIcon, string, string][] = [
  [CalendarRange, 'Scheduling', 'Weekly schedule, open shifts and coverage for visits nobody is working.'],
  [Timer, 'Clock-in and visit time', 'Caregivers clock in and out; the office sees every visit’s status.'],
  [NotebookPen, 'Zova-Logs', 'Visit notes and incident logs, written on the phone after each visit.'],
  [Stethoscope, 'RN oversight', 'Notes waiting for nurse review, supervisory visits and care plan dates.'],
  [FolderCheck, 'Compliance binders', 'Requirements, due dates and uploaded evidence, organised by binder.'],
  [BadgeCheck, 'Credentials and training', 'What is expiring or missing for each employee, before it lapses.'],
  [Receipt, 'Billing and authorizations', 'Invoices outstanding and approved hours with their end dates.'],
  [PenLine, 'E-signatures', 'Send documents for signature and keep the signed copy on file.'],
  [MessageSquare, 'Messages and announcements', 'Threads with caregivers and notices for the whole team.'],
  [HeartHandshake, 'Family updates', 'Drafts the office reviews before anything reaches a family.'],
  [BarChart3, 'Reports', 'CSV exports of time, staff, binders and invoices.'],
  [UserCog, 'Team and access', 'Invitations, roles and access you can remove in one step.'],
]

export default function Welcome() {
  const demo = demoOn()
  return (
    <div className="site">
      <header className="site-nav">
        <Link href="/welcome" className="wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={34} height={34} />ZovaVera</Link>
        <nav aria-label="Site">
          <span className="links"><a href="#roles">Who it serves</a><a href="#platform">Platform</a><a href="#trust">Security</a><a href="#start">Get started</a></span>
          <Link href="/start?mode=signin">Sign in</Link>
          <Link href="/start" className="cta">Create your agency</Link>
        </nav>
      </header>

      <main id="main-content">
        <section className="hero" aria-labelledby="hero-h">
          <div className="land-photos"><Photo name="care-smile" alt="" eager sizes="100vw" /></div>
          <div className="hero-inner">
            <p className="eyebrow">Software for home care agencies</p>
            <h1 id="hero-h">Your entire agency. One intelligent platform.</h1>
            <p className="lead">Scheduling, visits, clinical oversight and compliance binders in one secure workspace for your agency, with an AI assistant that prepares the work and waits for your approval before it acts.</p>
            <div className="actions">
              <Link href="/start" className="cta-btn">Create your agency <ArrowRight size={18} aria-hidden /></Link>
              {demo ? <Link href="/demo" className="cta-btn alt">Try the 15-minute demo</Link> : <Link href="/start?mode=signin" className="cta-btn alt">Sign in</Link>}
            </div>
            <div className="hero-facts">
              <span><Building2 size={17} aria-hidden /> A separate workspace for each agency</span>
              <span><LockKeyhole size={17} aria-hidden /> Two-step sign-in for office and nursing roles</span>
              <span><Sparkles size={17} aria-hidden /> AI acts only after approval</span>
            </div>
          </div>
        </section>

        <section className="sect" id="roles" aria-labelledby="roles-h">
          <div className="sect-inner">
            <div className="sect-head"><p className="eyebrow">Who it serves</p><h2 id="roles-h">Built around the people who deliver care</h2><p>Each person sees the work that belongs to their role. Owners see the agency, the office sees the day, caregivers see their next visit.</p></div>
            <div className="who-grid">
              {ROLES.map(([Icon, title, body, points]) => (
                <article key={title} className="who-card">
                  <span className="ic"><Icon size={22} aria-hidden /></span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                  <ul>{points.map((p) => <li key={p}><CheckCircle2 size={16} aria-hidden />{p}</li>)}</ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="sect tint" aria-labelledby="comp-h">
          <div className="sect-inner split">
            <figure><Photo name="care-talk" alt="A nurse in scrubs talking with an older woman at home" /><figcaption><FolderCheck size={18} aria-hidden />Every requirement has an owner, a due date and its evidence.</figcaption></figure>
            <div className="copy">
              <p className="eyebrow">Compliance</p>
              <h2 id="comp-h">Readiness you can see, not a binder on a shelf</h2>
              <p>Requirements live in digital binders with their evidence attached. The dashboard shows what is complete, what needs attention and what is overdue, and nothing is marked complete without proof.</p>
              <ul className="feat-list">
                <li><span className="ic"><FolderCheck size={19} aria-hidden /></span><div><b>Binders with evidence</b><span>Upload the document once; it stays with the requirement.</span></div></li>
                <li><span className="ic"><BadgeCheck size={19} aria-hidden /></span><div><b>Credentials and training</b><span>Expiring and missing items per employee, flagged ahead of time.</span></div></li>
                <li><span className="ic"><Stethoscope size={19} aria-hidden /></span><div><b>Nurse oversight</b><span>Visit notes wait for RN review; care plan review dates are tracked.</span></div></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="sect" id="platform" aria-labelledby="plat-h">
          <div className="sect-inner">
            <div className="sect-head"><p className="eyebrow">The platform</p><h2 id="plat-h">Everything the agency runs on, in one place</h2><p>One sign-in replaces the spreadsheets, paper logs and separate tools your team switches between every day.</p></div>
            <div className="mod-grid">
              {MODULES.map(([Icon, title, body]) => <div key={title}><Icon size={22} aria-hidden /><h3>{title}</h3><p>{body}</p></div>)}
            </div>
          </div>
        </section>

        <section className="sect tint" aria-labelledby="field-h">
          <div className="sect-inner split flip">
            <figure><Photo name="care-walk" alt="A caregiver helping an older woman walk at home" /><figcaption><Smartphone size={18} aria-hidden />Installs on the caregiver’s phone from the browser.</figcaption></figure>
            <div className="copy">
              <p className="eyebrow">In the field</p>
              <h2 id="field-h">Made for the visit, not the desk</h2>
              <p>Caregivers open the field app and see their next visit, what to know before they arrive and the approved care for the day. Clock-in, the visit note and messages to the office are one tap away.</p>
              <ul className="feat-list">
                <li><span className="ic"><Timer size={19} aria-hidden /></span><div><b>Clock in and out</b><span>Visit times recorded at the visit, corrections handled by the office.</span></div></li>
                <li><span className="ic"><NotebookPen size={19} aria-hidden /></span><div><b>Zova-Logs</b><span>The visit note after clock-out, never blocking it.</span></div></li>
                <li><span className="ic"><MessageSquare size={19} aria-hidden /></span><div><b>Office messages</b><span>Cancellations and changes reach the caregiver directly.</span></div></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="sect trust" id="trust" aria-labelledby="trust-h">
          <div className="sect-inner">
            <div className="sect-head"><p className="eyebrow">Security and control</p><h2 id="trust-h">Client information stays inside your agency</h2><p>Each agency has its own workspace, enforced by the database itself, not only by what the screen shows.</p></div>
            <div className="trust-grid">
              <div><LockKeyhole size={22} aria-hidden /><h3>Signed-in, and signed out</h3><p>Two-step sign-in for owners, administrators, office staff and nurses, and automatic sign-out after 30 minutes without activity.</p></div>
              <div><History size={22} aria-hidden /><h3>A record of every change</h3><p>Changes are written to an audit log the owner can review, and a cancelled visit can be restored for seven days.</p></div>
              <div><ShieldCheck size={22} aria-hidden /><h3>AI that asks first</h3><p>The assistant prepares reminders, reviews and drafts. Anything that changes records waits in an approval queue.</p></div>
            </div>
          </div>
        </section>

        <section className="sect" id="start" aria-labelledby="start-h">
          <div className="sect-inner">
            <div className="sect-head"><p className="eyebrow">Get started</p><h2 id="start-h">Your agency workspace in about two minutes</h2><p>Confirm your email, choose a password, and the setup page walks you through the first three steps.</p></div>
            <div className="steps3">
              <div><h3>Create your agency</h3><p>Enter your agency name and work email. Opening the confirmation link lets you choose your password.</p></div>
              <div><h3>Invite your team</h3><p>Add office staff, nurses and caregivers by email. Each person signs in with the role you give them.</p></div>
              <div><h3>Schedule the first visit</h3><p>Add a client and a visit. The caregiver sees it in the field app as soon as it is on the schedule.</p></div>
            </div>
            <div className="closing" style={{ marginTop: 'clamp(40px, 6vw, 72px)' }}>
              <div><h2>Bring the whole agency into one place.</h2><p>Already part of an agency? Sign in, or use the email link from your invitation.</p></div>
              <div className="actions">
                <Link href="/start" className="cta-btn">Create your agency</Link>
                <Link href="/start?mode=invited" className="cta-btn alt">I was invited</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <div className="sect-inner">
          <Link href="/welcome" className="wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={28} height={28} />ZovaVera</Link>
          <nav aria-label="Footer">
            <Link href="/start?mode=signin">Sign in</Link>
            <Link href="/start?mode=invited">I was invited</Link>
            <Link href="/start">Create your agency</Link>
            {demo && <Link href="/demo">Demo</Link>}
          </nav>
          <ThemeToggle />
        </div>
      </footer>
    </div>
  )
}
