'use client'

import { useActionState } from 'react'
import { Phone } from 'lucide-react'

export default function RequestBriefing({ request }: { request: () => Promise<string> }) {
  const [message, action, pending] = useActionState(async () => request(), '')
  return <div><form action={action}><button className="ghost" disabled={pending}>
    <Phone size={16} aria-hidden />{pending ? 'Requesting…' : 'Request today’s briefing'}
  </button></form><span role="status">{message}</span></div>
}
