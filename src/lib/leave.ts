import { account, accountMessage } from './account'
import { useApp } from './app'
import { deleteProfile } from './db'
import { pendingCount } from './sync'

/** Signs out of an online account, or goes back to the list of journals on this device. */
export function useLeave() {
  const { t, profile, db, syncNow, ask, toast, signOut } = useApp()
  return async () => {
    if (profile.kind === 'cloud') {
      await syncNow()
      const left = await pendingCount(db)
      if (left && !await ask(t('Sign out without syncing?', 'Te déconnecter sans synchroniser ?'), t(`${left} change${left > 1 ? 's are' : ' is'} not online yet. The journal stays on this device until you sign in again.`, `${left} modification${left > 1 ? 's ne sont' : ' n’est'} pas encore en ligne. Le journal reste sur cet appareil jusqu’à ta prochaine connexion.`), t('Sign out', 'Me déconnecter'))) return
      try { await account('logout') } catch (e) { return toast(accountMessage(e, t)) }
      // Everything is online: leave no copy behind on a shared computer.
      if (!left) { db.close(); await deleteProfile(profile.id) }
    }
    signOut()
  }
}
