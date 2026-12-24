import { type Lang } from './i18n'
export interface Row { id: string; updatedAt: number; dirty: 0 | 1; deleted?: 0 | 1 }

export type Direction = 'long' | 'short'
export type Session = 'Tokyo' | 'London' | 'New York' | 'Off-hours'
export type Emotion = 'calm' | 'confident' | 'anxious' | 'fomo' | 'frustrated' | 'euphoric' | 'tired'

export interface Trade extends Row {
  accountId: string
  pair: string
  direction: Direction
  /** Local wall-clock time, YYYY-MM-DDTHH:mm */
  openedAt: string
  closedAt?: string
  session: Session
  strategyId?: string
  size?: number
  entry?: number
  stop?: number
  target?: number
  exit?: number
  /** Money at risk, in the account currency */
  risk: number
  /** Net result. Undefined means the trade is still open. */
  pnl?: number
  mistakes: string[]
  emotion?: Emotion
  confidence?: number
  /** Quality of the setup, judged before the result is known. */
  grade?: 'A' | 'B' | 'C'
  exitBy?: 'target' | 'stop' | 'manual' | 'be'
  /** Marked by the trader to be read again. */
  star?: boolean
  followedPlan?: boolean
  before?: string
  during?: string
  after?: string
  notes?: string
  copyGroup?: string
  copyMaster?: boolean
  /** Real result of this copy checked by the trader, and accounts where the trade was not copied on purpose. */
  copyOk?: boolean
  noCopy?: string[]
  /** Major announcement near the entry; minutes from the entry to it. */
  news?: { title: string; min: number }
  /** What the coach said when the trader chose to save the trade anyway. */
  ignored?: string[]
  /** The plan of the day this trade comes from. */
  planId?: string
}

export interface PropRules {
  firm: string
  phase: 'evaluation' | 'verification' | 'funded'
  targetPct: number
  dailyLossPct: number
  maxLossPct: number
  trailing: boolean
  minDays: number
  consistencyPct: number
  splitPct: number
  /** The trailing limit stops rising once it reaches the starting balance. */
  lock?: boolean
  start?: string
  /** Calendar days allowed, 0 for no limit. */
  maxDays?: number
  /** Days between two payouts. */
  payoutDays?: number
  maxLots?: number
  /** No entry this many minutes around major news. */
  newsMinutes?: number
  noWeekend?: boolean
}
export interface Account extends Row {
  name: string
  kind: 'personal' | 'prop' | 'demo'
  broker?: string
  balance: number
  archived?: boolean
  copyFrom?: string
  copyRatio?: number
  /** How a prop phase ended, and the phase it came from. */
  ended?: { result: 'passed' | 'failed' | 'closed'; day: string }
  fromId?: string
  /** Deposits, withdrawals (negative) and corrections that are not trades. */
  moves?: { id: string; date: string; amount: number; note?: string }[]
  /** Balance the trader wants to reach, and free notes. */
  goal?: number
  note?: string
  prop?: PropRules
}
export interface Strategy extends Row { name: string; description: string; rules: string[]; timeframe?: string; markets?: string
  /** Where the strategy stands. Without a value it is traded. */
  state?: 'live' | 'test' | 'paused'
  /** How to get out, and when to leave the setup alone. */
  exit?: string; avoid?: string
}
export interface Plan extends Row {
  date: string; pair: string; bias: 'bullish' | 'bearish' | 'neutral'; direction: Direction
  entry?: number; stop?: number; target?: number; strategyId?: string; accountId?: string
  thesis: string; checks: string[]; status: 'planned' | 'taken' | 'skipped'
  /** What would cancel the idea, why it was left aside, and what price did without the trader. */
  invalid?: string; why?: string; missed?: 'target' | 'stop' | 'none'
}
export interface MistakeLog extends Row { date: string; tag: string; time?: string; /** What set it off, and what happened. */ trigger?: string; note?: string }
/** Something the trader found elsewhere. `about` is ALL, a currency or a market. With `at` it joins the calendar. */
export interface Info extends Row { title: string; text?: string; url?: string; source?: string; about: string; impact: 'High' | 'Medium' | 'Low'; view?: 'up' | 'down'; date: string; at?: string; pinned?: boolean; useful?: boolean }
/** What the trader wrote about one announcement. The feed only keeps the current week, so the event is copied here. */
export interface NewsMark extends Row { event: { title: string; currency: string; at: number; impact: string; forecast: string; previous: string }; plan?: string; actual?: string; after?: string; out?: boolean }
export interface RitualStep { id: string; label: string; minutes?: number }
/** A routine written by the trader. No day chosen: it is run on demand. `since` is the first day it is expected. */
export interface Ritual extends Row { name: string; steps: RitualStep[]; days: number[]; time?: string; remind: boolean; paused?: boolean; since: string; order: number }
/** What was done for one routine on one day, with its steps as they were. */
export interface RitualLog { id: string; name: string; steps: RitualStep[]; done: string[]; free?: boolean }
/** `done` holds the ticks of the former single list. */
export interface RoutineDay extends Row { date: string; done: string[]; log?: RitualLog[]; rest?: boolean; note?: string }
export interface CheckIn extends Row { date: string; sleep: number; stress: number; focus: number; mood: number; note?: string; evening?: Evening }
/** Looking back at the day, once trading is over. */
export interface Evening { calm: number; trigger?: string; proud?: string }
export interface Review extends Row { kind: 'week' | 'month'; period: string; well: string; wrong: string; lesson: string; goal: string; grade: number
  /** A goal the app can check over the next period, and what the trader says of the written one. */
  aim?: { k: 'perDay' | 'slips' | 'plan' | 'routine'; n: number }; kept?: 'yes' | 'part' | 'no' }
