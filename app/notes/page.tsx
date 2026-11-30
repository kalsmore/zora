import { redirect } from 'next/navigation'
import { me, one } from '@/lib/db'

export const metadata = { title: 'Notes to write' }

// Old address, kept so every link and bookmark still works: there is only one Zova-Log form now.
export default async function Notes() {
  const { sb, me: m } = await me()
  const { data } = await sb.from('time_entries').select('id,service_notes(id)').eq('staff_id', m.id).not('clock_out', 'is', null).order('clock_in', { ascending: false }).limit(20)
  const todo = (data ?? []).find((e) => !one(e.service_notes))
  redirect(todo ? `/tlogs/new?entry=${todo.id}` : '/tlogs')
}
