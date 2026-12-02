// Who may change whose access. Pure rules, used by Settings. Returns a plain-English reason, or null when allowed.
type P = { id: string; role: string }
const RANK: Record<string, number> = { owner: 4, admin: 3, office: 2, rn: 2, contractor: 1 }

export function accessProblem(actor: P, target: P & { active: boolean }, activeOwners: number, next: { role: string; active: boolean }): string | null {
  if (actor.role !== 'owner' && actor.role !== 'admin') return 'Only an owner or admin can change access.'
  if (actor.id === target.id) return 'You cannot change your own access. Ask another admin.'
  if (!(next.role in RANK)) return 'Pick a valid role.'
  if (actor.role === 'admin' && (RANK[target.role] >= RANK.admin || RANK[next.role] >= RANK.admin)) return 'Only an owner can change an owner or admin.'
  const losesOwner = target.role === 'owner' && target.active && (!next.active || next.role !== 'owner')
  if (losesOwner && activeOwners <= 1) return 'There must always be one active owner.'
  return null
}

// Roles a person may invite. Same rule as above: only an owner gives out owner or admin; office, RN and contractors invite nobody.
export function invitableRoles(role: string): string[] {
  if (role === 'owner') return ['contractor', 'rn', 'office', 'admin', 'owner']
  if (role === 'admin') return ['contractor', 'rn', 'office']
  return []
}
