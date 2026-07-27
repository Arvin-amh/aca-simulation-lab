import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  benchmark,
  createSession,
  getLoadedTrace,
  loadSynthetic,
  loadTraceText,
  runLoadedTrace,
  sensitivity,
  stepManual,
  stepNext,
} from './api'
import { AddressInspector } from './components/AddressInspector'
import { BenchmarkCharts, SensitivityCharts } from './components/Charts'
import { CacheGrid } from './components/CacheGrid'
import type {
  AccessResult,
  BenchmarkSummaryRow,
  MissPoint,
  PolicyName,
  SimulatorConfig,
  Snapshot,
  Stats,
} from './types'
import { CACHE_PRESETS, DEFAULT_CACHE_PRESET_ID } from './presets'
import './App.css'

type Mode = 'live' | 'benchmark'

const DEFAULT_CFG: SimulatorConfig = {
  cacheSize: '16KB',
  blockSize: 64,
  associativity: 4,
  fullyAssociative: false,
  addressBits: 32,
  replacement: 'lru',
  writePolicy: 'write_back',
  writeAllocate: 'write_allocate',
  srripBits: 2,
}

const ALL_POLICIES: PolicyName[] = [
  'random',
  'fifo',
  'lru',
  'lfu',
  'plru',
  'srrip',
  'opt',
]

