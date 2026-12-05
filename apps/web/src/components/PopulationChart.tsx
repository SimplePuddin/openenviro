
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
      <h3>Population Growth Comparison</h3>

      <svg
        viewBox="0 0 720 290"
        role="img"
        aria-label="Arithmetic and geometric population projections"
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
                stroke="#304639"
              />
              <text
                x="55"
                y={y(value) + 4}
                textAnchor="end"
                fill="#aabdb0"
                fontSize="12"
              >
                {(value / 1000000).toFixed(2)}M
              </text>
            </g>
          )
        })}

        <polyline
          points={data.map(d =>
            `${x(d.year)},${y(d.arithmetic)}`
          ).join(" ")}
          stroke="#60a5fa"
          strokeWidth="3"
          fill="none"
        />

        <polyline
          points={data.map(d =>
            `${x(d.year)},${y(d.geometric)}`
          ).join(" ")}
          stroke="#83dba0"
          strokeWidth="3"
          fill="none"
        />

        <line
          x1={x(targetYear)}
          x2={x(targetYear)}
          y1="20"
          y2="250"
          stroke="#aabdb0"
          strokeDasharray="5 5"
        />

        <circle
          cx={x(targetYear)}
          cy={y(selected.arithmetic)}
          r="5"
          fill="#60a5fa"
        />

        <circle
          cx={x(targetYear)}
          cy={y(selected.geometric)}
          r="5"
          fill="#83dba0"
        />

        {Array.from({ length: 4 }, (_, i) =>
          Math.round(baseYear + (endYear - baseYear) * i / 3)
        ).map(year => (
          <text
            key={year}
            x={x(year)}
            y="275"
            textAnchor="middle"
            fill="#aabdb0"
            fontSize="12"
          >
            {year}
          </text>
        ))}
      </svg>

      <div className="chart-legend">
        <span style={{ color: "#60a5fa" }}>
          ● Arithmetic
        </span>
        <span style={{ color: "#83dba0" }}>
          ● Geometric
        </span>
      </div>
    </div>
  )
}
