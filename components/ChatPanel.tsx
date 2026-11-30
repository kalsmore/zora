'use client'
import { useState, useTransition } from 'react'
import { Sparkles, Send } from 'lucide-react'
import { askAssistant } from '@/lib/assistant'
import { Thinking } from './Thinking'
import { Say } from './Say'

const TABS = ['Executive', 'Scheduling', 'Compliance', 'Clinical', 'Financial', 'Binders', 'Receptionist']
const IDEAS: Record<string, string[]> = {
  Executive: ['What needs my attention this morning?', 'Summarize today’s risks in 5 bullets'],
  Scheduling: ['Are all of this week’s visits covered?', 'Which clock-ins are unconfirmed and where do I fix them?'],
  Compliance: ['How ready are we for an MDH survey?', 'Which binders are incomplete and what is missing?'],
  Clinical: ['Which visits are missing Zova-Log notes?', 'What is waiting for RN sign-off or care-plan review?'],
  Financial: ['What invoices are outstanding?', 'Is anything blocking billing, like an expired authorization?'],
  Binders: ['Which binders need attention first?', 'What did the AI find wrong in uploaded documents?'],
  Receptionist: ['How should I answer a caller asking about a late caregiver?', 'Suggest wording to tell a family a visit is being rescheduled'],
}

export default function ChatPanel() {
  const [tab, setTab] = useState('Executive')
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ q: string; a: string }[]>([])
  const [busy, go] = useTransition()
  const ask = (text: string) => { const v = text.trim(); if (!v || busy) return; setQ(''); go(async () => { const a = await askAssistant(tab, v); setLog((l) => [...l, { q: v, a }]) }) }
  return (
    <section className="panel chat" aria-labelledby="chat-h">
      <div className="panel-head"><h2 id="chat-h" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={17} color="var(--accent)" aria-hidden /> Ask the assistant</h2></div>
      <div className="panel-body">
        <div className="chat-tabs" role="tablist" aria-label="Assistant focus">{TABS.map((x) => <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)} className={tab === x ? 'on' : ''} type="button">{x}</button>)}</div>
        <p className="muted">Answers use only counts and binder titles. Nothing is sent or approved from here.</p>
        <div className="chat-log" aria-live="polite">
          {log.map((m, i) => <div key={i}><p className="chat-q">{m.q}</p><div className="chat-a"><Say text={m.a} /></div></div>)}
          {busy && <Thinking label="Thinking…" state="solving" />}
          {!log.length && !busy && (IDEAS[tab] ?? IDEAS.Executive).map((i) => <button key={i} className="idea" type="button" onClick={() => ask(i)}>{i}</button>)}
        </div>
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); ask(q) }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Ask about operations…" aria-label="Question" />
          <button disabled={busy} aria-label="Send"><Send size={16} aria-hidden /></button>
        </form>
      </div>
    </section>
  )
}
