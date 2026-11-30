import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// E-signature tables on the real migrations (throwaway Postgres, never production).
const A = '0000000a-0000-4000-8000-0000000000e1', B = '0000000b-0000-4000-8000-0000000000e1', AC = '0000000a-0000-4000-8000-0000000000e2'
const OA = 'aaaaaaaa-0000-4000-8000-0000000000e1', OB = 'bbbbbbbb-0000-4000-8000-0000000000e1'
const E = 'ee000000-0000-4000-8000-000000000001', S1 = '51000000-0000-4000-8000-000000000001', S2 = '52000000-0000-4000-8000-000000000001'
const F1 = 'f1000000-0000-4000-8000-000000000001', F2 = 'f2000000-0000-4000-8000-000000000001', F3 = 'f3000000-0000-4000-8000-000000000001'
let db: PGlite

async function as<T = any>(uid: string, sql: string) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`) }
}
const q = async <T = any>(sql: string) => (await db.query<T>(sql)).rows
const submit = (signer: string, hash: string, values: object) => q(`select silver.esign_submit('${signer}', '${hash}', '${JSON.stringify(values)}'::jsonb, '203.0.113.9', 'test-agent', 'I agree') n`)
const sig = (field: string) => ({ [field]: { image: `${OA}/${E}/sig/${field}.png` } })

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${A}','a@a.test'),('${AC}','ac@a.test'),('${B}','b@b.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${OA}','Agency A','${A}','ea'),('${OB}','Agency B','${B}','eb');
    insert into silver.staff (id, full_name, email, role, org_id) values ('${A}','Owner A','a@a.test','owner','${OA}'),('${AC}','Contractor A','ac@a.test','contractor','${OA}'),('${B}','Owner B','b@b.test','owner','${OB}');
    insert into silver.esign_envelopes (id, org_id, title, created_by, original_path, original_sha256, pages, expires_at)
      values ('${E}','${OA}','Service agreement','${A}','${OA}/${E}/original.pdf','abc', '[{"w":600,"h":800,"rot":0}]', now() + interval '7 days');
    insert into silver.esign_signers (id, org_id, envelope_id, name, email, position, token_hash) values
      ('${S1}','${OA}','${E}','Signer One','one@x.test',1,'h1'),('${S2}','${OA}','${E}','Signer Two','two@x.test',2,'h2');
    insert into silver.esign_fields (id, org_id, envelope_id, signer_id, kind, page, x, y, w, h, required) values
      ('${F1}','${OA}','${E}','${S1}','signature',1,0.1,0.8,0.3,0.06,true),
      ('${F2}','${OA}','${E}','${S1}','date',1,0.5,0.8,0.2,0.04,true),
      ('${F3}','${OA}','${E}','${S2}','signature',1,0.1,0.9,0.3,0.06,true);
    insert into silver.esign_events (org_id, envelope_id, event, ip) values ('${OA}','${E}','created','198.51.100.1');
  `)
})

test('only managers of the same agency can see envelopes, signers, fields and the trail', async () => {
  for (const t of ['esign_envelopes', 'esign_signers', 'esign_fields', 'esign_events']) {
    assert.ok(Number((await as(A, `select count(*)::int n from silver.${t}`))[0].n) > 0, `owner A ${t}`)
    assert.equal(Number((await as(B, `select count(*)::int n from silver.${t}`))[0].n), 0, `owner B ${t}`)
    assert.equal(Number((await as(AC, `select count(*)::int n from silver.${t}`))[0].n), 0, `contractor ${t}`)
  }
})

test('signed-in users cannot write e-signature rows directly (only the server can)', async () => {
  await assert.rejects(() => as(A, `insert into silver.esign_events (org_id, envelope_id, event) values ('${OA}','${E}','signed')`), /row-level security|permission/)
  await assert.rejects(() => as(A, `update silver.esign_signers set status = 'signed' where id = '${S1}'`), /permission denied/)
  await assert.rejects(() => as(A, `delete from silver.esign_events`), /permission denied/)
})

test('the original file record can never change, and envelopes are never deleted', async () => {
  await assert.rejects(() => q(`update silver.esign_envelopes set original_sha256 = 'x' where id = '${E}'`), /original/)
  await assert.rejects(() => q(`update silver.esign_envelopes set original_path = 'x' where id = '${E}'`), /original/)
  await assert.rejects(() => q(`delete from silver.esign_envelopes where id = '${E}'`), /kept/)
})

test('the audit trail is append-only, even for the server', async () => {
  await assert.rejects(() => q(`update silver.esign_events set ip = '1.1.1.1'`), /append-only/)
  await assert.rejects(() => q(`delete from silver.esign_events`), /append-only/)
})

