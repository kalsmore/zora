import test from 'node:test'
import { readFileSync as rf } from 'node:fs'
const src = (f: string) => rf(f, 'utf8')
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { PDFDocument, degrees } from 'pdf-lib'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

test('signing tokens are long, random, and only their hash is kept', async () => {
  const { newToken, hashToken } = await import('./esign-core')
  const a = newToken(), b = newToken()
  assert.ok(a.token.length >= 43)
  assert.notEqual(a.token, b.token)
  assert.equal(a.hash, sha(Buffer.from(a.token)))
  assert.equal(hashToken(a.token), a.hash)
})

test('a signing link works only while the document is out, unexpired, unrevoked and unsigned', async () => {
  const { linkState } = await import('./esign-core')
  const now = Date.parse('2026-12-01T12:00:00Z'), later = '2026-12-10T00:00:00Z', past = '2026-11-30T00:00:00Z'
  const env = (status: string, expires_at = later) => ({ status, expires_at })
  const sig = (status = 'pending', token_revoked_at: string | null = null) => ({ status, token_revoked_at })
  assert.equal(linkState(env('sent'), sig(), now), 'ok')
  assert.equal(linkState(env('sent'), sig('viewed'), now), 'ok')
  assert.equal(linkState(env('sent', past), sig(), now), 'expired')
  assert.equal(linkState(env('sent'), sig('pending', past), now), 'revoked')
  assert.equal(linkState(env('sent'), sig('signed'), now), 'signed')
  assert.equal(linkState(env('finalizing'), sig('signed'), now), 'signed')
  assert.equal(linkState(env('completed'), sig('signed'), now), 'signed')
  assert.equal(linkState(env('voided'), sig(), now), 'voided')
  assert.equal(linkState(env('draft'), sig(), now), 'voided')
})

test('field placement from the browser is checked: kind, signer, page and bounds', async () => {
  const { cleanFields } = await import('./esign-core')
  const signers = new Set(['s1', 's2'])
  const ok = { signer: 's1', kind: 'signature', page: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.06, required: true }
  assert.deepEqual(cleanFields([ok], 2, signers), [ok])
  for (const bad of [{ ...ok, kind: 'script' }, { ...ok, signer: 'zz' }, { ...ok, page: 3 }, { ...ok, page: 0 }, { ...ok, x: 0.9, w: 0.2 }, { ...ok, y: -0.1 }, { ...ok, w: 0 }, { ...ok, h: Number.NaN }])
    assert.equal(typeof cleanFields([bad], 2, signers), 'string', JSON.stringify(bad))
  assert.equal(typeof cleanFields(Array(301).fill(ok), 2, signers), 'string')
  assert.equal(typeof cleanFields('nope', 2, signers), 'string')
  assert.equal(typeof cleanFields([{ ...ok, signer: 's2' }], 2, signers), 'object')
})

test('a field placed on screen lands in the same spot in the PDF, on rotated pages too', async () => {
  const { placement } = await import('./esign-core')
  const f = { x: 0.1, y: 0.1, w: 0.2, h: 0.05 }
  assert.deepEqual(placement({ cx: 0, cy: 0, w: 600, h: 800, rot: 0 }, f), { x: 60, y: 680, w: 120, h: 40, rotate: 0 })
  assert.deepEqual(placement({ cx: 10, cy: 20, w: 600, h: 800, rot: 0 }, f), { x: 70, y: 700, w: 120, h: 40, rotate: 0 })
  // Rotated 90: shown 800 wide x 600 tall. The field's lower-left on screen is (80, 90) -> user space (90, 80).
  assert.deepEqual(placement({ cx: 0, cy: 0, w: 600, h: 800, rot: 90 }, f), { x: 90, y: 80, w: 160, h: 30, rotate: 90 })
  // Rotated 180: screen height = PDF height, so the lower-left on screen (60, 120) -> (600 - 60, 120); drawn turned 180.
  assert.deepEqual(placement({ cx: 0, cy: 0, w: 600, h: 800, rot: 180 }, f), { x: 540, y: 120, w: 120, h: 40, rotate: 180 })
  assert.deepEqual(placement({ cx: 0, cy: 0, w: 600, h: 800, rot: 270 }, f), { x: 510, y: 720, w: 160, h: 30, rotate: 270 })
})

