import Link from 'next/link'
import { Leaf } from 'lucide-react'

const TABS = [['/workspace', 'Home'], ['/workspace/folders', 'Folders'], ['/workspace/approvals', 'AI approvals']] as const

export function WsShell({ org, path, pending = 0, children }: { org: string; path: string; pending?: number; children: React.ReactNode }) {
  return (
    <div className="ws">
      <header className="ws-top">
        <span className="fld-brand"><span className="brand-mark"><Leaf size={15} aria-hidden /></span>{org}</span>
        <nav aria-label="Workspace">{TABS.map(([h, l]) => <Link key={h} href={h} aria-current={path === h ? 'page' : undefined}>{l}{h.endsWith('approvals') && pending > 0 && <b>{pending}</b>}</Link>)}</nav>
        <form action="/auth/logout" method="post"><button className="muted link">Sign out</button></form>
      </header>
      <main className="ws-main">{children}</main>
    </div>
  )
}
