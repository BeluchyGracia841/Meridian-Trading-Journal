/** When this journal was last used on this device, to lock it after a while. */
const key = (id: string) => `meridian.seen.${id}`
export const touch = (id: string) => { try { localStorage.setItem(key(id), String(Date.now())) } catch { /* storage full */ } }
export const idle = (id: string, now = Date.now()) => { const n = Number(localStorage.getItem(key(id))); return n ? now - n : 0 }
const START = 'meridian.started'
/** True once per sign-in or browser tab: the start page must not take over a later visit to the dashboard. */
export const firstVisit = (id: string) => { try { if (sessionStorage.getItem(START) === id) return false; sessionStorage.setItem(START, id); return true } catch { return false } }
export const signedIn = (id: string) => { touch(id); try { sessionStorage.removeItem(START) } catch { /* private mode */ } }
/** The browser offers to install the app once, early: the offer is kept for the settings page. */
interface Offer extends Event { prompt: () => Promise<unknown> }
let offer: Offer | undefined
export const keepOffer = () => addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Offer })
export const canInstall = () => !!offer
export const install = async () => { const o = offer; offer = undefined; await o?.prompt() }