export interface Lesson extends Row { title: string; category: string; url?: string; content: string; status: 'todo' | 'learning' | 'mastered'
  /** Asked before the content is shown. */
  question?: string
  /** Next day to recall the note, and how many times in a row it was known. */
  due?: string; step?: number
}
export interface Payout extends Row { date: string; accountId: string; kind: 'payout' | 'fee'; amount: number; status: 'pending' | 'received'; note?: string }
export type ExpenseCategory = 'housing' | 'food' | 'bills' | 'transport' | 'family' | 'debt' | 'trading' | 'other'
/** A living cost. Without `month` (YYYY-MM) it comes back every month. */
export interface Expense extends Row { label: string; amount: number; category: ExpenseCategory; month?: string }
/** Other monthly income, and how a payout is shared, in %. What is left is free to spend. */
export interface Budget { income: number; tax: number; save: number; trade: number }
export interface Shot extends Row { tradeId: string; data: string; caption?: string }
export interface BtTrade { direction: Direction; entryTime: number; exitTime: number; entry: number; stop: number; target: number; exit: number; r: number }
export interface Backtest extends Row { name: string; market: string; source: 'replay' | 'auto'; synthetic: boolean; strategy: string; from: number; to: number; trades: BtTrade[]; notes?: string }

export interface CoachReport { headline: string; summary: string; strengths: string[]; weaknesses: string[]; actions: string[]; question: string }

/** Rules the coach can check. Risk per trade and daily loss live in Settings, which the whole app uses. */
export interface PlanRules { pairs: string[]; sessions: Session[]; from?: string; to?: string; maxTrades?: number; maxLosses?: number; minRR?: number; newsMinutes?: number }
export interface PlanVersion { at: number; text: string; rules: PlanRules; riskPct: number; dailyLossPct: number }
/** A plan written by the trader. The coach follows the active one. `savedAt` is the last change of its content. */
export interface TradingPlan extends Row { name?: string; text: string; rules: PlanRules; file?: { name: string; size: number }; active?: boolean; riskPct?: number; dailyLossPct?: number; savedAt?: number; readOn?: string; history?: PlanVersion[] }
/** The original document of a plan. Kept apart because it is heavy. */
export interface PlanFile extends Row { name: string; data: string }

