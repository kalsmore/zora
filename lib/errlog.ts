import { admin } from './db'
import { redact } from './redact'

// Records a server error (redacted message, path, digest only: no request data) in the platform-wide log, and emails
// the platform operator (PLATFORM_ERROR_EMAIL) at most once every 6 hours. It belongs to no agency: no agency's
// owner sees another agency's errors. Platform admins read the log on /platform.
export async function recordError(err: unknown, path: string) {
  const e = err as { message?: string; digest?: string }, msg = redact(String(e?.message ?? err))
  if (/NEXT_REDIRECT|NEXT_NOT_FOUND/.test(msg)) return
  try {
    const a = admin(), p = path.split('?')[0].slice(0, 120)
    const { data: row } = await a.from('platform_errors').insert({ path: p, message: msg.slice(0, 400), digest: e?.digest?.slice(0, 100) ?? null }).select('id').single()
    const key = process.env.RESEND_API_KEY, to = process.env.PLATFORM_ERROR_EMAIL, from = process.env.EMAIL_FROM
    if (!row || !key || !to || !from) return
    const { data: recent } = await a.from('platform_errors').select('id').eq('mailed', true).gte('at', new Date(Date.now() - 6 * 3600e3).toISOString()).limit(1)
    if (recent?.length) return
    await a.from('platform_errors').update({ mailed: true }).eq('id', row.id)
    await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject: 'The app hit a server error', text: `Something broke on ${p}:\n${msg}\n\nFurther errors in the next 6 hours are logged but not emailed. All of them are on the Platform page.` }) })
  } catch {} // monitoring must never break a request
}
