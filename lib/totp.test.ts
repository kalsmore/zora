import { test } from 'node:test'
import assert from 'node:assert/strict'
import { totp } from '../e2e/totp'

// RFC 6238 appendix B (SHA-1): secret "12345678901234567890", 8-digit codes 94287082 at T=59 s and 07081804 at T=1111111109 s.
test('e2e authenticator codes match the RFC 6238 test vectors (last 6 digits)', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  assert.equal(totp(secret, 59_000), '287082')
  assert.equal(totp(secret, 1_111_111_109_000), '081804')
})
