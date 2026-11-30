import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Pre-deployment audit (2026-11-30): defects found by checking every database call against the schema, grants and policies.
const src = (f: string) => readFileSync(f, 'utf8')

// The manager's own session may not write messages (only the server does), so the caregiver was never told.
test('P1: approving or declining a shift request tells the caregiver (message written by the server, failure reported)', () => {
  const s = src('app/open-shifts/page.tsx')
  const decide = s.slice(s.indexOf('async function decide('), s.indexOf('\n}\n', s.indexOf('async function decide(')))
  assert.doesNotMatch(decide, /sb\.from\('messages'\)/)
  assert.equal(decide.match(/\(await mine\(\)\)\.from\('messages'\)\.insert/g)?.length, 2)
  assert.match(decide, /was not told/) // a failed message is said on screen, never hidden
})

// Authorizations could only be entered directly in the database, so agencies could not record or renew them.
test('authorizations can be added by managers and removed by the owner or an admin, with the dates and hours checked', () => {
  const s = src('app/authorizations/page.tsx')
  const body = (fn: string) => s.slice(s.indexOf(`async function ${fn}(`), s.indexOf('\n}\n', s.indexOf(`async function ${fn}(`)))
  const add = body('addAuth'), del = body('removeAuth')
  assert.match(add, /'use server'[\s\S]*isManager\(m\)/)
  assert.match(add, /\(await mine\(\)\)/) // the signed-in person's own agency
  assert.match(add, /ends < starts/) // the end cannot come before the start (the database refuses it too)
  assert.match(add, /if \(error\)/) // a failed save is said on screen
  assert.match(del, /m\.role !== 'owner' && m\.role !== 'admin'/)
  assert.match(s, /<form action=\{addAuth\}/)
})

// Autopilot rows existed only for ICC, and saving used update: for every other agency "Automatic" and "Turn everything on" changed nothing.
test('P1: autopilot settings save for every agency (a row is created when the agency has none) and a failure is reported', () => {
  const s = src('app/agent/page.tsx')
  for (const fn of ['setMode', 'autopilot']) {
    const b = s.slice(s.indexOf(`async function ${fn}(`), s.indexOf('\n}\n', s.indexOf(`async function ${fn}(`)))
    assert.match(b, /from\('agent_autonomy'\)\.upsert\(/, fn)
    assert.match(b, /onConflict: 'org_id,kind'/, fn)
    assert.doesNotMatch(b, /from\('agent_autonomy'\)\.update\(/, fn)
    assert.match(b, /if \(error\)/, fn)
  }
})

// The sidebar offered "Contractor phone view" to every manager, but that page exists only on a demo deployment (404 otherwise).
test('the sidebar shows the demo-only contractor preview only when demo routes are on', () => {
  const nav = src('components/Nav.tsx'), layout = src('app/layout.tsx')
  assert.match(nav, /'\/contractor-preview', 'Contractor phone view', Smartphone, 'demo'\]/)
  assert.match(nav, /who === 'demo' && demo/)
  assert.match(layout, /demo=\{demoOn\(\)\}/)
})

// Menu items must match who the page lets in: otherwise the item bounces people back to the dashboard (or is missing for those it serves).
test('each sidebar item is shown exactly to the people its page lets in', () => {
  const nav = src('components/Nav.tsx')
  const who = (path: string) => nav.match(new RegExp(String.raw`\['${path}', '[^']+', \w+, '(\w+)'\]`))?.[1]
  assert.equal(who('/people'), 'mgr') // the directory page is for managers
  assert.equal(who('/team'), 'admin') // account management: owner or admin
  assert.equal(who('/audit'), 'owner') // the agency owner's audit log
  assert.equal(who('/platform'), 'platform') // ZovaVera's own staff
  assert.match(nav, /who === 'owner' && role === 'owner'/)
  assert.match(nav, /who === 'platform' && platform/)
})