test('text written into the PDF is limited to what its font can print', async () => {
  const { ansi } = await import('./esign-core')
  assert.equal(ansi('Zoë “Q” — 李\nOk'), 'Zoë "Q" - ? Ok')
})

test('signature images must be real, small PNGs', async () => {
  const { isPng, MAX_SIG_BYTES } = await import('./esign-core')
  assert.equal(isPng(PNG), true)
  assert.equal(isPng(Buffer.from('%PDF-1.4')), false)
  assert.ok(MAX_SIG_BYTES <= 512 * 1024)
})

test('stamping writes signatures into a new PDF; the original bytes never change', async () => {
  const { inspectPdf, stampPdf } = await import('./esign-pdf')
  const src = await PDFDocument.create()
  src.addPage([600, 800]); src.addPage([600, 800]).setRotation(degrees(90))
  const original = await src.save(), before = sha(original)
  const info = await inspectPdf(original)
  assert.ok(!('error' in info))
  assert.deepEqual('pages' in info && info.pages, [{ w: 600, h: 800, rot: 0 }, { w: 600, h: 800, rot: 90 }])
  const out = await stampPdf(original, [
    { page: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.06, kind: 'signature', image: PNG },
    { page: 2, x: 0.1, y: 0.1, w: 0.3, h: 0.05, kind: 'name', value: 'Zoë Q' },
  ], { envelopeId: 'e1', title: 'Service agreement', agency: 'ICC', originalSha256: before, finalNote: 'test',
    signers: [{ name: 'Zoë Q', email: 'z@x.test', signedAt: '2026-12-01T12:00:00Z', ip: '203.0.113.9' }],
    events: [{ at: '2026-12-01T12:00:00Z', event: 'signed', who: 'Zoë Q', ip: '203.0.113.9' }] })
  assert.equal(sha(original), before, 'input buffer untouched')
  assert.notEqual(sha(out), before)
  const done = await PDFDocument.load(out)
  assert.ok(done.getPageCount() >= 3, 'original pages plus a certificate page')
  assert.equal(done.getPage(1).getRotation().angle, 90, 'page rotation kept')
})

test('non-PDF and encrypted uploads are refused with a reason', async () => {
  const { inspectPdf } = await import('./esign-pdf')
  const r = await inspectPdf(Buffer.from('not a pdf'))
  assert.ok('error' in r)
})

test('signing pages are public but every one checks the link token itself', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : /^(page\.tsx|route\.ts)$/.test(e.name) ? [`${d}/${e.name}`] : [])
  const files = walk('app/sign')
  assert.ok(files.length >= 3)
  for (const f of files) assert.match(readFileSync(f, 'utf8'), /signerByToken\(|copyByToken\(/, f)
})

test('/sign is public (token-checked); /esign is not', async () => {
  const { isPublic } = await import('./session')
  assert.equal(isPublic('/sign/abc'), true)
  assert.equal(isPublic('/sign/copy/abc'), true)
  for (const p of ['/esign', '/esign/123', '/signature', '/signin']) assert.equal(isPublic(p), false, p)
})

test('staff e-signature pages and file routes are managers only', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(tsx|ts)$/.test(e.name) ? [`${d}/${e.name}`] : [])
  for (const f of walk('app/esign')) assert.match(readFileSync(f, 'utf8'), /esignManager\(/, f)
})

// ---- Acceptance checklist pass (2026-11-30) ----

