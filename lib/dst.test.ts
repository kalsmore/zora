import test from 'node:test'
import assert from 'node:assert/strict'
import { chicagoToISO, day } from './readiness'

const hours = (a: string, b: string) => (Date.parse(chicagoToISO(b)) - Date.parse(chicagoToISO(a))) / 36e5

test('local midnight maps to the right UTC instant in summer and winter', () => {
  assert.equal(chicagoToISO('2026-07-04T00:00'), '2026-07-04T05:00:00.000Z')
  assert.equal(chicagoToISO('2026-01-15T00:00'), '2026-01-15T06:00:00.000Z')
})

test('an overnight shift is the real elapsed time across the spring-forward and fall-back nights', () => {
  assert.equal(hours('2026-03-07T22:00', '2026-03-08T06:00'), 7) // clocks jump 2:00 -> 3:00
  assert.equal(hours('2026-10-31T22:00', '2026-11-01T06:00'), 9) // 1:00-2:00 happens twice (Nov 1, 2026)
  assert.equal(hours('2026-06-10T22:00', '2026-06-11T06:00'), 8) // ordinary night
})

test('the Minnesota calendar day does not roll to the next UTC day in the evening', () => {
  assert.equal(day(new Date('2026-07-05T03:30:00Z')), '2026-07-04') // 10:30 pm CDT on the 4th
  assert.equal(day(new Date('2026-01-16T05:59:00Z')), '2026-01-15') // 11:59 pm CST on the 15th
})
