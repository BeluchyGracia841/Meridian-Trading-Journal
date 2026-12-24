import type { Account, Payout, Ritual, Session, Settings, Trade } from './types'
import { propStatus, propPlan } from './prop'
import { addDays, dayKey, hourIn, MARKETS, pad, parseDay, weekStart } from './stats'
import { nameOf, relevant, type NewsEvent } from './news'

export interface Alert { id: string; kind: 'routine' | 'news' | 'review' | 'backup' | 'own' | 'open' | 'journal' | 'stop' | 'month' | 'payout'; title: string; body: string; to: string }
const at = (d: Date, time: string) => { const [h, m] = time.split(':').map(Number), x = new Date(d); x.setHours(h || 0, m || 0, 0, 0); return x.getTime() }

/** A reminder at a known minute. It can still be shown `grace` minutes later. */
export interface Timed extends Alert { at: number; grace: number }
/** When a market opens on a day of the trader's own calendar, daylight saving included. */
export function opensAt(name: Session, day: string): number | undefined {
  const m = MARKETS.find(x => x.name === name), d = parseDay(day); if (!m) return undefined
  for (let i = 0; i < 96; i++) { const x = new Date(d.getTime() + i * 900000); if (dayKey(x) !== day) return undefined; if (Math.abs(hourIn(m.tz, x) - m.open) < .01) { const w = new Intl.DateTimeFormat('en-US', { timeZone: m.tz, weekday: 'short' }).format(x); return w === 'Sat' || w === 'Sun' ? undefined : x.getTime() } }
  return undefined
}
export interface DayIn { reviews: string[]; accounts: Account[]; allTrades: Trade[]; payouts: Payout[] }
/** Everything of one day that has a time, except routines, news and the weekly review. */
export function timedOf(day: string, s: Settings, x: DayIn): Timed[] {
  const fr = s.lang === 'fr', t = (en: string, f: string) => fr ? f : en, r = s.reminders, out: Timed[] = [], d = parseDay(day), wd = d.getDay(), work = wd > 0 && wd < 6
  for (const o of r.own ?? []) if (!o.off && (o.date ? o.date === day : o.days.includes(wd))) out.push({ id: `own-${o.id}-${day}`, kind: 'own', title: o.text, body: t('Your reminder', 'Ton rappel'), to: o.to || '/reminders', at: at(d, o.time), grace: 120 })
  if (r.open?.on) for (const name of r.open.names) { const o = opensAt(name, day); if (o) out.push({ id: `open-${name}-${day}`, kind: 'open', title: r.open.minutes ? t(`${name} opens in ${r.open.minutes} min`, `${name} ouvre dans ${r.open.minutes} min`) : t(`${name} is open`, `${name} est ouvert`), body: t('Is your plan ready?', 'Ton plan est-il prêt ?'), to: '/planner', at: o - r.open.minutes * 60000, grace: Math.max(5, r.open.minutes) }) }
  if (r.stop?.on && work) out.push({ id: `stop-${day}`, kind: 'stop', title: t('Your trading day is over', 'Ta journée de trading est finie'), body: t('No new trade. Check your open positions, then close the platform.', 'Plus de nouveau trade. Vérifie tes positions ouvertes, puis ferme la plateforme.'), to: '/journal', at: at(d, r.stop.time), grace: 120 })
  if (r.journal?.on && work) out.push({ id: `journal-${day}`, kind: 'journal', title: t('Fill in your journal', 'Remplis ton journal'), body: t('Two minutes: today’s trades and how you felt.', 'Deux minutes : les trades du jour et ton état d’esprit.'), to: '/journal', at: at(d, r.journal.time), grace: 240 })
  if (r.month?.on && addDays(day, 1).endsWith('-01') && !x.reviews.includes(`month-${day.slice(0, 7)}`)) out.push({ id: `month-${day.slice(0, 7)}`, kind: 'month', title: t('The month is ending', 'Le mois se termine'), body: t('Write your monthly review.', 'Écris ton bilan du mois.'), to: '/monthly', at: at(d, r.review.time), grace: 300 })
  if (r.payout?.on) for (const a of x.accounts) { if (a.prop?.phase !== 'funded' || a.archived) continue; const p = propPlan(a, propStatus(a, x.allTrades, day, x.payouts), s, day, x.payouts); if (p.payoutDay === day && p.available > 0) out.push({ id: `payout-${a.id}-${day}`, kind: 'payout', title: t('A payout is possible', 'Un retrait est possible'), body: a.name, to: '/payouts', at: at(d, '09:00'), grace: 720 }) }
  return out
}
/** True inside the quiet hours, which may run past midnight. */
export function isQuiet(now: Date, r: Settings['reminders']) {
  const q = r.quiet; if (!q?.on || q.from === q.to) return false
  const m = `${pad(now.getHours())}:${pad(now.getMinutes())}`; return q.from < q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to
}
/** What will ring over the coming days, in order. */
export function upcoming(now: Date, s: Settings, x: DayIn & { events: NewsEvent[]; rituals: Ritual[] }, days = 7): Timed[] {
  const fr = s.lang === 'fr', t = (en: string, f: string) => fr ? f : en, r = s.reminders, out: Timed[] = []
  for (let i = 0; i < days; i++) {
    const day = addDays(dayKey(now), i), d = parseDay(day)
    if (r.routine.on) for (const q of x.rituals) if (q.remind && q.time && !q.paused && day >= q.since && q.days.includes(d.getDay())) out.push({ id: `routine-${day}-${q.id}`, kind: 'routine', title: q.name, body: '', to: '/routine', at: at(d, q.time), grace: 240 })
    if (r.review.on && d.getDay() === r.review.day && !x.reviews.includes(`week-${weekStart(day)}`)) out.push({ id: `review-${weekStart(day)}`, kind: 'review', title: t('Weekly review', 'Bilan de semaine'), body: '', to: '/coach', at: at(d, r.review.time), grace: 0 })
    out.push(...timedOf(day, s, x))
  }
  const end = parseDay(addDays(dayKey(now), days)).getTime()
  if (r.news.on) for (const e of x.events) if (relevant(e, s) && e.at < end) out.push({ id: `news-${e.at}-${e.currency}-${e.title}`, kind: 'news', title: nameOf(e), body: '', to: '/news', at: e.at - r.news.minutes * 60000, grace: 0 })
  return out.filter(a => a.at > now.getTime() && a.at >= (r.pausedUntil ?? 0) && !isQuiet(new Date(a.at), r)).sort((a, b) => a.at - b.at)
}

