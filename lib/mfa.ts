'use server'
import { db } from './db'
import { allow } from './throttle'
import { logAuth } from './authlog'

// Two-step sign-in (authenticator app), done on the server so session cookies never have to be readable by page scripts.
export type MfaState = { factorId?: string; qr?: string; secret?: string; error?: string }

export async function mfaStart(): Promise<MfaState> {
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return { error: 'Your session ended. Sign in again.' }
  const { data: list } = await sb.auth.mfa.listFactors()
  if (list?.totp?.length) return { factorId: list.totp[0].id } // already set up: just ask for the code
  for (const f of list?.all ?? []) if (f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id }) // a half-finished earlier try
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ZovaVera' })
  if (error || !data) return { error: 'Could not start the set-up. Reload the page to try again.' }
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
}

// Returns an error to show, or null when the session is now at the second level.
export async function mfaVerify(factorId: string, code: string): Promise<string | null> {
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return 'Your session ended. Sign in again.'
  if (!(await allow('mfa', user.id, 10))) return 'Too many tries. Wait ten minutes and try again.'
  const c = code.replace(/\D/g, '')
  if (c.length !== 6) return 'Enter the 6-digit code from your authenticator app.'
  const { data: list } = await sb.auth.mfa.listFactors()
  if (!list?.all?.some((f) => f.id === factorId)) return 'Reload the page and set up the authenticator again.'
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c })
  if (error) return 'That code did not work. Check the time on your phone and use the newest code.'
  await logAuth('mfa_verified', { uid: user.id })
  return null
}