test('dashboard statuses: draft, sent, viewed, signed, expired (and voided)', async () => {
  const { displayStatus, DISPLAY } = await import('./esign-core')
  const now = Date.parse('2026-12-01T12:00:00Z'), later = '2026-12-10T00:00:00Z', past = '2026-11-30T00:00:00Z'
  const p = { status: 'pending' }, v = { status: 'viewed' }, s = { status: 'signed' }
  assert.equal(displayStatus({ status: 'draft', expires_at: null }, [], now), 'draft')
  assert.equal(displayStatus({ status: 'sent', expires_at: later }, [p, p], now), 'sent')
  assert.equal(displayStatus({ status: 'sent', expires_at: later }, [v, p], now), 'viewed')
  assert.equal(displayStatus({ status: 'sent', expires_at: later }, [s, p], now), 'viewed')
  assert.equal(displayStatus({ status: 'finalizing', expires_at: later }, [s, s], now), 'signed')
  assert.equal(displayStatus({ status: 'completed', expires_at: past }, [s, s], now), 'signed')
  assert.equal(displayStatus({ status: 'sent', expires_at: past }, [v, p], now), 'expired')
  assert.equal(displayStatus({ status: 'voided', expires_at: later }, [p], now), 'voided')
  assert.deepEqual(Object.values(DISPLAY).map((d) => d[0]), ['Draft', 'Sent', 'Viewed', 'Signed', 'Expired', 'Voided'])
})

test('uploads for signature: only real PDFs under 4 MB', async () => {
  const { checkPdfUpload, MAX_PDF_BYTES } = await import('./esign-core')
  const pdf = Buffer.from('%PDF-1.7\n'), png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.equal(checkPdfUpload('a.pdf', 1000, pdf), null)
  assert.match(checkPdfUpload('a.pdf', MAX_PDF_BYTES + 1, pdf)!, /4 MB/)
  assert.match(checkPdfUpload('a.pdf', 0, pdf)!, /empty/)
  assert.match(checkPdfUpload('a.png', 1000, png)!, /PDF/)
  assert.match(checkPdfUpload('fake.pdf', 1000, png)!, /PDF/) // renamed picture
  assert.match(checkPdfUpload('a.exe', 1000, pdf)!, /PDF/)
  assert.match(src('app/esign/page.tsx'), /checkPdfUpload\(/)
})

test('reminders: one after 3 days, one 2 days before expiry, never more than two, never after expiry', async () => {
  const { reminderDue } = await import('./esign-core')
  const d = 864e5, sent = Date.parse('2026-12-01T00:00:00Z'), exp = sent + 14 * d
  const at = (days: number) => sent + days * d
  assert.equal(reminderDue(sent, exp, 0, null, at(2)), false)
  assert.equal(reminderDue(sent, exp, 0, null, at(3)), true)
  assert.equal(reminderDue(sent, exp, 1, at(3), at(5)), false)
  assert.equal(reminderDue(sent, exp, 1, at(3), at(12.5)), true)
  assert.equal(reminderDue(sent, exp, 2, at(12.5), at(13.5)), false)
  assert.equal(reminderDue(sent, exp, 0, null, at(15)), false) // expired
  const short = sent + 3 * d // a 3-day document: the expiry reminder, once, not a duplicate first one
  assert.equal(reminderDue(sent, short, 0, null, at(1.5)), true)
  assert.equal(reminderDue(sent, short, 1, at(1.5), at(2)), false)
  assert.match(src('app/api/agent/route.ts'), /remindDue\(/)
})

test('signing links are rate limited per IP on every public route', () => {
  for (const f of ['app/sign/[token]/page.tsx', 'app/sign/[token]/file/route.ts', 'app/sign/copy/[token]/route.ts']) assert.match(src(f), /signLimit\(/, f)
})

test('mail always goes out as the client: no developer domain as a fallback sender', () => {
  for (const f of ['lib/agent.ts', 'lib/briefing.ts', 'lib/errlog.ts']) assert.doesNotMatch(src(f), /zovavera\.com/, f)
})

test('field placement and the signature dialog work from the keyboard', () => {
  const ed = src('components/esign/EnvelopeEditor.tsx'), pad = src('components/esign/SignaturePad.tsx')
  assert.match(ed, /onKeyDown/) // arrows move, Delete removes
  assert.match(ed, /Place on page/) // a button, not only a click on the page
  assert.match(pad, /Escape/)
  assert.match(pad, /autoFocus|\.focus\(\)/)
})
