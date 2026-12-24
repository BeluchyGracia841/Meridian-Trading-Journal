import { useEffect, useState } from 'react'
import { useApp } from '../lib/app'
import { Btn, Modal } from './kit'

const IN = 4, HOLD = 2, OUT = 6, CYCLE = IN + HOLD + OUT, TOTAL = CYCLE * 5
/** One minute of slow breathing, offered when a trader should step away. */
export function Pause({ onClose }: { onClose: () => void }) {
  const { t, settings } = useApp(), [start] = useState(() => Date.now()), [s, setS] = useState(0)
  useEffect(() => { const h = setInterval(() => setS(Math.min(TOTAL, (Date.now() - start) / 1000)), 200); return () => clearInterval(h) }, [start])
  const k = s % CYCLE, done = s >= TOTAL, phase = done ? 'done' : k < IN ? 'in' : k < IN + HOLD ? 'hold' : 'out'
  return <Modal title={t('Take a minute', 'Prends une minute')} onClose={onClose} footer={<Btn kind={done ? 'primary' : 'ghost'} onClick={onClose}>{done ? t('I’m back', 'Je suis de retour') : t('Stop', 'Arrêter')}</Btn>}>
    <div className="breathe"><div className={`orb ${phase}`} aria-hidden><i /><i /><i /></div><strong aria-live="polite">{{ in: t('Breathe in', 'Inspire'), hold: t('Hold', 'Retiens'), out: t('Breathe out slowly', 'Expire lentement'), done: t('Done', 'Terminé') }[phase]}</strong><p className="muted num">{done ? t('Read your plan again before the next trade, or stop here for today.', 'Relis ton plan avant le prochain trade, ou arrête-toi là pour aujourd’hui.') : `${Math.ceil(TOTAL - s)} s`}</p></div>
    {!!settings.vows?.length && <div className="stack tight"><strong>{t('What you decided while calm', 'Ce que tu as décidé au calme')}</strong>{settings.vows.map(v => <p key={v.id}>{t('If', 'Si')} {v.when}{t(', then ', ', alors ')}<strong>{v.then}</strong>.</p>)}</div>}
  </Modal>
}
