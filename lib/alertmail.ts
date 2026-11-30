import { PAGES } from './kb'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
// Why a binder document was flagged, in plain words. Each document can match several.
const THEMES: [string, string, RegExp][] = [
  ['Adoption pages and signatures missing', 'signatures missing', /unsigned|signature|adoption|not yet adopted|initials/i],
  ['License evidence out of date', 'license evidence out of date', /licen[cs]e[^.]*(expir|outdated|stale)|expired/i],
  ['Training and orientation records missing', 'training records missing', /training|orientation|competency/i],
  ['Dates or wording that conflict', 'conflicting dates or wording', /inconsisten|conflict|differs|mismatch|self-reference/i],
  ['Required evidence not attached', 'evidence not attached', /missing|not verified|not attached|blank|pending/i],
]
const pageName = (link: string) => PAGES.filter((p) => p.path !== '/' && (link === p.path || link.startsWith(p.path + '/')))[0]?.name ?? 'the app'
const binderOf = (t: string) => { // "Binder 5: ICC_Binder_05_Client_Rights_and_Protections_Revised_part1of2" -> [5, "Client Rights and Protections"]
  const m = t.match(/^Binder (\d+)[^:]*:\s*(.*)$/)
  if (!m) return [0, t] as const
  return [Number(m[1]), m[2].replace(/^ICC_Binder_\d+_/i, '').replace(/_?part\d+of\d+/i, '').replace(/_?Revised/i, '').replace(/_/g, ' ').trim()] as const
}

