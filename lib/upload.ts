// What the app accepts as an upload. The extension must be on this list AND the file's first bytes must match it,
// and the stored content type comes from here, never from the browser.
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const TYPES: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', webp: 'image/webp', docx: DOCX, xlsx: XLSX, doc: 'application/msword', xls: 'application/vnd.ms-excel', txt: 'text/plain' }
const at = (b: Uint8Array, sig: number[], from = 0) => sig.every((x, i) => b[from + i] === x)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const ZIP = (b: Uint8Array) => at(b, [0x50, 0x4b, 3, 4]), OLE = (b: Uint8Array) => at(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const SIGS: Record<string, (b: Uint8Array) => boolean> = {
  pdf: (b) => at(b, ascii('%PDF')), png: (b) => at(b, [0x89, 0x50, 0x4e, 0x47]), jpg: (b) => at(b, [0xff, 0xd8, 0xff]), jpeg: (b) => at(b, [0xff, 0xd8, 0xff]),
  heic: (b) => at(b, ascii('ftyp'), 4), webp: (b) => at(b, ascii('RIFF')) && at(b, ascii('WEBP'), 8),
  docx: ZIP, xlsx: ZIP, doc: OLE, xls: OLE, txt: (b) => !b.includes(0),
}
const extOf = (name: string) => name.toLowerCase().split('.').pop() ?? ''

export const allowedName = (name: string) => name.includes('.') && extOf(name) in TYPES
export const ACCEPT = Object.keys(TYPES).map((e) => '.' + e).join(',')

// Content type to store, or null = refuse. `b` is the start of the file.
export function sniffBytes(name: string, b: Uint8Array): string | null {
  const e = extOf(name)
  return allowedName(name) && SIGS[e](b) ? TYPES[e] : null
}
export async function sniff(f: File) { return sniffBytes(f.name, new Uint8Array(await f.slice(0, 1024).arrayBuffer())) }

// Headers for serving a stored file ourselves: always a download, type chosen here (never the stored one), never sniffed or cached.
export function downloadHeaders(title: string, path: string) {
  const ext = extOf(path), safe = (title || 'document').replace(/[^\w. -]/g, '_').slice(0, 80)
  return {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'content-disposition': `attachment; filename="${safe}${ext in TYPES ? '.' + ext : ''}"`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  }
}
