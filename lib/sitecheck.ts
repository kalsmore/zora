import type { admin } from './db'
import { dlabel, dkey } from './ops'

export type Issue = { key: string; page: string; title: string; detail: string; link: string }

// One pass over the pages the agent does not already watch (schedule, clock-outs, Zova-Logs, credentials and binders are in runAgent).
// Each problem names the page that fixes it. No client names are sent anywhere: this is plain database logic.
// `a` is one agency's scoped client (adminFor / mine / icc): the list never mixes agencies.
export async function siteIssues(a: ReturnType<typeof admin>): Promise<Issue[]> {
  const now = Date.now(), today = new Date(now).toISOString().slice(0, 10), plus = (d: number) => new Date(now + d * 864e5).toISOString().slice(0, 10), ago = (d: number) => new Date(now - d * 864e5).toISOString()
  const [{ data: clients }, { data: auths }, { data: inv }, { data: notes }] = await Promise.all([
    a.from('clients').select('id,full_name,next_review_on,care_plan_approved_at').eq('active', true),
    a.from('authorizations').select('id,auth_number,ends_on,clients(full_name,active)').lte('ends_on', plus(30)).gte('ends_on', plus(-30)),
    a.from('invoices').select('id,status,created_at,period_end,clients(full_name)').in('status', ['draft', 'sent']),
    a.from('service_notes').select('id,signed_at,time_entries(clients(full_name))').is('rn_reviewed_at', null).not('signed_at', 'is', null).lt('signed_at', ago(3)),
  ])
  const one = (x: any) => (Array.isArray(x) ? x[0] : x)
  const out: Issue[] = []
  for (const c of (clients ?? []) as any[]) {
    if (!c.care_plan_approved_at) out.push({ key: `site:plan:${c.id}`, page: 'Clients & care plans', title: `${c.full_name} has no approved care plan`, detail: 'Open the client, check the care plan and approve it.', link: `/people/${c.id}` })
    if (c.next_review_on && c.next_review_on < today) out.push({ key: `site:review:${c.id}:${c.next_review_on}`, page: 'Clients & care plans', title: `${c.full_name}'s care plan review is overdue`, detail: `The review was due ${dlabel(c.next_review_on)}. Do the review and set the next date.`, link: `/people/${c.id}` })
  }
  for (const x of (auths ?? []) as any[]) {
    const cl = one(x.clients); if (cl?.active === false) continue
    out.push({ key: `site:auth:${x.id}`, page: 'Authorizations', title: `${cl?.full_name}'s authorization ${x.ends_on < today ? 'ended' : 'ends soon'} (${dlabel(x.ends_on)})`, detail: 'Add the renewed authorization so visits stay billable.', link: '/authorizations' })
  }
  for (const i of (inv ?? []) as any[]) {
    const cl = one(i.clients)
    if (i.status === 'draft' && i.created_at < ago(7)) out.push({ key: `site:draft:${i.id}`, page: 'Billing & finance', title: `${cl?.full_name}'s invoice has been a draft for over a week`, detail: 'Check it and mark it sent.', link: '/billing' })
    if (i.status === 'sent' && i.created_at < ago(30)) out.push({ key: `site:unpaid:${i.id}`, page: 'Billing & finance', title: `${cl?.full_name}'s invoice has been unpaid for over 30 days`, detail: 'Follow up, then mark it paid.', link: '/billing' })
  }
  for (const n of (notes ?? []) as any[]) {
    const cl = one(one(n.time_entries)?.clients)
    out.push({ key: `site:rn:${n.id}`, page: 'RN oversight', title: `A note for ${cl?.full_name ?? 'a client'} has waited over 3 days for RN review`, detail: 'The RN opens it and signs the review.', link: '/oversight' })
  }
  return out
}

// Problems the AI can fix itself: ask the caregiver to add a phone number so reminders can reach them.
export async function siteFixes(a: ReturnType<typeof admin>) {
  const month = new Date().toISOString().slice(0, 7)
  const { data } = await a.from('staff').select('id,full_name').eq('active', true).eq('role', 'contractor').or('phone.is.null,phone.eq.')
  return ((data ?? []) as any[]).map((s) => ({ dedupe: `phone:${s.id}:${month}`, kind: 'remind_note' as const, title: `Ask ${s.full_name} to add a mobile number`, detail: 'No phone number on file, so text reminders cannot reach them.',
    payload: { staff_id: s.id, subject: 'Please add your mobile number', body: 'We have no mobile number for you. Open Profile, add it and tick the box to get text reminders about your visits. Thank you.' } }))
}
