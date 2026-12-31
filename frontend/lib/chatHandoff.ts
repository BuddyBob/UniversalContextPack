export interface SharedChat {
  transcript: string
  messageCount: number
  missingCount: number
}

const BLOCK_ELEMENTS = 'p, li, h1, h2, h3, h4, h5, h6, pre, tr, div, blockquote'
const NON_MESSAGE_PARTS =
  'button, [role="status"], [data-message-actions], [data-message-attribution], [data-assistant-reasoning-summary]'

const HANDOFF_INSTRUCTIONS = `Below is a conversation I had with an AI assistant. I want to continue it with you.

Read all of it first. If messages aren't labelled, work out who said what. Keep my decisions, names, numbers and preferences exactly as written. Then tell me in two or three sentences where we left off, and ask me anything that is unclear before we carry on.`

function readMessageText(message: Element): string {
  const copy = message.cloneNode(true) as Element
  copy.querySelectorAll(NON_MESSAGE_PARTS).forEach((part) => part.remove())
  copy.querySelectorAll('br').forEach((lineBreak) => lineBreak.replaceWith('\n'))
  copy.querySelectorAll('li').forEach((item) => item.prepend('- '))
  copy.querySelectorAll('td, th').forEach((cell) => cell.append(' | '))
  copy.querySelectorAll(BLOCK_ELEMENTS).forEach((block) => block.append('\n'))
  return (copy.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** Returns null when the HTML has no ChatGPT speaker markers, so callers can fall back to plain text. */
export function parseSharedChat(html: string): SharedChat | null {
  const page = new DOMParser().parseFromString(html, 'text/html')
  // ChatGPT pads the transcript with spacer rows. Any other empty row is a message that had not loaded yet.
  const messages = Array.from(page.querySelectorAll('[data-message-role]')).filter(
    (row) => !row.querySelector('[data-transcript-spacer]')
  )
  if (messages.length === 0) return null

  const labelledMessages = messages
    .map((message) => ({
      speaker: message.getAttribute('data-message-role') === 'user' ? 'Me' : 'Assistant',
      text: readMessageText(message),
    }))
    .filter(({ text }) => text !== '')

  return {
    transcript: labelledMessages.map(({ speaker, text }) => `${speaker}:\n${text}`).join('\n\n'),
    messageCount: labelledMessages.length,
    missingCount: messages.length - labelledMessages.length,
  }
}

export function buildHandoff(transcript: string): string {
  return `${HANDOFF_INSTRUCTIONS}\n\n<conversation>\n${transcript.trim()}\n</conversation>`
}
