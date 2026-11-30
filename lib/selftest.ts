import { admin, icc, ICC_ORG } from './db'
import { ownerEmail } from './brand'
import { intakePdfs, agentDigest } from './agent'
import { pdfReviewReady } from './pdfreview'
import { docStatus } from './readiness'

export type Step = { name: string; state: 'pass' | 'warn' | 'fail'; note: string }

// Smallest valid one-page PDF with Helvetica text. Fictional on purpose: old dates, blank signatures, weak rules.
export function samplePdf(lines: string[]): Buffer {
  const esc = (t: string) => t.replace(/[\\()]/g, '\\$&')
  const stream = `BT /F1 12 Tf 50 740 Td 16 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  let out = '%PDF-1.4\n'; const off: number[] = []
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const x = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`
  return Buffer.from(out, 'latin1')
}

const TEST_NUMBER = 99, FILE = 'AI-SELF-TEST-Infection-Control-Policy.pdf'

// Runs the whole AI loop on one fictional binder, reports each step, then removes every row and file it made.
export async function runSelfTest(): Promise<Step[]> {
  const a = icc(), steps: Step[] = []
  const add = (name: string, state: Step['state'], note: string) => steps.push({ name, state, note })
  let binderId: number | null = null, path: string | null = null, reqId: string | null = null
  try {
    add('AI model is connected', pdfReviewReady() ? 'pass' : 'fail', pdfReviewReady() ? 'AI model is connected' : 'AI document review is off: needs AI_SEND_DOCS=1 plus an OpenRouter or Claude key')
    if (!pdfReviewReady()) return steps

    const { data: old } = await a.from('binders').select('id,title').eq('number', TEST_NUMBER).maybeSingle()
    if (old && !old.title.startsWith('AI self-test')) { add('Create a test binder', 'fail', 'Binder 99 is a real binder, so the test stopped without touching it'); return steps }
    if (old) await a.from('binders').delete().eq('id', old.id) // only our own leftovers
    const { data: b, error } = await a.from('binders').insert({ number: TEST_NUMBER, title: 'AI self-test (fictional, auto-removed)' }).select('id').single()
    if (error || !b) { add('Create a test binder', 'fail', 'Could not create it'); return steps }
    binderId = b.id; add('Create a test binder', 'pass', 'Binder 99, removed when the test ends')

    const pdf = samplePdf(['SAMPLE - fictional AI self-test document', 'Infection Control Policy', 'Effective date: March 3, 2019', 'Last reviewed: March 3, 2019',
      'Approved by: ____________   Date: ______', 'Registered nurse review: ____________   Date: ______', 'TB screening: at hire only.', 'Gloves: available on request.', 'Annual training: optional.', 'Report exposures within 7 days.'])
    const file = new File([new Uint8Array(pdf)], FILE, { type: 'application/pdf' })
    const t0 = Date.now()
    const r1 = await intakePdfs(binderId!, [file])
    add('Upload a PDF into the binder', r1.saved === 1 ? 'pass' : 'fail', r1.saved === 1 ? 'Filed as Needs attention' : 'The file was not saved')
    const { data: req } = await a.from('requirements').select('id,label,evidence_path').eq('binder_id', binderId!).maybeSingle()
    reqId = req?.id ?? null; path = req?.evidence_path ?? null

    const { data: prop } = reqId ? await a.from('agent_proposals').select('id,title,detail,status,result').eq('kind', 'binder_review').eq('payload->>requirement_id', reqId).maybeSingle() : { data: null }
    add('The AI read the PDF and caught the problems', prop && /needs attention/i.test(prop.title) ? 'pass' : prop?.status === 'failed' ? 'fail' : prop ? 'warn' : 'fail',
      prop?.status === 'failed' ? `The model call failed: ${prop.result}` : prop ? `${/needs attention/i.test(prop.title) ? 'Found issues' : 'Called it complete (expected issues)'} in ${Math.round((Date.now() - t0) / 1000)} s. ${String(prop.detail).slice(0, 220)}` : 'No review came back (key, size or timeout)')

    if (prop) {
      const auto = prop.status === 'approved' && String(prop.result ?? '').startsWith('Auto:')
      add('AI fixed it on its own', auto ? 'pass' : 'warn', auto ? `${String(prop.result).replace('Auto: ', '')}` : prop.status === 'pending' ? 'Waiting for approval, because "Flag binder problems" is set to Ask me first' : `Status: ${prop.status}`)
    }
    const r2 = await intakePdfs(binderId!, [new File([new Uint8Array(pdf)], FILE, { type: 'application/pdf' })])
    add('Same file is not added twice', r2.saved === 0 && r2.dupes === 1 ? 'pass' : 'fail', r2.saved === 0 ? 'Skipped as a duplicate' : 'A second copy was filed')
    add('Ready needs a file', docStatus({ label: 'green', due_on: null, evidence_path: null }).label === 'Needs file' ? 'pass' : 'fail', 'An item without a document cannot show Ready')
    const digest = await agentDigest(a)
    add('Daily report builds', digest.includes('Done on its own') ? 'pass' : 'fail', 'Lists what the AI did and what waits for you')
    const miss = [!process.env.RESEND_API_KEY && 'RESEND_API_KEY', !(await ownerEmail(a, ICC_ORG)) && 'owner_email'].filter(Boolean)
    add('Report email is ready to send', miss.length ? 'warn' : 'pass', miss.length ? `Add ${miss.join(' and ')} in Vercel` : 'Resend key and owner address are set')
  } catch (e) {
    add('Unexpected error', 'fail', (e as Error).message.slice(0, 160))
  } finally {
    if (reqId) await a.from('agent_proposals').delete().eq('kind', 'binder_review').eq('payload->>requirement_id', reqId)
    if (path) await a.storage.from('evidence').remove([path])
    if (binderId) { await a.from('requirements').delete().eq('binder_id', binderId); await a.from('binders').delete().eq('id', binderId) }
  }
  return steps
}
