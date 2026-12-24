import type { Remote } from './sync'
import { useEffect, useState } from 'react'

export interface User { id: string; name: string }
/** `code` is the reason given by api/account.ts, or "offline". */
export class AccountError extends Error { constructor(public code: string) { super(code) } }
export async function account<X = object>(action: string, body: object = {}): Promise<X> {
  let r: Response
  try { r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) }) } catch { throw new AccountError('offline') }
  const b = await r.json().catch(() => ({}))
  if (!r.ok) throw new AccountError(b.error ?? 'server')
  return b
}
export const accountRemote = (user: string): Remote => ({
  push: async rows => { await account('push', { user, rows }) },
  pull: since => account('pull', { user, since }),
})

let asked: Promise<boolean> | undefined
/** Whether this installation has online accounts. Undefined while asking. */
export function useOnline() {
  const [on, setOn] = useState<boolean>()
  useEffect(() => { let live = true; (asked ??= fetch('/api/account').then(async r => r.ok && !!(await r.json()).on).catch(() => { asked = undefined; return false })).then(v => live && setOn(v)); return () => { live = false } }, [])
  return on
}
export function accountMessage(e: unknown, t: (en: string, fr: string) => string) {
  const M: Record<string, string> = {
    wrong: t('Wrong username or password.', 'Nom d’utilisateur ou mot de passe incorrect.'), 'wrong-code': t('Wrong username or recovery code.', 'Nom d’utilisateur ou code de secours incorrect.'),
    taken: t('This username is taken. Choose another, or sign in.', 'Ce nom d’utilisateur est déjà pris. Choisis-en un autre, ou connecte-toi.'),
    'bad-name': t('Use 3 to 30 letters or digits for the username.', 'Utilise de 3 à 30 lettres ou chiffres pour le nom d’utilisateur.'), 'bad-password': t('The password needs at least 8 characters.', 'Le mot de passe doit avoir au moins 8 caractères.'),
    'too-many': t('Too many attempts. Wait a while, then try again.', 'Trop d’essais. Attends un moment, puis réessaie.'), offline: t('No connection. Check your internet, then try again.', 'Pas de connexion. Vérifie ton internet, puis réessaie.'),
    'signed-out': t('Your session has ended. Sign in again.', 'Ta session est terminée. Reconnecte-toi.'), full: t('Your online space is full. Delete some screenshots.', 'Ton espace en ligne est plein. Supprime des captures.'),
  }
  return M[(e as AccountError)?.code] ?? t('The server did not answer. Try again in a moment.', 'Le serveur n’a pas répondu. Réessaie dans un instant.')
}
