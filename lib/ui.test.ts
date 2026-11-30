import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { isActionForm } from '../components/FormPending'

// Interface pass (2026-11-30): feedback while work happens, lighter shell, one copy of each style.
const src = (f: string) => readFileSync(f, 'utf8')
const el = (attrs: Record<string, string>) => ({ hasAttribute: (k: string) => k in attrs, getAttribute: (k: string) => attrs[k] ?? null }) as unknown as HTMLFormElement

test('server-action forms show a pending button; client-handled and confirm forms are left alone', () => {
  const action = el({ action: "javascript:throw new Error('React form unexpectedly submitted.')" })
  assert.equal(isActionForm(action, null), true)
  assert.equal(isActionForm(el({}), null), false) // chat, MFA, uploads: their own onSubmit, no server action
  assert.equal(isActionForm(el({ action: '/auth/logout' }), null), false) // plain post: the browser navigates
  assert.equal(isActionForm(el({ action: 'javascript:x', 'data-confirm': '' }), null), false) // a confirm dialog may cancel it
  assert.equal(isActionForm(el({}), el({ formaction: 'javascript:x' }) as unknown as HTMLElement), true) // a button with its own action
  assert.equal(isActionForm(action, el({ 'aria-busy': 'false' }) as unknown as HTMLElement), false) // SubmitButton shows its own state
})

test('every page load shows a loading state, and the pending helper covers signed-in, public and embedded pages', () => {
  assert.ok(existsSync('app/loading.tsx'))
  assert.match(src('app/loading.tsx'), /role="status"/)
  assert.equal(src('app/layout.tsx').match(/<FormPending \/>/g)?.length, 3)
  assert.match(src('components/StaffDirectory.tsx'), /data-confirm onSubmit=\{e=>\{if\(!confirm\(`Remove/)
})

test('the shell reads its data in parallel and does not ask the auth server again (pages re-check the session)', () => {
  const l = src('app/layout.tsx')
  assert.match(l, /getClaims\(\)/)
  assert.doesNotMatch(l, /getUser\(\)/)
  assert.match(l, /await Promise\.all\(\[/)
  assert.match(l, /mgr && inIcc && <span className=\{`chip/) // the AI phone status only where ICC's phone line exists
})

test('the stylesheet has no repeated blocks (a copy once doubled 120 lines)', () => {
  const lines = src('app/globals.css').split('\n'), seen = new Map<string, number>()
  for (let i = 0; i + 8 <= lines.length; i++) {
    const run = lines.slice(i, i + 8).join('\n')
    if (run.trim().split('\n').filter((x) => x.trim()).length < 8) continue
    assert.ok(!seen.has(run), `lines ${seen.get(run)! + 1} and ${i + 1} repeat 8 lines`)
    seen.set(run, i)
  }
})

test('the phone menu and the AI panel close with Escape; nav entries have distinct icons', () => {
  assert.match(src('components/Nav.tsx'), /e\.key === 'Escape'/)
  assert.match(src('components/CommandBar.tsx'), /e\.key === 'Escape'/)
  const icons = [...src('components/Nav.tsx').matchAll(/\['\/[^']*', '[^']*', (\w+), '/g)].map((m) => m[1])
  const dup = icons.filter((x, i) => icons.indexOf(x) !== i && x !== 'Users') // Employees and Directory share the people icon on purpose
  assert.deepEqual(dup, [])
})

// WCAG 2.1 SC 2.4.2 (Page Titled): every tab, bookmark and screen-reader announcement named the page "ZovaVera".
test('every page has its own title, shown as "Page · ZovaVera"', async () => {
  const { readdirSync, statSync } = await import('node:fs')
  const { join } = await import('node:path')
  const pages: string[] = []
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f === 'page.tsx') pages.push(p) } }
  walk('app')
  assert.match(src('app/layout.tsx'), /title: \{ default: 'ZovaVera', template: '%s · ZovaVera' \}/)
  const titles = new Map<string, string>()
  for (const p of pages) {
    const m = src(p).match(/export const metadata(?:: \w+)? = \{ title: (?:'([^']+)'|\{ absolute: '([^']+)' \})/)
    assert.ok(m, `${p} has no title`)
    const t = m[1] ?? m[2]
    assert.ok(!titles.has(t) || /^(Sign in|Two-step sign-in)$/.test(t), `${p} repeats the title "${t}" of ${titles.get(t)}`)
    titles.set(t, p)
  }
})

test('detail pages share one way back; destructive buttons are marked; Ctrl+K opens Ask AI', () => {
  for (const [f, href] of [['app/esign/[id]/page.tsx', '/esign'], ['app/people/[id]/page.tsx', '/people'], ['app/tlogs/[id]/page.tsx', '/tlogs'], ['app/binders/[id]/page.tsx', '/binders'], ['app/workspace/folders/[id]/page.tsx', '/workspace/folders']])
    assert.match(src(f), new RegExp(`<BackLink href="${href}"`), f)
  assert.match(src('components/ui.tsx'), /aria-label="Breadcrumb"/)
  const all = ['app/announcements/page.tsx', 'app/binders/[id]/page.tsx', 'app/coverage/page.tsx', 'app/esign/[id]/page.tsx', 'components/StaffDirectory.tsx', 'app/authorizations/page.tsx'].map(src).join('\n')
  for (const label of ['Remove', 'Delete item', 'Delete', 'Revoke link', 'Void', 'Remove access', 'Reset two-step sign-in', 'Yes, remove'])
    assert.match(all, new RegExp(String.raw`className="[^"]*\bdanger\b[^"]*"[^>]*>${label}</button>`), label)
  assert.match(src('components/CommandBar.tsx'), /\(e\.ctrlKey \|\| e\.metaKey\) && e\.key\.toLowerCase\(\) === 'k'/)
  assert.match(src('app/globals.css'), /:user-invalid/)
})

test('phones: words stay whole in buttons and tables (a wide table scrolls instead), and action buttons wrap below their text', () => {
  const css = src('app/globals.css'), tail = css.slice(css.lastIndexOf('/* ---- interface standards'))
  assert.match(tail, /button, \.btn, \.pill, \.status \{ overflow-wrap: normal; \}/)
  assert.match(tail, /td, th \{ overflow-wrap: break-word; \}/)
  assert.match(tail, /\.need li \{ flex-wrap: wrap; \}/)
})

test('glass and imagery: own assets, visible before sign-in, with solid fallbacks and accessible modes', async () => {
  const { existsSync } = await import('node:fs')
  for (const f of ['public/ui/aurora.svg', 'public/ui/network.svg']) { assert.ok(existsSync(f), f); assert.doesNotMatch(src(f), /<script|href="http|xlink:href/) } // static artwork only, nothing fetched from elsewhere
  const { isPublic } = await import('./session')
  assert.ok(isPublic('/ui/aurora.svg')) // the sign-in page uses it before anyone has a session
  const css = src('app/globals.css'), glass = css.slice(css.indexOf('/* ===== Futuristic glass layer'))
  assert.match(glass, /@supports \(\(backdrop-filter: blur\(1px\)\)/) // no blur support: surfaces stay solid
  assert.match(glass, /@media \(prefers-reduced-transparency: reduce\)/)
  assert.match(glass, /@media \(forced-colors: active\)/) // gradient headings fall back to plain text in high-contrast mode
  assert.match(glass, /@media print/)
  assert.doesNotMatch(glass, /url\(https?:/)
})
