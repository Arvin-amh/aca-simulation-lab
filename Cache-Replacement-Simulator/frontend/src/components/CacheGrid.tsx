import type { AccessResult, CacheSetDict, Snapshot } from '../types'

interface Props {
  snapshot: Snapshot | null
  lastResult: AccessResult | null
}

export function CacheGrid({ snapshot, lastResult }: Props) {
  if (!snapshot) {
    return <div className="empty-panel">Configure the cache to visualise sets and ways.</div>
  }

  const { sets, config } = snapshot
  const highlightSet = lastResult?.set_index
  const highlightWay = lastResult?.way
  const isHit = lastResult?.hit
  const isMiss = lastResult?.miss

  // Cap displayed sets for large caches (show active set + neighbours)
  const maxShow = 16
  let indices = sets.map((_, i) => i)
  if (sets.length > maxShow && highlightSet != null) {
    const start = Math.max(0, highlightSet - Math.floor(maxShow / 2))
    const end = Math.min(sets.length, start + maxShow)
    indices = []
    for (let i = start; i < end; i++) indices.push(i)
  } else if (sets.length > maxShow) {
    indices = indices.slice(0, maxShow)
  }

  return (
    <div className="cache-grid">
      <header className="cache-grid__meta">
        <span>
          {config.num_sets} sets × {config.associativity}-way · block {config.block_size}B
        </span>
        <span>
          tag {config.tag_bits}b · index {config.index_bits}b · offset {config.offset_bits}b
        </span>
        {sets.length > maxShow && (
          <span className="muted">showing {indices.length} of {sets.length} sets</span>
        )}
      </header>

      <div className="sets">
        {indices.map((si) => (
          <SetRow
            key={si}
            setIndex={si}
            set={sets[si]}
            active={highlightSet === si}
            activeWay={highlightSet === si ? (highlightWay ?? null) : null}
            hit={highlightSet === si && !!isHit}
            miss={highlightSet === si && !!isMiss}
            victimWay={highlightSet === si ? lastResult?.victim_way ?? null : null}
          />
        ))}
      </div>
    </div>
  )
}

function SetRow({
  setIndex,
  set,
  active,
  activeWay,
  hit,
  miss,
  victimWay,
}: {
  setIndex: number
  set: CacheSetDict
  active: boolean
  activeWay: number | null
  hit: boolean
  miss: boolean
  victimWay: number | null
}) {
  return (
    <div className={`set-row ${active ? 'set-row--active' : ''}`}>
      <div className="set-row__label">
        <span className="set-id">Set {setIndex}</span>
        {active && (
          <span className={`pill ${hit ? 'pill--hit' : miss ? 'pill--miss' : ''}`}>
            {hit ? 'HIT' : miss ? 'MISS' : ''}
          </span>
        )}
      </div>
      <div className="ways">
        {set.ways.map((line, wi) => {
          let cls = 'way'
          if (!line.valid) cls += ' way--empty'
          if (active && activeWay === wi && hit) cls += ' way--hit'
          if (active && activeWay === wi && miss) cls += ' way--miss'
          if (active && victimWay === wi && miss) cls += ' way--evict'
          return (
            <div key={wi} className={cls}>
              <div className="way__head">
                <span>W{wi}</span>
                <span className="bits">
                  V={line.valid ? 1 : 0} D={line.dirty ? 1 : 0}
                </span>
              </div>
              <div className="way__tag">
                {line.valid ? line.tag_hex : '—'}
              </div>
            </div>
          )
        })}
      </div>
      {active && set.policy && (
        <div className="policy-meta">
          <code>{JSON.stringify(set.policy)}</code>
        </div>
      )}
    </div>
  )
}
