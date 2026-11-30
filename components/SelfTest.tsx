'use client'
import { useActionState } from 'react'
import type { Step } from '@/lib/selftest'
import { Thinking } from './Thinking'

const ICON = { pass: '✅', warn: '⚠️', fail: '❌' }
export function SelfTest({ run }: { run: () => Promise<Step[]> }) {
  const [steps, act, pending] = useActionState<Step[] | null>(async () => run(), null)
  return <form action={act} className="stack">
    <button disabled={pending} aria-busy={pending}>{pending ? 'Testing the AI… about 30 seconds' : 'Run the AI self-test'}</button>
    {pending && <Thinking label="The AI is running the full loop…" state="solving" />}
    {steps && <ul className="rows" aria-live="polite">{steps.map((s, i) => <li key={i} className="row"><span aria-hidden>{ICON[s.state]}</span><span className="grow"><strong>{s.name}</strong><span className="sub">{s.note}</span></span></li>)}</ul>}
    {steps && <p className="muted">{steps.filter((s) => s.state === 'pass').length} of {steps.length} passed. The test binder, its file and its findings were removed afterwards.</p>}
  </form>
}
