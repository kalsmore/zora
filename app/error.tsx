'use client'

// Shown when a page fails. No error text or stack trace reaches the browser; the reference lets support find the server log entry.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="stack" style={{ maxWidth: 560, margin: '48px auto', padding: 16 }}>
      <h1>Something went wrong</h1>
      <p>This page could not be loaded. Nothing you entered was shared. Try again, or go back to the dashboard.</p>
      {error.digest && <p className="muted">Reference: <code>{error.digest}</code></p>}
      <div className="row"><button type="button" onClick={reset}>Try again</button><a href="/">Go to the dashboard</a></div>
    </main>
  )
}
