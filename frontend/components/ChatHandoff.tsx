'use client'

import { useState, type ClipboardEvent } from 'react'
import { buildHandoff, parseSharedChat, type SharedChat } from '@/lib/chatHandoff'

const DESTINATIONS = [
  { name: 'Claude', url: 'https://claude.ai/new' },
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
]

const STEPS = [
  'In ChatGPT or Claude, tap Share on your chat and open the link.',
  'Scroll slowly to the bottom so every message loads.',
  'Select everything on the page and copy it.',
]

function pluralizeMessages(count: number): string {
  return count === 1 ? '1 message' : `${count} messages`
}

export default function ChatHandoff() {
  const [transcript, setTranscript] = useState('')
  const [sharedChat, setSharedChat] = useState<SharedChat | null>(null)
  const [copyStatus, setCopyStatus] = useState('')

  const hasTranscript = transcript.trim() !== ''

  const updateTranscript = (nextTranscript: string) => {
    setTranscript(nextTranscript)
    setCopyStatus('')
    if (nextTranscript.trim() === '') setSharedChat(null)
  }

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedChat = parseSharedChat(event.clipboardData.getData('text/html'))
    if (!pastedChat) return
    event.preventDefault()
    setSharedChat(pastedChat)
    updateTranscript(pastedChat.transcript)
  }

  const copyHandoff = async (destination: string) => {
    try {
      await navigator.clipboard.writeText(buildHandoff(transcript))
      setCopyStatus(`Copied. Now paste it into ${destination}.`)
    } catch {
      setCopyStatus('Your browser blocked the copy. Come back to this tab and try again.')
    }
  }

  return (
    <div className="min-h-screen bg-[#080a09] px-4 pb-20 pt-28 text-white sm:px-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        <header className="flex flex-col gap-3">
          <h1 className="text-4xl font-bold leading-tight sm:text-5xl">Chat full? Carry on in a new one.</h1>
          <p className="text-lg text-[#b9c4bd]">
            Paste your old chat here and take all of it to Claude or ChatGPT. It stays in your browser and is never sent to us.
          </p>
        </header>

        <ol className="list-decimal space-y-2 pl-5 text-[#dce5df]">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>

        <div className="flex flex-col gap-3">
          <label htmlFor="chat" className="font-semibold">
            Paste your chat
          </label>
          <textarea
            id="chat"
            value={transcript}
            onChange={(event) => updateTranscript(event.target.value)}
            onPaste={handlePaste}
            rows={12}
            className="w-full resize-y rounded-2xl border border-[#2a3a2e] bg-[#111914] p-4 text-base leading-relaxed text-white outline-none focus:border-[#6fcf97]"
          />
          <div role="status" className="text-[#8fe0b0]">
            {sharedChat && <p>Kept who said what in {pluralizeMessages(sharedChat.messageCount)}.</p>}
          </div>
          {sharedChat && sharedChat.missingCount > 0 && (
            <p role="alert" className="rounded-2xl bg-[#3a2a10] p-4 text-[#ffdf9e]">
              {pluralizeMessages(sharedChat.missingCount)} hadn&apos;t loaded, so the text is missing. Go back to the shared chat,
              scroll slowly from top to bottom, then copy and paste again.
            </p>
          )}
        </div>

        {hasTranscript && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              {DESTINATIONS.map(({ name, url }) => (
                <a
                  key={name}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => copyHandoff(name)}
                  className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-white px-6 py-3 font-semibold text-[#080a09] transition-colors hover:bg-[#dce5df]"
                >
                  Copy and open {name}
                </a>
              ))}
            </div>
            <p role="status" className="text-[#b9c4bd]">
              {copyStatus}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
