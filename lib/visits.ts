import { dkey, dlabel, tm } from './ops'

// Cancel one visit for the office. `a` is the agency-scoped client from mine().
// Returns a reason when nothing was cancelled, or null when it was: the visit is deleted,
// an undo record is kept (Coverage → Recently changed, 7 days) and the caregiver gets a message.
export async function cancelVisit(a: any, id: string): Promise<string | null> {
  const { data: used } = await a.from('time_entries').select('id').eq('shift_id', id).limit(1)
  if (used?.length) return 'Someone already clocked in for this visit, so it cannot be cancelled. Edit the time on the Visits page instead.'
  const { data: row } = await a.from('shifts').select('id,client_id,staff_id,starts_at,ends_at').eq('id', id).maybeSingle()
  if (!row) return 'That visit was already removed.'
  // The undo record comes first: a visit is never deleted without a way back.
  const { data: undo, error: noUndo } = await a.from('undo_log').insert({ kind: 'shift_deleted', shift_id: id, data: row }).select('id').maybeSingle()
  if (noUndo) return 'The visit was not cancelled. Try again.'
  const { data: gone, error } = await a.from('shifts').delete().eq('id', id).select('id')
  if (error || !gone?.length) {
    if (undo?.id) await a.from('undo_log').delete().eq('id', undo.id)
    return 'The visit was not cancelled. Try again.'
  }
  if (row.staff_id) await a.from('messages').insert({ staff_id: row.staff_id, subject: 'Visit cancelled', body: `Your visit on ${dlabel(dkey(row.starts_at))} ${tm(row.starts_at)}–${tm(row.ends_at)} was cancelled by the office. You do not need to go.`, from_office: true })
  return null
}
