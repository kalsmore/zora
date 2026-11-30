'use client'
import { useEffect, useRef, useState } from 'react'
import { mfaStart, mfaVerify, type MfaState } from '@/lib/mfa'

// Set up an authenticator (QR code) or enter its code. All Supabase calls run on the server (lib/mfa.ts).
export function MfaPanel({ next }: { next: string }) {
  const [s, setS] = useState<MfaState | null>(null)
  const [code, setCode] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const started = useRef(false)
  useEffect(() => { if (started.current) return; started.current = true; mfaStart().then(setS) }, [])

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!s?.factorId) return
    setBusy(true); setMsg('')
    const err = await mfaVerify(s.factorId, code)
    setBusy(false)
    if (err) return setMsg(err)
    window.location.assign(next) // full load so the server sees the upgraded session
  }

  if (!s) return <p role="status">Loading…</p>
  if (s.error) return <p role="alert" className="err">{s.error}</p>
  return (
    <form onSubmit={verify} className="stack" style={{ gap: 12 }}>
      {s.qr && <>
        <p>Scan this with an authenticator app (Microsoft Authenticator, Google Authenticator, 1Password), or type the key in by hand.</p>
        <img src={s.qr} alt="QR code for your authenticator app" width={200} height={200} />
        <code style={{ wordBreak: 'break-all' }}>{s.secret}</code>
      </>}
      <label>6-digit code<input inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} /></label>
      <button className="big" disabled={busy}>{busy ? 'Checking…' : 'Confirm'}</button>
      {msg && <p role="alert" className="err">{msg}</p>}
    </form>
  )
}
