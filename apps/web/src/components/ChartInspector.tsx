import { useId, useState } from 'react'
import { oeLocale, useOpenEnviroLanguage } from '../i18n/languageStore'
import { chartCsv, chartChange, chartYearIndex, inspectorCopy } from '../chartInspector'
import { chartCopy, chartNumber, type ChartSeries } from '../../../../packages/core/src/chartAccessibility'
type Props = { caption: string; years: readonly number[]; series: readonly ChartSeries[]; selectedYear?: number; digits?: number; seriesDigits?: readonly number[] }
export default function ChartInspector({caption, years, series, selectedYear, digits = 3, seriesDigits}: Props) {
  const language = useOpenEnviroLanguage(), t = inspectorCopy[language], id = useId()
  const [chosen, setChosen] = useState<number | null>(null)
  const index = chartYearIndex(years, chosen, selectedYear)
  const fmt = (value: number, i: number) => chartNumber(value, oeLocale(), seriesDigits?.[i] ?? digits, t.missing)
  if (index < 0) return <p className="oe-inspector-note">{t.unavailable}</p>
  const save = () => {
    const bytes = chartCsv(chartCopy(language, 'year'), years, series)
    const url = URL.createObjectURL(new Blob([bytes], {type: 'text/csv;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url; link.download = `openenviro-chart-${years[0]}-${years[years.length - 1]}.csv`
    document.body.appendChild(link); link.click(); link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="oe-chart-inspector" aria-labelledby={id + '-title'}>
    <div className="oe-inspector-header"><div><h4 id={id + '-title'}>{t.title}</h4><p className="oe-inspector-note">{caption}</p></div><button className="oe-inspector-export" type="button" onClick={save}>{t.export} <span aria-hidden="true">↓</span></button></div>
    <div className="oe-inspector-controls"><label htmlFor={id + '-year'}>{t.year}</label><div className="oe-inspector-stepper">
      <button type="button" data-oe-year="previous" aria-label={t.previous} disabled={index === 0} onClick={() => setChosen(years[index - 1])}>‹</button>
      <select id={id + '-year'} data-oe-chart-year value={years[index]} onChange={event => setChosen(Number(event.target.value))}>{years.map(year => <option key={year} value={year}>{year}</option>)}</select>
      <button type="button" data-oe-year="next" aria-label={t.next} disabled={index === years.length - 1} onClick={() => setChosen(years[index + 1])}>›</button>
      {selectedYear !== undefined && years.includes(selectedYear) && <button type="button" data-oe-year="design" disabled={chosen === null} onClick={() => setChosen(null)}>{t.reset}</button>}
    </div></div>
    <div className="oe-inspector-grid" aria-live="polite">{series.map((s, i) => {
      const delta = chartChange(s.values, index)
      return <div className="oe-inspector-stat" key={i}><small>{s.label}</small><strong data-oe-chart-value={i}>{fmt(s.values[index], i)}</strong><span>{t.delta}: {delta === null ? '—' : (delta > 0 ? '+' : '') + fmt(delta, i)}</span></div>
    })}</div><p className="oe-inspector-note">{t.note}</p>
  </section>
}
