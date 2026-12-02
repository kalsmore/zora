import Link from 'next/link'
import { ThemeToggle } from './Theme'

// The frame every sign-in and account page shares: the form on the left, a care photo with a short promise on the right
// (above the form on phones). Only the frame lives here; each page keeps its own forms and server actions.
export function AuthFrame({ kicker, title, points, foot, children }: { kicker: string; title: string; points: string[]; foot?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="gr-access">
      <section className="gr-access-form">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Link href="/welcome" className="gr-wordmark"><img src="/brand/zovavera-rounded-512.png" alt="" width={38} height={38} />ZovaVera</Link>
          <ThemeToggle />
        </div>
        <div className="gr-access-fields">{children}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', alignItems: 'center' }}>{foot}<span className="muted">Home care agency software · <Link href="/welcome">About ZovaVera</Link></span></div>
      </section>
      <aside className="gr-access-art"><div><small>{kicker}</small><h2>{title}</h2><ul className="gr-points">{points.map((p) => <li key={p}>{p}</li>)}</ul></div></aside>
    </div>
  )
}
