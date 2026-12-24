import { GLOBE, NOON, PEAK, WORD } from '../lib/brand'
import type { Me } from '../lib/types'

export const AVATAR = ['#E2A63B', '#4CC2C4', '#A79BF5', '#F08FA8', '#7DB4F0', '#8CC97A']
export const initials = (name: string) => (name.trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('') || '?').toUpperCase()
export function Avatar({ name, me, size = 32 }: { name: string; me?: Me; size?: number }) {
  return me?.photo ? <img className="avatar" src={me.photo} alt="" width={size} height={size} /> : <span className="avatar" aria-hidden style={{ width: size, height: size, fontSize: size * .4, background: me?.colour ?? AVATAR[0] }}>{initials(name)}</span>
}
/** Square photo, small enough to live in the settings and the backups. */
export async function squarePhoto(f: File): Promise<string> {
  const b = await createImageBitmap(f), s = Math.min(b.width, b.height), c = document.createElement('canvas'); c.width = c.height = 240
  c.getContext('2d')!.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, 240, 240); b.close()
  return c.toDataURL('image/jpeg', .85)
}
export interface CardData { name: string; line: string; stats: [string, string][]; foot: string; me?: Me; accent: string }
/** The picture to share. It never holds an amount of money. */
export async function traderCard(d: CardData): Promise<Blob> {
  await document.fonts?.ready
  const W = 1080, H = 1080, c = document.createElement('canvas'), x = c.getContext('2d')!, font = getComputedStyle(document.body).fontFamily; c.width = W; c.height = H
  const text = (s: string, px: number, at: [number, number], color: string, weight = 400, max = W - 160) => { let n = px; do { x.font = `${weight} ${n}px ${font}`; n -= 2 } while (x.measureText(s).width > max && n > 18); x.fillStyle = color; x.fillText(s, ...at) }
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1C2529'); g.addColorStop(1, '#0C1113'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = d.accent; x.fillRect(0, 0, W, 14)
  x.save(); x.beginPath(); x.arc(170, 200, 90, 0, 7); x.clip()
  if (d.me?.photo) { const i = new Image(); i.src = d.me.photo; await i.decode(); x.drawImage(i, 80, 110, 180, 180) } else { x.fillStyle = d.me?.colour ?? AVATAR[0]; x.fillRect(80, 110, 180, 180); x.textAlign = 'center'; text(initials(d.name), 76, [170, 227], '#14110A', 700) }
  x.restore(); x.textAlign = 'left'
  text(d.name, 64, [300, 196], '#E9EEED', 700, W - 380); text(d.line, 34, [300, 250], '#9AABAC', 400, W - 380)
  d.stats.forEach(([l, v], i) => { const X = 80 + (i % 2) * 480, Y = 380 + Math.floor(i / 2) * 190; x.fillStyle = '#1C2529'; x.beginPath(); x.roundRect(X, Y, 440, 160, 22); x.fill(); text(l, 30, [X + 30, Y + 54], '#9AABAC', 400, 380); text(v, 58, [X + 30, Y + 122], '#E9EEED', 700, 380) })
  x.save(); x.translate(80, H - 104); x.fillStyle = d.accent; x.globalAlpha = .62; x.fill(new Path2D(GLOBE)); x.globalAlpha = 1; x.fill(new Path2D(PEAK)); x.translate(84, 14); x.scale(.9, .9); x.lineWidth = 5.4; x.strokeStyle = '#E9EEED'; x.stroke(new Path2D(WORD)); x.strokeStyle = d.accent; x.stroke(new Path2D(NOON)); x.restore(); x.textAlign = 'right'; text(d.foot, 28, [W - 80, H - 60], '#9AABAC', 400, 640)
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no-picture')), 'image/png'))
}
