import { NextResponse } from 'next/server'
import { admin, me } from '@/lib/db'
import { downloadHeaders } from '@/lib/upload'

// Active staff only (me), then RLS decides which row they can see (managers). The file is streamed through this route as a download, so we set the headers.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { sb } = await me()
  const { data: doc } = await sb.from('company_documents').select('path,title').eq('id', id).maybeSingle()
  if (!doc) return new NextResponse('Not found', { status: 404 })
  await sb.rpc('log_read', { t: 'company_documents', rid: id }) // must be a label silver.log_read accepts (supabase/tests/audit_reads.test.ts)
  const { data: file } = await admin().storage.from('company-docs').download(doc.path)
  if (!file) return new NextResponse('Not available', { status: 404 })
  return new NextResponse(file.stream(), { headers: downloadHeaders(String(doc.title ?? ''), doc.path) })
}
