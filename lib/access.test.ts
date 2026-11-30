import test from 'node:test'
import assert from 'node:assert/strict'
import { accessProblem } from './access'

const owner = { id: 'o1', role: 'owner' }, admin = { id: 'a1', role: 'admin' }
const nurse = { id: 'n1', role: 'rn', active: true }
test('an admin can deactivate a nurse or contractor', () => {
  assert.equal(accessProblem(admin, nurse, 1, { role: 'rn', active: false }), null)
  assert.equal(accessProblem(admin, { id: 'c1', role: 'contractor', active: true }, 1, { role: 'contractor', active: false }), null)
})
test('nobody changes their own access', () => assert.match(accessProblem(owner, { ...owner, active: true }, 2, { role: 'owner', active: false }) ?? '', /own access/))
test('an admin cannot touch an admin or owner, or promote anyone to admin', () => {
  assert.match(accessProblem(admin, { id: 'a2', role: 'admin', active: true }, 1, { role: 'admin', active: false }) ?? '', /owner can change/)
  assert.match(accessProblem(admin, { ...owner, id: 'o2', active: true }, 2, { role: 'owner', active: false }) ?? '', /owner can change/)
  assert.match(accessProblem(admin, nurse, 1, { role: 'admin', active: true }) ?? '', /owner can change/)
})
test('the last active owner cannot be removed or demoted', () => {
  const o2 = { id: 'o2', role: 'owner', active: true }
  assert.match(accessProblem(owner, o2, 1, { role: 'owner', active: false }) ?? '', /one active owner/)
  assert.match(accessProblem(owner, o2, 1, { role: 'admin', active: true }) ?? '', /one active owner/)
  assert.equal(accessProblem(owner, o2, 2, { role: 'owner', active: false }), null)
})
test('contractors and office staff cannot change access at all', () => {
  assert.match(accessProblem({ id: 'c', role: 'contractor' }, nurse, 1, { role: 'rn', active: false }) ?? '', /Only an owner or admin/)
  assert.match(accessProblem({ id: 'f', role: 'office' }, nurse, 1, { role: 'rn', active: false }) ?? '', /Only an owner or admin/)
})
test('an unknown role is refused', () => assert.match(accessProblem(owner, nurse, 1, { role: 'god', active: true }) ?? '', /valid role/))
