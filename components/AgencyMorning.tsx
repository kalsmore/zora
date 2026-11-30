'use client'

import { useEffect, useState } from 'react'
import './agency-morning.css'

const visits = [
  { time: '08:00', client: 'Mara Reed', worker: 'June Ellis', service: 'Morning support', status: 'Completed' },
  { time: '09:00', client: 'Theo Lane', worker: 'Kai Brooks', service: 'Home support', status: 'Unconfirmed' },
  { time: '10:30', client: 'Nora Vale', worker: 'Bea Hart, RN', service: 'Plan review', status: 'Scheduled' },
  { time: '11:15', client: 'Eli Rowan', worker: 'June Ellis', service: 'Home support', status: 'Scheduled' },
]
export default function AgencyMorning() {
  const [confirmed, setConfirmed] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [preview, setPreview] = useState(false)
  const open = Number(!confirmed) + Number(!reviewed)
  const [speaking, setSpeaking] = useState(false)
  const [audioNote, setAudioNote] = useState('')
  const facts = `Good morning, Ayub. ${confirmed ? 'The morning schedule looks good. The nine o’clock arrival is confirmed, and the next visit is at ten thirty.' : 'You have four visits this morning. The first is complete. Mina is checking on the nine o’clock arrival before the next visit at ten thirty.'} The first Zova-Log is in. ${reviewed ? 'Bea has reviewed the handoff.' : 'Bea still needs to review the handoff.'} Of six new emails, I’d open the one from MDH first. They’re asking for the emergency drill attendance sheet by Friday. Mina is collecting the signed copy.`
  useEffect(() => {
    setSpeaking(false)
    setAudioNote('')
    return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel() }
  }, [confirmed, reviewed, preview])
  function listen() {
    if (!('speechSynthesis' in window)) { setAudioNote('Audio is unavailable in this browser. The script is shown below.'); return }
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return }
    const message = new SpeechSynthesisUtterance(facts)
    message.lang = 'en-US'
    message.rate = 0.98
    message.onend = () => setSpeaking(false)
    message.onerror = event => {
      setSpeaking(false)
      if (!['canceled','interrupted'].includes(event.error)) setAudioNote('Playback is unavailable. You can read the briefing below.')
    }
    setAudioNote('')
    setSpeaking(true)
    window.speechSynthesis.speak(message)
  }
  return <section className="agency-morning" aria-label="Fictional agency demonstration">
    <header><span>ZovaVera · Fictional demo</span><button type="button" onClick={() => { setConfirmed(false); setReviewed(false); setPreview(false) }}>Restart demo</button></header>
    <div className="morning-intro"><p>Monday, November 30 · 9:12 a.m. Central</p><h1>Morning operations</h1><p aria-live="polite">{open ? `${open} follow-up${open === 1 ? '' : 's'} before the next visit.` : 'Both morning follow-ups are complete.'}</p></div>
    <div className="morning-grid"><section><h2>Coordinator worklist</h2>
      <article><small>09:12 · Scheduling</small><h3>{confirmed ? 'Arrival confirmed' : 'Confirm the 9 a.m. arrival'}</h3><p>Theo Lane’s visit has no clock-in. Coordinator Mina Park owns the follow-up.</p>
      {confirmed ? <strong>09:14 · Kai confirmed arrival at 9:03. Clock correction pending.</strong> : <details><summary>Review visit</summary><p>Simulated callback from Kai Brooks: “I arrived at 9:03. My phone was offline.”</p><button onClick={() => setConfirmed(true)}>Record arrival confirmation</button></details>}</article>
      <article><small>08:52 · RN oversight</small><h3>{reviewed ? 'Handoff reviewed' : 'Review a morning handoff'}</h3><p>June Ellis requested an RN review of Mara Reed’s updated visit instructions.</p>
      {reviewed ? <strong>09:16 · Bea Hart reviewed the handoff. June has the updated instructions.</strong> : <details><summary>Open handoff</summary><p>Fictional RN response: “The signed plan is current. I confirmed the instructions with June.”</p><button onClick={() => setReviewed(true)}>Record demo RN review</button></details>}</article>
      <h2>Morning visits</h2><ul>{visits.map((v,i)=><li key={v.time}><time>{v.time}</time><div><b>{v.client}</b><small>{v.service} · {v.worker}</small></div><span>{i === 1 && confirmed ? 'In progress' : v.status}</span></li>)}</ul></section>
      <aside><h2>Owner briefing</h2><p>{confirmed ? "The nine o’clock arrival is confirmed." : "Mina is checking the nine o’clock arrival."} MDH has requested the drill attendance sheet by Friday.</p><button onClick={() => setPreview(!preview)} aria-expanded={preview}>{preview ? 'Close voice script' : 'Preview voice script'}</button>
      {preview && <div><button onClick={listen}>{speaking ? 'Stop playback' : 'Listen to demo briefing'}</button><p role="status">{audioNote}</p><blockquote>{facts}</blockquote></div>}
      <h3>Briefing delivery</h3><p>Dashboard · Demo preview<br/>Voice · Simulated<br/>SMS · Off in demo</p>
      <h3>Inbox · 6 new</h3><details><summary style={{color:"inherit"}}>MDH · Emergency drill evidence</summary><p>Fictional email, 8:42 a.m. Please provide the signed attendance sheet by Friday. Five other messages are routine scheduling updates.</p></details><h3>Evidence to follow up</h3><p>One emergency drill attendance sheet is missing. Mina will collect the signed copy before Friday’s binder review.</p></aside></div></section>
}
