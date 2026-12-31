import type { Metadata } from 'next'
import ChatHandoff from '@/components/ChatHandoff'

export const metadata: Metadata = {
  title: 'Continue a full chat',
  description: 'Paste a ChatGPT or Claude chat and carry on in a new one, without waiting for an export.',
  alternates: { canonical: '/continue' },
}

export default function ContinuePage() {
  return <ChatHandoff />
}
