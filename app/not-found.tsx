import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="status-page">
      <div className="status-card">
        <img className="status-art" src="/ui/care-scene.svg" alt="" width={480} height={320} />
        <div className="status-body">
          <p className="status-kicker"><img src="/brand/zovavera-rounded-512.png" alt="" width={22} height={22} />ZovaVera · 404</p>
          <h1>Page not found</h1>
          <p>This page does not exist, or you do not have access to it.</p>
          <div className="row"><Link href="/"><button>Go to the dashboard</button></Link></div>
        </div>
      </div>
    </main>
  )
}
