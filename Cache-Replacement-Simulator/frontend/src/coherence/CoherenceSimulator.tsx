import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { compareProtocols, parseTrace, runSimulation } from './engine.ts'
import { TRACE_PRESETS } from './presets.ts'
import type {
  CacheCopyView,
  CoherenceConfig,
  DirectoryLineView,
  MemoryAccess,
  ProtocolComparison,
  ProtocolMode,
  SharingClass,
} from './types.ts'
import './CoherenceSimulator.css'

const DEFAULT_CONFIG: CoherenceConfig = {
  cores: 4,
  lineSize: 64,
  threshold: 16,
  protocol: 'fslite',
}

const PROTOCOLS: {
  id: ProtocolMode
  title: string
  subtitle: string
}[] = [
  { id: 'mesi', title: 'MESI', subtitle: 'Directory baseline' },
  { id: 'fsdetect', title: 'FSDetect', subtitle: 'Detection only' },
  { id: 'fslite', title: 'FSLite', subtitle: 'Detect + repair' },
]

export default function CoherenceSimulator() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [presetId, setPresetId] = useState('custom')
  const [source, setSource] = useState(TRACE_PRESETS[0].source)
  const [customFileName, setCustomFileName] = useState<string | null>(null)
  const [snapshotIndex, setSnapshotIndex] = useState(0)
  const [autoPlay, setAutoPlay] = useState(false)
  const [selectedLine, setSelectedLine] = useState<number | null>(null)

  const parsed = useMemo(() => {
    try {
      const trace = parseTrace(source, config)
      if (trace.length === 0) throw new Error('The trace is empty.')
      return { trace, error: null }
    } catch (error) {
      return {
        trace: [] as MemoryAccess[],
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }, [source, config.cores, config.lineSize])

  const run = useMemo(
    () => (parsed.error ? null : runSimulation(config, parsed.trace)),
    [config, parsed],
  )

  const comparisons = useMemo(
    () =>
      parsed.error
        ? []
        : compareProtocols(
            {
              cores: config.cores,
              lineSize: config.lineSize,
              threshold: config.threshold,
            },
            parsed.trace,
          ),
    [config.cores, config.lineSize, config.threshold, parsed],
  )

  const snapshot = run?.snapshots[Math.min(snapshotIndex, run.snapshots.length - 1)] ?? null
  const activeLine =
    snapshot?.lines.find(
      (line) => line.lineAddress === (selectedLine ?? snapshot.activeLineAddress),
    ) ??
    snapshot?.lines[0] ??
    null

  useEffect(() => {
    setSnapshotIndex(0)
    setAutoPlay(false)
    setSelectedLine(null)
  }, [config, source])

  useEffect(() => {
    if (!autoPlay || !run) return
    const timer = window.setInterval(() => {
      setSnapshotIndex((current) => {
        if (current >= run.snapshots.length - 1) {
          setAutoPlay(false)
          return current
        }
        return current + 1
      })
    }, 600)
    return () => window.clearInterval(timer)
  }, [autoPlay, run])

  const choosePreset = (id: string) => {
    if (id === 'custom') {
      setPresetId('custom')
      return
    }
    const preset = TRACE_PRESETS.find((item) => item.id === id)
    if (!preset) return
    setPresetId(id)
    setCustomFileName(null)
    setSource(preset.source)
    setConfig((current) => ({
      ...current,
      cores: preset.cores ?? current.cores,
      lineSize: preset.lineSize ?? current.lineSize,
      threshold: preset.threshold ?? current.threshold,
      protocol: preset.protocol ?? current.protocol,
    }))
  }

  const loadTraceFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.trace')) return
    try {
      const text = await file.text()
      setPresetId('custom')
      setCustomFileName(file.name)
      setSource(text)
    } catch {
      setCustomFileName(null)
      setSource('')
    }
  }

  const updateConfig = <K extends keyof CoherenceConfig>(key: K, value: CoherenceConfig[K]) => {
    setConfig((current) => ({ ...current, [key]: value }))
  }

  return (
    <div className="coherence-simulator">
      <div className="coh-atmosphere" aria-hidden />
      <header className="coh-hero">
        <div>
          <span className="coh-kicker">MICRO 2024 · PAPER-ALIGNED LAB</span>
          <h1>Cache Coherence &amp; False Sharing</h1>
          <p>
            Directory MESI, byte-precise FSDetect metadata, and on-the-fly FSLite
            privatization in one deterministic trace laboratory.
          </p>
        </div>
        <a
          className="coh-paper-link"
          href="https://www.cse.iitk.ac.in/users/swarnendu/files/papers/micro24.pdf"
          target="_blank"
          rel="noreferrer"
        >
          Patel et al. ↗
        </a>
      </header>

      <section className="coh-protocols" aria-label="Coherence protocol">
        {PROTOCOLS.map((protocol) => (
          <button
            key={protocol.id}
            type="button"
            className={
              config.protocol === protocol.id
                ? 'coh-protocol coh-protocol--active'
                : 'coh-protocol'
            }
            onClick={() => updateConfig('protocol', protocol.id)}
          >
            <strong>{protocol.title}</strong>
            <span>{protocol.subtitle}</span>
          </button>
        ))}
      </section>

      <div className="coh-layout">
        <aside className="coh-stack">
          <section className="coh-panel">
            <PanelTitle number="01" title="System configuration" />
            <div className="coh-config-grid">
              <label>
                Cores
                <select
                  value={config.cores}
                  onChange={(event) => updateConfig('cores', Number(event.target.value))}
                >
                  {[2, 4, 8].map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                Line size
                <select
                  value={config.lineSize}
                  onChange={(event) => updateConfig('lineSize', Number(event.target.value))}
                >
                  {[16, 32, 64, 128].map((value) => (
                    <option key={value} value={value}>{value} B</option>
                  ))}
                </select>
              </label>
              <label>
                FC / IC threshold
                <select
                  value={config.threshold}
                  onChange={(event) => updateConfig('threshold', Number(event.target.value))}
                  disabled={config.protocol === 'mesi'}
                >
                  {[2, 4, 8, 16, 32].map((value) => (
                    <option key={value} value={value}>τP = {value}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="coh-note">
              {config.protocol === 'mesi'
                ? 'Baseline MESI does not allocate FC, IC, TS, HC, PAM, or SAM detector metadata.'
                : 'Paper default: 8 cores, 64-byte lines, τP=16. Smaller thresholds are useful for short teaching traces.'}
            </p>
          </section>

          <section className="coh-panel">
            <PanelTitle number="02" title="Workload trace" />
            <label className="coh-field">
              Scenario
              <select value={presetId} onChange={(event) => choosePreset(event.target.value)}>
                <option value="custom">Custom .trace file</option>
                {TRACE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.name}</option>
                ))}
              </select>
            </label>
            <p className="coh-preset-description">
              {presetId === 'custom'
                ? customFileName
                  ? `Loaded ${customFileName}. Edit the trace below or choose another file.`
                  : 'Upload a .trace file to run your own memory-access workload.'
                : TRACE_PRESETS.find((preset) => preset.id === presetId)?.description}
            </p>
            {presetId === 'custom' && (
              <div className="coh-upload-row">
                <label className="coh-upload-button">
                  Choose .trace file
                  <input
                    type="file"
                    accept=".trace,text/plain"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) void loadTraceFile(file)
                      event.currentTarget.value = ''
                    }}
                  />
                </label>
                <span className="coh-upload-hint">UTF-8 text</span>
              </div>
            )}
            <label className="coh-field">
              Trace editor
              <textarea
                value={source}
                spellCheck={false}
                onChange={(event) => {
                  setPresetId('custom')
                  setSource(event.target.value)
                }}
                aria-label="Coherence trace"
              />
            </label>
            <code className="coh-syntax">CORE R|W ADDRESS [SIZE] [VALUE]</code>
            {parsed.error ? (
              <div className="coh-error" role="alert">{parsed.error}</div>
            ) : (
              <p className="coh-note">{parsed.trace.length} memory operations parsed.</p>
            )}
          </section>

          <section className="coh-panel">
            <PanelTitle number="03" title="Trace controls" />
            <div className="coh-actions">
              <button
                type="button"
                onClick={() => setSnapshotIndex((value) => Math.max(0, value - 1))}
                disabled={!run || snapshotIndex === 0}
              >
                ← Prev
              </button>
              <button
                type="button"
                className="coh-primary"
                onClick={() => {
                  if (run && snapshotIndex >= run.snapshots.length - 1) setSnapshotIndex(0)
                  else setAutoPlay((value) => !value)
                }}
                disabled={!run}
              >
                {autoPlay ? 'Pause' : snapshotIndex >= (run?.snapshots.length ?? 1) - 1 ? 'Replay' : 'Auto play'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSnapshotIndex((value) =>
                    run ? Math.min(run.snapshots.length - 1, value + 1) : value,
                  )
                }
                disabled={!run || snapshotIndex >= run.snapshots.length - 1}
              >
                Next →
              </button>
            </div>
            <label className="coh-slider">
              <span>
                Step {snapshotIndex} / {Math.max(0, (run?.snapshots.length ?? 1) - 1)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, (run?.snapshots.length ?? 1) - 1)}
                value={snapshotIndex}
                onChange={(event) => setSnapshotIndex(Number(event.target.value))}
                disabled={!run}
              />
            </label>
          </section>
        </aside>

        <main className="coh-main">
          <section className="coh-event-card">
            <div>
              <span className="coh-event-step">STEP {snapshot?.step ?? 0}</span>
              <h2>{snapshot?.title ?? 'Invalid trace'}</h2>
              <p>{snapshot?.explanation ?? 'Fix the trace to begin simulation.'}</p>
            </div>
            {activeLine && (
              <SharingBadge
                classification={activeLine.classification}
                privateMode={activeLine.privateMode}
                protocol={config.protocol}
              />
            )}
          </section>

          {snapshot && snapshot.lines.length > 1 && (
            <div className="coh-line-tabs" aria-label="Cache lines">
              {snapshot.lines.map((line) => (
                <button
                  key={line.lineAddress}
                  type="button"
                  className={activeLine?.lineAddress === line.lineAddress ? 'active' : ''}
                  onClick={() => setSelectedLine(line.lineAddress)}
                >
                  {line.lineAddressHex}
                </button>
              ))}
            </div>
          )}

          {activeLine ? (
            <>
              <DirectoryPanel
                line={activeLine}
                threshold={config.threshold}
                protocol={config.protocol}
              />
              <CacheCopies line={activeLine} lineSize={config.lineSize} />
              <MetadataPanel line={activeLine} protocol={config.protocol} />
              <MessageTimeline messages={snapshot?.messages ?? []} />
            </>
          ) : (
            <section className="coh-panel coh-empty">
              Run the first access to allocate a directory entry.
            </section>
          )}
        </main>

        <aside className="coh-stack">
          <MetricsPanel snapshot={snapshot} protocol={config.protocol} />
          <ComparisonPanel rows={comparisons} />
          <section className="coh-panel">
            <PanelTitle number="P" title="Paper correspondence" />
            <ul className="coh-paper-list">
              <li><b>PAM</b><span>Per-core read/write byte vectors</span></li>
              <li><b>SAM</b><span>Shared readers/writers per byte</span></li>
              <li><b>FC / IC</b><span>Fetch and invalidation/intervention counters</span></li>
              <li>
                <b>TS / HC</b>
                <span>Conflict flag; HC rises on conflict, falls after a clean hot window, and PRV requires HC=0</span>
              </li>
              <li><b>PRV</b><span>FSLite private copies with precise dirty-byte merge</span></li>
            </ul>
            <p className="coh-note">
              Timing is an educational message-cost estimate; functional state transitions,
              metadata detection, and final-byte equivalence are tested directly.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}

