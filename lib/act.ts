import { redirect } from 'next/navigation'
import { fl } from './flash'
import { logErr } from './redact'

// Server actions: a page may say "saved" only when the database really saved it (backend audit 2026-12-01, S2).
// Supabase does not throw on failure, and an update or delete that matches no row (wrong id, refused by a row rule,
// already changed by someone else) returns no error at all. Callers that need a row add .select('id') and pass rows.

type Res = { error: unknown; data?: unknown }

// True when the write succeeded and, with rows, changed at least one row.
export function wrote(r: Res, rows = false): boolean {
  if (r.error) return false
  if (!rows) return true
  return Array.isArray(r.data) ? r.data.length > 0 : r.data != null
}

// Back to the page with a signed message (shown by <Flash>). Never returns.
export function back(path: string, err?: string, ok?: string): never {
  const sep = path.includes('?') ? '&' : '?'
  redirect(err ? `${path}${sep}err=${fl(err)}` : ok ? `${path}${sep}ok=${fl(ok)}` : path)
}

// Database refusals people can act on, by Postgres error code. Anything else gets the caller's general message.
export const CLASH = { '23P01': 'That caregiver already has a visit at that time. Nothing was changed.' } // migration 0046

// Stops the action and tells the person when a write did not happen. The cause is logged without any record text.
export function must(r: Res, path: string, msg: string, o: { rows?: boolean; codes?: Record<string, string> } = {}): void {
  if (wrote(r, o.rows)) return
  const code = String((r.error as { code?: unknown } | null)?.code ?? '')
  if (r.error) logErr(`action write failed ${path.split('?')[0]}`, r.error)
  back(path, o.codes?.[code] ?? msg)
}
