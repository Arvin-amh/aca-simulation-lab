import type { AccessResult, CacheLineDict } from '../types'

interface Props {
  bits: number[]
  associativity: number
  ways?: CacheLineDict[]
  setIndex?: number | null
  lastResult?: AccessResult | null
  compact?: boolean
}

/** Follow Tree-PLRU bits toward the LRU leaf (same rules as backend). */
export function walkPlruVictim(bits: number[], associativity: number): {
  victim: number
  nodePath: number[]
} {
  const nodePath: number[] = []
  let node = 0
  let lo = 0
  let hi = associativity - 1
  while (lo !== hi) {
    nodePath.push(node)
    const mid = Math.floor((lo + hi) / 2)
    const bit = bits[node] ?? 0
    if (bit === 0) {
      lo = mid + 1
      node = 2 * node + 2
    } else {
      hi = mid
      node = 2 * node + 1
    }
  }
  return { victim: lo, nodePath }
}

/** Nodes on the root→leaf path for a given way (for MRU highlight). */
function pathToWay(way: number, associativity: number): number[] {
  const path: number[] = []
  let node = 0
  let lo = 0
  let hi = associativity - 1
  while (lo !== hi) {
    path.push(node)
    const mid = Math.floor((lo + hi) / 2)
    if (way <= mid) {
      hi = mid
      node = 2 * node + 1
    } else {
      lo = mid + 1
      node = 2 * node + 2
    }
  }
  return path
}

type LayoutNode =
  | { kind: 'internal'; index: number; bit: number; x: number; y: number }
  | { kind: 'leaf'; way: number; x: number; y: number }

function buildLayout(bits: number[], associativity: number): {
  nodes: LayoutNode[]
  edges: { x1: number; y1: number; x2: number; y2: number; towardLru: boolean }[]
  width: number
  height: number
} {
  const levels = Math.log2(associativity)
  const leafY = levels
  const hGap = 72
  const vGap = 64
  const padX = 36
  const padY = 28
  const width = associativity * hGap + padX * 2
  const height = (levels + 1) * vGap + padY * 2

  const nodes: LayoutNode[] = []
  const pos = new Map<string, { x: number; y: number }>()

  // Leaves first so parents can average child positions.
  for (let way = 0; way < associativity; way += 1) {
    const x = padX + hGap / 2 + way * hGap
    const y = padY + leafY * vGap
    pos.set(`L${way}`, { x, y })
    nodes.push({ kind: 'leaf', way, x, y })
  }

  // Internal nodes bottom-up by range.
  const placeRange = (node: number, lo: number, hi: number, depth: number) => {
    if (lo === hi) return
    const mid = Math.floor((lo + hi) / 2)
    placeRange(2 * node + 1, lo, mid, depth + 1)
    placeRange(2 * node + 2, mid + 1, hi, depth + 1)

    const leftKey = lo === mid ? `L${lo}` : `N${2 * node + 1}`
    const rightKey = mid + 1 === hi ? `L${hi}` : `N${2 * node + 2}`
    const left = pos.get(leftKey)!
    const right = pos.get(rightKey)!
    const x = (left.x + right.x) / 2
    const y = padY + depth * vGap
    pos.set(`N${node}`, { x, y })
    nodes.push({
      kind: 'internal',
      index: node,
      bit: bits[node] ?? 0,
      x,
      y,
    })
  }

  if (associativity > 1) {
    placeRange(0, 0, associativity - 1, 0)
  }

  const edges: {
    x1: number
    y1: number
    x2: number
    y2: number
    towardLru: boolean
  }[] = []

  const connect = (node: number, lo: number, hi: number) => {
    if (lo === hi) return
    const mid = Math.floor((lo + hi) / 2)
    const parent = pos.get(`N${node}`)!
    const leftKey = lo === mid ? `L${lo}` : `N${2 * node + 1}`
    const rightKey = mid + 1 === hi ? `L${hi}` : `N${2 * node + 2}`
    const left = pos.get(leftKey)!
    const right = pos.get(rightKey)!
    const bit = bits[node] ?? 0
    // bit 0 → MRU left → LRU right; bit 1 → MRU right → LRU left
    edges.push({
      x1: parent.x,
      y1: parent.y,
      x2: left.x,
      y2: left.y,
      towardLru: bit === 1,
    })
    edges.push({
      x1: parent.x,
      y1: parent.y,
      x2: right.x,
      y2: right.y,
      towardLru: bit === 0,
    })
    connect(2 * node + 1, lo, mid)
    connect(2 * node + 2, mid + 1, hi)
  }

  if (associativity > 1) connect(0, 0, associativity - 1)

  return { nodes, edges, width, height }
}

