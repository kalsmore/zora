import { unfl } from '@/lib/flash'

// The outcome of the last action on this page, from a signed ?err= / ?ok= (lib/act.ts back()). Unsigned text is ignored.
export function Flash({ q }: { q: { err?: string; ok?: string } }) {
  const err = unfl(q.err), ok = unfl(q.ok)
  return (
    <>
      {err && <p role="alert" className="flash bad">{err}</p>}
      {ok && <p role="status" className="flash ok">{ok}</p>}
    </>
  )
}
