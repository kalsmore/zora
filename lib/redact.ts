// Error text can carry row values (Postgres puts them in the message) or addresses. Strip them before storing or emailing.
// ponytail: pattern-based, so a name in free text can still slip through; the long-term fix is logging error codes only.
export function redact(msg: string): string {
  return msg
    .replace(/Failing row contains \(.*?\)(?=\s*$|\.)/gs, 'Failing row contains (…)')
    .replace(/=\([^)]*\)/g, '=(…)')
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g, '[email]')
    .replace(/\+?\d{0,2}[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[number]')
    .replace(/(?<![\w-])\d{9,}(?![\w-])/g, '[number]')
    .slice(0, 300)
}

// The only way app code may log an error: label + code + error class. The message text is never printed
// (pattern redaction can't catch a name in free text). Use redact() where text is stored or emailed instead.
// One plain line, no message text: redaction cannot catch a client's name in free text, so the message never reaches the logs.
export function logErr(label: string, e: unknown) {
  const o = (e ?? {}) as { code?: unknown; name?: unknown; status?: unknown }
  const v = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x).replace(/\s+/g, '_').slice(0, 40) : '-')
  console.error(`${label} code=${v(o.code)} class=${v(o.name)} status=${v(o.status)}`)
}