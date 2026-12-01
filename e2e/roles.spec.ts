import { test, expect, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { totp } from './totp'

// Signed-in pages for every role, on a LOCAL Supabase seeded by e2e/seed.ts. Skipped when no seed state exists.
type Acct = { role: string; email: string; password: string; totp?: string }
const STATE = new URL('./.state.json', import.meta.url)
const st: { slug: string; accounts: Acct[] } | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null
const acct = (role: string) => st!.accounts.find((a) => a.role === role)!
test.skip(!st, 'run e2e/seed.ts against a local Supabase first (see e2e/README.md)')

// The menu's own rules (components/Nav.tsx): who may open which page.
const ALL = ['/', '/schedule', '/open-shifts', '/my-time', '/visits', '/clock', '/tlogs', '/messages', '/announcements', '/notifications', '/profile']
const MGR = ['/coverage', '/authorizations', '/oversight', '/binders', '/clients', '/employees', '/credentials', '/recruiting', '/people', '/family-updates', '/billing', '/documents', '/esign', '/reports', '/agent', '/ai', '/tlogs/new']
const ADMIN = ['/team', '/settings'], OWNER = ['/audit']
const pagesFor = (role: string) => [...ALL, ...(role !== 'contractor' ? MGR : []), ...(['owner', 'admin'].includes(role) ? ADMIN : []), ...(role === 'owner' ? OWNER : [])]

function watch(page: Page) {
  const errs: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
  return errs
}
async function signIn(page: Page, a: Acct) {
  await page.goto('/start?mode=signin')
  await page.getByLabel('Work email').fill(a.email)
  await page.getByLabel('Password').fill(a.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/start'))
  if (page.url().includes('/auth/mfa')) {
    await expect(page.getByRole('heading', { name: 'Enter your sign-in code' })).toBeVisible()
    await page.getByLabel('6-digit code').fill(totp(a.totp!))
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/auth/mfa'))
  }
}
const here = (page: Page) => { const p = new URL(page.url()).pathname; return p.replace(new RegExp(`^/${st!.slug}(?=/|$)`), '') || '/' }

for (const role of ['owner', 'admin', 'office', 'rn', 'contractor']) {
  test(`${role}: every page in their menu opens without errors`, async ({ page }, info) => {
    test.setTimeout(30 * 60_000)
    const errs = watch(page)
    await signIn(page, acct(role))
    for (const path of pagesFor(role)) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: 'Something went wrong' }), `${path} crashed`).toHaveCount(0)
      expect(here(page), `${role} was sent away from ${path}`).toBe(path)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} scrolls sideways`).toBeLessThanOrEqual(1)
      await page.screenshot({ path: `e2e/results/pages/${info.project.name}/${role}${path.replace(/\//g, '_') || '_'}.png` })
    }
    expect(errs, 'console errors').toEqual([])
  })
}

test('contractor is refused manager, admin and owner pages', async ({ page }) => {
  await signIn(page, acct('contractor'))
  for (const path of ['/employees', '/clients', '/billing', '/esign', '/settings', '/team', '/audit']) {
    await page.goto(path)
    expect(here(page), `contractor reached ${path}`).not.toBe(path)
  }
})

test('office staff are refused admin and owner pages', async ({ page }) => {
  await signIn(page, acct('office'))
  for (const path of ['/settings', '/team', '/audit']) { await page.goto(path); expect(here(page), `office reached ${path}`).not.toBe(path) }
})

test('a deactivated account gets no agency pages', async ({ page }) => {
  await signIn(page, acct('deactivated'))
  for (const path of ['/', '/schedule', '/clients']) { await page.goto(path); expect(here(page)).toMatch(/^\/(no-access|start|workspace)/) }
})

test('platform admin: two-step sign-in, then the agency list', async ({ page }) => {
  await signIn(page, acct('platform'))
  await page.goto('/platform')
  expect(new URL(page.url()).pathname).toBe('/platform')
  await expect(page.getByText('Synthetic Test Agency').first()).toBeVisible()
})

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/start?mode=signin')
  await page.getByLabel('Work email').fill(acct('owner').email)
  await page.getByLabel('Password').fill('definitely-wrong-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Email or password is wrong')
})

test('sign out ends the session', async ({ page }) => {
  await signIn(page, acct('contractor'))
  await page.request.post('/auth/logout')
  await page.goto('/schedule')
  await expect(page).toHaveURL(/\/start\?mode=signin/)
})
