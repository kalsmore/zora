import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { PAGES } from './kb'
test('every page in the knowledge base exists in the app', () => {
  for (const p of PAGES) assert.ok(p.path === '/' ? existsSync('app/page.tsx') : existsSync(`app${p.path}/page.tsx`), `missing page ${p.path}`)
})
