import test from 'node:test'
import assert from 'node:assert/strict'
import { textOf, retryable, post, aiModel } from './aiswitch'

test('Claude reply: every text block is read, thinking and tool blocks are skipped', () => {
  assert.equal(textOf({ content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Morning.' }, { type: 'text', text: 'Two things.' }] }), 'Morning.\nTwo things.')
  assert.equal(textOf({ content: [{ type: 'thinking', thinking: 'only' }] }), null)
  assert.equal(textOf(null), null)
})

test('only overload, rate-limit and server errors are retried', () => {
  for (const s of [429, 500, 502, 503, 529]) assert.ok(retryable(s), String(s))
  for (const s of [200, 400, 401, 403, 404, 413]) assert.ok(!retryable(s), String(s))
})

test('post retries once after an overload, never after a client error', async () => {
  const real = globalThis.fetch
  try {
    let calls = 0
    globalThis.fetch = (async () => new Response('', { status: ++calls === 1 ? 529 : 200 })) as typeof fetch
    assert.equal((await post('https://x.test', { method: 'POST' }, 0)).status, 200)
    assert.equal(calls, 2)
    calls = 0
    globalThis.fetch = (async () => { calls++; return new Response('', { status: 400 }) }) as typeof fetch
    assert.equal((await post('https://x.test', { method: 'POST' }, 0)).status, 400)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = real }
})

test('model comes from AI_MODEL, with one default for every Claude call', () => {
  const old = process.env.AI_MODEL
  try {
    delete process.env.AI_MODEL; assert.equal(aiModel(), 'claude-sonnet-5-5')
    process.env.AI_MODEL = 'claude-opus-5-5'; assert.equal(aiModel(), 'claude-opus-5-5')
  } finally { if (old === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = old }
})
