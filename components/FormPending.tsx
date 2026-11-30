'use client'
import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

// Every server-action form: while the action runs, its submit button shows a spinner and a second click is ignored.
// React renders function actions as action="javascript:…", so forms with their own client onSubmit (chat, MFA, uploads) are left alone.
// Opt out with data-confirm on a form whose onSubmit may cancel (a confirm dialog), and SubmitButton handles its own state.
// Cleared when React resets the form (success), the page or its ?query changes (redirect / flash message), or after 45 s.
const LIMIT = 45_000
export function isActionForm(form: HTMLFormElement, submitter: HTMLElement | null): boolean {
  if (form.hasAttribute('data-confirm') || submitter?.hasAttribute('aria-busy')) return false
  const target = submitter?.getAttribute('formaction') ?? form.getAttribute('action') ?? ''
  return target.startsWith('javascript:')
}

function clear(el: Element) { el.removeAttribute('data-pending'); el.querySelectorAll('[data-pending]').forEach((b) => { b.removeAttribute('data-pending'); b.removeAttribute('aria-disabled') }) }

export function FormPending() {
  const path = usePathname(), query = useSearchParams()?.toString()
  useEffect(() => {
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target
      if (!(form instanceof HTMLFormElement)) return
      const btn = (e.submitter as HTMLElement | null) ?? form.querySelector<HTMLElement>('button:not([type=button]):not([type=reset])')
      if (!isActionForm(form, btn)) return
      if (form.hasAttribute('data-pending')) { e.preventDefault(); e.stopImmediatePropagation(); return } // already sent: ignore the double click
      // Marked after React has read the form, so the button's name/value still go with it.
      setTimeout(() => {
        form.setAttribute('data-pending', '')
        btn?.setAttribute('data-pending', ''); btn?.setAttribute('aria-disabled', 'true')
        setTimeout(() => clear(form), LIMIT)
      }, 0)
    }
    const onReset = (e: Event) => { if (e.target instanceof HTMLFormElement) clear(e.target) }
    document.addEventListener('submit', onSubmit, true)
    document.addEventListener('reset', onReset, true)
    return () => { document.removeEventListener('submit', onSubmit, true); document.removeEventListener('reset', onReset, true) }
  }, [])
  useEffect(() => { document.querySelectorAll('form[data-pending]').forEach(clear) }, [path, query])
  return null
}
