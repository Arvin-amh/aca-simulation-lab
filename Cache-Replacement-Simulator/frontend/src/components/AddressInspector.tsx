import type { AddressBreakdown, AccessResult, Stats } from '../types'

interface Props {
  breakdown: AddressBreakdown | null
  lastResult: AccessResult | null
  stats: Stats | null
}

export function AddressInspector({ breakdown, lastResult, stats }: Props) {
  return (
    <div className="inspector">
      <section>
        <h3>Address Breakdown</h3>
        {breakdown ? (
          <div className="bit-strip">
            <div className="bit-field bit-field--tag">
              <span className="bit-field__label">Tag</span>
              <span className="bit-field__bin">{breakdown.tag_bin || '—'}</span>
              <span className="bit-field__val">{breakdown.tag_hex}</span>
            </div>
            <div className="bit-field bit-field--index">
              <span className="bit-field__label">Index</span>
              <span className="bit-field__bin">{breakdown.index_bin}</span>
              <span className="bit-field__val">{breakdown.index}</span>
            </div>
            <div className="bit-field bit-field--offset">
              <span className="bit-field__label">Offset</span>
              <span className="bit-field__bin">{breakdown.offset_bin}</span>
              <span className="bit-field__val">{breakdown.offset}</span>
            </div>
          </div>
        ) : (
          <p className="muted">Enter an address to decode tag · index · offset.</p>
        )}
      </section>

      <section>
        <h3>Why This Eviction?</h3>
        <div className={`explain ${lastResult?.hit ? 'explain--hit' : lastResult?.miss ? 'explain--miss' : ''}`}>
          {lastResult?.explanation ?? 'Step through accesses to see policy decisions explained here.'}
        </div>
      </section>

      <section>
        <h3>Live Stats</h3>
        {stats ? (
          <div className="stat-grid">
            <Stat label="Accesses" value={stats.accesses} />
            <Stat label="Hits" value={stats.hits} accent="hit" />
            <Stat label="Misses" value={stats.misses} accent="miss" />
            <Stat label="Hit rate" value={`${(stats.hit_rate * 100).toFixed(1)}%`} accent="hit" />
            <Stat label="Miss rate" value={`${(stats.miss_rate * 100).toFixed(1)}%`} accent="miss" />
            <Stat label="Evictions" value={stats.evictions} />
            <Stat label="Writebacks" value={stats.writebacks} />
            <Stat label="Mem writes" value={stats.memory_writes} />
          </div>
        ) : (
          <p className="muted">No statistics yet.</p>
        )}
      </section>
    </div>
  )
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string
  value: string | number
  accent?: 'hit' | 'miss'
}) {
  return (
    <div className={`stat ${accent ? `stat--${accent}` : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
    </div>
  )
}
