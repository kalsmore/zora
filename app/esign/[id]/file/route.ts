import { NextResponse } from 'next/server'
import { esignManager, event, BUCKET } from '@/lib/esign'
import { downloadHeaders } from '@/lib/upload'

// Managers of the document's agency only. ?kind=original|final; &dl=1 marks a real download in the audit trail
// (the in-page preview fetches without it).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { a, me } = await esignManager()
  const { id } = await params, u = new URL(req.url), kind = u.searchParams.get('kind') === 'final' ? 'final' : 'original'
  const { data: e } = await a.from('esign_envelopes').select('title,original_path,final_path').eq('id', id).maybeSingle()
  const path = kind === 'final' ? e?.final_path : e?.original_path
  if (!e || !path) return new NextResponse('Not found', { status: 404 })
  const { data: blob } = await a.storage.from(BUCKET).download(path)
  if (!blob) return new NextResponse('Not available', { status: 404 })
  if (u.searchParams.get('dl')) await event(a, id, 'downloaded', { actor: me.id, detail: { file: kind } })
  return new NextResponse(blob.stream(), { headers: downloadHeaders(`${e.title}${kind === 'final' ? ' (signed)' : ''}`, path) })
}
