import { activePlan } from '../lib/plans'
import { useApp } from '../lib/app'
import { checkTrade } from '../lib/advisor'
import { useNews } from '../lib/news'
import { excelTrade, type SheetImage } from '../lib/report'
import type { Trade } from '../lib/types'
import { EMOTIONS } from './emotions'
import { download } from './kit'

/** Older Excel versions cannot show WebP, so screenshots are written as JPEG. */
export async function jpeg(src: string): Promise<SheetImage | null> {
  try {
    const i = new Image(); i.src = src; await i.decode()
    const c = document.createElement('canvas'), width = c.width = i.naturalWidth, height = c.height = i.naturalHeight, g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, width, height); g.drawImage(i, 0, 0)
    const content = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .9))
    return content && { content, width, height }
  } catch { return null }
}
export function useTradeExport() {
  const { t, db, data, settings, toast } = useApp(), { events } = useNews()
  return async (x: Trade) => {
    try {
      const shots = (await db.of('shots').where('tradeId').equals(x.id).toArray()).filter(s => !s.deleted), images = (await Promise.all(shots.map(s => jpeg(s.data)))).filter((i): i is SheetImage => !!i)
      const coach = x.ignored?.length ? x.ignored : checkTrade(x, { plan: activePlan(data.tplan), settings, accounts: data.accounts, trades: data.trades, events, t }).map(b => b.text)
      const blob = await excelTrade(x, { accounts: data.accounts, strategies: data.strategies, currency: settings.currency, t }, { emotion: x.emotion && t(...EMOTIONS[x.emotion]), coach, images })
      download(`trade-${x.pair.replace(/[^A-Za-z0-9]+/g, '')}-${x.openedAt.slice(0, 16).replace('T', '-').replace(':', 'h')}.xlsx`, blob)
      toast(shots.length > images.length ? t('Excel file ready, but one screenshot could not be added.', 'Fichier Excel prêt, mais une capture n’a pas pu être ajoutée.') : t('Excel file ready', 'Fichier Excel prêt'))
    } catch { toast(t('The Excel file could not be created. Reload the page and try again.', 'Le fichier Excel n’a pas pu être créé. Recharge la page et réessaie.')) }
  }
}
