import test from 'node:test'
import assert from 'node:assert/strict'
import { eachOrg } from './each'

test('one throwing and one hanging agency do not stop the others', async () => {
  const seen: string[] = []
  const r = await eachOrg(['a', 'boom', 'hang', 'b'], async (id) => {
    if (id === 'boom') throw new Error('provider said: Jane Doe')
    if (id === 'hang') return new Promise<number>(() => {})
    seen.push(id); return 2
  }, 50)
  assert.deepEqual(seen, ['a', 'b'])
  assert.equal(r.made, 4)
  assert.deepEqual(r.failed, ['boom', 'hang'])
})

test('all good returns no failures', async () => {
  assert.deepEqual(await eachOrg(['a'], async () => 1, 50), { made: 1, failed: [] })
})
