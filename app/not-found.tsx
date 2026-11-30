import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="stack" style={{ maxWidth: 560, margin: '48px auto', padding: 16 }}>
      <h1>Page not found</h1>
      <p>This page does not exist, or you do not have access to it.</p>
      <p><Link href="/">Go to the dashboard</Link></p>
    </main>
  )
}
