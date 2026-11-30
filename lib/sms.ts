// The one place we send a text. Twilio only; defaults to the owner. Keep bodies PHI-free (no client names or health details).
export async function text(body: string, to = process.env.OWNER_PHONE) {
  const { TWILIO_SID: sid, TWILIO_TOKEN: token, TWILIO_FROM: from } = process.env
  if (!sid || !token || !from || !to) return
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64') },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  })
  if (!r.ok) throw new Error(`Twilio SMS failed ${r.status}`) // 30034 here means 10DLC registration is missing
}
