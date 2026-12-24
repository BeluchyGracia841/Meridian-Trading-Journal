import { GLOBE, NOON, PEAK, WORD } from '../lib/brand'

export const Logo = ({ size = 28 }: { size?: number }) => <svg className="mark" width={size} height={size} viewBox="4 7 56 50" fill="currentColor" aria-hidden><path d={GLOBE} opacity=".62" /><path d={PEAK} /></svg>
/** The logo beside the drawn name. Takes the accent colour and the ink of the theme. */
export const Brand = ({ size = 28 }: { size?: number }) => <><Logo size={size} /><svg className="word" height={size * .56} viewBox="2 2 272 36" fill="none" strokeWidth="5.4" role="img" aria-label="Meridian"><path d={WORD} stroke="var(--ink)" /><path d={NOON} stroke="var(--accent)" /></svg></>
