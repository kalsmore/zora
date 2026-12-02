'use client'

// Shown when a page fails. No error text or stack trace reaches the browser; the reference lets support find the server log entry.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="status-page">
      <div className="status-card">
        <img className="status-art" src="/ui/care-scene.svg" alt="" width={480} height={320} />
        <div className="status-body">
          <p className="status-kicker"><img src="/brand/zovavera-rounded-512.png" alt="" width={22} height={22} />ZovaVera</p>
          <h1>Something went wrong</h1>
          <p>This page could not be loaded. Nothing you entered was shared. Try again, or go back to the dashboard.</p>
          {error.digest && <p className="muted">Reference: <code>{error.digest}</code></p>}
          <div className="row"><button type="button" onClick={reset}>Try again</button><a href="/">Go to the dashboard</a></div>
        </div>
      </div>
    </main>
  )
}
