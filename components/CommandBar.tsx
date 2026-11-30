'use client'
import { Thinking } from './Thinking'
import { Say } from './Say'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Sparkles, X, Send } from 'lucide-react'
import { planCommand, runCommand, type Act } from '@/lib/commander'

type Msg = { who: 'me' | 'ai'; text: string; act?: Act; done?: boolean }
const CHIPS = ['What is waiting?', 'Run checks now', 'Approve everything waiting']

export default function CommandBar() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [log, setLog] = useState<Msg[]>([{ who: 'ai', text: 'Tell me what to do, like “mark Dolores Martinez’s plan reviewed, next review May 10, 2026”. I ask before changing anything, then tell you exactly what changed.' }])
  const [busy, go] = useTransition()
  const fab = useRef<HTMLButtonElement>(null)
  const shut = () => { setOpen(false); fab.current?.focus() }
  // Ctrl+K (⌘K on a Mac) opens the panel from anywhere, as in most professional tools.
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true) } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [])
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') shut() }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [open])
  const push = (m: Msg) => setLog((l) => [...l, m])
  const send = (text: string) => { const v = text.trim(); if (!v || busy) return; setQ(''); push({ who: 'me', text: v }); go(async () => {
    const p = await planCommand(v, log.filter((m) => m.who === 'me').map((m) => m.text))
    // low-risk, reversible actions run now and the reply says exactly what changed; pay records and bulk approvals still ask
    if (p.act && ['status', 'run_checks', 'email_me', 'remind', 'review'].includes(p.act.t)) push({ who: 'ai', text: await runCommand(p.act) })
    else push({ who: 'ai', text: p.reply, act: p.act })
  }) }
  const confirm = (i: number, act: Act) => go(async () => { const r = await runCommand(act); setLog((l) => l.map((m, k) => (k === i ? { ...m, done: true } : m)).concat({ who: 'ai', text: r })) })
  return (
    <>
      {open && (
        <section className="cmd-panel" aria-label="Command the AI">
          <div className="cmd-head"><span>Command the AI</span><button type="button" aria-label="Close" onClick={shut}><X size={18} aria-hidden /></button></div>
          <div className="cmd-log" aria-live="polite">
            {log.map((m, i) => (
              <div key={i} className={m.who === 'me' ? 'cmd-me' : 'cmd-ai'}>
                <Say text={m.text} />
                {m.act && !m.done && <div className="btn-row"><button type="button" className="sm" disabled={busy} onClick={() => confirm(i, m.act!)}>Do it</button><button type="button" className="sm ghost" onClick={() => setLog((l) => l.map((x, k) => (k === i ? { ...x, done: true } : x)))}>Cancel</button></div>}
              </div>
            ))}
            {busy && <Thinking label="Working…" />}
          </div>
          <div className="cmd-chips">{CHIPS.map((c) => <button key={c} type="button" onClick={() => send(c)}>{c}</button>)}</div>
          <form className="cmd-form" onSubmit={(e) => { e.preventDefault(); send(q) }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="e.g. clock out Lisa at 6:39 AM Nov 26" aria-label="Command" autoFocus />
            <button disabled={busy} aria-label="Send"><Send size={16} aria-hidden /></button>
          </form>
        </section>
      )}
      <button ref={fab} type="button" className="cmd-fab" aria-expanded={open} aria-keyshortcuts="Control+K Meta+K" title="Ask AI (Ctrl+K)" onClick={() => setOpen((o) => !o)}><Sparkles size={18} aria-hidden /> Ask AI</button>
    </>
  )
}