function PanelTitle({ number, title }: { number: string; title: string }) {
  return (
    <header className="coh-panel-title">
      <span>{number}</span>
      <h2>{title}</h2>
    </header>
  )
}

function SharingBadge({
  classification,
  privateMode,
  protocol,
}: {
  classification: SharingClass
  privateMode: boolean
  protocol: ProtocolMode
}) {
  const labels: Record<SharingClass, string> = {
    none: 'No contention',
    contended: 'Contended',
    'false-sharing': 'False sharing',
    'true-sharing': 'True sharing',
  }
  return (
    <span className={`coh-sharing coh-sharing--${classification}`}>
      <i aria-hidden />
      {protocol === 'mesi'
        ? 'MESI baseline'
        : privateMode
          ? 'FSLite · PRV active'
          : labels[classification]}
    </span>
  )
}

function DirectoryPanel({
  line,
  threshold,
  protocol,
}: {
  line: DirectoryLineView
  threshold: number
  protocol: ProtocolMode
}) {
  const detectorEnabled = protocol !== 'mesi'
  return (
    <section className="coh-panel">
      <PanelTitle number="D" title={`Directory · ${line.lineAddressHex}`} />
      <div className={detectorEnabled ? 'coh-directory' : 'coh-directory coh-directory--mesi'}>
        <div className="coh-directory__identity">
          <span className="coh-chip">Owner {line.owner === null ? '—' : `C${line.owner}`}</span>
          <span className="coh-chip">
            Sharers {line.sharers.length ? line.sharers.map((core) => `C${core}`).join(', ') : '—'}
          </span>
          {detectorEnabled && (
            <>
              <span className={`coh-chip ${line.trueSharing ? 'coh-chip--danger' : ''}`}>
                TS {line.trueSharing ? '1' : '0'}
              </span>
              <span
                className="coh-chip"
                title="2-bit hysteresis: +1 on a new true-sharing conflict, −1 after a conflict-free FC/IC threshold window; PRV requires HC=0."
              >
                HC {line.hysteresis}
              </span>
            </>
          )}
        </div>
        {detectorEnabled ? (
          <>
            <Counter label="Fetch counter · FC" value={line.fetchCount} threshold={threshold} />
            <Counter label="Invalidation counter · IC" value={line.invalidationCount} threshold={threshold} />
          </>
        ) : (
          <p className="coh-note">
            MESI tracks only line ownership and sharers. False-sharing detector counters are not present.
          </p>
        )}
      </div>
    </section>
  )
}

