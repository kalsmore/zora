'use client'
import { useRef, useState, useTransition } from 'react'
import { PdfPages } from './PdfPages'

type Kind = 'signature' | 'initials' | 'date' | 'name' | 'text'
export type DraftSigner = { key: string; name: string; email: string }
export type DraftField = { id: string; signer: string; kind: Kind; page: number; x: number; y: number; w: number; h: number; required: boolean }
type Save = (id: string, signers: DraftSigner[], fields: DraftField[]) => Promise<string | null>
type Send = (id: string, days: number, message: string) => Promise<string | null>

const KINDS: [Kind, string, number, number][] = [['signature', 'Signature', 0.26, 0.06], ['initials', 'Initials', 0.09, 0.05], ['date', 'Date signed', 0.16, 0.035], ['name', 'Full name', 0.26, 0.035], ['text', 'Text', 0.26, 0.035]]
const COLORS = ['#2563eb', '#c2410c', '#15803d', '#7c3aed', '#be123c', '#0e7490']
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const uid = () => Math.random().toString(36).slice(2, 10)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function EnvelopeEditor({ envelopeId, fileUrl, pages, initialSigners, initialFields, save, send }: { envelopeId: string; fileUrl: string; pages: number; initialSigners: DraftSigner[]; initialFields: DraftField[]; save: Save; send: Send }) {
  const [kbPage, setKbPage] = useState(1)
  const [signers, setSigners] = useState<DraftSigner[]>(initialSigners.length ? initialSigners : [{ key: uid(), name: '', email: '' }])
  const [fields, setFields] = useState<DraftField[]>(initialFields)
  const [who, setWho] = useState(signers[0].key), [tool, setTool] = useState<Kind | null>(null)
  const [days, setDays] = useState(30), [message, setMessage] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [dirty, setDirty] = useState(false)
  const [busy, go] = useTransition()
  const drag = useRef<{ id: string; dx: number; dy: number; rect: DOMRect } | null>(null)
  const color = (key: string) => COLORS[Math.max(0, signers.findIndex((s) => s.key === key)) % COLORS.length]
  const change = <T,>(f: (v: T) => void) => (v: T) => { f(v); setDirty(true); setMsg(null) }
  const setS = change(setSigners), setF = change(setFields)

  function place(page: number, e: React.MouseEvent<HTMLDivElement>) {
    if (!tool || drag.current) return
    const r = e.currentTarget.getBoundingClientRect(), [, , w, h] = KINDS.find((k) => k[0] === tool)!
    const x = clamp((e.clientX - r.left) / r.width - w / 2, 0, 1 - w), y = clamp((e.clientY - r.top) / r.height - h / 2, 0, 1 - h)
    setF([...fields, { id: uid(), signer: who, kind: tool, page, x, y, w, h, required: true }])
  }
  const grab = (f: DraftField) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect()
    drag.current = { id: f.id, dx: (e.clientX - rect.left) / rect.width - f.x, dy: (e.clientY - rect.top) / rect.height - f.y, rect }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const moveField = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    setF(fields.map((f) => f.id !== d.id ? f : { ...f, x: clamp((e.clientX - d.rect.left) / d.rect.width - d.dx, 0, 1 - f.w), y: clamp((e.clientY - d.rect.top) / d.rect.height - d.dy, 0, 1 - f.h) }))
  }
  const drop = () => { setTimeout(() => { drag.current = null }, 0) }
  // Keyboard: place a field in the middle of a chosen page; arrows move the focused field (Shift = bigger steps), Delete removes it.
  function placeByKeyboard() {
    if (!tool) return
    const [, , w, h] = KINDS.find((k) => k[0] === tool)!
    setF([...fields, { id: uid(), signer: who, kind: tool, page: kbPage, x: (1 - w) / 2, y: (1 - h) / 2, w, h, required: true }])
  }
  const keys = (f: DraftField) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.05 : 0.01, d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setF(fields.filter((x) => x.id !== f.id)); return }
    if (!d) return
    e.preventDefault()
    setF(fields.map((x) => x.id !== f.id ? x : { ...x, x: clamp(x.x + d[0], 0, 1 - x.w), y: clamp(x.y + d[1], 0, 1 - x.h) }))
  }

  function problem(): string | null {
    if (signers.some((s) => !s.name.trim() || !EMAIL.test(s.email.trim()))) return 'Every signer needs a name and a valid email.'
    if (new Set(signers.map((s) => s.email.trim().toLowerCase())).size !== signers.length) return 'Each signer needs a different email.'
    for (const s of signers) if (!fields.some((f) => f.signer === s.key && f.kind === 'signature')) return `Place at least one signature field for ${s.name || 'each signer'}.`
    return null
  }
  const doSave = () => go(async () => { const p = problem(); if (p) return setMsg({ ok: false, text: p }); const err = await save(envelopeId, signers.map((s) => ({ ...s, name: s.name.trim(), email: s.email.trim() })), fields); setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Saved.' }); if (!err) setDirty(false) })
  const doSend = () => go(async () => {
    const p = problem(); if (p) return setMsg({ ok: false, text: p })
    if (dirty) { const err = await save(envelopeId, signers, fields); if (err) return setMsg({ ok: false, text: err }); setDirty(false) }
    const err = await send(envelopeId, days, message) // on success the server moves to the sent view
    if (err) setMsg({ ok: false, text: err })
  })

  return (
    <div className="es-editor">
      <aside className="es-tools panel"><div className="panel-body stack" style={{ gap: 14 }}>
        <section className="stack" style={{ gap: 8 }}>
          <h2>1. Signers</h2>
          {signers.map((s, i) => (
            <div key={s.key} className="es-signer" style={{ borderColor: color(s.key) }}>
              <label className="row" style={{ gap: 6 }}><input type="radio" name="who" checked={who === s.key} onChange={() => setWho(s.key)} /> Place fields for this signer</label>
              <input aria-label={`Signer ${i + 1} name`} placeholder="Full name" value={s.name} maxLength={120} onChange={(e) => setS(signers.map((x) => x.key === s.key ? { ...x, name: e.target.value } : x))} />
              <input aria-label={`Signer ${i + 1} email`} placeholder="Email" type="email" value={s.email} maxLength={254} onChange={(e) => setS(signers.map((x) => x.key === s.key ? { ...x, email: e.target.value } : x))} />
              {signers.length > 1 && <button type="button" className="sm ghost" onClick={() => { setS(signers.filter((x) => x.key !== s.key)); setF(fields.filter((f) => f.signer !== s.key)); if (who === s.key) setWho(signers.find((x) => x.key !== s.key)!.key) }}>Remove signer</button>}
            </div>
          ))}
          {signers.length < 10 && <button type="button" className="sm ghost" onClick={() => { const k = uid(); setS([...signers, { key: k, name: '', email: '' }]); setWho(k) }}>+ Add signer</button>}
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <h2>2. Fields</h2>
          <p className="muted">Pick a field, then tap the page where it goes. Drag to move. Fields belong to the selected signer.</p>
          <div className="es-kinds">{KINDS.map(([k, label]) => <button key={k} type="button" className={tool === k ? '' : 'ghost'} aria-pressed={tool === k} onClick={() => setTool(tool === k ? null : k)}>{label}</button>)}</div>
          {tool && <div className="row" style={{ alignItems: 'end' }}>
            <label>Page<select value={kbPage} onChange={(e) => setKbPage(Number(e.target.value))}>{Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            <button type="button" className="sm ghost" onClick={placeByKeyboard}>Place on page {kbPage}</button>
          </div>}
          <p className="muted">{fields.length} field{fields.length === 1 ? '' : 's'} placed. Keyboard: Tab to a field, arrow keys move it (Shift for bigger steps), Delete removes it.</p>
        </section>
        <section className="stack" style={{ gap: 8 }}>
          <h2>3. Send</h2>
          <label>Links expire after<select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
          <label>Message to signers (optional)<textarea value={message} maxLength={2000} rows={3} onChange={(e) => setMessage(e.target.value)} /></label>
          <div className="row"><button type="button" className="ghost" disabled={busy} onClick={doSave}>{dirty ? 'Save draft' : 'Saved'}</button><button type="button" disabled={busy} onClick={doSend}>{busy ? 'Working…' : 'Send for signature'}</button></div>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'status green' : 'err'}>{msg.text}</p>}
        </section>
      </div></aside>
      <div className={`es-doc${tool ? ' placing' : ''}`}>
        <PdfPages url={fileUrl} onPage={place} overlay={(page) => fields.filter((f) => f.page === page).map((f) => (
          <div key={f.id} className="es-field" style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, borderColor: color(f.signer), background: `${color(f.signer)}22` }}
            tabIndex={0} role="group" aria-label={`${KINDS.find((k) => k[0] === f.kind)![1]} field for ${signers.find((s) => s.key === f.signer)?.name || 'signer'}, page ${f.page}. Arrow keys move, Delete removes.`}
            onKeyDown={keys(f)} onPointerDown={grab(f)} onPointerMove={moveField} onPointerUp={drop} onClick={(e) => e.stopPropagation()}>
            <span>{KINDS.find((k) => k[0] === f.kind)![1]} · {signers.find((s) => s.key === f.signer)?.name || 'Signer'}</span>
            <button type="button" aria-label="Remove field" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setF(fields.filter((x) => x.id !== f.id)) }}>×</button>
          </div>
        ))} />
      </div>
    </div>
  )
}
