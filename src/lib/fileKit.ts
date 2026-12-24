import type { jsPDF as Pdf } from 'jspdf'
import { GLOBE, NOON, PEAK, steps, WORD } from './brand'
import { latin } from './report'

type RGB = [number, number, number]
/** The logo and the name, drawn as shapes, ending at the given right edge. */
function signature(doc: Pdf, right: number, top: number) {
  const trace = (d: string, x: number, y: number, k: number) => { for (const [op, ...n] of steps(d)) { const p = n.map((v, i) => (i % 2 ? y : x) + v * k); if (op === 'M') doc.moveTo(p[0], p[1]); else if (op === 'L') doc.lineTo(p[0], p[1]); else if (op === 'C') doc.curveTo(p[0], p[1], p[2], p[3], p[4], p[5]); else doc.close() } }
  const k = .27, x = right - 273.7 * k, m = .4, left = x - 70 * m
  doc.setFillColor(146, 111, 45); trace(GLOBE, left, top - 7, m); doc.fill(); doc.setFillColor(226, 166, 59); trace(PEAK, left, top - 7, m); doc.fill()
  doc.setLineWidth(5.4 * k); doc.setDrawColor(233, 238, 237); trace(WORD, x, top, k); doc.stroke(); doc.setDrawColor(226, 166, 59); trace(NOON, x, top, k); doc.stroke(); doc.setLineWidth(.2)
}
/** Shared look of the PDF reports: dark header, figures, titled tables, numbered pages. */
export async function pdfDoc(title: string, lines: string[]) {
  const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 42, L = latin, dark: RGB = [21, 32, 35], grey: RGB = [86, 102, 105], ink = (x: RGB) => doc.setTextColor(...x), bold = (on: boolean) => doc.setFont('helvetica', on ? 'bold' : 'normal')
  doc.setFillColor(15, 21, 23); doc.rect(0, 0, W, 96, 'F'); bold(true); doc.setFontSize(18); ink([233, 238, 237]); doc.text(L(title), M, 44, { maxWidth: W - 2 * M - 120 }); bold(false); doc.setFontSize(10); ink([170, 185, 186]); lines.forEach((l, i) => doc.text(L(l), M, 68 + i * 15)); signature(doc, W - M, 34)
  let y = 124
  const room = (h: number) => { if (y > PH - h) { doc.addPage(); y = 54 } }
  return {
    figures(k: [string, string][]) {
      k.forEach(([l, v], n) => { const x = M + (n % 3) * ((W - 2 * M) / 3), at = y + Math.floor(n / 3) * 42; doc.setFontSize(9); ink(grey); doc.text(L(l), x, at); doc.setFontSize(14); bold(true); ink(dark); doc.text(L(v), x, at + 17); bold(false) })
      y += Math.ceil(k.length / 3) * 42 + 12
    },
    curve(name: string, ys: number[]) {
      const lo = Math.min(...ys), hi = Math.max(...ys), H = 90, top = y, Y = (v: number) => top + 12 + H - (v - lo) / (hi - lo || 1) * H, X = (n: number) => M + n / (ys.length - 1) * (W - 2 * M)
      doc.setFontSize(10); bold(true); ink(dark); doc.text(L(name), M, y); bold(false); doc.setDrawColor(211, 220, 218); doc.line(M, Y(ys[0]), W - M, Y(ys[0])); doc.setDrawColor(150, 101, 10); doc.setLineWidth(1.4); ys.forEach((v, n) => { if (n) doc.line(X(n - 1), Y(ys[n - 1]), X(n), Y(v)) }); doc.setLineWidth(.5)
      y += H + 36
    },
    bars(name: string, data: [string, number][], fmt: (n: number) => string) {
      if (!data.length) return
      const h = 17, pos = Math.max(0, ...data.map(d => d[1])), neg = Math.max(0, ...data.map(d => -d[1])), x0 = M + 120, wide = W - 2 * M - 210, zero = x0 + neg / (pos + neg || 1) * wide
      room(70 + data.length * h); doc.setFontSize(11); bold(true); ink(dark); doc.text(L(name), M, y); bold(false); doc.setFontSize(8.5); y += 16
      for (const [l, v] of data) { const w = Math.abs(v) / (pos + neg || 1) * wide; ink(dark); doc.text(L(l).slice(0, 24), M, y + 7); if (v >= 0) doc.setFillColor(41, 169, 126); else doc.setFillColor(229, 96, 77); if (w > .2) doc.rect(v >= 0 ? zero : zero - w, y, w, 9, 'F'); doc.text(L(fmt(v)), W - M, y + 7, { align: 'right' }); y += h }
      y += 14
    },
    text(name: string, body: string) {
      if (!body.trim()) return
      room(90); doc.setFontSize(11); bold(true); ink(dark); doc.text(L(name), M, y); bold(false); doc.setFontSize(9.5); y += 16
      for (const l of body.split('\n').flatMap(p => doc.splitTextToSize(L(p) || ' ', W - 2 * M) as string[])) { room(54); doc.setFontSize(9.5); ink(dark); doc.text(l, M, y); y += 13 }
      y += 14
    },
    image(bytes: Uint8Array, width: number, height: number, caption?: string) {
      const w = Math.min(W - 2 * M, (PH - 160) * width / height), h = w * height / width; room(h + (caption ? 60 : 44)); doc.addImage(bytes, 'JPEG', M, y, w, h); y += h + 12
      if (caption) { doc.setFontSize(9); ink(grey); doc.text(L(caption), M, y, { maxWidth: W - 2 * M }); y += 12 }
      y += 10
    },
    section(name: string, head: string[], body: string[][], right: number[] = []) {
      if (!body.length) return
      room(120); doc.setFontSize(11); bold(true); ink(dark); doc.text(L(name), M, y); bold(false)
      table(doc, { styles: { fontSize: 8.5, cellPadding: 4, textColor: dark }, headStyles: { fillColor: [228, 234, 233], textColor: dark }, margin: { left: M, right: M, bottom: 40 }, startY: y + 8, head: head.length ? [head.map(L)] : undefined, body: body.map(b => b.map(L)), columnStyles: Object.fromEntries(right.map(n => [n, { halign: 'right' as const }])), didParseCell: d => { if (d.section === 'head' && right.includes(d.column.index)) d.cell.styles.halign = 'right' } })
      y = (doc as any).lastAutoTable.finalY + 26
    },
    done(foot: string): Blob {
      for (let p = 1, N = doc.getNumberOfPages(); p <= N; p++) { doc.setPage(p); doc.setFontSize(8); ink(grey); doc.text(L(foot), M, PH - 20); doc.text(`${p} / ${N}`, W - M, PH - 20, { align: 'right' }) }
      return doc.output('blob')
    },
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100
/** Cells for write-excel-file. Amounts stay numbers, so the trader can add them up. */
export const xls = {
  head: (v: string[], width = v.length) => Array.from({ length: width }, (_, i) => ({ value: v[i] ?? '', fontWeight: 'bold' as const, backgroundColor: '#E4EAE9' })),
  cell: (v: string | number | undefined, format?: string) => v === undefined || v === '' ? null : typeof v === 'number' ? { value: v, type: Number, ...(format ? { format } : {}) } : { value: v, type: String, wrap: true, alignVertical: 'top' as const },
  cash: (v?: number) => xls.cell(v === undefined ? undefined : r2(v), '#,##0.00'),
  pct: (v: number) => xls.cell(v, '0%'),
  title: (v: string) => [{ value: v, fontWeight: 'bold', fontSize: 16, height: 28 }],
  notes: (lines: string[], span: number) => lines.map(x => [{ value: x, type: String, wrap: true, span, height: x.length > 85 ? 36 : 20, alignVertical: 'top' }, ...Array(span - 1).fill(null)]),
  sheet: (name: string, h: string[], rows: any[][], width = 17) => ({ sheet: name, columns: h.map(() => ({ width })), stickyRowsCount: 1, data: [xls.head(h), ...rows] }),
  write: async (sheets: unknown[]): Promise<Blob> => { const { default: write } = await import('write-excel-file/browser'); return write(sheets as any).toBlob() },
}
