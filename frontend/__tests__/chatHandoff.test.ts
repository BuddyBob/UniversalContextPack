import { buildHandoff, parseSharedChat } from '@/lib/chatHandoff'

const SPACER = '<li data-message-role="user"><div data-transcript-spacer></div></li>'
const QUESTION =
  '<li data-message-role="user"><h4 data-message-attribution>You said:</h4><p>When is my exam?</p><button>Copy</button></li>'
const ANSWER =
  '<li data-message-role="assistant"><h4 data-message-attribution>ChatGPT said:</h4><p>March 14.</p><ul><li>Bring ID</li><li>Arrive early</li></ul></li>'
const UNLOADED = '<li data-message-role="assistant"><h4 data-message-attribution>ChatGPT said:</h4></li>'

test('labels each message with its speaker and drops page controls', () => {
  expect(parseSharedChat(`<ul>${QUESTION}${ANSWER}</ul>`)?.transcript).toBe(
    'Me:\nWhen is my exam?\n\nAssistant:\nMarch 14.\n- Bring ID\n- Arrive early'
  )
})

test('counts messages that had not loaded as missing', () => {
  expect(parseSharedChat(`<ul>${QUESTION}${UNLOADED}</ul>`)).toMatchObject({ messageCount: 1, missingCount: 1 })
})

test('counts an answer showing only its thinking time as missing', () => {
  const thinkingOnly =
    '<li data-message-role="assistant"><div data-assistant-reasoning-summary>Worked for 35s</div></li>'
  expect(parseSharedChat(`<ul>${QUESTION}${thinkingOnly}</ul>`)).toMatchObject({ messageCount: 1, missingCount: 1 })
})

test('does not count spacer rows as missing messages', () => {
  expect(parseSharedChat(`<ul>${SPACER}${QUESTION}</ul>`)).toMatchObject({ messageCount: 1, missingCount: 0 })
})

test('returns null for text without speaker markers', () => {
  expect(parseSharedChat('<p>Just some notes</p>')).toBeNull()
})

test('keeps the whole conversation in the handoff', () => {
  expect(buildHandoff('Me:\nHello')).toContain('<conversation>\nMe:\nHello\n</conversation>')
})
