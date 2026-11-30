import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { docStatus } from '@/lib/readiness'

// Spreadsheet programs run text that starts with = + - @ as a formula: neutralise it.
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }
const csv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
const nm = (x: any) => (Array.isArray(x) ? x[0] : x)?.full_name ?? ''

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  const { data: me } = user ? await sb.from('staff').select('role').eq('id', user.id).eq('active', true).maybeSingle() : { data: null }
  if (!me || me.role === 'contractor') return new NextResponse('Not allowed', { status: 403 })
  let body = ''
  if (kind === 'visits') {
    const { data } = await sb.from('time_entries').select('clock_in,clock_out,staff(full_name),clients(full_name)').gte('clock_in', new Date(Date.now() - 90 * 864e5).toISOString()).order('clock_in', { ascending: false }).limit(5000)
    body = csv(['Caregiver', 'Client', 'Clock in', 'Clock out', 'Hours'], (data ?? []).map((r) => [nm(r.staff), nm(r.clients), r.clock_in, r.clock_out ?? '', r.clock_out ? ((Date.parse(r.clock_out) - Date.parse(r.clock_in)) / 36e5).toFixed(2) : '']))
  } else if (kind === 'binders') {
    const { data } = await sb.from('binders').select('number,title,requirements(title,label,due_on,evidence_path)').order('number')
    body = csv(['Binder', 'Title', 'Requirement', 'Status', 'Due'], (data ?? []).flatMap((b) => (b.requirements ?? []).map((r: any) => [b.number, b.title, r.title, docStatus(r).label, r.due_on ?? ''])))
  } else if (kind === 'invoices') {
    const { data } = await sb.from('invoices').select('period_start,period_end,hours,amount_cents,status,clients(full_name)').order('created_at', { ascending: false })
    body = csv(['Client', 'Period start', 'Period end', 'Hours', 'Amount', 'Status'], (data ?? []).map((r) => [nm(r.clients), r.period_start, r.period_end, r.hours, (r.amount_cents / 100).toFixed(2), r.status]))
  } else if (kind === 'staff') {
    const { data } = await sb.from('staff').select('full_name,role,email,active').order('full_name')
    body = csv(['Name', 'Role', 'Email', 'Active'], (data ?? []).map((r) => [r.full_name, r.role, r.email, r.active ? 'yes' : 'no']))
  } else return new NextResponse('Not found', { status: 404 })
  await sb.rpc('log_read', { t: `export:${kind}`, rid: 'csv' })
  return new NextResponse(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } })
}
