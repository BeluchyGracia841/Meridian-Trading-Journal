import { defaultSettings, getProfiles, JournalDB, save, uid, upsertProfile, type Profile } from './db'
import type { Settings } from './types'

/** Accounts live in this browser. The password locks the screen; it does not encrypt the data. */
export class AccountError extends Error { constructor(public code: 'unknown' | 'open' | 'wrong' | 'wrong-code' | 'taken' | 'bad-name' | 'bad-password') { super(code) } }

const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('')
async function derive(secret: string, salt: string) {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(salt), iterations: 600000 }, key, 256)))
}
const seal = async (secret: string) => { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); return `${salt}:${await derive(secret, salt)}` }
const matches = async (secret: string, sealed: string) => { const [salt, key] = sealed.split(':'); return !!key && await derive(secret, salt) === key }
/** The code is long and random, so a quick fingerprint is enough. */
const codeHash = async (code: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.toUpperCase().replace(/[^A-Z0-9]/g, '')))))
/** 20 letters and digits that cannot be mistaken for one another. */
const newCode = () => [...crypto.getRandomValues(new Uint8Array(20))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('').replace(/(.{5})(?=.)/g, '$1-')

const tidy = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ')
const find = (name: string) => getProfiles().find(p => p.kind !== 'demo' && tidy(p.name).toLowerCase() === tidy(name).toLowerCase())
function goodName(raw: string, own?: string) {
  const name = tidy(raw), other = find(name)
  if (name.length < 2 || name.length > 40) throw new AccountError('bad-name')
  if (other && other.id !== own) throw new AccountError('taken')
  return name
}
const goodPassword = (p: string) => { if (p.length < 8) throw new AccountError('bad-password'); return p }

/** Gives a journal a new password and a new recovery code. */
async function lock(p: Profile, password: string) {
  const code = newCode(), profile: Profile = { ...p, pass: await seal(goodPassword(password)), recovery: await codeHash(code) }
  upsertProfile(profile)
  return { profile, code }
}
export async function signUp(username: string, password: string, settings: Partial<Settings> = {}) {
  const name = goodName(username); goodPassword(password)
  const p: Profile = { id: uid(), name, kind: 'local' }, db = new JournalDB(p.id)
  await save(db, 'settings', { ...defaultSettings(settings.lang ?? 'fr'), ...settings }); db.close()
  return lock(p, password)
}
export async function signIn(username: string, password: string) {
  const p = find(username)
  if (!p) throw new AccountError('unknown')
  if (!p.pass) throw new AccountError('open')
  if (!await matches(password, p.pass)) throw new AccountError('wrong')
  return p
}
export async function resetPassword(username: string, code: string, password: string) {
  const p = find(username); goodPassword(password)
  if (!p) throw new AccountError('unknown')
  if (!p.recovery || await codeHash(code) !== p.recovery) throw new AccountError('wrong-code')
  return lock(p, password)
}
/** Changes the password, or adds one to a journal that has none. */
export async function changePassword(p: Profile, current: string, password: string) {
  goodPassword(password)
  if (p.pass && !await matches(current, p.pass)) throw new AccountError('wrong')
  return lock(p, password)
}
export const rename = (p: Profile, name: string) => upsertProfile({ ...p, name: goodName(name, p.id) })

export function accountMessage(e: unknown, t: (en: string, fr: string) => string) {
  const M: Record<AccountError['code'], string> = {
    unknown: t('No account with this name in this browser. Create one, or go back to the device where you created it.', 'Aucun compte à ce nom dans ce navigateur. Crée-en un, ou retourne sur l’appareil où tu l’as créé.'),
    open: t('This journal has no password: open it from the list.', 'Ce journal n’a pas de mot de passe : ouvre-le depuis la liste.'),
    wrong: t('Wrong password.', 'Mot de passe incorrect.'), 'wrong-code': t('Wrong recovery code.', 'Code de secours incorrect.'),
    taken: t('This name is already used in this browser.', 'Ce nom est déjà utilisé dans ce navigateur.'),
    'bad-name': t('Use 2 to 40 characters for the name.', 'Utilise de 2 à 40 caractères pour le nom.'), 'bad-password': t('The password needs at least 8 characters.', 'Le mot de passe doit avoir au moins 8 caractères.'),
  }
  if (e instanceof AccountError) return M[e.code]
  console.error('Account failed', e)
  return t('This did not work. Check that the browser has free space, then try again.', 'Cela n’a pas marché. Vérifie que le navigateur a de la place, puis réessaie.')
}
