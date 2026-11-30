import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Download } from 'lucide-react'
import { me, isManager } from '@/lib/db'

export const metadata = { title: 'Reports' }

const REPORTS = [
  ['visits', 'Visits and hours', 'Last 90 days: caregiver, client, clock-in, clock-out, hours'],
  ['binders', 'Binder status', 'Every requirement with its status and due date'],
  ['invoices', 'Invoices', 'Period, hours, amount and status'],
  ['staff', 'Team directory', 'Names, roles and active status'],
]

export default async function Reports() {
  const { me: m } = await me()
  if (!isManager(m)) redirect('/')
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Reports</h1><p>CSV files open in Excel or Google Sheets. Each download is recorded in the audit log.</p></div></header>
      <div className="modules">
        {REPORTS.map(([k, t, d]) => <Link key={k} href={`/reports/${k}`} prefetch={false} className="module"><span className="ic"><Download size={18} aria-hidden /></span><span className="t">{t}<small>{d}</small></span><span className="pill mute">CSV</span></Link>)}
      </div>
    </div>
  )
}
