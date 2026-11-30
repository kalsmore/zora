import type { SupabaseClient } from '@supabase/supabase-js'

const ICC_ORG = '11111111-1111-4111-8111-111111111111' // same value as lib/db.ts (kept here to avoid an import cycle)

// White-label names: Settings table first, then env, then defaults.
export async function brand(sb: SupabaseClient<any, any, any>) {
  const { data } = await sb.from('settings').select('key,value')
  const m: Record<string, string> = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]))
  return {
    brand: m.brand ?? process.env.ASSISTANT_BRAND ?? 'ZovaVera',
    agency: m.agency ?? process.env.AGENCY_NAME ?? 'Integrated Community Care',
  }
}

// Where an agency's reports and alerts go: its Settings value first (changeable without a redeploy); then, for ICC
// only, OWNER_EMAIL; otherwise that agency's own active owner. `sb` must be scoped to `org`.
export async function ownerEmail(sb: SupabaseClient<any, any, any>, org: string): Promise<string | undefined> {
  const { data } = await sb.from('settings').select('value').eq('key', 'owner_email').maybeSingle()
  if (data?.value) return data.value
  if (org === ICC_ORG && process.env.OWNER_EMAIL) return process.env.OWNER_EMAIL
  const { data: o } = await sb.from('staff').select('email').eq('role', 'owner').eq('active', true).limit(1).maybeSingle()
  return o?.email || undefined
}
