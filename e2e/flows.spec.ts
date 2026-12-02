import { test, expect, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { totp } from './totp'

// Redesign checks on the LOCAL seeded agency: real form submissions through the new pages, and dark-theme screenshots.
type Acct = { role: string; email: string; password: string; totp?: string }
const STATE = new URL('./.state.json', import.meta.url)
const st: { slug: string; accounts: Acct[] } | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null
const acct = (role: string) => st!.accounts.find((a) => a.role === role)!
test.skip(!st, 'seed first')
test.describe.configure({ mode: 'serial' })

async function signIn(page: Page, a: Acct) {
  await page.goto('/start?mode=signin')
  await page.getByLabel('Work email').fill(a.email)
  await page.getByLabel('Password').fill(a.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/start'))
  if (page.url().includes('/auth/mfa')) {
    await page.getByLabel('6-digit code').fill(totp(a.totp!))
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/auth/mfa'))
  }
}
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `e2e/results/flows/${project}/${name}.png`, fullPage: true })

test('owner: add an authorization, post an announcement', async ({ page }, info) => {
  await signIn(page, acct('owner'))
  await page.goto('/authorizations')
  await page.getByText('Add an authorization').click()
  await page.getByLabel('Client').selectOption({ label: 'Test Client Alpha' })
  await page.getByLabel('Authorization number').fill('AUTH-E2E-1')
  await page.getByLabel('Starts').fill('2026-12-01')
  await page.getByLabel('Ends').fill('2027-03-31')
  await page.getByLabel('Hours authorized').fill('120')
  await page.getByRole('button', { name: 'Save authorization' }).click()
  await expect(page.getByRole('cell', { name: 'AUTH-E2E-1' }).first()).toBeVisible()
  await shot(page, 'authorization-saved', info.project.name)

  await page.goto('/announcements')
  await page.getByLabel('Title').fill(`Redesign check ${info.project.name}`)
  await page.getByLabel('Message').fill('Posted by the end-to-end test on the local test agency.')
  await page.getByRole('button', { name: 'Post' }).click()
  await expect(page.getByRole('heading', { name: `Redesign check ${info.project.name}` })).toBeVisible()
})

test('office: delete an open visit, then undo it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'runs once: it changes the shared schedule')
  await signIn(page, acct('office'))
  await page.goto('/coverage')
  const before = await page.getByRole('button', { name: 'Delete' }).count()
  expect(before).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Delete' }).first().click()
  await expect(page.getByText(/Visit deleted/)).toBeVisible()
  await shot(page, 'visit-deleted', info.project.name)
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByText('Undone.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(before)
})

test('owner cancels the caregiver visit; the caregiver gets the message', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'runs once: it changes the shared schedule')
  await signIn(page, acct('owner'))
  await page.goto('/schedule?v=list')
  await page.getByRole('button', { name: 'Cancel' }).first().click()
  await expect(page.getByText(/Visit cancelled/)).toBeVisible()
  await shot(page, 'visit-cancelled', info.project.name)
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true })
  const cg = await ctx.newPage()
  await signIn(cg, acct('contractor'))
  await cg.goto('/field?tab=messages')
  await expect(cg.getByText(/cancelled by the office|removed your visit/).first()).toBeVisible()
  await shot(cg, 'caregiver-message', info.project.name)
  await cg.getByPlaceholder('Message the office').fill('Thanks, noted.')
  await cg.getByRole('button', { name: 'Send' }).click()
  await expect(cg.getByText('Thanks, noted.')).toBeVisible()
  await ctx.close()
})

for (const role of ['owner', 'contractor'])
  test(`${role}: dark theme on main pages`, async ({ page }, info) => {
    await page.addInitScript(() => localStorage.setItem('zv-theme', 'dark'))
    await signIn(page, acct(role))
    const paths = role === 'owner' ? ['/', '/schedule', '/coverage', '/binders', '/authorizations', '/tlogs', '/settings', '/messages'] : ['/field', '/field?tab=schedule', '/clock', '/tlogs']
    for (const p of paths) {
      await page.goto(p)
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
      await shot(page, `dark-${role}${p.replace(/[/?=]/g, '_')}`, info.project.name)
    }
  })
