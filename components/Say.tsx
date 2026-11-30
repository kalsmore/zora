import Link from 'next/link'

// Renders the assistant's text: "- " lines become a list, [Page](/path) becomes a link, **bold** is bold. Only same-site links are allowed.
const rel = (t: string) => t.replace(/\]\(https?:\/\/[^/)\s]+(\/[^)\s]*)?\)/g, (_m, p) => `](${p ?? '/'})`) // absolute links to our own pages become relative
const inline = (t: string) => rel(t).split(/(\[[^\]]+\]\(\/[^)\s]*\)|\*\*[^*]+\*\*)/g).map((p, i) => {
  const l = p.match(/^\[([^\]]+)\]\((\/[^)\s]*)\)$/)
  if (l) return <Link key={i} href={l[2]}>{l[1]}</Link>
  const b = p.match(/^\*\*([^*]+)\*\*$/)
  return b ? <strong key={i}>{b[1]}</strong> : p
})
export function Say({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const out: React.ReactNode[] = []; let items: string[] = []
  const flush = () => { if (items.length) out.push(<ul key={out.length} className="say-list">{items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); items = [] }
  for (const l of lines) { if (/^[-•]\s+/.test(l)) items.push(l.replace(/^[-•]\s+/, '')); else { flush(); out.push(<p key={out.length}>{inline(l)}</p>) } }
  flush()
  return <div className="say">{out}</div>
}
