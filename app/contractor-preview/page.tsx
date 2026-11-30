import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { me, isManager } from '@/lib/db'
import { demoOn } from '@/lib/demo'

export const metadata = { title: 'Contractor phone view' }

export const dynamic = 'force-dynamic'
export default async function ContractorPreview() {
  if (!demoOn()) notFound()
  const { me: m } = await me()
  if (!isManager(m)) redirect('/field')
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Contractor phone view</h1><p>This is what a caregiver sees on their phone: today’s visit, the four steps, what to know before arriving, and a simple tab bar. It shows a real contractor’s upcoming visit; sending messages is turned off here.</p></div>
        <Link href="/field" target="_blank"><button className="ghost">Open full screen</button></Link></header>
      <div className="phone" role="img" aria-label="Contractor app preview"><div className="phone-notch" /><iframe src="/field" title="Contractor app" /></div>
    </div>
  )
}
