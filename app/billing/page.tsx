import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { mine, me, isManager, one } from '@/lib/db'
import { usd } from '@/lib/stats'
import { draftInvoices } from '@/lib/workflows'
import { must } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'Billing & finance' }

async function draft() { 'use server'; const { me: m } = await me(); if (m.role !== 'owner' && m.role !== 'admin') return; await draftInvoices(await mine()); revalidatePath('/billing') }
async function mark(fd: FormData) {
  'use server'
  const { me: m } = await me()
  const to = String(fd.get('to'))
  if ((m.role !== 'owner' && m.role !== 'admin') || !['sent', 'paid'].includes(to)) return
  must(await (await mine()).from('invoices').update({ status: to }).eq('id', String(fd.get('id'))).select('id'), '/billing', 'The invoice was not updated.', { rows: true })
  revalidatePath('/billing')
}

export default async function Billing({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const flashQ = await searchParams
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const { data } = await sb.from('invoices').select('id,period_start,period_end,hours,amount_cents,status,clients(full_name)').order('created_at', { ascending: false }).limit(100)
  const rows = data ?? []
  const sum = (st: string) => rows.filter((r) => r.status === st).reduce((a, r) => a + r.amount_cents, 0)
  const canEdit = m.role === 'owner' || m.role === 'admin'
  return (
    <div className="stack">
      <Flash q={flashQ} />
      <header className="page-head"><div><h1>Billing &amp; finance</h1><p>Drafts come from completed visits. Nothing is sent to a payer from here.</p></div>
        {canEdit && <form action={draft}><button>Draft invoices from the last 14 days</button></form>}</header>
      <div className="tiles">
        <div className="tile"><b className="num">{usd(sum('sent'))}</b><span>Outstanding</span></div>
        <div className="tile"><b className="num">{usd(sum('draft'))}</b><span>In draft</span></div>
        <div className="tile"><b className="num">{usd(sum('paid'))}</b><span>Paid</span></div>
        <div className="tile"><b className="num">{rows.length}</b><span>Invoices</span></div>
      </div>
      <section className="panel"><div className="panel-body table-wrap">
        <table><thead><tr><th>Client</th><th>Period</th><th>Hours</th><th>Amount</th><th>Status</th>{canEdit && <th />}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td>{one(r.clients as any)?.full_name}</td><td className="num">{r.period_start} to {r.period_end}</td><td className="num">{r.hours}</td><td className="num">{usd(r.amount_cents)}</td>
              <td><span className={`status ${r.status === 'paid' ? 'green' : r.status === 'sent' ? 'yellow' : 'none'}`}>{r.status === 'sent' ? 'Outstanding' : r.status[0].toUpperCase() + r.status.slice(1)}</span></td>
              {canEdit && <td>{r.status !== 'paid' && <form action={mark}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={r.status === 'draft' ? 'sent' : 'paid'} /><button className="ghost sm">{r.status === 'draft' ? 'Mark sent' : 'Mark paid'}</button></form>}</td>}
            </tr>))}</tbody></table>
        {!rows.length && <p className="empty">No invoices yet. Use “Draft invoices” after visits are completed.</p>}
      </div></section>
    </div>
  )
}
