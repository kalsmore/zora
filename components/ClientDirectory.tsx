'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import './gr-workspace.css'

type Client = {
  id: string; full_name: string; service_type: string | null; active: boolean
  next_review_on: string | null; review: 'red' | 'yellow' | 'green'
}

export default function ClientDirectory({ clients, children }: { clients: Client[]; children?: ReactNode }) {
  const [name, setName] = useState('')
  const [service, setService] = useState('')
  const [activity, setActivity] = useState('')
  const [page, setPage] = useState(1)
  const services = [...new Set(clients.map(c => c.service_type).filter((s): s is string => Boolean(s)))].sort()
  const matches = clients.filter(c => c.full_name.toLowerCase().includes(name.trim().toLowerCase())
    && (!service || service === c.service_type) && (!activity || c.active === (activity === 'active')))
  const pages = Math.max(1, Math.ceil(matches.length / 6))
  const current = Math.min(page, pages)
  const start = (current - 1) * 6
  return <section className="gr-directory panel" aria-labelledby="client-directory-title">
    <header><div><h2 id="client-directory-title">Client directory</h2><span className="muted">{clients.length} {clients.length === 1 ? 'client' : 'clients'}</span></div></header>
    <div className="gr-tools">
      <label>Search clients<input type="search" placeholder="Client name" value={name} onChange={e => {setName(e.target.value); setPage(1)}} /></label>
      <label>Service<select value={service} onChange={e => {setService(e.target.value); setPage(1)}}><option value="">All services</option>{services.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Status<select value={activity} onChange={e => {setActivity(e.target.value); setPage(1)}}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
    </div>
    <div className="table-wrap"><table><thead><tr><th>Client</th><th>Service</th><th>Status</th><th>Next plan review</th></tr></thead><tbody>
      {matches.slice(start,start+6).map(c => <tr key={c.id}><td><div className="gr-person"><span aria-hidden>{c.full_name.trim().split(/\s+/).map(n=>n[0]).slice(0,2).join('')}</span><Link href={`/people/${c.id}`}>{c.full_name}</Link></div></td><td>{c.service_type || 'Unspecified'}</td><td><span className={'gr-state '+(c.active?'on':'')}>{c.active?'Active':'Inactive'}</span></td><td>{c.next_review_on ? <><time dateTime={c.next_review_on}>{c.next_review_on}</time> <span className={'status '+c.review}>{{red:'Overdue',yellow:'Due soon',green:'Upcoming'}[c.review]}</span></> : 'No date set'}</td></tr>)}
    </tbody></table></div>
    {!matches.length && <p className="empty">{clients.length ? 'No clients match this view.' : 'No clients to display.'}</p>}
    <footer><span aria-live="polite">{matches.length ? `${start+1}–${Math.min(start+6,matches.length)} of ${matches.length}` : '0 results'}</span><div><button className="ghost" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button> <button className="ghost" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div></footer>
    {children && <details style={{padding:'14px 20px',borderTop:'1px solid var(--line)'}}><summary>Add client</summary>{children}</details>}
  </section>
}