function Counter({ label, value, threshold }: { label: string; value: number; threshold: number }) {
  const width = Math.min(100, (value / threshold) * 100)
  return (
    <div className="coh-counter">
      <div><span>{label}</span><b>{value} / {threshold}</b></div>
      <div className="coh-counter__track"><i style={{ width: `${width}%` }} /></div>
    </div>
  )
}

function CacheCopies({ line, lineSize }: { line: DirectoryLineView; lineSize: number }) {
  return (
    <section className="coh-panel">
      <PanelTitle number="L1" title="L1 cache copies" />
      <div className="coh-cache-list">
        {line.caches.map((copy) => (
          <article key={copy.core} className={`coh-cache coh-cache--${copy.state.toLowerCase()}`}>
            <header>
              <span>CORE {copy.core}</span>
              <b>{copy.state}</b>
              <small>
                R {copy.readMask.filter(Boolean).length} · W {copy.writeMask.filter(Boolean).length}
              </small>
            </header>
            <ByteStrip copy={copy} lineSize={lineSize} />
          </article>
        ))}
      </div>
      <div className="coh-legend">
        <span><i className="read" />Read</span>
        <span><i className="write" />Write</span>
        <span><i className="dirty" />Dirty byte</span>
      </div>
    </section>
  )
}

function ByteStrip({ copy, lineSize }: { copy: CacheCopyView; lineSize: number }) {
  return (
    <div className="coh-bytes" style={{ '--byte-columns': Math.min(16, lineSize) } as React.CSSProperties}>
      {copy.data.map((value, index) => {
        const classes = [
          'coh-byte',
          copy.readMask[index] ? 'coh-byte--read' : '',
          copy.writeMask[index] ? 'coh-byte--write' : '',
          copy.dirtyMask[index] ? 'coh-byte--dirty' : '',
        ].filter(Boolean).join(' ')
        return (
          <span
            key={index}
            className={classes}
            title={`byte ${index}: 0x${value.toString(16).padStart(2, '0')} · ${copy.state}`}
          >
            {index}
          </span>
        )
      })}
    </div>
  )
}

