import { logErr } from './redact'

// Await a database write and stop if it failed, instead of carrying on as if it worked.
// The error is logged for support (code only); the person sees the friendly error page with a reference.
export async function saved<T extends { error: unknown }>(q: PromiseLike<T>, label: string): Promise<T> {
  const r = await q
  if (r.error) {
    logErr(label, r.error)
    throw new Error('This change was not saved. Please try again.')
  }
  return r
}
