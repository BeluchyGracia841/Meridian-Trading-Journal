import { useEffect, useRef, useState } from 'react'
import type { Stage } from './stage'

function useCalm() { const q = '(prefers-reduced-motion: reduce)', [v, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return v }
/** The 3D scene behind a page. `look` changes with the colours. Without WebGL the page keeps its plain background. */
export function Backdrop({ route, look, motion, centred }: { route: string; look: string; motion: 'full' | 'calm' | 'off'; centred?: boolean }) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | undefined>(undefined), calm = useCalm(), still = motion === 'calm' || calm, [up, setUp] = useState(0)
  useEffect(() => {
    if (motion === 'off') return
    let dead = false; const c = document.createElement('canvas')
    void import('./stage').then(({ Stage }) => {
      if (dead) return
      box.current!.append(c)
      try { stage.current = new Stage(c, still, centred); setUp(n => n + 1) } catch { c.remove() }
    }).catch(() => { /* chunk unavailable: decoration only */ })
    return () => { dead = true; stage.current?.dispose(); stage.current = undefined; c.remove() }
  }, [motion, still, centred])
  useEffect(() => { stage.current?.show(route) }, [route, look, up])
  return <div ref={box} className={centred ? 'backdrop centred' : 'backdrop'} aria-hidden />
}
