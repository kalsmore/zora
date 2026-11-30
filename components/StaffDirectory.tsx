'use client'
import { useState } from 'react'
import Link from 'next/link'
import './gr-workspace.css'

type Person = { id: string; full_name: string; email: string; role: string; active: boolean; training?: string }
const roles: Record<string,string> = { owner:'Owner', admin:'Admin', office:'Office', rn:'Registered nurse', contractor:'Contractor' }

export default function StaffDirectory({ people, update, remove, resetMfa, viewer, manage }: { people: Person[]; update?: (fd: FormData) => Promise<void>; remove?: (fd: FormData) => Promise<void>; resetMfa?: (fd: FormData) => Promise<void>; viewer?: { id: string; role: string }; manage?: boolean }) {
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const matches = people.filter(p => (!role || p.role === role) && (!status || (p.active ? 'active' : 'inactive') === status) && [p.full_name,p.email].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const pages = Math.max(1,Math.ceil(matches.length / 6))
  const current = Math.min(pages,page)
  return <section className="gr-directory panel"><header><div><h2>Staff directory</h2><span className="muted">{people.length} staff and contractors</span></div>{manage && <Link href="/settings#invite-staff">Invite staff</Link>}</header>
    <div className="gr-tools"><label>Search staff<input type="search" placeholder="Name or email" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} /></label>
    <label>Role<select value={role} onChange={e=>{setRole(e.target.value);setPage(1)}}><option value="">All roles</option>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div>
    <div className="table-wrap"><table><thead><tr><th>Team member</th><th>Role</th><th>Status</th>{update ? <th>Access</th> : <th>Training &amp; signatures</th>}</tr></thead><tbody>{matches.slice((current-1)*6,current*6).map(p=><tr key={p.id}><td><div className="gr-person"><span aria-hidden="true">{p.full_name.trim().split(/\s+/).map(n=>n[0]).slice(0,2).join('')}</span><div><strong>{p.full_name}</strong><small>{p.email}</small></div></div></td><td>{roles[p.role] ?? p.role}</td><td><span className={'gr-state '+(p.active?'on':'')}>{p.active?'Active':'Inactive'}</span></td>
      <td>{update ? (viewer?.id === p.id ? <span className="muted">You</span> : viewer?.role === 'admin' && (p.role === 'owner' || p.role === 'admin') ? <span className="muted">Owner only</span> : <details><summary>Edit access</summary><form action={update}><input type="hidden" name="id" value={p.id}/><label>Role<select name="role" defaultValue={p.role}>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label><input type="checkbox" name="active" defaultChecked={p.active}/> Active</label><button>Save</button></form>{remove && p.active && <form action={remove} data-confirm onSubmit={e=>{if(!confirm(`Remove ${p.full_name}? They are signed out and cannot sign in. Past records stay.`))e.preventDefault()}}><input type="hidden" name="id" value={p.id}/><button className="ghost danger">Remove access</button></form>}{resetMfa && p.active && <form action={resetMfa} data-confirm onSubmit={e=>{if(!confirm(`Reset ${p.full_name}'s two-step sign-in? Do this only if they lost their phone. They set up a new authenticator at their next sign-in.`))e.preventDefault()}}><input type="hidden" name="id" value={p.id}/><button className="ghost danger">Reset two-step sign-in</button></form>}</details>) : p.training}</td></tr>)}</tbody></table></div>
    {!matches.length && <p className="empty">No staff match this view.</p>}<footer><span aria-live="polite">{matches.length ? `${(current-1)*6+1}–${Math.min(current*6,matches.length)} of ${matches.length}` : '0 results'}</span><div><button className="ghost" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button> <button className="ghost" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div></footer></section>
}
