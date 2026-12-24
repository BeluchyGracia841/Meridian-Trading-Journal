import type { Ritual, Settings } from './types'
import { dayKey, pad, weekStart } from './stats'
import { nameOf, relevant, type NewsEvent } from './news'

export interface Alert { id: string; kind: 'routine' | 'news' | 'review' | 'backup'; title: string; body: string; to: string }
const at = (d: Date, time: string) => { const [h, m] = time.split(':').map(Number), x = new Date(d); x.setHours(h || 0, m || 0, 0, 0); return x.getTime() }

/** Reminders to show now. `fired` holds the ids already shown. */
export function dueAlerts(now: Date, s: Settings, x: { events: NewsEvent[]; routines: { id: string; name: string; time: string; score: number }[]; reviewSaved: boolean; /** Trades written in a journal that belongs to someone, not the demo. */ trades?: number }, fired: Set<string>): Alert[] {
  const fr = s.lang === 'fr', t = (en: string, f: string) => fr ? f : en, r = s.reminders, n = now.getTime(), day = dayKey(now), out: Alert[] = []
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
  if (r.news.on) events.filter(e => relevant(e, s) && e.at > now.getTime()).forEach((e, i) => add(`news-${e.at}-${e.currency}-${i}`, nameOf(e), [`DTSTART:${utc(e.at)}`, 'DURATION:PT15M'], r.news.minutes, [e.forecast && `${fr ? 'Prévision' : 'Forecast'} ${e.forecast}`, e.previous && `${fr ? 'Précédent' : 'Previous'} ${e.previous}`].filter(Boolean).join('\n')))
  return [...L, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
