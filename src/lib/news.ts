import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Settings } from './types'

export type Impact = 'High' | 'Medium' | 'Low' | 'Holiday'
export interface NewsEvent { title: string; currency: string; at: number; impact: Impact; forecast: string; previous: string }
export interface NewsState { at: number; events: NewsEvent[]; status: 'loading' | 'ok' | 'failed' }

const INDEX: Record<string, string> = { US30: 'USD', NAS100: 'USD', US100: 'USD', SPX500: 'USD', US500: 'USD', US2000: 'USD', USOIL: 'USD', GER40: 'EUR', DE40: 'EUR', FRA40: 'EUR', EU50: 'EUR', UK100: 'GBP', JP225: 'JPY', AUS200: 'AUD' }
const CODES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'CNY']
/** Currencies whose news can move a market: EURUSD gives EUR and USD, XAUUSD gives USD. */
export function currenciesOf(pair: string) {
  const p = pair.toUpperCase().replace(/[^A-Z0-9]/g, ''), idx = Object.keys(INDEX).find(k => p.startsWith(k))
  return idx ? [INDEX[idx]] : CODES.filter(c => p.slice(0, 3) === c || p.slice(3, 6) === c)
}
export const relevant = (e: NewsEvent, s: Pick<Settings, 'pairs' | 'reminders'>) => {
  const { medium, mine } = s.reminders.news
  return (e.impact === 'High' || (medium && e.impact === 'Medium')) && (!mine || e.currency === 'ALL' || s.pairs.some(p => currenciesOf(p).includes(e.currency)))
}

const KEY = 'meridian.news', subs = new Set<() => void>()
let state: NewsState = (() => { try { return { ...JSON.parse(localStorage.getItem(KEY)!), status: 'ok' } } catch { return { at: 0, events: [], status: 'loading' } } })()
if (!Array.isArray(state.events)) state = { at: 0, events: [], status: 'loading' }
const set = (s: NewsState) => { state = s; subs.forEach(f => f()) }
let running: Promise<void> | undefined
export function loadNews(force = false) {
  if (running) return running
  if (!force && state.status === 'ok' && Date.now() - state.at < 30 * 60000) return Promise.resolve()
  return running = (async () => {
    try {
      const r = await fetch('/api/calendar'); if (!r.ok) throw new Error(String(r.status))
      const b = await r.json(); if (!Array.isArray(b.events)) throw new Error('format')
      try { localStorage.setItem(KEY, JSON.stringify({ at: b.at, events: b.events })) } catch { /* full storage: keep it in memory */ }
      set({ at: b.at, events: b.events, status: 'ok' })
    } catch { set({ ...state, status: 'failed' }) }
  })().finally(() => { running = undefined })
}
export const useNews = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => state)
/** The current time, refreshed often enough for countdowns. */
export function useNow(every = 20000) { const [n, set] = useState(() => Date.now()); useEffect(() => { const h = setInterval(() => set(Date.now()), every); return () => clearInterval(h) }, [every]); return n }
/** Major events near now for one market, for the warning in the trade editor. */
export function useNearNews(pair: string | undefined, minutes = 30) {
  const { events } = useNews(), now = useNow()
  return useMemo(() => { const c = currenciesOf(pair ?? ''); return events.find(e => e.impact === 'High' && Math.abs(e.at - now) <= minutes * 60000 && (e.currency === 'ALL' || c.includes(e.currency))) }, [events, now, pair, minutes])
}
