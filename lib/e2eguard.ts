// Where the browser-test seed (e2e/seed.ts) may write. It creates accounts and data, so the target is checked strictly:
// - a local Supabase (http://127.0.0.1 or localhost) is always allowed;
// - a hosted Supabase project only when its project ref is named explicitly (E2E_ALLOW_PROJECT) AND the production
//   project's URL is given (E2E_PROD_SUPABASE_URL) and is a different project. Without the production URL there is no
//   way to prove the target is not production, so the seed refuses.
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/
const HOSTED = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/

export function seedTarget(url: string, allowRef?: string, prodUrl?: string): 'local' | 'hosted' {
  if (LOCAL.test(url)) return 'local'
  const ref = url.match(HOSTED)?.[1]
  if (!ref) throw new Error('e2e seed runs only against a local Supabase or a named hosted test project')
  if (!allowRef || allowRef !== ref) throw new Error(`hosted project ${ref} is not the one named in E2E_ALLOW_PROJECT`)
  const prod = prodUrl?.match(HOSTED)?.[1]
  if (!prod) throw new Error('set E2E_PROD_SUPABASE_URL to the production project URL so the seed can refuse it')
  if (prod === ref) throw new Error('refusing to seed the production project')
  return 'hosted'
}
