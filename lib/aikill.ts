import { admin } from './db'

// ZovaVera's kill switch for every AI call and every automatic AI action (set from /platform). Any doubt counts as ON, so a database
// hiccup stops the AI instead of letting it run unchecked.
export async function aiKilled(c: ReturnType<typeof admin> = admin()): Promise<boolean> {
  try {
    const { data, error } = await c.from('platform_flags').select('value').eq('key', 'ai_kill').maybeSingle()
    return !!error || data?.value === 'on'
  } catch { return true }
}
