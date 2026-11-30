// Shown at once while the next page loads (every page reads live data), so a click always gets an answer.
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="sr">Loading…</span>
      <i className="sk sk-title" aria-hidden />
      <i className="sk sk-line" aria-hidden />
      <div className="sk-grid" aria-hidden><i className="sk sk-card" /><i className="sk sk-card" /><i className="sk sk-card" /></div>
    </div>
  )
}
