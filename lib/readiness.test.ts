import { test } from 'node:test'
import assert from 'node:assert/strict'
import { status, docStatus, worst, nextDue, chicagoToISO } from './readiness.ts'

const now = new Date('2026-11-26T18:00:00Z')

test('status colors', () => {
  assert.equal(status({ completed_on: null, due_on: null }, now).label, 'Missing')
  assert.equal(status({ completed_on: '2025-01-01', due_on: '2026-11-25' }, now).label, 'Overdue')
  assert.equal(status({ completed_on: '2025-12-01', due_on: '2026-12-20' }, now).color, 'yellow')
  assert.equal(status({ completed_on: '2026-11-01', due_on: '2027-11-01' }, now).color, 'green')
  assert.equal(status({ completed_on: '2026-11-01', due_on: null }, now).color, 'green')
})

test('worst', () => {
  assert.equal(worst(['green', 'yellow', 'green']), 'yellow')
  assert.equal(worst(['green', 'red', 'yellow']), 'red')
  assert.equal(worst([]), 'red')
})

test('nextDue and timezone', () => {
  assert.equal(nextDue(12, now), '2027-11-26')
  assert.equal(nextDue(null, now), null)
  assert.equal(chicagoToISO('2026-11-26T08:00'), '2026-11-26T14:00:00.000Z') // CST
  assert.equal(chicagoToISO('2026-07-01T08:00'), '2026-07-01T13:00:00.000Z') // CDT
})

test('binder document labels', () => {
  assert.equal(docStatus({ label: null, due_on: null }, now).label, 'Missing')
  assert.equal(docStatus({ label: 'yellow', due_on: null }, now).label, 'Needs attention')
  assert.equal(docStatus({ label: 'green', due_on: null }, now).label, 'Ready')
  assert.equal(docStatus({ label: 'green', due_on: null, evidence_path: null }, now).label, 'Needs file')
  assert.equal(docStatus({ label: 'green', due_on: null, evidence_path: 'x.pdf' }, now).label, 'Ready')
  assert.equal(docStatus({ label: 'green', due_on: '2026-12-10' }, now).label, 'Due soon')
  assert.equal(docStatus({ label: 'green', due_on: '2026-11-20' }, now).label, 'Overdue')
})
