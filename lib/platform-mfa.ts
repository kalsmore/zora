// Agency staff. Anyone with an authenticator must use it; roles in MFA_REQUIRED_ROLES (default: every manager) must set one up.
export const mfaRoles = (): string[] => (process.env.MFA_REQUIRED_ROLES ?? 'owner,admin,office,rn').split(',').map((r) => r.trim()).filter(Boolean)
export function staffMfa(role: string, current: string | null, next: string | null, required: string[]): 'ok' | 'mfa' {
  if (current === 'aal2') return 'ok'
  return next === 'aal2' || required.includes(role) ? 'mfa' : 'ok'
}

// ok = in. mfa = send to /auth/mfa (enroll a phone, or enter the code). deny = not a platform admin.
export function mfaGate(isAdmin: boolean, current: string | null, _next: string | null): 'ok' | 'mfa' | 'deny' {
  if (!isAdmin) return 'deny'
  return current === 'aal2' ? 'ok' : 'mfa'
}
