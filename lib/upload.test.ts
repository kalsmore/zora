import test from 'node:test'
import assert from 'node:assert/strict'
import { sniffBytes, sniff, allowedName } from './upload'

const b = (...x: number[]) => new Uint8Array([...x, ...new Array(20).fill(0x41)])
const PDF = b(0x25, 0x50, 0x44, 0x46), PNG = b(0x89, 0x50, 0x4e, 0x47), JPG = b(0xff, 0xd8, 0xff), ZIP = b(0x50, 0x4b, 3, 4), OLE = b(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
const HEIC = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])
const HTML = new TextEncoder().encode('<html><script>alert(1)</script></html>')

test('real files of every accepted type pass and get a server-chosen content type', () => {
  assert.equal(sniffBytes('a.pdf', PDF), 'application/pdf')
  assert.equal(sniffBytes('a.PNG', PNG), 'image/png')
  assert.equal(sniffBytes('a.jpeg', JPG), 'image/jpeg')
  assert.equal(sniffBytes('a.heic', HEIC), 'image/heic')
  assert.match(sniffBytes('a.docx', ZIP)!, /wordprocessingml/)
  assert.match(sniffBytes('a.xlsx', ZIP)!, /spreadsheetml/)
  assert.equal(sniffBytes('a.doc', OLE), 'application/msword')
  assert.equal(sniffBytes('a.xls', OLE), 'application/vnd.ms-excel')
  assert.equal(sniffBytes('notes.txt', new TextEncoder().encode('visit went well')), 'text/plain')
})

test('disguised or disallowed files are refused', () => {
  assert.equal(sniffBytes('evil.pdf', HTML), null, 'html renamed to pdf')
  assert.equal(sniffBytes('evil.png', PDF), null, 'wrong signature for the extension')
  assert.equal(sniffBytes('evil.html', HTML), null)
  assert.equal(sniffBytes('evil.svg', HTML), null)
  assert.equal(sniffBytes('evil.exe', b(0x4d, 0x5a)), null)
  assert.equal(sniffBytes('noext', PDF), null)
  assert.equal(sniffBytes('bin.txt', b(0, 1, 2)), null, 'binary renamed to txt')
})

test('allowedName and sniff on a File', async () => {
  assert.ok(allowedName('report.pdf') && !allowedName('x.html'))
  assert.equal(await sniff(new File([PDF], 'ok.pdf', { type: 'text/html' })), 'application/pdf', 'client type is ignored')
  assert.equal(await sniff(new File([HTML], 'bad.pdf', { type: 'application/pdf' })), null)
})

import { downloadHeaders } from './upload'
test('downloads are always attachments, never sniffed, never cached, with a server-chosen type', () => {
  const h = downloadHeaders('Care plan "v2"\r\nX-Evil: 1', 'org/abc/plan.PDF')
  assert.equal(h['content-type'], 'application/pdf')
  assert.equal(h['x-content-type-options'], 'nosniff')
  assert.equal(h['cache-control'], 'no-store')
  assert.match(h['content-disposition'], /^attachment; filename="[\w. -]+\.pdf"$/)
  assert.doesNotMatch(h['content-disposition'], /[\r\n]|Evil: 1/)
  assert.equal(downloadHeaders('x', 'a/b.html')['content-type'], 'application/octet-stream') // unknown type is never rendered
  assert.equal(downloadHeaders('', 'a/b')['content-type'], 'application/octet-stream')
})

import { readFileSync } from 'node:fs'
test('the CSV report route also sends attachment, nosniff and no-store', () => {
  const s = readFileSync('app/reports/[kind]/route.ts', 'utf8')
  for (const h of ['attachment', 'nosniff', 'no-store', 'log_read']) assert.match(s, new RegExp(h))
})