/** Reminders to show now. `fired` holds the ids already shown. */
export function dueAlerts(now: Date, s: Settings, x: { events: NewsEvent[]; routines: { id: string; name: string; time: string; score: number }[]; reviewSaved: boolean; /** Trades written in a journal that belongs to someone, not the demo. */ trades?: number; day?: DayIn }, fired: Set<string>): Alert[] {
  const fr = s.lang === 'fr', t = (en: string, f: string) => fr ? f : en, r = s.reminders, n = now.getTime(), day = dayKey(now), out: Alert[] = []
  if (n < (r.pausedUntil ?? 0) || isQuiet(now, r)) return []
  if (x.day) for (const a of timedOf(day, s, x.day)) if (n >= a.at && n < a.at + a.grace * 60000) out.push({ id: a.id, kind: a.kind, title: a.title, body: a.body, to: a.to })
  // Opening the app up to four hours late still brings the routine up.
  if (r.routine.on) for (const q of x.routines) {
    const start = at(now, q.time); if (n < start || n >= start + 4 * 3600000 || q.score >= 1) continue
    out.push({ id: `routine-${day}-${q.id}`, kind: 'routine', title: t(`Time for “${q.name}”`, `C’est l’heure de « ${q.name} »`), body: q.score ? t(`${Math.round(q.score * 100)}% done. Finish it calmly.`, `${Math.round(q.score * 100)} % fait. Termine-la calmement.`) : t('Your routine is waiting for you.', 'Ta routine t’attend.'), to: '/routine' })
  }
  if (r.review.on && now.getDay() === r.review.day && n >= at(now, r.review.time) && !x.reviewSaved)
    out.push({ id: `review-${weekStart(day)}`, kind: 'review', title: t('Close your week', 'Clôture ta semaine'), body: t('Read the coach’s comment, then write your review.', 'Lis le commentaire du coach, puis écris ton bilan.'), to: '/coach' })
  // Everything lives in this browser: without a backup, a lost device takes the journal with it.
  const every = s.backupDays ?? 30
  if (every && (x.trades ?? 0) >= 10 && n - (s.lastBackup ?? 0) > every * 86400000)
    out.push({ id: `backup-${weekStart(day)}`, kind: 'backup', title: t('Save your journal', 'Sauvegarde ton journal'), body: s.lastBackup ? t(`Your last backup is ${Math.floor((n - s.lastBackup) / 86400000)} days old.`, `Ta dernière sauvegarde a ${Math.floor((n - s.lastBackup) / 86400000)} jours.`) : t('You have no backup yet. One file is enough.', 'Tu n’as pas encore de sauvegarde. Un seul fichier suffit.'), to: '/sync' })
  if (r.news.on) {
    const soon = x.events.filter(e => relevant(e, s) && e.at > n && e.at - n <= r.news.minutes * 60000)
    // Several figures often come out at the same minute: one alert covers them.
    for (const time of new Set(soon.map(e => e.at))) {
      const g = soon.filter(e => e.at === time), min = Math.max(1, Math.round((time - n) / 60000)), d = new Date(time)
      out.push({ id: `news-${time}`, kind: 'news', title: g[0].currency === 'ALL' ? t(`News in ${min} min`, `Annonce dans ${min} min`) : t(`${g[0].currency} news in ${min} min`, `Annonce ${g[0].currency} dans ${min} min`), body: `${pad(d.getHours())}:${pad(d.getMinutes())} · ${g.map(e => nameOf(e)).join(', ')}`, to: '/news' })
    }
  }
  return out.filter(a => !fired.has(a.id))
}

