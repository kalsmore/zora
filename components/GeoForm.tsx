'use client'
import { useEffect, useState } from 'react'

// Adds the phone's location to the form, then submits to the server action.
export function GeoForm({ action, fields, label, children, className = 'big', disabled, confirm }: {
  action: (fd: FormData) => Promise<void>; fields: Record<string, string>; label: string; children?: React.ReactNode; className?: string; disabled?: boolean; confirm?: string
}) {
  const [busy, setBusy] = useState(false), [armed, setArmed] = useState(false), [note, setNote] = useState('')
  return (
    <form className="stack" style={{ gap: 10 }} action={async (fd) => {
      setBusy(true)
      const p = await new Promise<GeolocationPosition | null>((ok) =>
        navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, () => ok(null), { enableHighAccuracy: true, timeout: 10000 }) : ok(null))
      if (p) { fd.set('lat', String(p.coords.latitude)); fd.set('lng', String(p.coords.longitude)) }
      else setNote('Your location is off or could not be found, so this is saved without it.')
      try { await action(fd) } finally { setBusy(false) }
    }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <button className={className} disabled={busy || disabled} onClick={(e) => {
        if (!confirm || armed) return
        e.preventDefault(); setArmed(true); setTimeout(() => setArmed(false), 5000) // a second tap within 5 seconds confirms: stops pocket taps
      }}>{busy ? 'Getting your location…' : armed ? confirm : label}</button>
      <span role="status" aria-live="polite" className="muted" style={{ minHeight: '1.2em' }}>{busy ? 'Getting your location…' : note}</span>
    </form>
  )
}

// Live HH:MM:SS since a timestamp.
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
  const p = (n: number) => String(n).padStart(2, '0')
  return <span className="timer num" aria-live="off">{p(Math.floor(s / 3600))}:{p(Math.floor(s / 60) % 60)}:{p(s % 60)}</span>
}

// Live local time (Chicago) for the hero cards.
export function LiveClock({ zone = 'America/Chicago' }: { zone?: string }) {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  if (!now) return <span className="timer num" aria-hidden>--:--:--</span>
  return <span className="timer num" aria-live="off">{now.toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
}
