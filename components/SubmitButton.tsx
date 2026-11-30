'use client'
import { useFormStatus } from 'react-dom'
// Shows the work is happening: disables itself and swaps the label while the server action runs.
export function SubmitButton({ children, busy = 'Working… this can take about 20 seconds', className, disabled, title }: { children: React.ReactNode; busy?: string; className?: string; disabled?: boolean; title?: string }) {
  const { pending } = useFormStatus()
  return <button className={className} disabled={disabled || pending} aria-busy={pending} title={title}>{pending ? busy : children}</button>
}
