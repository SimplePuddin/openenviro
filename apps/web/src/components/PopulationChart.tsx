/* OE_M19_M20_BATCH */
import AccessibleChartTable from "./AccessibleChartTable"
import { chartCopy, chartNumber } from "../../../../packages/core/src/chartAccessibility"
import { oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { projectPopulation } from "../../../../packages/core/src/population"

type Props = {
  firstYear: number
  firstPopulation: number
  baseYear: number
  basePopulation: number
  targetYear: number
  endYear: number
}

export default function PopulationChart({
  firstYear,
  firstPopulation,
  baseYear,
  basePopulation,
  targetYear,
  endYear
}: Props) {
  const language = useOpenEnviroLanguage()
  const t = (key: Parameters<typeof chartCopy>[1]) => chartCopy(language, key)
  const data = Array.from(
    { length: endYear - baseYear + 1 },
    (_, i) => ({
      year: baseYear + i,
      ...projectPopulation(
        firstYear,
        firstPopulation,
        baseYear,
        basePopulation,
        baseYear + i
      )
    })
  )

  const maxPopulation = Math.max(
    ...data.map(d => Math.max(d.arithmetic, d.geometric))
  )

  const yMax = Math.max(
    500000,
    Math.ceil(maxPopulation / 500000) * 500000
  )

  const x = (year: number) =>
    65 + ((year - baseYear) / (endYear - baseYear)) * 625

  const y = (population: number) =>
    250 - (population / yMax) * 220

  const selected = data[targetYear - baseYear]

  return (
    <div className="population-chart">
      <h3>{t('population')}</h3>

      <svg
        viewBox="0 0 720 290"
        role="img"
        aria-label={t('population')}
      >
        {Array.from({ length: 5 }, (_, i) => {
          const value = yMax * i / 4

          return (
            <g key={i}>
              <line
                x1="65"
                x2="690"
                y1={y(value)}
                y2={y(value)}
                stroke="var(--oe-c-304639,#304639)"
              />
              <text
                x="55"
                y={y(value) + 4}
                textAnchor="end"
                fill="var(--oe-c-aabdb0,#aabdb0)"
                fontSize="12"
              >
                {chartNumber(value / 1000000, oeLocale(), 2, '—')}M
              </text>
            </g>
          )
        })}

        <polyline
          points={data.map(d =>
            `${x(d.year)},${y(d.arithmetic)}`
          ).join(" ")}
          stroke="var(--oe-c-60a5fa,#60a5fa)"
          strokeWidth="3"
          fill="none"
        />

        <polyline
          points={data.map(d =>
            `${x(d.year)},${y(d.geometric)}`
          ).join(" ")}
          stroke="var(--oe-c-83dba0,#83dba0)"
          strokeDasharray="8 4"
          strokeWidth="3"
          fill="none"
        />

        <line
          x1={x(targetYear)}
          x2={x(targetYear)}
          y1="20"
          y2="250"
          stroke="var(--oe-c-aabdb0,#aabdb0)"
          strokeDasharray="5 5"
        />

        <circle
          cx={x(targetYear)}
          cy={y(selected.arithmetic)}
          r="5"
          fill="var(--oe-c-60a5fa,#60a5fa)"
        />

        <circle
          cx={x(targetYear)}
          cy={y(selected.geometric)}
          r="5"
          fill="var(--oe-c-83dba0,#83dba0)"
        />

        {Array.from({ length: 4 }, (_, i) =>
          Math.round(baseYear + (endYear - baseYear) * i / 3)
        ).map(year => (
          <text
            key={year}
            x={x(year)}
            y="275"
            textAnchor="middle"
            fill="var(--oe-c-aabdb0,#aabdb0)"
            fontSize="12"
          >
            {year}
          </text>
        ))}
      </svg>

      <div className="chart-legend">
        <span style={{ color: "var(--oe-c-60a5fa,#60a5fa)" }}>
          {t('arithmetic')}
        </span>
        <span style={{ color: "var(--oe-c-83dba0,#83dba0)" }}>
          {t('geometric')}
        </span>
      </div>
      <AccessibleChartTable caption={t('population')} years={data.map(d => d.year)} selectedYear={targetYear} digits={0}
        series={[{label: `${t('arithmetic')} (${t('persons')})`, values: data.map(d => d.arithmetic)},
          {label: `${t('geometric')} (${t('persons')})`, values: data.map(d => d.geometric)}]} />
    </div>
  )
}