export default function CacheSimulator() {
  const [mode, setMode] = useState<Mode>('live')
  const [cfg, setCfg] = useState<SimulatorConfig>(DEFAULT_CFG)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [lastResult, setLastResult] = useState<AccessResult | null>(null)
  const [manualAddr, setManualAddr] = useState('0x1000')
  const [pattern, setPattern] = useState('loop')
  const [presetId, setPresetId] = useState(DEFAULT_CACHE_PRESET_ID)
  const [traceCount, setTraceCount] = useState(0)
  const [cursor, setCursor] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [autoPlay, setAutoPlay] = useState(false)

  // Benchmark state
  const [selectedPolicies, setSelectedPolicies] = useState<string[]>([
    'lru',
    'fifo',
    'plru',
    'srrip',
    'opt',
  ])
  const [benchSeries, setBenchSeries] = useState<
    Record<string, { miss_curve?: MissPoint[]; error?: string }>
  >({})
  const [benchSummary, setBenchSummary] = useState<BenchmarkSummaryRow[]>([])
  const [sensAssoc, setSensAssoc] = useState<
    { associativity: number; miss_rate?: number; error?: string }[]
  >([])
  const [sensSize, setSensSize] = useState<
    { cache_size: string; miss_rate?: number; error?: string }[]
  >([])
  const [, setTraceAddresses] = useState<string[]>([])

  const breakdown = lastResult?.address ?? null

  const applyCfg = useCallback(
    async (next?: SimulatorConfig) => {
      setBusy(true)
      setError(null)
      try {
        const c = next ?? cfg
        const res = await createSession(c, sessionId)
        setSessionId(res.session_id)
        setSnapshot(res.snapshot)
        setStats(res.snapshot.stats)
        setLastResult(null)
        setCursor(0)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [cfg, sessionId],
  )

  const traceAddressesFromSource = (source: string) =>
    source
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && !line.startsWith('//'))
      .map((line) => line.split(/\s+/)[0])

  const choosePreset = useCallback(
    async (id: string, sid?: string) => {
      if (id === 'custom') return
      const preset = CACHE_PRESETS.find((item) => item.id === id)
      if (!preset) return

      const activeSid = sid ?? sessionId
      if (!activeSid) return

      setBusy(true)
      setError(null)
      try {
        setPresetId(id)
        let nextSessionId = activeSid

        if (preset.config) {
          const nextCfg = { ...DEFAULT_CFG, ...preset.config }
          setCfg(nextCfg)
          const res = await createSession(nextCfg, activeSid)
          nextSessionId = res.session_id
          setSessionId(res.session_id)
          setSnapshot(res.snapshot)
          setStats(res.snapshot.stats)
          setLastResult(null)
          setCursor(0)
        }

        const loaded = await loadTraceText(nextSessionId, preset.source)
        setTraceCount(loaded.count)
        setCursor(0)
        setLastResult(null)
        setTraceAddresses(traceAddressesFromSource(preset.source))
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [sessionId],
  )

  useEffect(() => {
    void (async () => {
      setBusy(true)
      setError(null)
      try {
        const res = await createSession(DEFAULT_CFG, null)
        setSessionId(res.session_id)
        setSnapshot(res.snapshot)
        setStats(res.snapshot.stats)
        await choosePreset(DEFAULT_CACHE_PRESET_ID, res.session_id)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onLoadPattern = async () => {
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      setPresetId('custom')
      const params =
        pattern === 'sequential'
          ? { length: 512, step: 4 }
          : pattern === 'loop'
            ? { working_set: 32, stride: 64, iterations: 30 }
            : pattern === 'random'
              ? { count: 800, addr_bits: 14, seed: 3 }
              : { rows: 24, cols: 24, element_size: 4, row_major: false }

      const res = await loadSynthetic(sessionId, pattern, params)
      setTraceCount(res.count)
      setCursor(0)
      setTraceAddresses(res.preview.map((p) => p.address)) // preview only; bench needs full
      // Fetch full run via run endpoint later — store pattern for regen in bench
      setLastResult(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const onUpload = async (file: File) => {
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      const text = await file.text()
      setPresetId('custom')
      const res = await loadTraceText(sessionId, text)
      setTraceCount(res.count)
      setCursor(0)
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'))
      const addrs = lines.map((l) => l.split(/\s+/)[0])
      setTraceAddresses(addrs)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const onStepManual = async () => {
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      const res = await stepManual(sessionId, manualAddr, 'R')
      setLastResult(res.result)
      setSnapshot(res.snapshot)
      setStats(res.stats)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const onStepNext = useCallback(async () => {
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      const res = await stepNext(sessionId)
      setLastResult(res.result)
      setSnapshot(res.snapshot)
      setStats(res.stats)
      setCursor(res.cursor)
      if (res.done) setAutoPlay(false)
    } catch (e) {
      setAutoPlay(false)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [sessionId])

  useEffect(() => {
    if (!autoPlay) return
    const id = window.setInterval(() => {
      void onStepNext()
    }, 450)
    return () => window.clearInterval(id)
  }, [autoPlay, onStepNext])

  const onRunAll = async () => {
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      const res = await runLoadedTrace(sessionId)
      setSnapshot(res.snapshot)
      setStats(res.stats)
      setCursor(traceCount)
      setLastResult({
        hit: false,
        miss: false,
        eviction: false,
        write_to_memory: false,
        allocated: false,
        access_type: 'R',
        address: {
          address: 0,
          address_hex: '—',
          tag: 0,
          tag_hex: '—',
          tag_bin: '',
          index: 0,
          index_bin: '—',
          offset: 0,
          offset_bin: '',
          breakdown: '',
        },
        set_index: -1,
        way: null,
        victim_way: null,
        victim_tag: null,
        victim_tag_hex: null,
        explanation: res.last_explanation || 'Full trace completed.',
        policy_meta: {},
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const ensureTraceForBench = async (): Promise<string[]> => {
    if (!sessionId) throw new Error('No session')
    if (traceCount === 0) {
      const params =
        pattern === 'sequential'
          ? { length: 512, step: 4 }
          : pattern === 'loop'
            ? { working_set: 32, stride: 64, iterations: 30 }
            : pattern === 'random'
              ? { count: 800, addr_bits: 14, seed: 3 }
              : { rows: 24, cols: 24, element_size: 4, row_major: false }
      const loaded = await loadSynthetic(sessionId, pattern, params)
      setTraceCount(loaded.count)
    }
    const full = await getLoadedTrace(sessionId)
    if (!full.addresses.length) {
      return buildClientTrace(pattern)
    }
    setTraceAddresses(full.addresses)
    return full.addresses
  }

  const onBenchmark = async () => {
    setBusy(true)
    setError(null)
    try {
      const addrs = await ensureTraceForBench()
      setTraceAddresses(addrs)
      const res = await benchmark(cfg, selectedPolicies, addrs)
      setBenchSeries(res.series)
      setBenchSummary(res.summary)
      const sens = await sensitivity(
        cfg,
        addrs,
        [1, 2, 4, 8, 16],
        ['4KB', '8KB', '16KB', '32KB', '64KB', '128KB'],
      )
      setSensAssoc(sens.vs_associativity)
      setSensSize(sens.vs_cache_size)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const titleSub = useMemo(() => {
    if (!snapshot) return 'Configure geometry & replacement policy'
    const c = snapshot.config
    return `${formatBytes(c.cache_size_bytes)} · ${c.associativity}-way · ${c.replacement.toUpperCase()}`
  }, [snapshot])

  return (
    <div className="cache-simulator">
    <div className="app">
      <div className="atmosphere" aria-hidden />
      <header className="hero">
        <div className="brand">
          <span className="brand__mark">CACHELAB</span>
          <h1>Set-Associative Cache Simulator</h1>
          <p>{titleSub}</p>
        </div>
        <div className="mode-tabs">
          <button
            className={mode === 'live' ? 'tab tab--on' : 'tab'}
            onClick={() => setMode('live')}
          >
            Live Step-by-Step
          </button>
          <button
            className={mode === 'benchmark' ? 'tab tab--on' : 'tab'}
            onClick={() => setMode('benchmark')}
          >
            Benchmark & Analysis
          </button>
        </div>
      </header>

      {error && <div className="banner banner--err">{error}</div>}

      <div className="layout">
        <aside className="panel controls">
          <h2>Cache Parameters</h2>
          <label>
            Cache size
            <select
              value={cfg.cacheSize}
              onChange={(e) => setCfg({ ...cfg, cacheSize: e.target.value })}
            >
              {['4KB', '8KB', '16KB', '32KB', '64KB', '128KB', '256KB', '1MB', '2MB', '8MB'].map(
                (s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            Block / line size
            <select
              value={cfg.blockSize}
              onChange={(e) => setCfg({ ...cfg, blockSize: Number(e.target.value) })}
            >
              {[16, 32, 64, 128].map((b) => (
                <option key={b} value={b}>
                  {b} B
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={cfg.fullyAssociative}
              onChange={(e) =>
                setCfg({ ...cfg, fullyAssociative: e.target.checked })
              }
            />
            Fully associative
          </label>
          {!cfg.fullyAssociative && (
            <label>
              Associativity (N-way)
              <select
                value={cfg.associativity}
                onChange={(e) =>
                  setCfg({ ...cfg, associativity: Number(e.target.value) })
                }
              >
                {[1, 2, 4, 8, 16].map((a) => (
                  <option key={a} value={a}>
                    {a === 1 ? '1 (Direct-Mapped)' : `${a}-way`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Replacement policy
            <select
              value={cfg.replacement}
              onChange={(e) =>
                setCfg({ ...cfg, replacement: e.target.value as PolicyName })
              }
            >
              {ALL_POLICIES.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          {cfg.replacement === 'srrip' && (
            <label>
              SRRIP bits (M)
              <select
                value={cfg.srripBits}
                onChange={(e) =>
                  setCfg({ ...cfg, srripBits: Number(e.target.value) })
                }
              >
                {[2, 3, 4].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn btn--primary" disabled={busy} onClick={() => void applyCfg()}>
            Apply & Reset Cache
          </button>

          <h2>Trace Source</h2>
          <label>
            Test case
            <select
              value={presetId}
              disabled={busy}
              onChange={(e) => void choosePreset(e.target.value)}
            >
              {CACHE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
              {presetId === 'custom' && <option value="custom">Custom trace</option>}
            </select>
          </label>
          <p className="muted preset-description">
            {CACHE_PRESETS.find((preset) => preset.id === presetId)?.description ??
              'Custom trace loaded from upload or synthetic generator.'}
          </p>
          <label>
            Synthetic pattern
            <select value={pattern} onChange={(e) => setPattern(e.target.value)}>
              <option value="sequential">Sequential (spatial)</option>
              <option value="loop">Repeated loop (temporal)</option>
              <option value="random">Random walk</option>
              <option value="strided">Strided / matrix column</option>
            </select>
          </label>
          <button className="btn" disabled={busy || !sessionId} onClick={() => void onLoadPattern()}>
            Load Synthetic Trace
          </button>
          <label className="file-label">
            Upload .trace / .txt
            <input
              type="file"
              accept=".trace,.txt,.log"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void onUpload(f)
              }}
            />
          </label>
          {traceCount > 0 && (
            <p className="muted">
              Trace loaded: {traceCount} accesses · cursor {cursor}/{traceCount}
            </p>
          )}
        </aside>

        <main className="panel main">
          {mode === 'live' ? (
            <>
              <div className="live-actions">
                <div className="manual">
                  <input
                    value={manualAddr}
                    onChange={(e) => setManualAddr(e.target.value)}
                    placeholder="0xDEADBEEF"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void onStepManual()
                    }}
                  />
                  <button className="btn btn--primary" disabled={busy} onClick={() => void onStepManual()}>
                    Step Address
                  </button>
                </div>
                <div className="trace-steps">
                  <button className="btn" disabled={busy || !traceCount} onClick={() => void onStepNext()}>
                    Step Next
                  </button>
                  <button
                    className={`btn ${autoPlay ? 'btn--warn' : ''}`}
                    disabled={!traceCount}
                    onClick={() => setAutoPlay((v) => !v)}
                  >
                    {autoPlay ? 'Pause' : 'Auto-Play'}
                  </button>
                  <button className="btn" disabled={busy || !traceCount} onClick={() => void onRunAll()}>
                    Run Full Trace
                  </button>
                </div>
              </div>
              <CacheGrid snapshot={snapshot} lastResult={lastResult} />
            </>
          ) : (
            <>
              <div className="bench-controls">
                <div className="policy-picks">
                  {ALL_POLICIES.map((p) => (
                    <label key={p} className="check">
                      <input
                        type="checkbox"
                        checked={selectedPolicies.includes(p)}
                        onChange={(e) => {
                          setSelectedPolicies((prev) =>
                            e.target.checked
                              ? [...prev, p]
                              : prev.filter((x) => x !== p),
                          )
                        }}
                      />
                      {p.toUpperCase()}
                    </label>
                  ))}
                </div>
                <button
                  className="btn btn--primary"
                  disabled={busy}
                  onClick={() => void onBenchmark()}
                >
                  Run Comparative Benchmark
                </button>
              </div>
              {benchSummary.length > 0 && (
                <>
                  <BenchmarkCharts series={benchSeries} summary={benchSummary} />
                  <SensitivityCharts vsAssoc={sensAssoc} vsSize={sensSize} />
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Policy</th>
                          <th>Hit %</th>
                          <th>Miss %</th>
                          <th>Hits</th>
                          <th>Misses</th>
                          <th>Evictions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {benchSummary.map((row) => (
                          <tr key={row.policy}>
                            <td>{row.policy}</td>
                            <td>{row.hit_rate.toFixed(2)}</td>
                            <td>{row.miss_rate.toFixed(2)}</td>
                            <td>{row.hits}</td>
                            <td>{row.misses}</td>
                            <td>{row.evictions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {benchSummary.length === 0 && (
                <div className="empty-panel">
                  Load a trace (or keep the default synthetic), select policies, then run the
                  benchmark to compare miss curves and sensitivity plots.
                </div>
              )}
            </>
          )}
        </main>

        <aside className="panel side">
          <AddressInspector
            breakdown={breakdown}
            lastResult={lastResult}
            stats={stats}
          />
        </aside>
      </div>

      <footer className="foot">
        Advanced Computer Architecture · Tree-PLRU · SRRIP · Belady OPT · Patterson &amp; Hennessy
        geometry
      </footer>
    </div>
    </div>
  )
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${n / (1024 * 1024)}MB`
  if (n >= 1024) return `${n / 1024}KB`
  return `${n}B`
}

/** Client-side mirror of synthetic generators for benchmark address lists. */
function buildClientTrace(pattern: string): string[] {
  const out: string[] = []
  if (pattern === 'sequential') {
    for (let i = 0; i < 512; i++) out.push(`0x${(0x1000 + i * 4).toString(16)}`)
  } else if (pattern === 'loop') {
    const block: number[] = []
    for (let i = 0; i < 32; i++) block.push(0x20000 + i * 64)
    for (let it = 0; it < 30; it++) {
      for (const a of block) out.push(`0x${a.toString(16)}`)
    }
  } else if (pattern === 'random') {
    let s = 3
    const rand = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff
      return s
    }
    for (let i = 0; i < 800; i++) {
      const a = (rand() & ((1 << 14) - 1)) & ~0x3
      out.push(`0x${a.toString(16)}`)
    }
  } else {
    const base = 0x100000
    const rows = 24
    const cols = 24
    const es = 4
    for (let j = 0; j < cols; j++) {
      for (let i = 0; i < rows; i++) {
        out.push(`0x${(base + (i * cols + j) * es).toString(16)}`)
      }
    }
  }
  return out
}