export type AlertIn = { intro: string; did: number; wait: any[]; bad: any[]; docs: any[]; site: string; agency: string }
export function buildAlert({ intro, did, wait, bad, docs, site, agency }: AlertIn) {
  const byBinder = new Map<number, { name: string; text: string }>()
  for (const d of docs) { const [n, name] = binderOf(String(d.title)); const cur = byBinder.get(n); byBinder.set(n, { name, text: (cur?.text ?? '') + '\n' + String(d.detail ?? '') }) }
  const binders = [...byBinder].sort((a, b) => a[0] - b[0]).map(([n, b]) => ({ n, name: b.name, tags: THEMES.filter(([, , re]) => re.test(b.text)).slice(0, 3).map((t) => t[1]) }))
  const themeCount = THEMES.map(([label, , re]) => [label, binders.filter((b) => re.test(byBinder.get(b.n)!.text)).length] as const).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const decisions = wait.map((r) => ({ title: String(r.title), page: pageName(String(r.payload?.link ?? '')), url: site + String(r.payload?.link ?? '/agent') }))
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric' })
  const lead = intro || `I handled ${did} action${did === 1 ? '' : 's'} on my own in the last 24 hours. ${wait.length} decision${wait.length === 1 ? '' : 's'} need you, and ${binders.length} binder${binders.length === 1 ? '' : 's'} have documents I cannot fix myself.`
  const subject = `${agency} brief: ${wait.length} decision${wait.length === 1 ? '' : 's'} for you, ${binders.length} binder${binders.length === 1 ? '' : 's'} to fix`

  const text = [
    `${agency}: operations brief, ${today}`, '', lead, '',
    `AT A GLANCE\n- Handled by the AI in the last 24 hours: ${did}\n- Waiting for your decision: ${wait.length}\n- Binders with flagged documents: ${binders.length}${bad.length ? `\n- Could not be completed: ${bad.length}` : ''}`, '',
    decisions.length ? `NEEDS YOUR DECISION\n${decisions.map((d) => `- ${d.title}\n  Open ${d.page}: ${d.url}`).join('\n')}\n` : '',
    bad.length ? `COULD NOT BE COMPLETED\n${bad.map((r) => `- ${r.title}: ${String(r.result ?? '').slice(0, 100)}`).join('\n')}\n` : '',
    binders.length ? `DOCUMENTS TO FIX\n${themeCount.map(([l, c]) => `- ${l}: ${c} binder${c === 1 ? '' : 's'}`).join('\n')}\n\n${binders.map((b) => `- Binder ${b.n}, ${b.name}: ${b.tags.join(', ')}`).join('\n')}\nFull findings for each document: ${site}/binders\n` : '',
    `Open the AI agent: ${site}/agent`,
  ].filter((x) => x !== '').join('\n')

  const sec = (h: string, body: string) => `<tr><td style="padding:20px 24px 4px"><div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:#5b6180;text-transform:uppercase;margin-bottom:10px">${h}</div>${body}</td></tr>`
  const stat = (n: number, l: string, hot = false) => `<td align="center" style="padding:14px 8px;background:#f6f8fb;border-radius:10px;width:33%"><div style="font-size:26px;font-weight:700;color:${hot && n ? '#b45309' : '#141a3b'}">${n}</div><div style="font-size:12px;color:#5b6180">${l}</div></td>`
  const btn = (href: string, label: string, solid = false) => `<a href="${esc(href)}" style="display:inline-block;padding:7px 14px;border-radius:8px;font-size:13px;font-weight:600;text-decoration:none;${solid ? 'background:#141a3b;color:#fff' : 'border:1px solid #c9cfe0;color:#141a3b'}">${esc(label)}</a>`
  const html = `<div style="background:#eef1f6;padding:24px 12px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1c2140">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #dfe4ee">
<tr><td style="background:#141a3b;padding:20px 24px"><div style="color:#fff;font-size:18px;font-weight:700">${esc(agency)}</div><div style="color:#aab1d4;font-size:13px;margin-top:2px">Operations brief · ${esc(today)}</div></td></tr>
<tr><td style="padding:22px 24px 6px;font-size:15px;line-height:1.55">${esc(lead)}</td></tr>
<tr><td style="padding:10px 24px"><table role="presentation" width="100%" cellspacing="8" cellpadding="0" style="margin:0 -8px"><tr>${stat(did, 'handled by the AI today')}${stat(wait.length, 'need your decision', true)}${stat(binders.length, 'binders to fix', true)}</tr></table></td></tr>
${decisions.length ? sec('Needs your decision', decisions.map((d) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e8ebf3"><tr><td style="padding:10px 0;font-size:14px;line-height:1.4">${esc(d.title)}</td><td align="right" style="padding:10px 0 10px 12px;white-space:nowrap">${btn(d.url, 'Open ' + d.page)}</td></tr></table>`).join('')) : ''}
${bad.length ? sec('Could not be completed', bad.map((r) => `<div style="padding:8px 0;border-top:1px solid #e8ebf3;font-size:14px">${esc(String(r.title))}<div style="color:#8a5a00;font-size:13px">${esc(String(r.result ?? '').slice(0, 100))}</div></div>`).join('')) : ''}
${binders.length ? sec('Documents to fix', `<div style="font-size:14px;line-height:1.5;margin-bottom:10px">I read each binder document. I cannot sign, date or approve them, so these need a person:</div>${themeCount.map(([l, c]) => `<div style="padding:6px 0;border-top:1px solid #e8ebf3;font-size:14px;display:block"><b>${c}</b> of ${binders.length} binders: ${esc(l)}</div>`).join('')}<div style="margin-top:14px;font-size:13px;color:#5b6180">By binder</div>${binders.map((b) => `<div style="padding:7px 0;border-top:1px solid #e8ebf3;font-size:13px;line-height:1.4"><b>Binder ${b.n}</b> ${esc(b.name)}<div style="color:#5b6180">${esc(b.tags.join(' · '))}</div></div>`).join('')}`) : ''}
<tr><td style="padding:20px 24px 24px">${btn(site + '/agent', 'Open the AI agent', true)} &nbsp; ${binders.length ? btn(site + '/binders', 'Review binders') : ''}</td></tr>
<tr><td style="padding:14px 24px;background:#f6f8fb;font-size:12px;color:#6b7194">Sent by your ZovaVera AI assistant. It reminds, reassigns and flags on its own, and never signs, dates or approves compliance documents.</td></tr>
</table></div>`
  return { subject, text, html }
}
