import test from 'node:test'
import assert from 'node:assert/strict'
import { AUTO_OK } from './agent'
test('clock-out corrections can never run automatically', () => assert.ok(!AUTO_OK.includes('fix_clockout')))
