import { test, expect, type Page } from '@playwright/test'

// Public pages: render, photos load, no console errors, no sideways scrolling, private pages refuse visitors.
const errorsOf = (page: Page) => {
  const errs: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource.*(54321|favicon)/.test(m.text())) errs.push(m.text()) })
  page.on('pageerror', (e) => errs.push(String(e)))
  return errs
}
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

test('sign-in page: form, photo panel, no errors', async ({ page }, info) => {
  const errs = errorsOf(page)
  await page.goto('/start?mode=signin')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.getByLabel('Work email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  const bg = await page.locator('.gr-access-art').evaluate((el) => getComputedStyle(el).backgroundImage)
  expect(bg).toMatch(/care-talk-(800|1600)\.(webp|jpg)/)
  const photo = bg.match(/url\("?([^")]+care-talk[^")]+)"?\)/)![1]
  expect((await page.request.get(photo)).status()).toBe(200)
  await noSideways(page)
  await page.screenshot({ path: `e2e/results/start-${info.project.name}.png`, fullPage: true })
  expect(errs).toEqual([])
})

test('welcome page: hero, photos load, no errors', async ({ page }, info) => {
  const errs = errorsOf(page)
  await page.goto('/welcome')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('One intelligent platform')
  const first = page.locator('.land-photos img').first()
  await expect(first).toBeVisible()
  expect(await first.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await noSideways(page)
  await page.screenshot({ path: `e2e/results/welcome-${info.project.name}.png`, fullPage: true })
  expect(errs).toEqual([])
})

for (const path of ['/', '/schedule', '/people', '/settings', '/esign', '/platform', '/workspace', '/fernly'])
  test(`signed out: ${path} goes to sign-in`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/start\?mode=signin/)
  })
