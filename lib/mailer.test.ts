import test from 'node:test'
import assert from 'node:assert/strict'
import { mailVia } from './invite'

test('sign-up mail uses Resend when RESEND_API_KEY and EMAIL_FROM are set', () => {
  assert.equal(mailVia({ RESEND_API_KEY: 're_x', EMAIL_FROM: 'A <a@x.test>' }), 'resend')
  assert.equal(mailVia({ RESEND_API_KEY: 're_x', EMAIL_FROM: 'A <a@x.test>', MS_TENANT_ID: 't', MS_CLIENT_ID: 'c', MS_CLIENT_SECRET: 's', OWNER_MAILBOX: 'm' }), 'resend')
})

test('sign-up mail falls back to Microsoft 365, else is not ready', () => {
  assert.equal(mailVia({ MS_TENANT_ID: 't', MS_CLIENT_ID: 'c', MS_CLIENT_SECRET: 's', OWNER_MAILBOX: 'm' }), 'microsoft')
  assert.equal(mailVia({ RESEND_API_KEY: 're_x' }), null) // no sender address
  assert.equal(mailVia({}), null)
})
