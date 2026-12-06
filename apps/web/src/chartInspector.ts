/** Read-only chart helpers; values are the existing chart series, not recalculated models. */
type Series = { label: string; values: readonly number[] }
export function chartYearIndex(years: readonly number[], chosen?: number | null, design?: number): number {
  if (!years.length) return -1
  const chosenIndex = chosen == null ? -1 : years.indexOf(chosen)
  if (chosenIndex >= 0) return chosenIndex
  const designIndex = design == null ? -1 : years.indexOf(design)
  return designIndex >= 0 ? designIndex : 0
}
export function chartChange(values: readonly number[], index: number): number | null {
  if (!Number.isInteger(index) || index <= 0 || index >= values.length) return null
  const previous = values[index - 1], current = values[index]
  const change = current - previous
  return Number.isFinite(previous) && Number.isFinite(current) && Number.isFinite(change) ? change : null
}
function csvText(s: string): string {
  // Protect spreadsheet users from text interpreted as a formula, including leading whitespace.
  const safe = /^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(s) || /^[\t\r\n]/u.test(s) ? "'" + s : s
  return '"' + safe.replaceAll('"', '""') + '"'
}
export function chartCsv(yearLabel: string, years: readonly number[], series: readonly Series[]): string {
  if (series.some(s => s.values.length !== years.length)) throw new RangeError('Chart series length mismatch.')
  if (years.some(y => !Number.isSafeInteger(y))) throw new RangeError('Invalid chart year.')
  const header = [csvText(yearLabel), ...series.map(s => csvText(s.label))].join(',')
  return '\uFEFF' + [header, ...years.map((year, i) => [String(year), ...series.map(s => Number.isFinite(s.values[i]) ? String(s.values[i]) : '')].join(','))].join('\r\n') + '\r\n'
}
export const inspectorCopy = {
  en: { title: 'Inspect annual results', year: 'Explore year', previous: 'Previous year', next: 'Next year', reset: 'Design year', delta: 'Change vs. previous year', export: 'Download chart CSV', note: 'Exploring a year does not change the engineering scenario.', missing: 'Not available', unavailable: 'No annual results available.' },
  tr: { title: 'Yıllık sonuçları incele', year: 'İncelenen yıl', previous: 'Önceki yıl', next: 'Sonraki yıl', reset: 'Tasarım yılı', delta: 'Önceki yıla göre değişim', export: 'Grafik CSV indir', note: 'Yıl seçimi mühendislik senaryosunu değiştirmez.', missing: 'Mevcut değil', unavailable: 'Yıllık sonuç bulunmuyor.' },
  de: { title: 'Jahresergebnisse untersuchen', year: 'Jahr auswählen', previous: 'Vorheriges Jahr', next: 'Nächstes Jahr', reset: 'Auslegungsjahr', delta: 'Änderung zum Vorjahr', export: 'Diagramm-CSV herunterladen', note: 'Die Jahresauswahl ändert das technische Szenario nicht.', missing: 'Nicht verfügbar', unavailable: 'Keine Jahresergebnisse verfügbar.' },
} as const
