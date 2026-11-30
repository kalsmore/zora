'use client'
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

// Shows only where the browser offers install (Chrome/Android). iPhone: Share, then Add to Home Screen.
export function InstallApp() {
  const [ev, setEv] = useState<any>(null)
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setEv(e) }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])
  if (!ev) return null
  return <button type="button" className="ghost sm install" onClick={async () => { await ev.prompt(); setEv(null) }}><Download size={15} aria-hidden /> Install app</button>
}
