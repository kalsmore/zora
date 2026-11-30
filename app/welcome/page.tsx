import Link from 'next/link'
import { Leaf, ShieldCheck, Sparkles, FolderCheck } from 'lucide-react'
import { demoOn } from '@/lib/demo'

export const metadata = { title: { absolute: 'ZovaVera — Your entire business. One intelligent platform.' } }

export default function Welcome() {
  return (
    <div className="land">
      <header><span className="fld-brand"><span className="brand-mark"><Leaf size={15} aria-hidden /></span>ZovaVera</span>
        <nav>{demoOn() && <Link href="/demo">Try the demo</Link>}<Link href="/start?mode=signin">Sign in</Link></nav></header>
      <section className="land-hero"><h1>Your entire agency.<br />One intelligent platform.</h1>
        <p>Scheduling, visits, compliance binders and an AI assistant that prepares the work and waits for your approval before it acts.</p>
        <div className="row">{demoOn() && <Link href="/demo"><button className="big">Try it free for 15 minutes</button></Link>}<Link href="/start"><button className="big ghost">Create your agency</button></Link></div></section>
      <section className="cards3">
        <div className="card"><FolderCheck aria-hidden /><h3>Your folders, reviewed monthly</h3><p className="muted">Add your policy folders, mark them ready, and the AI checks each one every month for what needs to change.</p></div>
        <div className="card"><Sparkles aria-hidden /><h3>AI that asks first</h3><p className="muted">Every action it wants to take lands in an approval queue. Nothing happens until an admin says yes.</p></div>
        <div className="card"><ShieldCheck aria-hidden /><h3>Built for home care</h3><p className="muted">Separate workspace per agency, audit trail on every change, automatic sign-out after inactivity.</p></div>
      </section>
    </div>
  )
}
