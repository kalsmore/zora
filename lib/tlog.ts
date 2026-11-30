import { sniff } from '@/lib/upload'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export const TYPES = ['Health', 'Notes', 'Follow-up', 'Behavior', 'Contacts', 'General']
const MAX_FILE = 25 * 1024 * 1024

// Uploads attachments into the person's own folder of the private 'tlog' bucket. Returns paths, or an error code.
export async function saveFiles(sb: SupabaseClient<any, any, any>, userId: string, fd: FormData): Promise<{ files: string[] } | { error: 'size' | 'upload' }> {
  const uploads = [...fd.getAll('files'), ...fd.getAll('photos')].filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10)
  const files: string[] = []
  for (const f of uploads) {
    if (f.size > MAX_FILE) return { error: 'size' }
    const type = await sniff(f)
    if (!type) return { error: 'upload' }
    const path = `${userId}/${randomUUID()}-${f.name.replace(/[^\w.-]/g, '_')}`
    const { error } = await sb.storage.from('tlog').upload(path, f, { contentType: type })
    if (error) return { error: 'upload' }
    files.push(path)
  }
  return { files }
}
