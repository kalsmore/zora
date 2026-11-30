'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

// Shows every page of a PDF, full width, each with an overlay layer for fields. Fields use page fractions (0..1, top-left),
// so the same numbers place them on a phone, a desktop and in the finished PDF. The "legacy" build supports older phones.
export function PdfPages({ url, overlay, onPage }: { url: string; overlay: (page: number) => ReactNode; onPage?: (page: number, e: React.MouseEvent<HTMLDivElement>) => void }) {
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([])
  const [err, setErr] = useState('')
  const doc = useRef<PDFDocumentProxy | null>(null), canvases = useRef<(HTMLCanvasElement | null)[]>([])

  useEffect(() => {
    let gone = false, worker: Worker | null = null, task: { destroy: () => Promise<void> } | null = null
    ;(async () => {
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
        worker = new Worker(new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' })
        pdfjs.GlobalWorkerOptions.workerPort = worker
        const t = pdfjs.getDocument({ url, withCredentials: true })
        task = t
        const d = await t.promise
        if (gone) return
        doc.current = d
        const s: { w: number; h: number }[] = []
        for (let i = 1; i <= d.numPages; i++) { const v = (await d.getPage(i)).getViewport({ scale: 1 }); s.push({ w: v.width, h: v.height }) }
        if (!gone) setSizes(s)
      } catch { if (!gone) setErr('The document could not be shown. Reload the page, or try another browser.') }
    })()
    return () => { gone = true; doc.current = null; task?.destroy().catch(() => null); worker?.terminate() }
  }, [url])

  useEffect(() => { // draw each page once its canvas exists, sharp on high-density screens
    const d = doc.current
    if (!d || !sizes.length) return
    let gone = false
    ;(async () => {
      for (let i = 0; i < sizes.length && !gone; i++) {
        const c = canvases.current[i]
        if (!c) continue
        const page = await d.getPage(i + 1), base = page.getViewport({ scale: 1 })
        const want = Math.min(2000, (c.parentElement?.clientWidth || 800) * Math.min(2, window.devicePixelRatio || 1))
        const v = page.getViewport({ scale: want / base.width })
        c.width = Math.floor(v.width); c.height = Math.floor(v.height)
        await page.render({ canvas: c, viewport: v }).promise
      }
    })().catch(() => setErr('Part of the document could not be drawn. Reload the page.'))
    return () => { gone = true }
  }, [sizes])

  if (err) return <p role="alert" className="err">{err}</p>
  if (!sizes.length) return <p role="status" className="muted">Loading document…</p>
  return (
    <div className="es-pages">
      {sizes.map((s, i) => (
        <div key={i} className="es-page" style={{ aspectRatio: `${s.w} / ${s.h}` }} onClick={onPage ? (e) => onPage(i + 1, e) : undefined} aria-label={`Page ${i + 1} of ${sizes.length}`}>
          <canvas ref={(el) => { canvases.current[i] = el }} aria-hidden />
          <div className="es-layer">{overlay(i + 1)}</div>
          <span className="es-pageno" aria-hidden>{i + 1} / {sizes.length}</span>
        </div>
      ))}
    </div>
  )
}
