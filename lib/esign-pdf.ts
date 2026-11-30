import { createHash } from 'node:crypto'
import { PDFDocument, StandardFonts, rgb, degrees, type PDFPage, type PDFFont } from 'pdf-lib'
import { placement, ansi, type PageBox } from './esign-core'

export const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

// Reads an upload: page sizes and rotation, or a plain reason it cannot be used.
export async function inspectPdf(bytes: Uint8Array): Promise<{ pages: { w: number; h: number; rot: number }[] } | { error: string }> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    const pages = doc.getPages().map((p) => { const b = p.getCropBox(); return { w: b.width, h: b.height, rot: ((p.getRotation().angle % 360) + 360) % 360 } })
    if (!pages.length) return { error: 'The PDF has no pages.' }
    if (pages.length > 200) return { error: 'The PDF has more than 200 pages.' }
    return { pages }
  } catch (e) {
    return { error: /encrypt/i.test(String((e as Error)?.message)) ? 'This PDF is password-protected. Remove the password and upload it again.' : 'This file could not be read as a PDF.' }
  }
}

export type StampField = { page: number; x: number; y: number; w: number; h: number; kind: string; value?: string | null; image?: Uint8Array | null }
export type Certificate = {
  envelopeId: string; title: string; agency: string; originalSha256: string; finalNote: string
  signers: { name: string; email: string; signedAt: string | null; ip: string | null }[]
  events: { at: string; event: string; who: string; ip: string | null }[]
}

const boxOf = (p: PDFPage): PageBox => { const b = p.getCropBox(); return { cx: b.x, cy: b.y, w: b.width, h: b.height, rot: p.getRotation().angle } }

// Builds the finished PDF: the original pages with every signature and value drawn in place, then a certificate of
// completion. Works on a copy; the bytes passed in are never modified.
export async function stampPdf(original: Uint8Array, fields: StampField[], cert: Certificate): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original.slice(), { updateMetadata: false })
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const pages = doc.getPages()
  for (const f of fields) {
    const page = pages[f.page - 1]
    if (!page) continue
    const p = placement(boxOf(page), f)
    if ((f.kind === 'signature' || f.kind === 'initials') && f.image) {
      const img = await doc.embedPng(f.image)
      const s = Math.min(p.w / img.width, p.h / img.height) // keep the drawn signature's shape
      page.drawImage(img, { x: p.x, y: p.y, width: img.width * s, height: img.height * s, rotate: degrees(p.rotate) })
    } else if (f.value) {
      const size = Math.max(6, Math.min(14, p.h * 0.6)), t = fit(ansi(f.value), font, size, p.w)
      // baseline a little above the field's lower edge, rotated with the page
      const lift = p.h * 0.25, r = (p.rotate * Math.PI) / 180
      page.drawText(t, { x: p.x - Math.sin(r) * lift, y: p.y + Math.cos(r) * lift, size, font, color: rgb(0.05, 0.05, 0.2), rotate: degrees(p.rotate) })
    }
  }
  certificate(doc, font, bold, cert)
  doc.setTitle(ansi(cert.title)); doc.setProducer('ZovaVera e-signature'); doc.setModificationDate(new Date())
  return doc.save()
}

const fit = (t: string, font: PDFFont, size: number, w: number) => { let s = t; while (s.length > 1 && font.widthOfTextAtSize(s, size) > w) s = s.slice(0, -1); return s }

function certificate(doc: PDFDocument, font: PDFFont, bold: PDFFont, c: Certificate) {
  let page = doc.addPage([612, 792]), y = 740
  const line = (t: string, o: { size?: number; b?: boolean; gap?: number } = {}) => {
    const size = o.size ?? 9
    if (y < 60) { page = doc.addPage([612, 792]); y = 740 }
    page.drawText(fit(ansi(t), o.b ? bold : font, size, 512), { x: 50, y, size, font: o.b ? bold : font, color: rgb(0.1, 0.1, 0.15) })
    y -= o.gap ?? size + 5
  }
  line('Certificate of completion', { size: 18, b: true, gap: 26 })
  line(`Document: ${c.title}`, { size: 11, b: true })
  line(`Sent by: ${c.agency}`)
  line(`Envelope ID: ${c.envelopeId}`)
  line(`Original document SHA-256: ${c.originalSha256}`)
  line(c.finalNote, { gap: 22 })
  line('Signers', { size: 12, b: true, gap: 18 })
  for (const s of c.signers) line(`${s.name} <${s.email}>  signed ${s.signedAt ?? '-'} UTC  from IP ${s.ip ?? '-'}`)
  y -= 10
  line('Audit trail (times in UTC)', { size: 12, b: true, gap: 18 })
  for (const e of c.events) line(`${e.at}  ${e.event.padEnd(14)} ${e.who}  IP ${e.ip ?? '-'}`)
}
