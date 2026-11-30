// The AI only drafts. Before its text is spoken, texted or shown, reject anything that could carry an injected instruction or break the layout.
// Rejected text falls back to the deterministic briefing, which is built only from the snapshot.
export function acceptable(t: string | null | undefined): string | null {
  if (!t) return null
  const s = t.trim()
  if (s.length < 40 || s.length > 2500) return null
  if (/https?:\/\/|www\.|<\/?[a-z]|[\w.+-]+@[\w-]+\.\w+|\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/i.test(s)) return null // links, tags, emails, phone numbers
  if (/ignore (all |any )?(previous|prior|above)|system prompt|as an ai\b/i.test(s)) return null
  const lines = s.split('\n').map((l) => l.trim()).filter(Boolean)
  return lines.every((l) => l.length < 600) ? s : null
}

// Outside text (email subjects, previews) is data. Strip anything that could carry a link or a number to call before it reaches the briefing.
export const clean = (t: string) => t
  .replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]')
  .replace(/[\w.+-]+@[\w-]+\.\w+/g, '[email removed]')
  .replace(/\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[number removed]')

// Phone calls cost money and ring a real person: at most `max` a day, and not twice within `gapMs`. Returns the reason if blocked.
export function callLimit(times: string[], now: number, max = 5, gapMs = 60_000): string | null {
  if (times.length >= max) return `Daily call limit reached (${max}). Try again tomorrow, or raise CALL_DAILY_MAX in Vercel.`
  const last = Math.max(0, ...times.map((t) => Date.parse(t)))
  if (now - last < gapMs) return `A call was just requested. Wait ${Math.ceil((gapMs - (now - last)) / 1000)} seconds before trying again.`
  return null
}
