import { NextResponse } from 'next/server'
import { signerByToken, event, BUCKET } from '@/lib/esign'
import { downloadHeaders } from '@/lib/upload'
import { signLimit } from '@/lib/throttle'

// The document behind a live signing link. Fetched by the signing page's viewer (a real browser running it), so this is
// where "opened the document" is recorded, with the time and IP, rather than when an email scanner touches the link.
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!(await signLimit())) return new NextResponse('Too many requests. Wait ten minutes.', { status: 429 })
  const x = await signerByToken(token)
  if (!x || x.state !== 'ok') return new NextResponse('Not available', { status: 404 })
  const { s, e, a } = x
  const { data: blob } = await a.storage.from(BUCKET).download(e.original_path)
  if (!blob) return new NextResponse('Not available', { status: 404 })
  if (s.status === 'pending') await a.from('esign_signers').update({ status: 'viewed', viewed_at: new Date().toISOString() }).eq('id', s.id).eq('status', 'pending') // best effort
  await event(a, e.id, 'viewed', { signer_id: s.id })
  return new NextResponse(blob.stream(), { headers: downloadHeaders(e.title, e.original_path) })
}
