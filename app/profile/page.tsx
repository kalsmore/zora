import { redirect } from 'next/navigation'
import { me } from '@/lib/db'

export const metadata = { title: 'Text alerts' }

async function save(fd: FormData) {
  'use server'
  const { sb } = await me()
  const phone = String(fd.get('phone') ?? '').trim()
  if (phone && phone.replace(/\D/g, '').length !== 10) redirect('/profile?error=phone')
  const { error } = await sb.rpc('set_my_phone', { p: phone, consent: fd.get('consent') === 'on' })
  redirect(error ? '/profile?error=1' : '/profile?saved=1')
}

export default async function Profile({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const q = await searchParams
  const { sb, me: m } = await me()
  const { data } = await sb.from('staff').select('phone,sms_consent_at').eq('id', m.id).maybeSingle()
  return (
    <>
      <h1>Text alerts</h1>
      {q.saved && <p role="status" className="ok">Saved.</p>}
      {q.error && <p role="alert" className="err">{q.error === 'phone' ? 'Enter a 10-digit US mobile number.' : 'Could not save. Try again.'}</p>}
      <section className="card" style={{ maxWidth: 520 }}>
        <form action={save} className="stack">
          <label>Mobile number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={data?.phone ?? ''} placeholder="612 555 0123" /></label>
          <label className="check"><input type="checkbox" name="consent" defaultChecked={!!data?.sms_consent_at} /> Text me about my work: visit reminders, a clock-out reminder, and urgent Zova-Log alerts if my role reviews them. Messages never include client names. Reply STOP to opt out. Message and data rates may apply.</label>
          <button>Save</button>
        </form>
        <p className="muted" style={{ marginTop: 10 }}>Leave the box unchecked and you get no texts.</p>
      </section>
    </>
  )
}
