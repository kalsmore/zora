// Next.js calls this for every unhandled server error.
export async function onRequestError(err: unknown, request: { path: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { recordError } = await import('./lib/errlog')
  await recordError(err, request.path)
}
