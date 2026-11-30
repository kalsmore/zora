import { redirect } from 'next/navigation'

export const metadata = { title: 'Sign in' }

// One sign-in page for everyone (agency owners, staff and ICC). Old links and bookmarks land here and move on.
export default async function Login({ searchParams }: { searchParams: Promise<{ timeout?: string }> }) {
  const q = await searchParams
  redirect(`/start?mode=signin${q.timeout ? '&timeout=1' : ''}`)
}