/* ---------- Phone and desktop calendars: these alarms work with the app closed ---------- */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n')
const utc = (n: number) => new Date(n).toISOString().replace(/[-:]|\.\d{3}/g, '')
const local = (d: Date) => `${dayKey(d).replaceAll('-', '')}T${pad(d.getHours())}${pad(d.getMinutes())}00`
/** Calendar lines longer than 75 bytes must be folded. */
function fold(line: string) {
  const enc = new TextEncoder(); let out = '', n = 0
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 74) { out += '\r\n '; n = 1 } out += ch; n += b }
  return out
}
export function toICS(s: Settings, events: NewsEvent[], rituals: Ritual[], now = new Date()) {
  const fr = s.lang === 'fr', r = s.reminders, BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meridian//Trading journal//EN', 'CALSCALE:GREGORIAN']
  const add = (uid: string, title: string, when: string[], alarm: number, body = '') => L.push('BEGIN:VEVENT', `UID:${uid}@meridian`, `DTSTAMP:${utc(now.getTime())}`, ...when, `SUMMARY:${esc(title)}`, ...(body ? [`DESCRIPTION:${esc(body)}`] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM', 'END:VEVENT')
  // The first occurrence must fall on one of the chosen days.
  const next = (days: number[], time: string) => { const d = new Date(at(now, time)); while (!days.includes(d.getDay())) d.setDate(d.getDate() + 1); return d }
  const weekly = (days: number[], time: string) => { const d = next(days, time); return [`DTSTART:${local(d)}`, 'DURATION:PT30M', `RRULE:FREQ=WEEKLY;BYDAY=${days.map(x => BY[x]).join(',')}`] }
  if (r.routine.on) for (const q of rituals) if (q.remind && q.time && q.days.length && !q.paused) add(`routine-${q.id}`, q.name, weekly(q.days, q.time), 0, q.steps.map(x => x.label).join('\n'))
  if (r.review.on) add('review', fr ? 'Bilan de la semaine' : 'Weekly review', weekly([r.review.day], r.review.time), 0)
  const work = [1, 2, 3, 4, 5], day = dayKey(now)
  if (r.journal?.on) add('journal', fr ? 'Remplir mon journal' : 'Fill in my journal', weekly(work, r.journal.time), 0)
  if (r.stop?.on) add('stop', fr ? 'Fin de ma journée de trading' : 'End of my trading day', weekly(work, r.stop.time), 0)
  for (const o of r.own ?? []) if (!o.off && (o.date ? o.date >= day : o.days.length)) add(`own-${o.id}`, o.text, o.date ? [`DTSTART:${local(new Date(at(parseDay(o.date), o.time)))}`, 'DURATION:PT15M'] : weekly(o.days, o.time), 0)
  if (r.month?.on) { const e = new Date(now.getFullYear(), now.getMonth() + 1, 0); add('month', fr ? 'Bilan du mois' : 'Monthly review', [`DTSTART:${local(new Date(at(e, r.review.time)))}`, 'DURATION:PT30M', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'], 0) }
  // Written one by one: summer time does not change on the same day everywhere.
  if (r.open?.on) for (let i = 0; i < 14; i++) for (const name of r.open.names) { const o = opensAt(name, addDays(day, i)); if (o && o > now.getTime()) add(`open-${name}-${addDays(day, i)}`, fr ? `Ouverture ${name}` : `${name} open`, [`DTSTART:${utc(o)}`, 'DURATION:PT15M'], r.open.minutes) }
  if (r.news.on) events.filter(e => relevant(e, s) && e.at > now.getTime()).forEach((e, i) => add(`news-${e.at}-${e.currency}-${i}`, nameOf(e), [`DTSTART:${utc(e.at)}`, 'DURATION:PT15M'], r.news.minutes, [e.forecast && `${fr ? 'Prévision' : 'Forecast'} ${e.forecast}`, e.previous && `${fr ? 'Précédent' : 'Previous'} ${e.previous}`].filter(Boolean).join('\n')))
  return [...L, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
