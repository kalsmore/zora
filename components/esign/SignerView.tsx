'use client'
import { useState, useTransition } from 'react'
import { PdfPages } from './PdfPages'
import { SignaturePad } from './SignaturePad'

export type SignField = { id: string; kind: 'signature' | 'initials' | 'date' | 'name' | 'text'; page: number; x: number; y: number; w: number; h: number; required: boolean; mine: boolean }
export type Submission = { consent: boolean; signature?: string; initials?: string; text: Record<string, string> }
type Submit = (token: string, s: Submission) => Promise<string | null>

const LABEL = { signature: 'Sign', initials: 'Initial', date: 'Date', name: 'Name', text: 'Text' }

// What a signer sees: the document with their fields highlighted, a signature/initials adopted once and used for every
// matching field, text boxes listed below the document (easy to fill on a phone), and an explicit consent tick.
export function SignerView({ token, fileUrl, fields, signerName, consentText, submit }: { token: string; fileUrl: string; fields: SignField[]; signerName: string; consentText: string; submit: Submit }) {
  const mine = fields.filter((f) => f.mine)
  const [sig, setSig] = useState<string>(), [ini, setIni] = useState<string>()
  const [text, setText] = useState<Record<string, string>>(Object.fromEntries(mine.filter((f) => f.kind === 'name').map((f) => [f.id, signerName])))
  const [pad, setPad] = useState<'Signature' | 'Initials' | null>(null)
  const [consent, setConsent] = useState(false), [msg, setMsg] = useState(''), [busy, go] = useTransition()
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago' })

  const filled = (f: SignField) => f.kind === 'signature' ? !!sig : f.kind === 'initials' ? !!ini : f.kind === 'date' ? true : !!text[f.id]?.trim()
  const left = mine.filter((f) => f.required && !filled(f))
  const textFields = mine.filter((f) => f.kind === 'name' || f.kind === 'text')
  const goNext = () => { const f = left[0]; if (!f) return; if (f.kind === 'signature') setPad('Signature'); else if (f.kind === 'initials') setPad('Initials'); else document.getElementById(`tf-${f.id}`)?.focus() }

  const finish = () => go(async () => {
    setMsg('')
    if (left.length) return setMsg(`${left.length} required field${left.length > 1 ? 's are' : ' is'} still empty.`)
    if (!consent) return setMsg('Tick the box to agree to sign electronically.')
    const err = await submit(token, { consent, signature: sig, initials: ini, text })
    if (err) setMsg(err)
  })

  return (
    <div className="es-signer-view">
      <div className="es-bar" role="region" aria-label="Signing progress">
        <span className="grow">{left.length ? `${left.length} required field${left.length > 1 ? 's' : ''} left` : 'All fields done'}</span>
        {left.length > 0 && <button type="button" onClick={goNext}>Next field</button>}
      </div>
      <PdfPages url={fileUrl} overlay={(page) => fields.filter((f) => f.page === page).map((f) => {
        const style = { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%` }
        if (!f.mine) return <div key={f.id} className="es-field other" style={style} aria-hidden />
        const img = f.kind === 'signature' ? sig : f.kind === 'initials' ? ini : undefined
        const val = f.kind === 'date' ? today : text[f.id]
        return (
          <button key={f.id} type="button" className={`es-field mine${filled(f) ? ' done' : ''}`} style={style}
            onClick={() => f.kind === 'signature' ? setPad('Signature') : f.kind === 'initials' ? setPad('Initials') : document.getElementById(`tf-${f.id}`)?.focus()}
            aria-label={`${LABEL[f.kind]}${f.required ? ' (required)' : ''}${filled(f) ? ', done' : ''}`}>
            {img ? <img src={img} alt="" /> : val ? <span className="es-val">{val}</span> : <span>{LABEL[f.kind]}{f.required ? ' *' : ''}</span>}
          </button>
        )
      })} />
      <section className="panel es-finish"><div className="panel-body stack" style={{ gap: 12 }}>
        {textFields.length > 0 && <div className="stack" style={{ gap: 8 }}>{textFields.map((f, i) => (
          <label key={f.id}>{f.kind === 'name' ? 'Full name' : `Text ${i + 1}`}{f.required ? ' (required)' : ''} · page {f.page}
            <input id={`tf-${f.id}`} value={text[f.id] ?? ''} maxLength={200} onChange={(e) => setText({ ...text, [f.id]: e.target.value })} /></label>))}</div>}
        <div className="row">{mine.some((f) => f.kind === 'signature') && <button type="button" className="ghost" onClick={() => setPad('Signature')}>{sig ? 'Change signature' : 'Adopt signature'}</button>}
          {mine.some((f) => f.kind === 'initials') && <button type="button" className="ghost" onClick={() => setPad('Initials')}>{ini ? 'Change initials' : 'Adopt initials'}</button>}</div>
        <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {consentText}</label>
        <button type="button" className="big" disabled={busy} onClick={finish}>{busy ? 'Signing…' : 'Finish and sign'}</button>
        {msg && <p role="alert" className="err">{msg}</p>}
      </div></section>
      {pad && <SignaturePad label={pad} defaultName={signerName} onCancel={() => setPad(null)} onDone={(png) => { if (pad === 'Signature') setSig(png); else setIni(png); setPad(null) }} />}
    </div>
  )
}
