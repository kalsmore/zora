import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAlert } from './alertmail'

test('alert email is a short brief: merged binders, no file names or ids', () => {
  const docs = [
    { title: 'Binder 5: ICC_Binder_05_Client_Rights_and_Protections_Revised_part1of2', detail: '- Missing evidence: receipts blank.\n- Policy-adoption approvals are blank, unsigned.' },
    { title: 'Binder 5: ICC_Binder_05_Client_Rights_and_Protections_Revised_part2of2', detail: '- Sign-off page has no signatures.' },
    { title: 'Binder 6: ICC_Binder_06_Client_Assessment_and_Service_Planning_Revised', detail: '- Licence evidence is outdated: expired.\n- Signatures are missing.' },
  ]
  const wait = [{ title: 'Samuel Okafor\'s authorization ended', payload: { link: '/people/de000000-0000-0000-0000-0000000000c3' } }]
  const { subject, text, html } = buildAlert({ intro: '', did: 30, wait, bad: [], docs, site: 'https://x.test', agency: 'ICC' })
  assert.match(subject, /1 decision for you, 2 binders to fix/)
  assert.equal((text.match(/Binder 5,/g) ?? []).length, 1)
  assert.doesNotMatch(text + html, /ICC_Binder|part1of2/)
  assert.match(text, /Open Clients & care plans: https:\/\/x\.test\/people\//)
  assert.ok(text.length < 1800, `email text too long: ${text.length}`)
  assert.match(html, /<a href="https:\/\/x\.test\/agent"/)
})
