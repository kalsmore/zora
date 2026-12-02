'use client'
import { Moon, Sun } from 'lucide-react'

// Light and dark themes. The choice is kept in this browser only (no account data); with no choice, the system setting wins.
// THEME_SCRIPT runs in <head> before the first paint, so a page never flashes the wrong theme.
export const THEME_KEY = 'zv-theme'
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}})()`

export function ThemeToggle({ className = 'icon-btn' }: { className?: string }) {
  const flip = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try { localStorage.setItem(THEME_KEY, next) } catch {}
  }
  return (
    <button type="button" className={`${className} theme-toggle`} onClick={flip} aria-label="Switch between light and dark theme" title="Light or dark theme">
      <Moon className="when-light" size={17} aria-hidden /><Sun className="when-dark" size={17} aria-hidden />
    </button>
  )
}
