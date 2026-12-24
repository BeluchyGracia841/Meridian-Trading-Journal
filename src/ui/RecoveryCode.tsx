import { useState } from 'react'
import { Btn } from './kit'

/** Shown once: the server only keeps its fingerprint. */
export function RecoveryCode({ code, t }: { code: string; t: (en: string, fr: string) => string }) {
  const [done, setDone] = useState(false)
  return <div className="stack"><p>{t('Write this recovery code down and keep it safe. Without an email address, it is the only way back in if you forget your password.', 'Note ce code de secours et garde-le en lieu sûr. Sans e-mail, c’est le seul moyen de revenir si tu oublies ton mot de passe.')}</p><output className="code">{code}</output><Btn style={{ justifySelf: 'start' }} onClick={() => navigator.clipboard.writeText(code).then(() => setDone(true), () => {})}>{done ? t('Copied', 'Copié') : t('Copy the code', 'Copier le code')}</Btn></div>
}
