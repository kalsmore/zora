import test from 'node:test'
import assert from 'node:assert/strict'
import { mfaGate } from './platform-mfa'

test('only a platform admin who passed the second step gets in', () => {
  assert.equal(mfaGate(true, 'aal2', 'aal2'), 'ok')
})
test('a password-only (AAL1) platform session is sent to verify when a phone is enrolled', () => {
  assert.equal(mfaGate(true, 'aal1', 'aal2'), 'mfa')
})
test('a platform admin with no phone enrolled is sent to enroll, never let in', () => {
  assert.equal(mfaGate(true, 'aal1', 'aal1'), 'mfa')
  assert.equal(mfaGate(true, null, null), 'mfa')
})
test('anyone who is not a platform admin is denied whatever their level', () => {
  assert.equal(mfaGate(false, 'aal2', 'aal2'), 'deny')
  assert.equal(mfaGate(false, 'aal1', 'aal1'), 'deny')
})
