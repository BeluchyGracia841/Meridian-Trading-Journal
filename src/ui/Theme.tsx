import { Moon, Sun } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Btn } from './kit'

export const isDark = () => document.documentElement.dataset.theme === 'dark'
/** Changes the theme with a circle that opens from the button, where the browser supports it. */
export function switchTheme(apply: () => void, at?: { x: number; y: number }) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  const x = at?.x || innerWidth - 60, y = at?.y || 30, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), tr = document.startViewTransition(apply)
  tr.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { /* skipped by the browser: the theme is applied anyway */ })
}
export function ThemeBtn({ dark, label, onToggle }: { dark: boolean; label: string; onToggle: () => void }) {
  return <Btn kind="quiet" icon={dark ? Sun : Moon} className="theme-btn" aria-label={label} title={label} onClick={(e: MouseEvent) => switchTheme(onToggle, { x: e.clientX, y: e.clientY })} />
}
