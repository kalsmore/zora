import test from 'node:test'
import assert from 'node:assert/strict'
import { periodStart, periodEnd, splitHours, hm } from './pay'

test('pay periods are two weeks starting Monday Nov 16, 2026', () => {
  assert.equal(periodStart(Date.parse('2026-11-16T15:00:00Z')), '2026-11-16')
  assert.equal(periodStart(Date.parse('2026-11-29T23:00:00Z')), '2026-11-16')
  assert.equal(periodStart(Date.parse('2026-11-30T15:00:00Z')), '2026-11-30')
  assert.equal(periodEnd('2026-11-16'), '2026-11-29')
})
test('late Sunday night Chicago time still belongs to the period that ends Sunday', () => {
  assert.equal(periodStart(Date.parse('2026-11-30T05:30:00Z')), '2026-11-16') // Sun 11:30 PM CST
})
test('overtime counts hours over 40 within one Monday-to-Sunday week only', () => {
  const day = (d: string, h: number) => ({ clock_in: `${d}T14:00:00Z`, clock_out: new Date(Date.parse(`${d}T14:00:00Z`) + h * 36e5).toISOString() })
  const wk1 = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'].map((d) => day(d, 9)) // 45 h
  const wk2 = [day('2026-11-23', 10), day('2026-11-24', 10)] // 20 h, no overtime
  const r = splitHours([...wk1, ...wk2], Date.parse('2026-11-29T00:00:00Z'))
  assert.equal(Math.round(r.total), 65); assert.equal(Math.round(r.overtime), 5); assert.equal(Math.round(r.regular), 60)
})
test('an entry still open counts up to now', () => {
  const r = splitHours([{ clock_in: '2026-11-17T14:00:00Z', clock_out: null }], Date.parse('2026-11-17T16:30:00Z'))
  assert.equal(hm(r.total), '2h 30m')
})
