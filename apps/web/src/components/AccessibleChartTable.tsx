import { useState } from 'react'
import ChartInspector from './ChartInspector'
import { chartCopy, chartRows, chartNumber, type ChartSeries } from '../../../../packages/core/src/chartAccessibility'
import { oeLocale, useOpenEnviroLanguage } from '../i18n/languageStore'

type Props = { caption: string; years: readonly number[]; series: readonly ChartSeries[]; selectedYear?: number; digits?: number }
/** A keyboard-accessible alternative using the same arrays as the SVG. */
export default function AccessibleChartTable({caption, years, series, selectedYear, digits = 3}: Props) {
  const language = useOpenEnviroLanguage()
  const [open, setOpen] = useState(false)
  const text = (key: Parameters<typeof chartCopy>[1]) => chartCopy(language, key)
  return <><ChartInspector caption={caption} years={years} series={series} selectedYear={selectedYear} digits={digits} /><details className="oe-chart-data" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{text('data')}: {caption}</summary>
    {open && <div className="oe-chart-scroll" tabIndex={0} role="region" aria-label={caption}>
      <table className="oe-chart-table">
        <caption>{caption}</caption>
        <thead><tr><th scope="col">{text('year')}</th>{series.map((s, i) => <th key={i} scope="col">{s.label}</th>)}</tr></thead>
        <tbody>{chartRows(years, series).map((r, i) => <tr key={i} className={r.year === selectedYear ? 'oe-chart-selected' : undefined}>
          <th scope="row">{r.year}{r.year === selectedYear && <span className="oe-chart-selection"> ({text('selected')})</span>}</th>
          {r.values.map((value, j) => <td key={j}>{chartNumber(value, oeLocale(), digits, text('missing'))}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </details></>
}
