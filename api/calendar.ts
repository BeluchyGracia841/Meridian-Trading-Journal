/** Relays the public weekly economic calendar, which browsers cannot read directly. */
const SOURCE = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'
const IMPACTS = ['High', 'Medium', 'Low', 'Holiday']
let kept: { at: number; body: string } | undefined

export function cleanEvents(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error('unexpected calendar format')
  const s = (v: unknown) => typeof v === 'string' ? v.slice(0, 160) : ''
  return raw.map(e => ({ title: s(e?.title), currency: s(e?.country).toUpperCase(), at: Date.parse(s(e?.date)), impact: s(e?.impact), forecast: s(e?.forecast), previous: s(e?.previous) }))
    .filter(e => e.title && Number.isFinite(e.at) && IMPACTS.includes(e.impact)).sort((a, b) => a.at - b.at)
}
const reply = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=300, s-maxage=900, stale-while-revalidate=86400' : 'no-store' } })

export async function GET() {
  if (kept && Date.now() - kept.at < 15 * 60000) return reply(kept.body)
  try {
    const r = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`calendar source answered ${r.status}`)
    kept = { at: Date.now(), body: JSON.stringify({ at: Date.now(), events: cleanEvents(await r.json()) }) }
    return reply(kept.body)
  } catch (e) {
    console.error('Calendar failed', e)
    // The body carries its own date, so the app can say how old it is.
    return kept ? reply(kept.body) : reply('{"error":"unavailable"}', 502)
  }
}
