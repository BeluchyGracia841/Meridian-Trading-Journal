import { emptyRules, findRules } from './plan'
import { defaultSettings, save, uid, type JournalDB } from './db'
import { rng } from './risk'
import { addDays, parseDay, today, weekStart } from './stats'
import type { Plan, Emotion, Session, Shot, Trade } from './types'

/** Invented data for the demo profile only. Real profiles always start empty. */
export async function seedDemo(db: JournalDB, lang: 'fr' | 'en') {
  const r = rng(2026), f = lang === 'fr', now = today(), pick = <X,>(a: X[]) => a[Math.floor(r() * a.length)]
  const s = defaultSettings(lang), T = s.mistakes.map(m => m.tag)
  const [main, prop, copy] = [uid(), uid(), uid()], [st1, st2, st3] = [uid(), uid(), uid()]
  s.focus = { id: 'off', since: `${addDays(now, -14)}T00:00` }
  s.vows = [{ id: 'v1', when: f ? 'je perds deux trades de suite' : 'I lose two trades in a row', then: f ? 'je ferme la plateforme jusqu’à demain' : 'I close the platform until tomorrow' }]
  s.me = { style: 'day', since: addDays(now, -900).slice(0, 7), sessions: ['London', 'New York'], markets: 'XAUUSD, NAS100', why: f ? 'Construire un revenu régulier, sans me presser.' : 'Build a steady income, without rushing.' }
  s.reminders.own = [{ id: 'demo', text: f ? 'Fermer mes positions avant le week-end' : 'Close my positions before the weekend', days: [5], time: '20:00' }]
  await save(db, 'settings', s)
  await save(db, 'accounts', [
    { id: main, name: f ? 'Compte personnel' : 'Personal account', kind: 'personal', broker: 'Broker A', balance: 25000 },
    { id: prop, name: 'Challenge 100K', kind: 'prop', broker: f ? 'Firme démo' : 'Demo firm', balance: 100000, prop: { firm: f ? 'Firme démo' : 'Demo firm', phase: 'evaluation', targetPct: 8, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 4, consistencyPct: 40, splitPct: 80 } },
    { id: copy, name: f ? 'Compte copié 50K' : 'Copied account 50K', kind: 'personal', balance: 50000, copyFrom: main, copyRatio: 2 },
  ])
  await save(db, 'strategies', [
    { id: st1, name: f ? 'Cassure de Londres' : 'London breakout', description: f ? 'Cassure du range asiatique, entrée au retest.' : 'Break of the Asian range, entry on the retest.', rules: f ? ['Range asiatique < 40 pips', 'Clôture M15 hors du range', 'Entrée au retest'] : ['Asian range < 40 pips', 'M15 close outside range', 'Enter on the retest'], timeframe: 'M15', markets: 'GBPUSD, EURUSD' },
    { id: st2, name: f ? 'Prise de liquidité' : 'Liquidity sweep', description: f ? 'Balayage d’un plus haut ou plus bas, puis cassure de structure.' : 'Sweep of a high or low, then a break in structure.', rules: f ? ['Niveau H1 visible', 'Balayage puis réintégration', 'Cassure de structure M5'] : ['Visible H1 level', 'Sweep and reclaim', 'M5 structure break'], timeframe: 'M5', markets: 'XAUUSD, NAS100' },
    { id: st3, name: f ? 'Repli de tendance' : 'Trend pullback', description: f ? 'Repli vers la moyenne 50 dans le sens de la tendance.' : 'Pullback to the 50 average with the trend.', rules: f ? ['Tendance H4 claire', 'Repli sur la MM50'] : ['Clear H4 trend', 'Pullback to the MA50'], timeframe: 'H1', markets: 'US30, GER40' },
  ])
  const trades: Partial<Trade>[] = [], shots: Partial<Shot>[] = []
  const prices: Record<string, number> = { XAUUSD: 2650, GBPUSD: 1.27, EURUSD: 1.08, NAS100: 21400, US30: 43800, GER40: 20100 }
  for (let d = 100; d >= 0; d--) {
    const day = addDays(now, -d), wd = parseDay(day).getDay()
    if (wd === 0 || wd === 6 || r() < 0.28) continue
    const n = r() < 0.16 ? 3 : r() < 0.5 ? 2 : 1
    for (let i = 0; i < n; i++) {
      const pair = pick(Object.keys(prices)), sess = pick<Session>(['London', 'London', 'New York', 'New York', 'Tokyo']), base = sess === 'London' ? 8 : sess === 'New York' ? 14 : 2
      const h = base + Math.floor(r() * 3), openedAt = `${day}T${String(h).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}`
      const plan = r() < 0.76, acct = r() < 0.6 ? main : prop, risk = acct === main ? 250 : 500, edge = (plan ? 0.54 : 0.3) + (pair === 'XAUUSD' ? 0.08 : pair === 'US30' ? -0.14 : 0) - (wd === 5 ? 0.12 : 0)
      const win = r() < edge, be = !win && r() < 0.08, R = win ? 1 + r() * 1.7 : be ? 0 : -(0.75 + r() * 0.25), dir = pick(['long', 'short'] as const), p = prices[pair] * (1 + (r() - 0.5) * 0.03), dist = p * 0.0025, sg = dir === 'long' ? 1 : -1, dp = p < 10 ? 5 : 2
      const id = uid(), group = acct === main && d < 45 ? uid() : undefined
      const emotion: Emotion = plan ? pick(['calm', 'confident', 'calm', 'tired']) : pick(['fomo', 'frustrated', 'anxious', 'euphoric'])
      const t: Partial<Trade> = {
        id, accountId: acct, pair, direction: dir, openedAt, closedAt: `${day}T${String(h + 1 + Math.floor(r() * 3)).padStart(2, '0')}:15`, session: sess, strategyId: pick([st1, st2, st3]), size: Math.round(r() * 20 + 2) / 10,
        entry: +p.toFixed(dp), stop: +(p - sg * dist).toFixed(dp), target: +(p + sg * dist * 2).toFixed(dp), exit: +(p + sg * dist * R).toFixed(dp), risk, pnl: Math.round(R * risk),
        mistakes: plan ? [] : [pick(T)], emotion, confidence: plan ? 4 : 2, followedPlan: plan, grade: !plan ? 'C' : d % 3 ? 'A' : 'B', exitBy: be ? 'be' : !win ? 'stop' : R > 1.8 ? 'target' : 'manual', star: d % 17 === 0 || undefined, copyGroup: group, copyMaster: group ? true : undefined,
        before: plan ? (f ? 'Setup clair, niveau prévu la veille.' : 'Clear setup, level planned the day before.') : (f ? 'Le prix partait, je ne voulais pas rater le mouvement.' : 'Price was leaving and I did not want to miss it.'),
        after: win ? (f ? 'Plan respecté jusqu’au bout.' : 'Followed the plan to the end.') : (f ? 'Perte acceptée, je passe à la suite.' : 'Loss accepted, moving on.'),
      }
      trades.push(t)
      if (group) trades.push({ ...t, id: uid(), accountId: copy, copyMaster: undefined, risk: risk * 2, size: t.size! * 2, pnl: Math.round(R * risk * 2 - r() * 14) })
      if (r() < 0.3) shots.push({ tradeId: id, data: fakeChart(r, dir, win), caption: f ? 'Graphique de démonstration' : 'Demo chart' })
    }
  }
  // Some past ideas: taken ones lead to their trade, the others were left aside.
  // Copies to sort out: one forgotten, one never checked, one with a smaller size.
  const cs = trades.filter(x => x.copyGroup && !x.copyMaster).slice(-8), main4 = (x: Partial<Trade>) => trades.find(y => y.copyMaster && y.copyGroup === x.copyGroup)!
  if (cs.length === 8) { trades.splice(trades.indexOf(cs[1]), 1); cs[3].pnl = main4(cs[3]).pnl! * 2; cs[5].size = main4(cs[5]).size; cs[5].pnl = main4(cs[5]).pnl }
  const old: Partial<Plan>[] = trades.filter(x => x.followedPlan && (!x.copyGroup || x.copyMaster) && x.openedAt! < now).slice(-9).map((x, i) => { const id = `demo-plan-${i}`; trades.filter(y => y === x || (x.copyGroup && y.copyGroup === x.copyGroup)).forEach(y => { y.planId = id }); return { id, date: x.openedAt!.slice(0, 10), pair: x.pair, bias: 'neutral', direction: x.direction, entry: x.entry, stop: x.stop, target: x.target, strategyId: x.strategyId, accountId: x.accountId, thesis: x.before, checks: s.rules, status: 'taken' } })
  ;(['target', 'stop', 'stop', 'none'] as const).forEach((missed, i) => old.push({ date: addDays(now, -3 - i * 4), ...(([pair, entry, stop, target]) => ({ pair, entry, stop, target }) as Partial<Plan>)(([['EURUSD', 1.08, 1.077, 1.086], ['US30', 43800, 43700, 44000], ['GER40', 20100, 20050, 20200], ['NAS100', 21400, 21340, 21520]] as const)[i]), bias: 'neutral', direction: 'long', thesis: f ? 'Retour attendu sur la zone de la veille.' : 'Return expected on yesterday’s zone.', checks: [], status: 'skipped', why: i ? (f ? 'Il manquait une règle' : 'A rule was missing') : (f ? 'J’ai hésité' : 'I hesitated'), missed }))
  await save(db, 'trades', trades as Trade[]); await save(db, 'shots', shots as Shot[])
  const days = Array.from({ length: 45 }, (_, i) => addDays(now, -i)).filter(d => ![0, 6].includes(parseDay(d).getDay()))
  const before = (f ? ['Lecture', 'Méditation', 'Actualités éco', 'Analyse', 'Plan relu', 'Prêt mentalement'] : ['Reading', 'Meditation', 'Check news', 'Analysis', 'Plan reviewed', 'Mentally ready']).map((label, i) => ({ id: `a${i}`, label, minutes: [10, 5, 5, 20, 5, undefined][i] })), after = (f ? ['Noter mes trades', 'Ajouter mes captures', 'Fermer la plateforme'] : ['Log my trades', 'Add my screenshots', 'Close the platform']).map((label, i) => ({ id: `b${i}`, label }))
  const [r1, r2] = [f ? 'Avant la session' : 'Before the session', f ? 'Après la session' : 'After the session'], since = days.at(-1)!
  await save(db, 'rituals', [{ id: 'before', name: r1, steps: before, days: [1, 2, 3, 4, 5], time: '08:00', remind: true, since, order: 1 }, { id: 'after', name: r2, steps: after, days: [1, 2, 3, 4, 5], time: '18:00', remind: true, since, order: 2 }])
  await save(db, 'routines', days.map((date, i) => ({ id: date, date, done: [], log: [{ id: 'before', name: r1, steps: before, done: before.filter(() => r() < 0.82).map(x => x.id) }, ...(i ? [{ id: 'after', name: r2, steps: after, done: after.filter((_, k) => (i + k) % 7).map(x => x.id) }] : [])] })))
  await save(db, 'checkins', days.map(date => ({ id: date, date, sleep: 2 + Math.floor(r() * 4), stress: 1 + Math.floor(r() * 4), focus: 2 + Math.floor(r() * 4), mood: 2 + Math.floor(r() * 4) })))
  await save(db, 'mistakes', days.slice(0, 12).filter(() => r() < 0.5).map((date, i) => ({ date, tag: pick(T), time: '10:30', ...(i % 2 ? {} : { trigger: f ? 'Après une perte' : 'After a loss' }) })))
  const wk = addDays(weekStart(now), -7)
  await save(db, 'reviews', { id: `week-${wk}`, kind: 'week', period: wk, grade: 4, well: f ? 'Bonne patience à Londres.' : 'Good patience in London.', wrong: f ? 'Deux entrées sans plan vendredi.' : 'Two unplanned entries on Friday.', lesson: f ? 'Le vendredi, je réduis la taille.' : 'I cut size on Fridays.', goal: f ? 'Zéro trade hors plan.' : 'No off-plan trades.' })
  await save(db, 'plans', [...old as Plan[],
    { date: now, pair: 'XAUUSD', bias: 'bullish', direction: 'long', entry: 2648, stop: 2640, target: 2668, strategyId: st2, accountId: main, thesis: f ? 'Attendre le balayage du plus bas asiatique.' : 'Wait for a sweep of the Asian low.', checks: s.rules.slice(0, 3), status: 'planned' },
    { date: now, pair: 'GBPUSD', bias: 'bearish', direction: 'short', entry: 1.274, stop: 1.277, target: 1.267, strategyId: st1, accountId: prop, thesis: f ? 'Cassure du range, puis retest.' : 'Range break, then retest.', checks: s.rules, status: 'planned' },
  ])
  // The same reader as an imported file, so the demo shows the real thing.
  const text = f ? `MES MARCHÉS ET MES HORAIRES\nMarchés : XAUUSD, GBPUSD, EURUSD, NAS100, GER40\nJe trade les sessions de Londres et de New York.\n\nMON RISQUE\nRisque par trade : 1 %\nPerte maximale par jour : 3 %\nMaximum 2 trades par jour.\nJ’arrête après 2 pertes dans la journée.\nAucune entrée 30 minutes avant ou après une annonce majeure.\nRatio minimum : 1:1,5\n\nMA MÉTHODE\nMon setup : cassure de structure, puis retour sur la zone\nCe que j’attends avant d’entrer : une bougie de confirmation en M15\nOù je place mon stop : sous le dernier creux, ou au-dessus du dernier sommet\n\nMA DISCIPLINE\nAprès une perte, je m’éloigne de l’écran 30 minutes.` : `MY MARKETS AND HOURS\nMarkets: XAUUSD, GBPUSD, EURUSD, NAS100, GER40\nI trade the London and New York sessions.\n\nMY RISK\nRisk per trade: 1%\nMaximum loss per day: 3%\nMaximum 2 trades per day.\nI stop after 2 losses in a day.\nNo entry within 30 minutes of major news.\nMinimum ratio: 1:1.5\n\nMY METHOD\nMy setup: break of structure, then a return to the zone\nWhat I wait for before I enter: a confirmation candle on M15\nWhere I place my stop: below the last low, or above the last high\n\nMY DISCIPLINE\nAfter a loss, I step away from the screen for 30 minutes.`, { riskPct: _r, dailyLossPct: _d, ...rules } = findRules(text)
  await save(db, 'tplan', { id: 'main', active: true, name: f ? 'Plan intraday' : 'Intraday plan', text, rules: { ...emptyRules(), ...rules } })
  await save(db, 'infos', [
    { title: f ? 'Exemple : l’or bute deux fois sur le même niveau' : 'Example: gold stalls twice at the same level', text: f ? 'Lu dans une analyse. Je surveille une cassure franche avant d’acheter.' : 'Read in an analysis. I am waiting for a clean break before buying.', source: f ? 'Analyse hebdo' : 'Weekly analysis', about: 'XAUUSD', impact: 'Medium', view: 'up', date: now, pinned: true },
    { title: f ? 'Exemple : page officielle de la banque centrale américaine' : 'Example: official page of the US central bank', url: 'https://www.federalreserve.gov/', source: 'federalreserve.gov', about: 'USD', impact: 'High', date: addDays(now, -3), useful: true },
  ])
  await save(db, 'lessons', [
    { title: f ? 'Espérance d’une stratégie' : 'Strategy expectancy', category: f ? 'Risque' : 'Risk', content: f ? 'Espérance = (taux de réussite × gain moyen) − (taux de perte × perte moyenne).\nUn taux de réussite de 40 % suffit si le gain moyen vaut deux fois la perte.' : 'Expectancy = (win rate × average win) − (loss rate × average loss).\nA 40% win rate is enough when the average win is twice the loss.', status: 'mastered' },
    { title: f ? 'Cassure de structure' : 'Break of structure', category: f ? 'Analyse' : 'Analysis', content: f ? 'À revoir : distinguer un balayage d’une vraie cassure.' : 'To review: telling a sweep from a real break.', status: 'learning' },
  ])
  // A funded account, so payouts and their coach have something to show.
  const funded = uid(), pastDays = Array.from({ length: 40 }, (_, i) => addDays(now, -i - 1)).filter(d => ![0, 6].includes(parseDay(d).getDay()))
  await save(db, 'accounts', { id: funded, name: f ? 'Financé 50K' : 'Funded 50K', kind: 'prop', broker: f ? 'Firme démo' : 'Demo firm', balance: 50000, prop: { firm: f ? 'Firme démo' : 'Demo firm', phase: 'funded', targetPct: 0, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 0, consistencyPct: 0, splitPct: 80, payoutDays: 14, start: addDays(now, -42) } })
  await save(db, 'trades', [1.8, -1, 2.1, 1.5, -1, -0.9, 2.4, 1.2].map((R, i) => { const day = pastDays[i * 3], long = i % 2 === 0, sg = long ? 1 : -1; return { accountId: funded, pair: long ? 'XAUUSD' : 'EURUSD', direction: long ? 'long' : 'short', openedAt: `${day}T09:20`, closedAt: `${day}T11:05`, session: 'London', strategyId: st2, size: 0.5, entry: long ? 2650 : 1.08, stop: long ? 2640 : 1.083, target: long ? 2670 : 1.074, exit: +((long ? 2650 : 1.08) + sg * R * (long ? 10 : .003)).toFixed(long ? 2 : 5), risk: 250, pnl: R * 250, mistakes: [], emotion: 'calm', confidence: 4, followedPlan: true } as Partial<Trade> as Trade }))
  await save(db, 'expenses', f ? [{ label: 'Loyer', amount: 850, category: 'housing' }, { label: 'Courses', amount: 380, category: 'food' }, { label: 'Électricité et internet', amount: 140, category: 'bills' }, { label: 'Transport', amount: 90, category: 'transport' }, { label: 'VPS trading', amount: 35, category: 'trading' }] : [{ label: 'Rent', amount: 850, category: 'housing' }, { label: 'Groceries', amount: 380, category: 'food' }, { label: 'Power and internet', amount: 140, category: 'bills' }, { label: 'Transport', amount: 90, category: 'transport' }, { label: 'Trading VPS', amount: 35, category: 'trading' }])
  await save(db, 'payouts', [
    { date: addDays(now, -60), accountId: prop, kind: 'fee', amount: 540, status: 'received', note: 'Challenge' }, { date: addDays(now, -20), accountId: main, kind: 'payout', amount: 1500, status: 'received' }, { date: addDays(now, -2), accountId: main, kind: 'payout', amount: 800, status: 'pending' },
  ])
}
function fakeChart(r: () => number, dir: 'long' | 'short', win: boolean) {
  let y = 100, out = ''
  const trend = (dir === 'long') === win ? -1.6 : 1.6
  for (let i = 0; i < 44; i++) {
    const o = y; y += (r() - 0.5) * 13 + (i > 24 ? trend : -trend * 0.4); y = Math.max(18, Math.min(182, y)); const x = 14 + i * 6.8, c = y < o ? '#2b7a78' : '#30363d'
    out += `<path d="M${x} ${Math.min(o, y) - r() * 7}V${Math.max(o, y) + r() * 7}" stroke="${c}"/><rect x="${x - 2}" y="${Math.min(o, y)}" width="4" height="${Math.max(1, Math.abs(y - o))}" fill="${c}"/>`
  }
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 320 200"><rect width="320" height="200" fill="#eef1f0"/><rect x="180" y="60" width="66" height="70" fill="#7d99a5" opacity=".3"/>${out}</svg>`)
}
