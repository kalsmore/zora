import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spokenUpdate } from './spoken-update.ts'
const clear = { upcoming: 1, missingNotes: 0, awaitingReview: 0 }
test('distinguishes empty sources from unavailable sources', () => {
  assert.match(spokenUpdate(clear, []), /No new email/)
  const unavailable = spokenUpdate({ upcoming: null, missingNotes: null, awaitingReview: null })
  assert.match(unavailable, /couldn’t verify the schedule/)
  assert.match(unavailable, /couldn’t check Outlook/)
  assert.doesNotMatch(unavailable, /queue is clear/)
})
test('separates a health department address from a general state flag', () => {
  const message = { from: 'health.example@state.mn.us', important: true, state: true }
  assert.match(spokenUpdate(clear, [message]), /marked important from a Minnesota Department/)
  assert.doesNotMatch(spokenUpdate(clear, [{...message, from:'office@example.org'}]), /Department of Health/)
  assert.doesNotMatch(spokenUpdate(clear, [{...message, important:false}]), /marked important/)
})
test('reports schedule and actual note counts independently', () => {
  const result = spokenUpdate({ upcoming: 4, missingNotes: 2, awaitingReview: 1 }, [])
  assert.match(result, /4 visits scheduled/)
  assert.match(result, /2 visits from the past week still need Zova-Logs/)
  assert.match(result, /1 note is waiting/)
})
