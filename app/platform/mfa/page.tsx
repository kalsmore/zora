import { redirect } from 'next/navigation'
import { platformAdmin } from '@/lib/db'

export const metadata = { title: 'Platform two-step sign-in' }

export const dynamic = 'force-dynamic'

// Old address. The second step for everyone now lives at /auth/mfa.
export default async function PlatformMfa() {
  await platformAdmin({ allowAal1: true })
  redirect('/auth/mfa?next=/platform')
}
