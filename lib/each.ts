import { logErr } from './redact'

// Runs fn for each agency one at a time. A throw or a hang (> ms) in one agency is recorded and the rest still run.
// With stopAt (a time), no new agency is started after it: the caller's time limit is kept and the rest wait for the next run.
// ponytail: a timed-out call keeps running in the background (fetch cannot be cancelled from here).
export async function eachOrg(ids: string[], fn: (id: string) => Promise<number>, ms = 60_000, o: { stopAt?: number } = {}): Promise<{ made: number; failed: string[]; skipped?: string[] }> {
  let made = 0
  const failed: string[] = [], skipped: string[] = []
  for (const id of ids) {
    if (o.stopAt && Date.now() >= o.stopAt) { skipped.push(id); continue }
    let t: ReturnType<typeof setTimeout> | undefined
    try {
      made += await Promise.race([fn(id), new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms) })])
    } catch (e) { failed.push(id); logErr(`agency job failed ${id}`, e) }
    finally { clearTimeout(t) }
  }
  return o.stopAt ? { made, failed, skipped } : { made, failed } // the original shape when no time budget is used
}
