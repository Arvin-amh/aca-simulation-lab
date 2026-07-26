import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts'
import type { BenchmarkSummaryRow, MissPoint } from '../types'

const COLORS = ['#1a9b8e', '#d97706', '#2563eb', '#be185d', '#4d7c0f', '#7c3aed', '#0f766e']

interface BenchProps {
  series: Record<string, { miss_curve?: MissPoint[]; error?: string }>
  summary: BenchmarkSummaryRow[]
}

export function BenchmarkCharts({ series, summary }: BenchProps) {
  // Merge miss curves into a single table keyed by access count
  const accessSet = new Set<number>()
  Object.values(series).forEach((s) => s.miss_curve?.forEach((p) => accessSet.add(p.access)))
  const accesses = Array.from(accessSet).sort((a, b) => a - b)
  const policies = Object.keys(series).filter((p) => !series[p].error)

  const lineData = accesses.map((access) => {
    const row: Record<string, number> = { access }
    for (const p of policies) {
      const pt = series[p].miss_curve?.find((x) => x.access === access)
      if (pt) row[p] = pt.miss_rate
    }
    return row
  })

  return (
    <div className="charts">
      <div className="chart-card">
        <h3>Miss Rate (%) vs Access Count</h3>
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={lineData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3544" />
            <XAxis dataKey="access" stroke="#8b9bb4" />
            <YAxis stroke="#8b9bb4" unit="%" />
            <Tooltip
              contentStyle={{ background: '#121820', border: '1px solid #2a3544' }}
            />
            <Legend />
            {policies.map((p, i) => (
              <Line
                key={p}
                type="monotone"
                dataKey={p}
                stroke={COLORS[i % COLORS.length]}
                dot={false}
                strokeWidth={2}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="chart-card">
        <h3>Hit / Miss Rate Comparison</h3>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={summary}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3544" />
            <XAxis dataKey="policy" stroke="#8b9bb4" />
            <YAxis stroke="#8b9bb4" unit="%" />
            <Tooltip
              contentStyle={{ background: '#121820', border: '1px solid #2a3544' }}
            />
            <Legend />
            <Bar dataKey="hit_rate" name="Hit %" fill="#1a9b8e" />
            <Bar dataKey="miss_rate" name="Miss %" fill="#c2410c" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

interface SensProps {
  vsAssoc: { associativity: number; miss_rate?: number; error?: string }[]
  vsSize: { cache_size: string; miss_rate?: number; error?: string }[]
}

export function SensitivityCharts({ vsAssoc, vsSize }: SensProps) {
  return (
    <div className="charts">
      <div className="chart-card">
        <h3>Miss Rate vs Associativity</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={vsAssoc.filter((d) => d.miss_rate != null)}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3544" />
            <XAxis dataKey="associativity" stroke="#8b9bb4" />
            <YAxis stroke="#8b9bb4" unit="%" />
            <Tooltip
              contentStyle={{ background: '#121820', border: '1px solid #2a3544' }}
            />
            <Bar dataKey="miss_rate" name="Miss %" fill="#2563eb" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="chart-card">
        <h3>Miss Rate vs Cache Size</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={vsSize.filter((d) => d.miss_rate != null)}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a3544" />
            <XAxis dataKey="cache_size" stroke="#8b9bb4" />
            <YAxis stroke="#8b9bb4" unit="%" />
            <Tooltip
              contentStyle={{ background: '#121820', border: '1px solid #2a3544' }}
            />
            <Bar dataKey="miss_rate" name="Miss %" fill="#d97706" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