test('fields are editable in a draft and locked once sent', async () => {
  await q(`update silver.esign_fields set x = 0.11 where id = '${F1}'`)
  await q(`update silver.esign_envelopes set status = 'sent' where id = '${E}'`)
  await assert.rejects(() => q(`update silver.esign_fields set x = 0.2 where id = '${F1}'`), /locked/)
  await assert.rejects(() => q(`delete from silver.esign_fields where id = '${F1}'`), /locked/)
  await assert.rejects(() => q(`insert into silver.esign_signers (org_id, envelope_id, name, email, position, token_hash) values ('${OA}','${E}','Late','late@x.test',3,'h9')`), /locked/)
})

test('signing: wrong token, missing signature and another signer\'s field are refused', async () => {
  await assert.rejects(() => submit(S1, 'wrong', sig(F1)), /not valid/)
  await assert.rejects(() => submit(S1, 'h1', {}), /missing/)
  await assert.rejects(() => submit(S1, 'h1', { [F1]: { image: `${OB}/x/sig/a.png` } }), /missing/) // a path outside this envelope
  // S2 sends a value only for S1's field: it is ignored, so S2's own required field is missing and nothing changes.
  await assert.rejects(() => submit(S2, 'h2', { [F1]: { image: `${OA}/${E}/sig/hijack.png` } }), /missing/)
  const f1 = await q(`select image_path from silver.esign_fields where id = '${F1}'`)
  assert.equal(f1[0].image_path, null)
})

test('a signing link works once: the second submit is refused', async () => {
  const left = await submit(S1, 'h1', sig(F1))
  assert.equal(Number(left[0].n), 1, 'one signer still to go')
  const s = await q(`select status, sign_ip from silver.esign_signers where id = '${S1}'`)
  assert.deepEqual(s[0], { status: 'signed', sign_ip: '203.0.113.9' })
  const f = await q(`select kind, value, image_path from silver.esign_fields where signer_id = '${S1}' order by kind`)
  assert.match(f[0].value, /^\d\d\/\d\d\/\d{4}$/) // date filled by the server
  assert.ok(f[1].image_path)
  await assert.rejects(() => submit(S1, 'h1', sig(F1)), /already signed/)
  const ev = await q(`select event, ip, user_agent from silver.esign_events where signer_id = '${S1}' and event = 'signed'`)
  assert.deepEqual(ev, [{ event: 'signed', ip: '203.0.113.9', user_agent: 'test-agent' }])
})

test('revoked and expired links are refused', async () => {
  await q(`update silver.esign_signers set token_revoked_at = now() where id = '${S2}'`)
  await assert.rejects(() => submit(S2, 'h2', sig(F3)), /revoked/)
  await q(`update silver.esign_signers set token_revoked_at = null, token_hash = 'h2b' where id = '${S2}'`)
  await assert.rejects(() => submit(S2, 'h2', sig(F3)), /not valid/) // the old link died when a new one was issued
  await q(`update silver.esign_envelopes set expires_at = now() - interval '1 minute' where id = '${E}'`)
  await assert.rejects(() => submit(S2, 'h2b', sig(F3)), /expired/)
  await q(`update silver.esign_envelopes set expires_at = now() + interval '7 days' where id = '${E}'`)
})

test('the last signature moves the envelope to finalizing; completed and voided are final', async () => {
  const left = await submit(S2, 'h2b', sig(F3))
  assert.equal(Number(left[0].n), 0)
  assert.equal((await q(`select status from silver.esign_envelopes where id = '${E}'`))[0].status, 'finalizing')
  await q(`update silver.esign_envelopes set status = 'completed', final_path = 'f.pdf', final_sha256 = 'fff', completed_at = now() where id = '${E}'`)
  await assert.rejects(() => q(`update silver.esign_envelopes set status = 'sent' where id = '${E}'`), /final/)
  await assert.rejects(() => q(`update silver.esign_envelopes set final_sha256 = 'x' where id = '${E}'`), /final/)
})

test('server-side writes are audited under the row\'s own agency, never ICC', async () => {
  await q(`insert into silver.esign_events (org_id, envelope_id, event) values ('${OA}','${E}','downloaded')`)
  const r = await q(`select distinct org_id from silver.audit_log where table_name like 'esign_%'`)
  assert.deepEqual(r.map((x: any) => x.org_id), [OA])
})

test('"sign" and "esign" can never become an agency address', async () => {
  for (const nm of ['Sign', 'eSign']) assert.doesNotMatch((await q(`select silver.make_slug('${nm}') s`))[0].s, /^e?sign$/)
})