function MetadataPanel({ line, protocol }: { line: DirectoryLineView; protocol: ProtocolMode }) {
  if (protocol === 'mesi') {
    return (
      <section className="coh-panel">
        <PanelTitle number="MD" title="Detector metadata" />
        <p className="coh-note">
          Not collected in baseline MESI. PAM and SAM belong to FSDetect and FSLite.
        </p>
      </section>
    )
  }

  const metadataStyle = {
    '--metadata-columns': line.bytes.length,
  } as CSSProperties

  return (
    <section className="coh-panel">
      <PanelTitle number="MD" title="PAM → SAM byte metadata" />
      <div className="coh-metadata-scroll" style={metadataStyle}>
        <div className="coh-metadata-row">
          <b>BYTE</b>
          {line.bytes.map((_, index) => <span key={index}>{index}</span>)}
        </div>
        <div className="coh-metadata-row coh-metadata-row--read">
          <b>READ</b>
          {line.bytes.map((byte, index) => (
            <span key={index} title={`Readers: ${byte.readers.join(', ') || 'none'}`}>
              {byte.readers.length ? byte.readers.map((core) => `C${core}`).join('·') : '—'}
            </span>
          ))}
        </div>
        <div className="coh-metadata-row coh-metadata-row--write">
          <b>WRITE</b>
          {line.bytes.map((byte, index) => (
            <span key={index} title={`Writers: ${byte.writers.join(', ') || 'none'}`}>
              {byte.writers.length ? byte.writers.map((core) => `C${core}`).join('·') : '—'}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function MessageTimeline({ messages }: { messages: ReturnType<typeof runSimulation>['snapshots'][number]['messages'] }) {
  return (
    <section className="coh-panel">
      <PanelTitle number="EVT" title="Protocol event timeline" />
      {messages.length ? (
        <ol className="coh-messages">
          {messages.map((message, index) => (
            <li key={`${message.type}-${index}`} className={`coh-message--${message.category}`}>
              <span>{index + 1}</span>
              <div>
                <b>{message.type}</b>
                <small>
                  {message.category === 'local'
                    ? 'Local L1 event · no bus traffic'
                    : `${message.from} → ${message.to}`}
                </small>
              </div>
              <p>{message.detail}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="coh-note">No messages at this step.</p>
      )}
    </section>
  )
}

function MetricsPanel({
  snapshot,
  protocol,
}: {
  snapshot: ReturnType<typeof runSimulation>['snapshots'][number] | null
  protocol: ProtocolMode
}) {
  const metrics = snapshot?.metrics
  const hitRate = metrics?.accesses ? (metrics.hits / metrics.accesses) * 100 : 0
  const rows: Array<[string, string | number]> = [
    ['Hit rate', `${hitRate.toFixed(1)}%`],
    ['L1 misses', metrics?.misses ?? 0],
    ['Invalidations', metrics?.invalidations ?? 0],
    ['Interventions', metrics?.interventions ?? 0],
    ['Coherence msgs', metrics?.coherenceMessages ?? 0],
  ]
  if (protocol !== 'mesi') {
    rows.push(['Metadata msgs', metrics?.metadataMessages ?? 0])
    rows.push(['Privatizations', metrics?.privatizations ?? 0])
  }
  rows.push(['Est. cycles', metrics?.estimatedCycles ?? 0])
  return (
    <section className="coh-panel">
      <PanelTitle number="Σ" title="Running metrics" />
      <div className="coh-metrics">
        {rows.map(([label, value]) => (
          <div key={label}><span>{label}</span><b>{value}</b></div>
        ))}
      </div>
      <div className={snapshot?.invariantErrors.length ? 'coh-invariant coh-invariant--bad' : 'coh-invariant'}>
        <i aria-hidden />
        {snapshot?.invariantErrors.length
          ? `${snapshot.invariantErrors.length} invariant violation(s)`
          : 'All coherence invariants hold'}
      </div>
    </section>
  )
}

function ComparisonPanel({ rows }: { rows: ProtocolComparison[] }) {
  const maxInvalidations = Math.max(1, ...rows.map((row) => row.metrics.invalidations))
  const maxMessages = Math.max(1, ...rows.map((row) => row.metrics.coherenceMessages))
  return (
    <section className="coh-panel">
      <PanelTitle number="Δ" title="Same-trace comparison" />
      <div className="coh-compare">
        {rows.map((row) => (
          <article key={row.mode} className={`coh-compare__row ${row.mode === 'fslite' ? 'featured' : ''}`}>
            <header>
              <b>{row.mode.toUpperCase()}</b>
              <span>{row.metrics.estimatedCycles} est. cycles</span>
            </header>
            <CompareBar
              label="Invalidations"
              value={row.metrics.invalidations}
              max={maxInvalidations}
            />
            <CompareBar
              label="Messages"
              value={row.metrics.coherenceMessages}
              max={maxMessages}
            />
          </article>
        ))}
      </div>
      {rows.length > 0 && !sameMemory(rows) && (
        <div className="coh-error">Final-memory equivalence check failed.</div>
      )}
    </section>
  )
}

function CompareBar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="coh-compare-bar">
      <span>{label}</span>
      <i><em style={{ width: `${(value / max) * 100}%` }} /></i>
      <b>{value}</b>
    </div>
  )
}

function sameMemory(rows: ProtocolComparison[]): boolean {
  if (rows.length < 2) return true
  const baseline = JSON.stringify(rows[0].finalMemory)
  return rows.every((row) => JSON.stringify(row.finalMemory) === baseline)
}