export function PlruTree({
  bits,
  associativity,
  ways,
  setIndex,
  lastResult,
  compact = false,
}: Props) {
  if (associativity < 2 || (associativity & (associativity - 1)) !== 0) {
    return (
      <div className="plru-tree plru-tree--empty">
        Tree-PLRU needs power-of-two associativity (≥ 2).
      </div>
    )
  }

  if (bits.length !== associativity - 1) {
    return (
      <div className="plru-tree plru-tree--empty">
        Waiting for Tree-PLRU bits ({associativity - 1} nodes).
      </div>
    )
  }

  const { victim, nodePath } = walkPlruVictim(bits, associativity)
  const accessWay =
    lastResult && lastResult.set_index === setIndex ? lastResult.way : null
  const mruPath =
    accessWay != null ? new Set(pathToWay(accessWay, associativity)) : new Set<number>()
  const lruPath = new Set(nodePath)
  const { nodes, edges, width, height } = buildLayout(bits, associativity)
  const scale = compact ? 0.82 : 1

  return (
    <div className={`plru-tree ${compact ? 'plru-tree--compact' : ''}`}>
      <header className="plru-tree__head">
        <div>
          <strong>Tree-PLRU</strong>
          {setIndex != null && <span> · Set {setIndex}</span>}
        </div>
        <div className="plru-tree__legend">
          <span className="plru-legend plru-legend--mru">MRU pointer</span>
          <span className="plru-legend plru-legend--lru">LRU walk</span>
          <span className="plru-legend plru-legend--victim">Victim W{victim}</span>
        </div>
      </header>

      <p className="plru-tree__hint">
        Bit <code>0</code> points left (MRU), so eviction walks right.
        Bit <code>1</code> points right (MRU), so eviction walks left.
      </p>

      <svg
        className="plru-tree__svg"
        viewBox={`0 0 ${width} ${height}`}
        width={width * scale}
        height={height * scale}
        role="img"
        aria-label={`Tree-PLRU for ${associativity}-way set`}
      >
        <defs>
          <marker
            id="plru-arrow-lru"
            markerWidth="7"
            markerHeight="7"
            refX="6"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 7 3.5, 0 7" fill="#fb923c" />
          </marker>
          <marker
            id="plru-arrow-mru"
            markerWidth="7"
            markerHeight="7"
            refX="6"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 7 3.5, 0 7" fill="#2ec4b6" />
          </marker>
        </defs>

        {edges.map((edge, i) => (
          <line
            key={i}
            x1={edge.x1}
            y1={edge.y1 + 14}
            x2={edge.x2}
            y2={edge.y2 - 14}
            className={edge.towardLru ? 'plru-edge plru-edge--lru' : 'plru-edge plru-edge--mru'}
            markerEnd={edge.towardLru ? 'url(#plru-arrow-lru)' : 'url(#plru-arrow-mru)'}
          />
        ))}

        {nodes.map((node) => {
          if (node.kind === 'internal') {
            const onLru = lruPath.has(node.index)
            const onMru = mruPath.has(node.index)
            return (
              <g key={`n${node.index}`} transform={`translate(${node.x}, ${node.y})`}>
                <circle
                  r={16}
                  className={[
                    'plru-node',
                    onLru ? 'plru-node--lru' : '',
                    onMru ? 'plru-node--mru' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
                <text textAnchor="middle" dy="-2" className="plru-node__bit">
                  {node.bit}
                </text>
                <text textAnchor="middle" dy="12" className="plru-node__label">
                  N{node.index}
                </text>
              </g>
            )
          }

          const line = ways?.[node.way]
          const isVictim = node.way === victim
          const isAccess = accessWay === node.way
          const isHit = isAccess && !!lastResult?.hit
          const isMiss = isAccess && !!lastResult?.miss
          return (
            <g key={`w${node.way}`} transform={`translate(${node.x}, ${node.y})`}>
              <rect
                x={-28}
                y={-16}
                width={56}
                height={32}
                rx={6}
                className={[
                  'plru-leaf',
                  !line?.valid ? 'plru-leaf--empty' : '',
                  isVictim ? 'plru-leaf--victim' : '',
                  isHit ? 'plru-leaf--hit' : '',
                  isMiss ? 'plru-leaf--miss' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
              <text textAnchor="middle" dy="-1" className="plru-leaf__way">
                W{node.way}
              </text>
              <text textAnchor="middle" dy="12" className="plru-leaf__tag">
                {line?.valid ? line.tag_hex ?? '—' : 'empty'}
              </text>
            </g>
          )
        })}
      </svg>

      <div className="plru-tree__bits">
        {bits.map((bit, i) => (
          <span
            key={i}
            className={[
              'plru-bit',
              lruPath.has(i) ? 'plru-bit--lru' : '',
              mruPath.has(i) ? 'plru-bit--mru' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            N{i}={bit}
          </span>
        ))}
      </div>
    </div>
  )
}