export interface Reminders {
  routine: { on: boolean; time: string; days: number[] }
  news: { on: boolean; minutes: number; medium: boolean; mine: boolean }
  review: { on: boolean; time: string; day: number }
  /** Off until the trader turns them on. */
  journal?: { on: boolean; time: string }
  stop?: { on: boolean; time: string }
  open?: { on: boolean; minutes: number; names: Session[] }
  month?: { on: boolean }
  payout?: { on: boolean }
  /** Written by the trader: on chosen days, or once on a date. */
  own?: OwnReminder[]
  /** Hours without any reminder, and a pause until a given moment. */
  quiet?: { on: boolean; from: string; to: string }
  pausedUntil?: number
}
export interface OwnReminder { id: string; text: string; time: string; days: number[]; date?: string; to?: string; off?: boolean }
export interface Me { photo?: string; colour?: string; bio?: string; style?: 'scalp' | 'day' | 'swing' | 'position'; since?: string; sessions?: Session[]; markets?: string; why?: string }
export interface CalcSettings { own?: { symbol: string; pip: number; contract: number; quote: string; rate: number; unit: string }[]; /** What the broker really charges, for each market. */ values?: Record<string, { pip?: number; fee?: number; spread?: number }>; leverage?: number; last?: string }
export interface Settings extends Row {
  lang: Lang
  theme: 'dark' | 'light' | 'system'
  accent: string
  pnlColors: 'classic' | 'accessible'
  density: 'comfortable' | 'compact'
  currency: string
  privacy: boolean
  riskPct: number
  dailyLossPct: number
  widgets: { id: string; on: boolean }[]
  routine: string[]
  /** `fix` is the trader's own answer to the mistake. */
  mistakes: { tag: string; meaning: string; fix?: string }[]
  /** Mistakes accepted in a week, at most. */
  slipMax?: number
  rules: string[]
  pairs: string[]
  motion: 'full' | 'calm' | 'off'
  reminders: Reminders
  budget?: Budget
  /** Losses at which to stop, in % of the balance. Empty means no limit. */
  limits?: { week?: number; month?: number }
  /** Result and weekdays off wanted each month. */
  goals?: { net?: number; off?: number }
  /** What the trader decided to do when an emotion comes up. */
  vows?: { id: string; when: string; then: string }[]
  /** Lessons of the library whose question was answered. */
  learned?: string[]
  /** The one habit being worked on with the coach, and those already gained. */
  focus?: { id: string; since: string }
  gained?: string[]
  /** Period shown on the dashboard. */
  home?: 'week' | 'month' | 'year' | 'all'
  /** Gap accepted on a copied trade, in % of its expected result. */
  copyGap?: number
  textSize?: 'small' | 'normal' | 'large' | 'huge'
  clock?: '24' | '12'
  noCents?: boolean
  /** Page and account shown when the journal opens. */
  startPage?: string
  startAccount?: string
  /** Menu: pages on top, pages hidden, and the trader's own links. */
  favs?: string[]
  hidden?: string[]
  links?: { name: string; url: string }[]
  /** Minutes without activity before the journal closes. Only with a password. */
  lockMin?: number
  noKeys?: boolean
  sound?: boolean
  /** Days between two backups; 0 means no reminder. */
  backupDays?: number
  lastBackup?: number
  me?: Me
  calc?: CalcSettings
  /** Explanations hidden in the trade form. */
  noHelp?: boolean
}

export interface Tables {
  trades: Trade; accounts: Account; strategies: Strategy; plans: Plan; mistakes: MistakeLog; routines: RoutineDay; rituals: Ritual
  checkins: CheckIn; reviews: Review; lessons: Lesson; payouts: Payout; expenses: Expense; shots: Shot; backtests: Backtest; tplan: TradingPlan; infos: Info; marks: NewsMark; files: PlanFile; settings: Settings
}
export type Collection = keyof Tables
export const COLLECTIONS: Collection[] = ['trades', 'accounts', 'strategies', 'plans', 'mistakes', 'routines', 'rituals', 'checkins', 'reviews', 'lessons', 'payouts', 'expenses', 'shots', 'backtests', 'tplan', 'infos', 'marks', 'files', 'settings']
