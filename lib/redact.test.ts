import test from 'node:test'
import assert from 'node:assert/strict'
import { redact } from './redact'

test('redact strips client details from error text', () => {
  const cases: [string, RegExp][] = [
    ['duplicate key value violates unique constraint "clients_pkey" Key (full_name)=(Jane Doe) already exists', /Jane|Doe/],
    ['new row violates check constraint. Failing row contains (3f2a, Jane Doe, 1950-02-03, 612-555-0142)', /Jane|1950|555/],
    ['could not send to jane.doe@gmail.com', /jane|gmail/],
    ['sms failed for +1 (612) 555-0142', /555|0142/],
    ['bad id 123456789012', /123456789/],
  ]
  for (const [input, leak] of cases) assert.doesNotMatch(redact(input), leak, input)
})

test('redact keeps what helps debugging', () => {
  const m = redact('relation "silver.clients" does not exist at /icc/clients/3f2a1c9e-1111-4222-8333-444455556666')
  assert.match(m, /relation "silver.clients" does not exist/)
  assert.match(m, /3f2a1c9e-1111-4222-8333-444455556666/)
  assert.ok(redact('x'.repeat(500)).length <= 300)
})
