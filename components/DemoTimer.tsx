'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'

const MS = 15 * 60 * 1000
// 15-minute guided preview. Soft gate (browser-side): enough to turn viewers into sign-ups, not a security boundary.
export function DemoTimer() {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    let t0 = Date.now()
    try { const s = Number(localStorage.getItem('zv_demo')); if (s) t0 = s; else localStorage.setItem('zv_demo', String(t0)) } catch {}
    const tick = () => setLeft(Math.max(0, MS - (Date.now() - t0)))
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id)
  }, [])
  if (left === null) return null
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000)
  return (<>
    <div className="demo-timer" role="timer" aria-live="off">Free preview · {m}:{String(s).padStart(2, '0')} left <Link href="/start">Create your agency</Link></div>
    {left === 0 && <div className="demo-end" role="dialog" aria-modal="true" aria-label="Preview ended"><div className="card stack"><h2>Your 15-minute preview is over</h2>
      <p className="muted">Create your agency workspace to keep going: your own folders, the AI assistant, and an approval step before it acts.</p>
      <Link href="/start"><button className="big">Create your agency</button></Link><Link href="/start?mode=signin">Already have an account? Sign in</Link></div></div>}
  </>)
}
