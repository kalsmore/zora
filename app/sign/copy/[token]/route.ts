import { NextResponse } from 'next/server'
import { copyByToken, event, BUCKET } from '@/lib/esign'
import { downloadHeaders } from '@/lib/upload'
import { signLimit } from '@/lib/throttle'

// A signer's copy of the finished document, from the "completed" email. Separate from the signing link (which is dead
// once signed), valid 30 days, and every download is recorded in the audit trail.
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!(await signLimit(30))) return new NextResponse('Too many requests. Wait ten minutes.', { status: 429 })
  const x = await copyByToken(token)
  if (!x) return new NextResponse('This download link has expired or is not valid. Ask the sender for a copy.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  const { s, e, a } = x
  const { data: blob } = await a.storage.from(BUCKET).download(e.final_path!)
  if (!blob) return new NextResponse('Not available', { status: 404 })
  await event(a, e.id, 'downloaded', { signer_id: s.id, detail: { file: 'final' } })
  return new NextResponse(blob.stream(), { headers: downloadHeaders(`${e.title} (signed)`, e.final_path!) })
}
