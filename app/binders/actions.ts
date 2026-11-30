'use server'
import { randomUUID } from 'node:crypto'
import { allowedName, sniffBytes } from '@/lib/upload'
import { me, isManager, mine, myOrg, iccOnly } from '@/lib/db'
import { scanBinderPdfs } from '@/lib/agent'

async function mgr() { const { me: m } = await me(); if (!isManager(m)) throw new Error('Managers only') }
const titleOf = (name: string) => name.replace(/\.[^.]+$/, '')

// Step 1 of a big-file upload: the browser sends the file straight to storage, so the host's 4 MB request limit never applies.
export async function signedUpload(binder: number, name: string): Promise<{ dupe: true } | { url: string; path: string }> {
  await mgr()
  if (!allowedName(name)) throw new Error('That file type is not allowed')
  const a = (await mine())
  const { data: same } = await a.from('requirements').select('id').eq('binder_id', binder).ilike('title', titleOf(name).replace(/[%_]/g, '\\$&')).limit(1)
  if (same?.length) return { dupe: true }
  const path = `${await myOrg()}/${binder}/${randomUUID()}-${name.replace(/[^\w.-]/g, '_')}`
  const { data, error } = await a.storage.from('evidence').createSignedUploadUrl(path)
  if (error || !data) throw new Error('Could not start the upload')
  return { url: data.signedUrl, path }
}

// Step 2: the file is in storage. File it in the binder and let Claude read it.
export async function registerUpload(binder: number, path: string, name: string): Promise<{ reviewed: boolean }> {
  await mgr()
  const a = (await mine())
  if (!path.startsWith(`${await myOrg()}/${binder}/`)) throw new Error('Bad path')
  // The browser sent this straight to storage, so check the first bytes now and delete it if it is not what its name says.
  const { data: link } = await a.storage.from('evidence').createSignedUrl(path, 60)
  const head = link && await fetch(link.signedUrl, { headers: { Range: 'bytes=0-1023' } }).then((r) => r.arrayBuffer()).catch(() => null)
  if (!head || !sniffBytes(name, new Uint8Array(head))) { await a.storage.from('evidence').remove([path]); throw new Error('That file is not a valid document') }
  const { error } = await a.from('requirements').insert({ binder_id: binder, title: titleOf(name), kind: 'document', label: 'yellow', evidence_path: path })
  if (error) throw new Error('Could not file the document')
  if (await iccOnly()) await scanBinderPdfs().catch(() => 0) // the AI document review runs on ICC's binders only (lib/agent.ts)
  const { data: req } = await a.from('requirements').select('id').eq('evidence_path', path).single()
  const { data: prop } = req ? await a.from('agent_proposals').select('id').eq('payload->>requirement_id', req.id).limit(1) : { data: null }
  return { reviewed: !!prop?.length }
}
