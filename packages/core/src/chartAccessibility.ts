/** Presentation-only helpers. No engineering quantities are changed. */
const copy = {
  en: { population: 'Population growth comparison', arithmetic: 'Arithmetic (solid)', geometric: 'Geometric (dashed)', year: 'Year', selected: 'Selected year', data: 'View chart data as a table', persons: 'persons', dash: 'solid', dashed: 'dashed', dotted: 'dotted', landfill: 'Cumulative planned landfill mass', annual: 'Annual planned waste schedule', waste: 'Waste distribution', missing: 'Not available' },
  tr: { population: 'Nüfus artışı karşılaştırması', arithmetic: 'Aritmetik (düz çizgi)', geometric: 'Geometrik (kesikli çizgi)', year: 'Yıl', selected: 'Seçili yıl', data: 'Grafik verilerini tablo olarak göster', persons: 'kişi', dash: 'düz çizgi', dashed: 'kesikli çizgi', dotted: 'noktalı çizgi', landfill: 'Kümülatif planlanan depolama kütlesi', annual: 'Yıllık planlanan atık çizelgesi', waste: 'Atık dağılımı', missing: 'Mevcut değil' },
  de: { population: 'Vergleich des Bevölkerungswachstums', arithmetic: 'Arithmetisch (durchgezogen)', geometric: 'Geometrisch (gestrichelt)', year: 'Jahr', selected: 'Ausgewähltes Jahr', data: 'Diagrammdaten als Tabelle anzeigen', persons: 'Personen', dash: 'durchgezogen', dashed: 'gestrichelt', dotted: 'gepunktet', landfill: 'Kumulierte geplante Deponiemasse', annual: 'Jährlicher geplanter Abfallzeitplan', waste: 'Abfallverteilung', missing: 'Nicht verfügbar' },
} as const
export type ChartCopyKey = keyof typeof copy.en
export function chartCopy(language: unknown, key: ChartCopyKey): string {
  return copy[language === 'tr' || language === 'de' ? language : 'en'][key]
}
export type ChartSeries = { label: string; values: readonly number[] }
export function chartRows(years: readonly number[], series: readonly ChartSeries[]) {
  if (series.some(s => s.values.length !== years.length)) throw new RangeError('Chart series length mismatch.')
  return years.map((year, index) => ({year, values: series.map(s => s.values[index])}))
}
export function chartPattern(index: number): {dashArray: string | undefined; label: 'dash' | 'dashed' | 'dotted'} {
  if (index % 3 === 1) return {dashArray: '8 4', label: 'dashed'}
  if (index % 3 === 2) return {dashArray: '2 4', label: 'dotted'}
  return {dashArray: undefined, label: 'dash'}
}
export function chartNumber(value: number, locale: string, digits: number, missing: string): string {
  return Number.isFinite(value) ? value.toLocaleString(locale, {maximumFractionDigits: digits}) : missing
}
