'use client'
import { useEffect, useRef, useState } from 'react'
import '@fontsource-variable/lora/wght-italic.css'

// Adopt a signature by drawing (finger, pen or mouse), typing, or uploading a picture. Always returns a small PNG data URL.
const W = 600, H = 200, MAX = 280 * 1024
type Mode = 'draw' | 'type' | 'upload'

function toPng(c: HTMLCanvasElement): string | null {
  let url = c.toDataURL('image/png')
  if (url.length * 0.75 <= MAX) return url
  const small = document.createElement('canvas') // a busy photo: shrink until it fits
  for (const k of [0.75, 0.5, 0.35]) {
    small.width = Math.round(W * k); small.height = Math.round(H * k)
    small.getContext('2d')!.drawImage(c, 0, 0, small.width, small.height)
    url = small.toDataURL('image/png')
    if (url.length * 0.75 <= MAX) return url
  }
  return null
}

export function SignaturePad({ label, defaultName, onDone, onCancel }: { label: string; defaultName: string; onDone: (png: string) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<Mode>('draw')
  const [typed, setTyped] = useState(label === 'Initials' ? defaultName.split(/\s+/).map((x) => x[0]).join('').toUpperCase() : defaultName)
  const [msg, setMsg] = useState(''), [inked, setInked] = useState(false)
  const pad = useRef<HTMLCanvasElement>(null), drawing = useRef(false), last = useRef<[number, number] | null>(null)

  const ctx = () => { const g = pad.current!.getContext('2d')!; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b1a3a'; return g }
  const clear = () => { pad.current?.getContext('2d')!.clearRect(0, 0, W, H); setInked(false); setMsg('') }
  useEffect(() => { clear() }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // typed: draw the name in a signature-style font
    if (mode !== 'type' || !pad.current) return
    let gone = false
    document.fonts.load('italic 64px "Lora Variable"').catch(() => null).then(() => {
      if (gone || !pad.current) return
      const g = pad.current.getContext('2d')!
      g.clearRect(0, 0, W, H)
      let size = 72
      g.font = `italic 500 ${size}px "Lora Variable", cursive`
      while (size > 24 && g.measureText(typed).width > W - 40) { size -= 4; g.font = `italic 500 ${size}px "Lora Variable", cursive` }
      g.fillStyle = '#0b1a3a'; g.textBaseline = 'middle'; g.fillText(typed, 20, H / 2)
      setInked(typed.trim().length > 0)
    })
    return () => { gone = true }
  }, [mode, typed])

  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { if (mode !== 'draw') return; e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; last.current = at(e); const g = ctx(); g.beginPath(); g.arc(last.current[0], last.current[1], 1.4, 0, 7); g.fillStyle = '#0b1a3a'; g.fill(); setInked(true) }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!drawing.current || !last.current) return; const p = at(e), g = ctx(); g.beginPath(); g.moveTo(...last.current); g.lineTo(...p); g.stroke(); last.current = p }
  const up = () => { drawing.current = false; last.current = null }

  async function upload(f: File | undefined) {
    setMsg('')
    if (!f) return
    if (!/^image\/(png|jpeg)$/.test(f.type) || f.size > 5 * 1024 * 1024) return setMsg('Use a PNG or JPEG picture under 5 MB.')
    const img = new Image(), src = URL.createObjectURL(f)
    img.onload = () => {
      const g = pad.current!.getContext('2d')!, s = Math.min(W / img.width, H / img.height)
      g.clearRect(0, 0, W, H); g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s)
      URL.revokeObjectURL(src); setInked(true)
    }
    img.onerror = () => { URL.revokeObjectURL(src); setMsg('That picture could not be opened.') }
    img.src = src
  }

  function adopt() {
    if (!inked || !pad.current) return setMsg(mode === 'draw' ? 'Draw your signature in the box first.' : mode === 'type' ? 'Type your name first.' : 'Choose a picture first.')
    const png = toPng(pad.current)
    if (!png) return setMsg('That picture is too detailed. Try a plainer photo, or draw instead.')
    onDone(png)
  }

  return (
    <div className="es-modal" role="dialog" aria-modal="true" aria-labelledby="es-pad-title" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}>
      <div className="es-sheet stack" style={{ gap: 12 }}>
        <h2 id="es-pad-title">Adopt your {label.toLowerCase()}</h2>
        <p className="muted">Draw with your finger, pen or mouse; or type your name (keyboard friendly); or upload a picture of your signature.</p>
        <div className="seg" role="tablist" aria-label="How to sign">{(['draw', 'type', 'upload'] as Mode[]).map((m, i) => <button key={m} type="button" role="tab" aria-selected={mode === m} autoFocus={i === 0} className={mode === m ? '' : 'ghost'} onClick={() => setMode(m)}>{m === 'draw' ? 'Draw' : m === 'type' ? 'Type' : 'Upload'}</button>)}</div>
        {mode === 'type' && <label>Your {label === 'Initials' ? 'initials' : 'full name'}<input value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} autoComplete="name" /></label>}
        {mode === 'upload' && <label>Picture of your signature (PNG or JPEG)<input type="file" accept="image/png,image/jpeg" onChange={(e) => upload(e.target.files?.[0])} /></label>}
        <canvas ref={pad} width={W} height={H} className="es-pad" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          aria-label={mode === 'draw' ? 'Draw your signature here with your finger, pen or mouse' : 'Signature preview'} />
        <div className="row">{mode === 'draw' && <button type="button" className="ghost" onClick={clear}>Clear</button>}<span className="grow" /><button type="button" className="ghost" onClick={onCancel}>Cancel</button><button type="button" onClick={adopt}>Adopt and use</button></div>
        {msg && <p role="alert" className="err">{msg}</p>}
      </div>
    </div>
  )
}
