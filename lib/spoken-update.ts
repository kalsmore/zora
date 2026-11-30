type Metrics = { upcoming: number | null; missingNotes: number | null; awaitingReview: number | null }
type MailSignal = { from: string; important: boolean; state: boolean }

export function spokenUpdate(metrics: Metrics, mail?: MailSignal[]) {
  const { upcoming, missingNotes, awaitingReview } = metrics
  const schedule = upcoming === null ? 'I couldn’t verify the schedule.' : upcoming === 0 ? 'There are no visits on the schedule for the next 24 hours.' : `You have ${upcoming} ${upcoming === 1 ? 'visit' : 'visits'} scheduled in the next 24 hours.`
  const notes = missingNotes === null ? 'I couldn’t check for missing Zova-Logs.' : missingNotes === 0 ? 'No missing Zova-Logs were flagged for visits that ended this past week.' : `${missingNotes} ${missingNotes === 1 ? 'visit from the past week still needs a Zova-Log' : 'visits from the past week still need Zova-Logs'}.`
  const review = awaitingReview === null ? 'The RN review count is unavailable.' : awaitingReview === 0 ? 'The RN sign-off queue is clear.' : `${awaitingReview} ${awaitingReview === 1 ? 'note is' : 'notes are'} waiting for RN sign-off.`
  let inbox = 'I couldn’t check Outlook for this briefing.'
  if (mail) {
    inbox = mail.length ? `I reviewed ${mail.length} recent ${mail.length === 1 ? 'email' : 'emails'}.` : 'No new email came in over the past 24 hours.'
    const mdh = mail.filter(m => /^(?:health\.[^@]+@state\.mn\.us|[^@]+@health\.state\.mn\.us)$/i.test(m.from))
    if (mdh.some(m => m.important)) inbox += ' Start with the message marked important from a Minnesota Department of Health address.'
    else if (mdh.length) inbox += ' There’s mail from a Minnesota Department of Health address to review.'
    else if (mail.some(m => m.state)) inbox += ' One or more messages were flagged for state-related review.'
    else if (mail.some(m => m.important)) inbox += ' Your inbox has mail marked important.'
  }
  return [schedule, notes, review, inbox].join(' ')
}
