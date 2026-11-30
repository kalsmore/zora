'use client'
import { ThinkingOrb, type OrbState } from 'thinking-orbs'

// Animated orb + label shown while the AI works. Light theme: the app is light.
export function Thinking({ label, state = 'working' }: { label: string; state?: OrbState }) {
  return <p className="muted" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}><ThinkingOrb state={state} size={20} theme="light" />{label}</p>
}
